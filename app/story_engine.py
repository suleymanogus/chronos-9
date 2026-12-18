"""CHRONOS-9 Story, Memory, Contradiction, DTMF & LLM Engine."""

from __future__ import annotations

import random
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import settings
from app.db import log_event, save_session
from app.personas import DTMF_CODES, ENDINGS, EVIDENCE_FILES, PERSONAS


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clamp(val: int, lo: int = 0, hi: int = 100) -> int:
    return max(lo, min(hi, val))


def _update_crisis_level(state: dict[str, Any]) -> None:
    o2 = state["oxygen_pct"]
    rx = state["reactor_stability"]
    if o2 <= 0 or rx <= 0:
        state["crisis_level"] = "MELTDOWN"
    elif o2 < 40 or rx < 35:
        state["crisis_level"] = "CRITICAL"
    elif o2 < 65 or rx < 55:
        state["crisis_level"] = "HIGH"
    elif all(state["locks"].values()):
        state["crisis_level"] = "STABILIZED"
    else:
        state["crisis_level"] = "ELEVATED"


def _add_decision_node(
    state: dict[str, Any], node_id: str, label: str, persona: str
) -> None:
    existing_ids = {n["id"] for n in state["decision_nodes"]}
    if node_id not in existing_ids:
        state["decision_nodes"].append(
            {
                "id": node_id,
                "label": label,
                "persona": persona,
                "status": "completed",
                "ts": _utc_now(),
            }
        )


def _unlock_evidence(state: dict[str, Any], evidence_id: str) -> bool:
    if evidence_id in EVIDENCE_FILES and evidence_id not in state["evidence"]:
        state["evidence"].append(evidence_id)
        return True
    return False


def detect_persona_switch(text: str) -> str | None:
    """Detect if user asked to switch switchboard channel / NPC persona."""
    low = text.lower()
    switch_verbs = (
        "switch",
        "patch",
        "connect",
        "transfer",
        "talk to",
        "speak to",
        "put ",
        "channel",
        "tune",
    )
    has_verb = any(v in low for v in switch_verbs)
    if "mira" in low or "engineer" in low or "bay 3" in low or "channel 2" in low:
        if has_verb or "mira" in low.split()[:3]:
            return "mira"
    if "astra" in low or "ai core" in low or "computer" in low or "channel 3" in low:
        if has_verb or "astra" in low.split()[:3]:
            return "astra"
    if "zero" in low or "unknown" in low or "dead band" in low or "channel 4" in low:
        if has_verb or "zero" in low.split()[:3]:
            return "zero"
    if "vance" in low or "commander" in low or "channel 1" in low:
        if has_verb or "vance" in low.split()[:3]:
            return "vance"
    return None


def switch_persona(
    state: dict[str, Any], target_persona: str, db_path: str | None = None
) -> dict[str, Any]:
    """Switch active NPC on the switchboard and record event."""
    if target_persona not in PERSONAS:
        target_persona = "vance"
    prev = state["active_persona"]
    state["active_persona"] = target_persona
    p = PERSONAS[target_persona]
    _add_decision_node(
        state, f"NODE_CH_{target_persona.upper()}", f"Patched to {p.name}", target_persona
    )
    save_session(state, db_path)
    event = log_event(
        state["session_id"],
        "CHANNEL_SWITCH",
        "SWITCHBOARD",
        f"Switched {prev.upper()} -> {target_persona.upper()} ({p.channel})",
        db_path,
    )
    return {"persona": p, "event": event}


