"""Twilio TwiML, ConversationRelay WebSocket, WebRTC Token, SMS & Outbound Callback handlers."""

from __future__ import annotations

import json
from typing import Any
from xml.sax.saxutils import escape

from fastapi import WebSocket, WebSocketDisconnect
from twilio.jwt.access_token import AccessToken
from twilio.jwt.access_token.grants import VoiceGrant
from twilio.rest import Client

from app.config import settings
from app.db import get_or_create_session, log_event, save_session
from app.hud_manager import hud_manager
from app.personas import PERSONAS
from app.story_engine import handle_barge_in, process_dtmf, process_turn


def build_twiml_conversation_relay(
    host: str,
    session_id: str,
    is_callback: bool = False,
    db_path: str | None = None,
) -> str:
    """Build TwiML with <Connect><ConversationRelay .../></Connect> and dynamic voice."""
    state = get_or_create_session(session_id, caller_number=session_id, db_path=db_path)
    persona = PERSONAS.get(state["active_persona"], PERSONAS["vance"])

    if is_callback:
        greeting = (
            f"URGENT CHRONOS-9 CALLBACK! {persona.name} here—oxygen is at "
            f"{state['oxygen_pct']} percent and reactor stability is {state['reactor_stability']} percent! "
            "Do not hang up—enter your override code or speak now!"
        )
    else:
        greeting = persona.welcome_greeting

    ws_scheme = "ws" if host.startswith("localhost") or host.startswith("127.0.0.1") else "wss"
    relay_url = f"{ws_scheme}://{host}/ws/relay?session_id={escape(session_id)}"

    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        "<Response>\n"
        "  <Connect>\n"
        f'    <ConversationRelay url="{relay_url}" '
        f'welcomeGreeting="{escape(greeting)}" '
        f'voice="{escape(persona.voice)}" '
        'dtmfDetection="true" '
        'interruptible="true" '
        'transcriptionProvider="Deepgram" '
        'ttsProvider="Google" />\n'
        "  </Connect>\n"
        "</Response>"
    )


def generate_voice_token(identity: str = "ground-control-operator") -> dict[str, Any]:
    """Issue a Twilio AccessToken with VoiceGrant for Browser WebRTC calling."""
    if not settings.webrtc_configured:
        return {
            "demo_mode": True,
            "identity": identity,
            "token": None,
            "message": (
                "Twilio WebRTC credentials (TWILIO_ACCOUNT_SID, TWILIO_API_KEY, "
                "TWILIO_API_SECRET, TWILIO_TWIML_APP_SID) not configured. "
                "Using interactive Switchboard Simulator mode."
            ),
        }

    token = AccessToken(
        settings.twilio_account_sid,
        settings.twilio_api_key,
        settings.twilio_api_secret,
        identity=identity,
        ttl=3600,
    )
    voice_grant = VoiceGrant(
        outgoing_application_sid=settings.twilio_twiml_app_sid,
        incoming_allow=True,
    )
    token.add_grant(voice_grant)
    jwt_str = token.to_jwt()
    if isinstance(jwt_str, bytes):
        jwt_str = jwt_str.decode("utf-8")

    return {
        "demo_mode": False,
        "identity": identity,
        "token": jwt_str,
        "message": "Twilio Voice WebRTC token issued.",
    }


async def trigger_outbound_callback(
    to_number: str,
    base_url: str,
    session_id: str,
    db_path: str | None = None,
) -> dict[str, Any]:
    """Place a real Twilio Outbound Danger Callback (or simulate in demo mode)."""
    state = get_or_create_session(session_id, caller_number=to_number, db_path=db_path)
    callback_url = f"{base_url.rstrip('/')}/twiml/callback?session_id={session_id}"

    if settings.twilio_configured and to_number and to_number.startswith("+"):
        try:
            client = Client(settings.twilio_account_sid, settings.twilio_auth_token)
            call = client.calls.create(
                to=to_number,
                from_=settings.twilio_phone_number,
                url=callback_url,
                method="POST",
            )
            detail = (
                f"Real Twilio Outbound Danger Callback placed to {to_number} "
                f"(CallSid={call.sid}, Crisis={state['crisis_level']})."
            )
            ev = log_event(session_id, "PROACTIVE_CALLBACK", "TWILIO_REST", detail, db_path)
            await hud_manager.broadcast({"type": "event", "event": ev, "state": state})
            return {"status": "dispatched", "demo_mode": False, "call_sid": call.sid, "detail": detail}
        except Exception as exc:
            detail = f"Twilio callback error: {exc}"
            ev = log_event(session_id, "ERROR", "TWILIO_REST", detail, db_path)
            await hud_manager.broadcast({"type": "event", "event": ev, "state": state})
            return {"status": "error", "demo_mode": False, "detail": detail}

    detail = (
        f"SIMULATED DANGER CALLBACK: Chronos-9 attempted emergency ringback to {to_number or 'OPERATOR'} "
        f"(O2={state['oxygen_pct']}%, Reactor={state['reactor_stability']}%). Set TWILIO_* env vars for live PSTN ring."
    )
    ev = log_event(session_id, "PROACTIVE_CALLBACK", "SIMULATOR", detail, db_path)
    await hud_manager.broadcast({"type": "event", "event": ev, "state": state})
    return {"status": "simulated", "demo_mode": True, "detail": detail}


