"""CHRONOS-9: The Living Switchboard — FastAPI Application."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.config import settings
from app.contradiction_engine import WIRETAP_INTERCEPTS, detect_contradiction, seal_dossier_event, verify_dossier_chain
from app.db import get_events, get_or_create_session, init_db, list_sessions, log_event, reset_session
from app.hud_manager import hud_manager
from app.personas import EVIDENCE_FILES, PERSONAS
from app.wire_inspector import get_wire_state, log_relay_frame, rollback_npc_utterance
from app.story_engine import (
    build_scorecard,
    handle_barge_in,
    jump_to_crisis_scene,
    process_dtmf,
    process_turn,
    switch_persona,
)
from app.twilio_handlers import (
    build_twiml_conversation_relay,
    generate_voice_token,
    handle_conversation_relay_ws,
    send_sms_clue,
    trigger_outbound_callback,
)

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="CHRONOS-9: The Living Switchboard",
    version="1.0.0",
    description="Twilio Voice AI Hackathon — Track 2: The Voice-First NPC",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------
class TokenRequest(BaseModel):
    identity: str = "ground-control-operator"


class ProactiveCallbackRequest(BaseModel):
    session_id: str = "DEMO_CREW_01"
    to_number: str = ""
    delay_seconds: int = 0


class SmsClueRequest(BaseModel):
    session_id: str = "DEMO_CREW_01"
    to_number: str = ""
    clue_text: str = (
        "[CHRONOS-9 ENCRYPTED] Coolant Override: 4829# | ASTRA Failsafe: 0451# | Airlock Seal: 7391#"
    )


class SimulateTurnRequest(BaseModel):
    session_id: str = "DEMO_CREW_01"
    message: str = ""
    dtmf: str | None = None
    interrupt: bool = False
    switch_to: str | None = None


class SimulateSceneRequest(BaseModel):
    session_id: str = "DEMO_CREW_01"


# ---------------------------------------------------------------------------
# Core & Health Routes
# ---------------------------------------------------------------------------
@app.get("/health")
async def health() -> dict[str, Any]:
    sessions = list_sessions()
    return {
        "status": "ok",
        "service": "CHRONOS-9: The Living Switchboard",
        "version": "1.0.0",
        "llm_provider": settings.llm_provider,
        "twilio_configured": settings.twilio_configured,
        "webrtc_configured": settings.webrtc_configured,
        "hud_clients": hud_manager.client_count,
        "active_sessions": len(sessions),
    }


@app.get("/favicon.ico")
async def favicon() -> Response:
    return Response(status_code=204)


@app.get("/")
async def index() -> FileResponse:
    dist_idx = FRONTEND_DIST / "index.html"
    if dist_idx.exists():
        return FileResponse(dist_idx)
    return FileResponse(STATIC_DIR / "index.html")


# ---------------------------------------------------------------------------
# Twilio TwiML & ConversationRelay WebSocket
# ---------------------------------------------------------------------------
def _extract_host(request: Request) -> str:
    if settings.public_base_url:
        return (
            settings.public_base_url.replace("https://", "")
            .replace("http://", "")
            .rstrip("/")
        )
    return request.headers.get("host", f"localhost:{settings.port}")


@app.post("/twiml/inbound")
async def twiml_inbound(
    request: Request,
    session_id: str | None = Query(default=None),
) -> Response:
    form = {}
    try:
        form = dict(await request.form())
    except Exception:
        pass
    caller = str(form.get("From") or session_id or "TWILIO_CALLER")
    sid = session_id or caller
    host = _extract_host(request)
    xml = build_twiml_conversation_relay(host=host, session_id=sid, is_callback=False)
    ev = log_event(sid, "TWIML_INBOUND", "TWILIO", f"Served ConversationRelay TwiML to {caller}")
    await hud_manager.broadcast({"type": "event", "event": ev})
    return Response(content=xml, media_type="application/xml")


@app.post("/twiml/callback")
async def twiml_callback(
    request: Request,
    session_id: str = Query(default="DEMO_CREW_01"),
) -> Response:
    host = _extract_host(request)
    xml = build_twiml_conversation_relay(host=host, session_id=session_id, is_callback=True)
    ev = log_event(session_id, "TWIML_CALLBACK", "TWILIO", "Served Outbound Danger Callback TwiML")
    await hud_manager.broadcast({"type": "event", "event": ev})
    return Response(content=xml, media_type="application/xml")


@app.websocket("/ws/relay")
async def ws_relay(ws: WebSocket, session_id: str = Query(default="TWILIO_CALLER")) -> None:
    await handle_conversation_relay_ws(ws, session_id=session_id)


# ---------------------------------------------------------------------------
# HUD Live Telemetry WebSocket
# ---------------------------------------------------------------------------
@app.websocket("/ws/hud")
async def ws_hud(ws: WebSocket, session_id: str = Query(default="DEMO_CREW_01")) -> None:
    await hud_manager.connect(ws)
    state = get_or_create_session(session_id)
    events = get_events(session_id, limit=30)
    await ws.send_json(
        {
            "type": "init",
            "state": state,
            "events": events,
            "personas": {k: {"name": v.name, "title": v.title, "channel": v.channel, "color": v.color, "pulse_base": v.pulse_base} for k, v in PERSONAS.items()},
            "evidence_catalog": EVIDENCE_FILES,
        }
    )
    try:
        while True:
            # Keep connection alive; HUD can also send ping
            data = await ws.receive_text()
            if data == "ping":
                await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        await hud_manager.disconnect(ws)


# ---------------------------------------------------------------------------
# Twilio WebRTC Token, Proactive Callback & SMS Clue APIs
# ---------------------------------------------------------------------------
@app.post("/api/token")
async def api_token(req: TokenRequest | None = None) -> dict[str, Any]:
    identity = req.identity if req else "ground-control-operator"
    return generate_voice_token(identity=identity)


async def _delayed_callback(to_number: str, base_url: str, session_id: str, delay: int) -> None:
    await asyncio.sleep(delay)
    await trigger_outbound_callback(to_number=to_number, base_url=base_url, session_id=session_id)


@app.post("/api/proactive-callback")
async def api_proactive_callback(
    req: ProactiveCallbackRequest, request: Request
) -> dict[str, Any]:
    base_url = settings.public_base_url or str(request.base_url).rstrip("/")
    if req.delay_seconds > 0:
        asyncio.create_task(
            _delayed_callback(req.to_number, base_url, req.session_id, req.delay_seconds)
        )
        ev = log_event(
            req.session_id,
            "CALLBACK_SCHEDULED",
            "DIRECTOR",
            f"Outbound Danger Callback armed: firing in {req.delay_seconds}s.",
        )
        await hud_manager.broadcast({"type": "event", "event": ev})
        return {
            "status": "scheduled",
            "delay_seconds": req.delay_seconds,
            "detail": ev["detail"],
        }
    return await trigger_outbound_callback(
        to_number=req.to_number, base_url=base_url, session_id=req.session_id
    )


@app.post("/api/sms-clue")
async def api_sms_clue(req: SmsClueRequest) -> dict[str, Any]:
    return await send_sms_clue(
        to_number=req.to_number, clue_text=req.clue_text, session_id=req.session_id
    )


# ---------------------------------------------------------------------------
# Simulator, Judge Quick-Crisis Scene & State APIs
# ---------------------------------------------------------------------------
@app.post("/api/simulate/turn")
async def api_simulate_turn(req: SimulateTurnRequest) -> dict[str, Any]:
    state = get_or_create_session(req.session_id)

    if req.switch_to:
        res = switch_persona(state, req.switch_to)
        await hud_manager.broadcast({"type": "state_update", "state": state, "event": res["event"]})
        return {
            "reply": res["persona"].welcome_greeting,
            "state": state,
            "events": get_events(req.session_id, limit=25),
            "scorecard": build_scorecard(state),
        }

    if req.interrupt:
        res = handle_barge_in(state)
        await hud_manager.broadcast({"type": "state_update", "state": state, "event": res["event"]})
        return {
            "reply": res["reaction"],
            "state": state,
            "events": get_events(req.session_id, limit=25),
            "scorecard": build_scorecard(state),
        }

    if req.dtmf:
        res = process_dtmf(state, req.dtmf)
        await hud_manager.broadcast({"type": "state_update", "state": state, "event": res["event"]})
        return {
            "reply": res["reply"],
            "unlocked_locks": res["unlocked_locks"],
            "evidence_unlocked": res["evidence_unlocked"],
            "state": state,
            "events": get_events(req.session_id, limit=25),
            "scorecard": build_scorecard(state),
        }

    result = await process_turn(state, req.message)
    await hud_manager.broadcast(
        {
            "type": "state_update",
            "state": state,
            "new_contradictions": result.get("new_contradictions", []),
            "new_evidence": result.get("new_evidence", []),
        }
    )
    return {
        "reply": result["reply"],
        "switched_to": result.get("switched_to"),
        "new_contradictions": result.get("new_contradictions", []),
        "new_evidence": result.get("new_evidence", []),
        "ending": result.get("ending"),
        "state": state,
        "events": get_events(req.session_id, limit=25),
        "scorecard": build_scorecard(state),
    }


@app.post("/api/simulate/scene")
async def api_simulate_scene(req: SimulateSceneRequest | None = None) -> dict[str, Any]:
    sid = req.session_id if req else "DEMO_CREW_01"
    state = get_or_create_session(sid)
    res = jump_to_crisis_scene(state)
    await hud_manager.broadcast({"type": "state_update", "state": res["state"]})
    return {
        "message": res["message"],
        "state": res["state"],
        "events": get_events(sid, limit=25),
        "scorecard": build_scorecard(res["state"]),
    }


@app.get("/api/state/{session_id}")
async def api_get_state(session_id: str) -> dict[str, Any]:
    state = get_or_create_session(session_id)
    return {
        "state": state,
        "events": get_events(session_id, limit=30),
        "evidence_catalog": EVIDENCE_FILES,
        "scorecard": build_scorecard(state),
    }


@app.post("/api/reset/{session_id}")
async def api_reset(session_id: str) -> dict[str, Any]:
    state = reset_session(session_id)
    await hud_manager.broadcast({"type": "state_update", "state": state})
    return {"state": state, "events": get_events(session_id, limit=20)}


@app.get("/api/scorecard/{session_id}")
async def api_scorecard(session_id: str) -> dict[str, Any]:
    state = get_or_create_session(session_id)
    return build_scorecard(state)


class RollbackRequest(BaseModel):
    full_line: str
    utterance_until_interrupt: str
    duration_until_interrupt_ms: int = 740
    persona_id: str = "commander_vance"
    session_id: str = "DEMO_CREW_01"


class ContradictionCheckRequest(BaseModel):
    statement: str
    history: list[str] = []


@app.get("/api/wire-state")
async def api_wire_state() -> dict[str, Any]:
    return get_wire_state()


@app.post("/api/barge-in/rollback")
async def api_barge_in_rollback(req: RollbackRequest) -> dict[str, Any]:
    res = rollback_npc_utterance(
        req.full_line,
        req.utterance_until_interrupt,
        req.duration_until_interrupt_ms,
        req.persona_id,
        req.session_id,
    )
    seal_dossier_event(req.session_id, "NPC_BARGE_IN_ROLLBACK", req.persona_id, res)
    return res


@app.get("/api/wiretaps")
async def api_wiretaps() -> dict[str, Any]:
    return {"wiretaps": WIRETAP_INTERCEPTS}


@app.post("/api/contradiction/check")
async def api_contradiction_check(req: ContradictionCheckRequest) -> dict[str, Any]:
    return detect_contradiction(req.statement, req.history)


@app.get("/api/dossier/verify")
async def api_dossier_verify(tamper: bool = Query(default=False)) -> dict[str, Any]:
    return verify_dossier_chain(tamper=tamper)