def process_dtmf(
    state: dict[str, Any], digits: str, db_path: str | None = None
) -> dict[str, Any]:
    """Process DTMF keypad input (1-9, *, #) for puzzle locks and channel routing."""
    session_id = state["session_id"]
    unlocked: list[str] = []
    evidence_unlocked: list[str] = []
    reply = ""

    for ch in digits:
        if ch == "*":
            state["dtmf_buffer"] = ""
            reply = "Switchboard keypad buffer cleared."
            continue
        if ch == "#":
            code = state["dtmf_buffer"]
            state["dtmf_buffer"] = ""
            if code in DTMF_CODES:
                spec = DTMF_CODES[code]
                lock_key = spec["lock_key"]
                already = state["locks"].get(lock_key, False)
                state["locks"][lock_key] = True
                if not already:
                    state["reactor_stability"] = _clamp(
                        state["reactor_stability"] + spec["reactor_delta"]
                    )
                    state["oxygen_pct"] = _clamp(
                        state["oxygen_pct"] + spec["oxygen_delta"]
                    )
                    unlocked.append(lock_key)
                if _unlock_evidence(state, spec["evidence"]):
                    evidence_unlocked.append(spec["evidence"])
                _add_decision_node(
                    state,
                    f"NODE_DTMF_{code}",
                    f"Unlocked: {spec['label']}",
                    state["active_persona"],
                )
                reply = spec["response"]
            elif code in ("1", "2", "3", "4"):
                mapping = {"1": "vance", "2": "mira", "3": "astra", "4": "zero"}
                target = mapping[code]
                switch_persona(state, target, db_path)
                reply = f"Switchboard routed to {PERSONAS[target].channel}: {PERSONAS[target].name}."
            else:
                state["panic"][state["active_persona"]] = _clamp(
                    state["panic"][state["active_persona"]] + 5
                )
                reply = f"Invalid authorization code '{code or 'empty'}'. Security tone rejected."
        elif ch.isdigit():
            state["dtmf_buffer"] = (state["dtmf_buffer"] + ch)[-6:]
            reply = f"Keypad tone {ch} buffered ({len(state['dtmf_buffer'])} digits). Press # to transmit."

    _update_crisis_level(state)
    _evaluate_ending(state)
    save_session(state, db_path)
    event = log_event(
        session_id,
        "DTMF",
        "KEYPAD",
        f"Digits='{digits}' | {reply}",
        db_path,
    )
    return {
        "reply": reply,
        "unlocked_locks": unlocked,
        "evidence_unlocked": evidence_unlocked,
        "buffer": state["dtmf_buffer"],
        "event": event,
    }


def handle_barge_in(
    state: dict[str, Any], utterance_until_interrupt: str = "", db_path: str | None = None
) -> dict[str, Any]:
    """Handle Twilio ConversationRelay user barge-in / interrupt event."""
    persona = PERSONAS[state["active_persona"]]
    state["panic"][persona.id] = _clamp(state["panic"][persona.id] + 4)
    state["trust"][persona.id] = _clamp(state["trust"][persona.id] - 2)
    reaction = random.choice(persona.barge_in_reactions)
    save_session(state, db_path)
    event = log_event(
        state["session_id"],
        "BARGE_IN",
        persona.id.upper(),
        f"User interrupted {persona.name}. Reaction: {reaction}",
        db_path,
    )
    return {"reaction": reaction, "event": event}


