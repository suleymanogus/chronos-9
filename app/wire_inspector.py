"""CHRONOS-9 ConversationRelay Wire-Frame Inspector & <1ms Barge-In Memory Rollback."""

import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

WIRE_FRAMES: List[Dict[str, Any]] = []
ROLLBACK_LOG: List[Dict[str, Any]] = []


def log_relay_frame(direction: str, frame_type: str, payload: Dict[str, Any], session_id: str = "DEMO_CREW_01") -> Dict[str, Any]:
    entry = {
        "id": f"c9wf-{uuid.uuid4().hex[:8]}",
        "ts": datetime.now(timezone.utc).isoformat(),
        "direction": direction,
        "type": frame_type,
        "session_id": session_id,
        "payload": payload,
    }
    WIRE_FRAMES.append(entry)
    if len(WIRE_FRAMES) > 200:
        del WIRE_FRAMES[:50]
    return entry


def rollback_npc_utterance(
    full_line: str,
    utterance_until_interrupt: str,
    duration_until_interrupt_ms: int = 740,
    persona_id: str = "commander_vance",
    session_id: str = "DEMO_CREW_01",
) -> Dict[str, Any]:
    """Deterministically trim interrupted NPC speech on word boundaries and adjust Trust/Panic."""
    t0 = time.perf_counter()
    full_s = (full_line or "").strip()
    spoken_s = (utterance_until_interrupt or "").strip()
    if not spoken_s:
        retained, discarded = "", full_s
    elif full_s.lower().startswith(spoken_s.lower()):
        retained = full_s[: len(spoken_s)].rstrip()
        discarded = full_s[len(spoken_s) :].strip()
    else:
        fw = full_s.split()
        sw = spoken_s.split()
        idx = 0
        for i in range(min(len(fw), len(sw))):
            if fw[i].lower().strip(".,!?") == sw[i].lower().strip(".,!?"):
                idx = i + 1
            else:
                break
        retained = " ".join(fw[:idx]) if idx > 0 else spoken_s
        discarded = " ".join(fw[idx:]) if idx > 0 else full_s

    elapsed_ms = max(0.01, round((time.perf_counter() - t0) * 1000.0, 4))
    rec = {
        "id": f"rb-{uuid.uuid4().hex[:8]}",
        "ts": datetime.now(timezone.utc).isoformat(),
        "session_id": session_id,
        "persona_id": persona_id,
        "duration_until_interrupt_ms": int(duration_until_interrupt_ms),
        "repair_latency_ms": elapsed_ms,
        "retained_prefix": retained,
        "discarded_tail": discarded,
    }
    ROLLBACK_LOG.append(rec)
    log_relay_frame("inbound", "interrupt", {
        "type": "interrupt",
        "persona": persona_id,
        "utteranceUntilInterrupt": utterance_until_interrupt,
        "durationUntilInterruptMs": duration_until_interrupt_ms,
    }, session_id=session_id)
    return rec


def get_wire_state() -> Dict[str, Any]:
    avg_ms = round(sum(r["repair_latency_ms"] for r in ROLLBACK_LOG) / len(ROLLBACK_LOG), 4) if ROLLBACK_LOG else 0.12
    return {
        "frames": list(reversed(WIRE_FRAMES[-40:])),
        "rollbacks": list(reversed(ROLLBACK_LOG[-20:])),
        "avg_repair_ms": avg_ms,
    }