async def send_sms_clue(
    to_number: str,
    clue_text: str,
    session_id: str,
    db_path: str | None = None,
) -> dict[str, Any]:
    """Send encrypted coordinates/clue via Twilio SMS (or simulate in demo mode)."""
    state = get_or_create_session(session_id, caller_number=to_number or session_id, db_path=db_path)

    if settings.twilio_configured and to_number and to_number.startswith("+"):
        try:
            client = Client(settings.twilio_account_sid, settings.twilio_auth_token)
            msg = client.messages.create(
                to=to_number,
                from_=settings.twilio_phone_number,
                body=clue_text,
            )
            detail = f"Real Twilio SMS clue sent to {to_number} (Sid={msg.sid}): {clue_text}"
            ev = log_event(session_id, "SMS_CLUE", "TWILIO_SMS", detail, db_path)
            await hud_manager.broadcast({"type": "event", "event": ev, "state": state})
            return {"status": "sent", "demo_mode": False, "message_sid": msg.sid, "detail": detail}
        except Exception as exc:
            detail = f"Twilio SMS error: {exc}"
            ev = log_event(session_id, "ERROR", "TWILIO_SMS", detail, db_path)
            await hud_manager.broadcast({"type": "event", "event": ev, "state": state})
            return {"status": "error", "demo_mode": False, "detail": detail}

    detail = f"ENCRYPTED SMS CLUE [{to_number or 'HUD'}]: {clue_text}"
    ev = log_event(session_id, "SMS_CLUE", "SIMULATOR", detail, db_path)
    await hud_manager.broadcast({"type": "event", "event": ev, "state": state})
    return {"status": "simulated", "demo_mode": True, "detail": detail}


async def handle_conversation_relay_ws(
    ws: WebSocket, session_id: str, db_path: str | None = None
) -> None:
    """Handle Twilio ConversationRelay WebSocket lifecycle (setup, prompt, interrupt, dtmf, error)."""
    await ws.accept()
    active_session_id = session_id

    try:
        while True:
            raw = await ws.receive_text()
            msg = json.loads(raw)
            mtype = msg.get("type", "")

            if mtype == "setup":
                caller = msg.get("from") or msg.get("customParameters", {}).get("caller") or active_session_id
                active_session_id = msg.get("customParameters", {}).get("session_id") or caller or active_session_id
                state = get_or_create_session(active_session_id, caller_number=caller, db_path=db_path)
                state["call_count"] = state.get("call_count", 0) + 1
                save_session(state, db_path)
                ev = log_event(
                    active_session_id,
                    "RELAY_SETUP",
                    "CONVERSATION_RELAY",
                    f"CallSid={msg.get('callSid', 'unknown')} Caller={caller} Persona={state['active_persona']}",
                    db_path,
                )
                await hud_manager.broadcast({"type": "state_update", "state": state, "event": ev})

            elif mtype == "prompt":
                voice_prompt = msg.get("voicePrompt") or msg.get("prompt") or ""
                state = get_or_create_session(active_session_id, db_path=db_path)
                result = await process_turn(state, voice_prompt, db_path=db_path)
                await ws.send_json(
                    {
                        "type": "text",
                        "token": result["reply"],
                        "last": True,
                    }
                )
                await hud_manager.broadcast(
                    {
                        "type": "state_update",
                        "state": state,
                        "last_reply": result["reply"],
                        "new_contradictions": result.get("new_contradictions", []),
                        "new_evidence": result.get("new_evidence", []),
                    }
                )

            elif mtype == "interrupt":
                utterance = msg.get("utteranceUntilInterrupt", "")
                state = get_or_create_session(active_session_id, db_path=db_path)
                res = handle_barge_in(state, utterance, db_path=db_path)
                await ws.send_json(
                    {
                        "type": "text",
                        "token": res["reaction"],
                        "last": True,
                    }
                )
                await hud_manager.broadcast(
                    {"type": "state_update", "state": state, "event": res["event"]}
                )

            elif mtype == "dtmf":
                digits = str(msg.get("digit") or msg.get("digits") or "")
                state = get_or_create_session(active_session_id, db_path=db_path)
                res = process_dtmf(state, digits, db_path=db_path)
                await ws.send_json(
                    {
                        "type": "text",
                        "token": res["reply"],
                        "last": True,
                    }
                )
                await hud_manager.broadcast(
                    {"type": "state_update", "state": state, "event": res["event"]}
                )

            elif mtype == "error":
                desc = msg.get("description") or str(msg)
                state = get_or_create_session(active_session_id, db_path=db_path)
                ev = log_event(active_session_id, "RELAY_ERROR", "TWILIO", desc, db_path)
                await hud_manager.broadcast({"type": "event", "event": ev, "state": state})

    except WebSocketDisconnect:
        state = get_or_create_session(active_session_id, db_path=db_path)
        ev = log_event(
            active_session_id,
            "RELAY_DISCONNECT",
            "CONVERSATION_RELAY",
            f"Call ended (Crisis={state['crisis_level']}).",
            db_path,
        )
        await hud_manager.broadcast({"type": "event", "event": ev, "state": state})