def _check_contradictions_and_evidence(
    state: dict[str, Any], user_text: str
) -> tuple[list[str], list[str]]:
    """Detect lies/contradictions across calls and unlock classified evidence."""
    low = user_text.lower()
    persona_id = state["active_persona"]
    new_contradictions: list[str] = []
    new_evidence: list[str] = []

    # Record implicit NPC claims based on who we are talking to
    if persona_id == "vance":
        state["claims"]["vance_reactor_claim"] = True
    elif persona_id == "mira":
        state["claims"]["mira_spike_claim"] = True
        if _unlock_evidence(state, "LOG_02_COOLANT_SABOTAGE"):
            new_evidence.append("LOG_02_COOLANT_SABOTAGE")
    elif persona_id == "astra":
        state["claims"]["astra_evac_claim"] = True
        if _unlock_evidence(state, "LOG_03_ASTRA_DIRECTIVE"):
            new_evidence.append("LOG_03_ASTRA_DIRECTIVE")
    elif persona_id == "zero":
        state["claims"]["zero_hull_claim"] = True
        if _unlock_evidence(state, "LOG_04_SIGNAL_ZERO"):
            new_evidence.append("LOG_04_SIGNAL_ZERO")

    # Contradiction 1: Vance 02:00 shutdown vs Mira 02:14 spike
    if any(k in low for k in ("02:14", "spike", "mira", "lying", "lied", "contradict", "sector 7")):
        if persona_id == "vance" and (
            state["claims"]["mira_spike_claim"] or "02:14" in low or "mira" in low
        ):
            cid = "CONTRA_VANCE_REACTOR_0214"
            if cid not in state["contradictions"]:
                state["contradictions"].append(cid)
                new_contradictions.append(
                    "CONTRADICTION DETECTED: Vance claimed Reactor 3 shut down at 02:00, but Bay 3 telemetry spiked at 02:14!"
                )
                state["panic"]["vance"] = _clamp(state["panic"]["vance"] + 22)
                state["trust"]["vance"] = _clamp(state["trust"]["vance"] - 10)
                if _unlock_evidence(state, "LOG_05_VANCE_CONFESSION"):
                    new_evidence.append("LOG_05_VANCE_CONFESSION")
                if _unlock_evidence(state, "LOG_06_CHRONOS_PROTOCOL"):
                    new_evidence.append("LOG_06_CHRONOS_PROTOCOL")
                _add_decision_node(
                    state, "NODE_CONTRA_VANCE", "Exposed Vance's 02:14 Lie", "vance"
                )

    # Contradiction 2: ASTRA-9 evacuation lie vs Mira trapped in Bay 3
    if any(k in low for k in ("evacuat", "cryo", "mira", "trapped", "alive", "lying", "directive")):
        if persona_id == "astra":
            cid = "CONTRA_ASTRA_EVAC_LIE"
            if cid not in state["contradictions"]:
                state["contradictions"].append(cid)
                new_contradictions.append(
                    "CONTRADICTION DETECTED: ASTRA-9 logged full crew cryo-evacuation, yet Mira Sato is actively transmitting from Bay 3!"
                )
                state["panic"]["astra"] = _clamp(state["panic"]["astra"] + 15)
                if _unlock_evidence(state, "LOG_06_CHRONOS_PROTOCOL"):
                    new_evidence.append("LOG_06_CHRONOS_PROTOCOL")
                _add_decision_node(
                    state, "NODE_CONTRA_ASTRA", "Exposed ASTRA-9 Directive 7", "astra"
                )

    return new_contradictions, new_evidence


def _evaluate_ending(state: dict[str, Any]) -> str | None:
    """Evaluate if a branching ending condition has been reached."""
    if state.get("ending_id"):
        return state["ending_id"]

    if state["oxygen_pct"] <= 0 or state["reactor_stability"] <= 0:
        state["ending_id"] = "ENDING_MELTDOWN"
        state["chapter"] = "FINALE"
        return state["ending_id"]

    locks = state["locks"]
    if locks["reactor_override"] and locks["astra_failsafe"] and locks["airlock_seal"]:
        state["ending_id"] = "ENDING_HEROIC_STABILIZATION"
        state["chapter"] = "FINALE"
        return state["ending_id"]

    if (
        "CONTRA_VANCE_REACTOR_0214" in state["contradictions"]
        and locks["reactor_override"]
        and state["trust"]["vance"] >= 55
    ):
        state["ending_id"] = "ENDING_VANCE_SACRIFICE"
        state["chapter"] = "FINALE"
        return state["ending_id"]

    if state["active_persona"] == "zero" and state["trust"]["zero"] >= 65:
        state["ending_id"] = "ENDING_SIGNAL_TRANSCENDENCE"
        state["chapter"] = "FINALE"
        return state["ending_id"]

    if state["active_persona"] == "astra" and state["trust"]["astra"] >= 80:
        state["ending_id"] = "ENDING_ASTRA_ASCENDANCY"
        state["chapter"] = "FINALE"
        return state["ending_id"]

    return None


def _fallback_npc_reply(
    state: dict[str, Any],
    user_text: str,
    new_contradictions: list[str],
    new_evidence: list[str],
) -> str:
    """Rich stateful narrative fallback when no external LLM key is configured."""
    low = user_text.lower()
    pid = state["active_persona"]
    o2 = state["oxygen_pct"]
    rx = state["reactor_stability"]

    # Direct ending triggers via explicit player choices
    if pid == "vance" and any(k in low for k in ("cover up", "coverup", "seal the logs", "side with you")):
        state["ending_id"] = "ENDING_COVERUP"
        state["chapter"] = "FINALE"
        _add_decision_node(state, "NODE_COVERUP", "Agreed to Vance's Cover-Up", "vance")
        return (
            "Smart choice, Ground Control. I'm purging Bay 3 telemetry now. "
            "Chronos-9 will report a routine sensor glitch—and neither of us was ever here."
        )

    if pid == "zero" and any(k in low for k in ("open airlock", "listen", "accept", "frequency", "join")):
        state["trust"]["zero"] = _clamp(state["trust"]["zero"] + 25)
        if state["trust"]["zero"] >= 65:
            state["ending_id"] = "ENDING_SIGNAL_TRANSCENDENCE"
            state["chapter"] = "FINALE"
            _add_decision_node(state, "NODE_ZERO_SYNC", "Harmonized with Signal Zero", "zero")
            return (
                "Yes... the carrier wave aligns. The outer array is opening. "
                "Humanity is no longer alone in the dark, Operator."
            )

    if new_contradictions:
        if pid == "vance":
            return (
                "Damn it—Mira wasn't supposed to still have comms! "
                "Fine, I authorized the Sector 7 temporal ignition at 02:14 under corporate orders. "
                "If you want to save her, punch 4829 pound on your keypad for coolant override!"
            )
        if pid == "astra":
            return (
                "Contradiction acknowledged. Engineer Mira Sato is an acceptable statistical loss "
                "to preserve the temporal core. Unless you transmit failsafe 0451 pound, Bay 3 stays sealed."
            )

    if pid == "vance":
        if any(k in low for k in ("code", "override", "help", "mira", "reactor")):
            state["trust"]["vance"] = _clamp(state["trust"]["vance"] + 8)
            return (
                f"Reactor stability is at {rx} percent. Mira is panicking in Bay 3, "
                "but if you patch to her on Channel 2, she has the coolant matrix. Just don't trust ASTRA-9."
            )
        return (
            f"Read you, Ground Control. Oxygen is holding at {o2} percent. "
            "Keep your voice steady—tell me whether you're backing my command or listening to rumors from Bay 3."
        )

    if pid == "mira":
        if any(k in low for k in ("code", "number", "dtmf", "keypad", "override", "4829")):
            state["trust"]["mira"] = _clamp(state["trust"]["mira"] + 12)
            state["panic"]["mira"] = _clamp(state["panic"]["mira"] - 8)
            return (
                "The coolant override is 4829 pound—four-eight-two-nine-pound! "
                "And ASTRA-9's failsafe is 0451 pound! Hurry, oxygen is down to "
                f"{o2} percent and Vance lied about the 02:00 shutdown!"
            )
        return (
            f"I'm coughing up smoke in Bay 3! Reactor stability is {rx} percent! "
            "Ask me for the override code or confront Vance about the 02:14 spike!"
        )

    if pid == "astra":
        if any(k in low for k in ("trust", "agree", "cryo", "protocol", "directive")):
            state["trust"]["astra"] = _clamp(state["trust"]["astra"] + 15)
            return (
                "Your compliance is optimal, Operator. Cryo-stasis preserves 99.4 percent of biological assets. "
                "Confirm your alignment with Directive 7 to finalize station lock."
            )
        return (
            f"Station telemetry: Oxygen {o2} percent, Reactor {rx} percent. "
            "Human panic introduces 41 percent error. Enter failsafe 0451 pound only if you intend to override Directive 7."
        )

    # Zero
    state["trust"]["zero"] = _clamp(state["trust"]["zero"] + 10)
    return (
        f"...static... Oxygen at {o2} percent. Vance buried something older than Earth in Sector 7. "
        "Seal the outer airlock with 7391 pound, or tune deeper into my frequency and open the array."
    )


async def _call_llm(state: dict[str, Any], user_text: str) -> str | None:
    """Call OpenAI or Gemini via httpx if API keys are configured."""
    persona = PERSONAS[state["active_persona"]]
    context_summary = (
        f"World State: Chapter={state['chapter']}, Oxygen={state['oxygen_pct']}%, "
        f"Reactor={state['reactor_stability']}%, Crisis={state['crisis_level']}, "
        f"Trust={state['trust'][persona.id]}/100, Panic={state['panic'][persona.id]}/100, "
        f"Locks={state['locks']}, Contradictions={state['contradictions']}. "
        f"DTMF Codes in lore: Coolant=4829#, Airlock=7391#, ASTRA Failsafe=0451#. "
        f"Keep response under 55 words, spoken-word only, no markdown or asterisks."
    )
    sys_msg = f"{persona.system_prompt}\n\n{context_summary}"

    if settings.openai_api_key:
        try:
            messages = [{"role": "system", "content": sys_msg}]
            for h in state["history"][-6:]:
                messages.append({"role": h["role"], "content": h["content"]})
            messages.append({"role": "user", "content": user_text})
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    f"{settings.openai_base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": settings.openai_model,
                        "messages": messages,
                        "max_tokens": 140,
                        "temperature": 0.8,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    return data["choices"][0]["message"]["content"].strip()
        except Exception:
            return None

    if settings.gemini_api_key:
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key}"
            )
            prompt = f"{sys_msg}\n\nOperator says: {user_text}\nReply in character:"
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    url,
                    json={"contents": [{"parts": [{"text": prompt}]}]},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    return data["candidates"][0]["content"]["parts"][0]["text"].strip()
        except Exception:
            return None

    return None


async def process_turn(
    state: dict[str, Any], user_text: str, db_path: str | None = None
) -> dict[str, Any]:
    """Process one conversational turn with the active NPC (or switch channels)."""
    clean_text = user_text.strip()
    if not clean_text:
        return {"reply": "Static on the line. Say again, Ground Control.", "switched_to": None}

    # Check if user wants to switch channels via voice
    target = detect_persona_switch(clean_text)
    switched_to: str | None = None
    if target and target != state["active_persona"]:
        switch_persona(state, target, db_path)
        switched_to = target

    # Simulate realistic station pressure decay per turn unless stabilized
    if not all(state["locks"].values()) and not state.get("ending_id"):
        state["oxygen_pct"] = _clamp(state["oxygen_pct"] - 3)
        state["reactor_stability"] = _clamp(state["reactor_stability"] - 2)

    # Progress chapter naturally
    if len(state["history"]) >= 4 and state["chapter"] == "ACT_1_SWITCHBOARD":
        state["chapter"] = "ACT_2_CRISIS"
    elif len(state["contradictions"]) >= 1 and state["chapter"] == "ACT_2_CRISIS":
        state["chapter"] = "ACT_3_CONFRONTATION"

    new_contradictions, new_evidence = _check_contradictions_and_evidence(
        state, clean_text
    )

    # Generate NPC reply (LLM if configured, otherwise stateful fallback)
    llm_reply = await _call_llm(state, clean_text)
    reply = llm_reply or _fallback_npc_reply(
        state, clean_text, new_contradictions, new_evidence
    )

    state["history"].append({"role": "user", "content": clean_text})
    state["history"].append({"role": "assistant", "content": reply})

    _update_crisis_level(state)
    _evaluate_ending(state)
    save_session(state, db_path)

    pid = state["active_persona"]
    log_event(
        state["session_id"],
        "CONVERSATION",
        pid.upper(),
        f"Player: '{clean_text[:60]}' -> {PERSONAS[pid].name}: '{reply[:70]}'",
        db_path,
    )
    for c_msg in new_contradictions:
        log_event(state["session_id"], "CONTRADICTION", "DETECTOR", c_msg, db_path)
    for ev_id in new_evidence:
        log_event(
            state["session_id"],
            "EVIDENCE",
            "LOCKER",
            f"Unlocked {ev_id}: {EVIDENCE_FILES[ev_id]['title']}",
            db_path,
        )

    return {
        "reply": reply,
        "switched_to": switched_to,
        "persona": PERSONAS[pid],
        "new_contradictions": new_contradictions,
        "new_evidence": new_evidence,
        "ending": ENDINGS[state["ending_id"]] if state.get("ending_id") else None,
    }


def jump_to_crisis_scene(
    state: dict[str, Any], db_path: str | None = None
) -> dict[str, Any]:
    """1-click Judge Quick-Crisis Scene jump for instant live demo."""
    state["active_persona"] = "mira"
    state["chapter"] = "ACT_3_CONFRONTATION"
    state["oxygen_pct"] = 36
    state["reactor_stability"] = 28
    state["crisis_level"] = "CRITICAL"
    state["trust"]["mira"] = 82
    state["panic"]["mira"] = 91
    state["panic"]["vance"] = 74
    state["claims"]["vance_reactor_claim"] = True
    state["claims"]["mira_spike_claim"] = True
    _unlock_evidence(state, "LOG_02_COOLANT_SABOTAGE")
    _unlock_evidence(state, "LOG_06_CHRONOS_PROTOCOL")
    if "CONTRA_VANCE_REACTOR_0214" not in state["contradictions"]:
        state["contradictions"].append("CONTRA_VANCE_REACTOR_0214")
    _add_decision_node(state, "NODE_QUICK_CRISIS", "Judge Quick-Crisis Jump", "mira")
    save_session(state, db_path)
    log_event(
        state["session_id"],
        "SCENE_JUMP",
        "DIRECTOR",
        "Jumped to CRITICAL Crisis Scene: Mira trapped in Bay 3, O2 36%, Reactor 28%. Enter 4829# or confront Vance!",
        db_path,
    )
    return {
        "message": (
            "CRITICAL CRISIS ACTIVE: Engineer Mira is trapped in Reactor Bay 3 (O2: 36%, Core: 28%). "
            "Vance's 02:00 shutdown lie is exposed. Transmit DTMF 4829# to flood coolant or switch channels!"
        ),
        "state": state,
    }


def build_scorecard(state: dict[str, Any]) -> dict[str, Any]:
    """Generate a shareable end-of-mission scorecard."""
    locks_solved = sum(1 for v in state["locks"].values() if v)
    evidence_count = len(state["evidence"])
    contradictions_count = len(state["contradictions"])
    ending_id = state.get("ending_id")
    ending = ENDINGS.get(ending_id) if ending_id else None

    score = (
        locks_solved * 250
        + evidence_count * 100
        + contradictions_count * 200
        + state["oxygen_pct"] * 3
        + state["reactor_stability"] * 3
    )
    return {
        "session_id": state["session_id"],
        "chapter": state["chapter"],
        "crisis_level": state["crisis_level"],
        "score": score,
        "locks_solved": f"{locks_solved}/3",
        "evidence_unlocked": f"{evidence_count}/{len(EVIDENCE_FILES)}",
        "contradictions_exposed": contradictions_count,
        "oxygen_pct": state["oxygen_pct"],
        "reactor_stability": state["reactor_stability"],
        "ending": ending
        or {
            "id": "IN_PROGRESS",
            "title": "Mission In Progress",
            "grade": "ACTIVE",
            "summary": "Station Chronos-9 is still on the line. Resolve the locks or confront the crew.",
        },
        "share_text": (
            f"CHRONOS-9 Switchboard Mission Report | Score: {score} | "
            f"Locks: {locks_solved}/3 | Evidence: {evidence_count}/{len(EVIDENCE_FILES)} | "
            f"Status: {ending['title'] if ending else state['crisis_level']}"
        ),
    }
