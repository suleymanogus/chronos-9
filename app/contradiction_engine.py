"""Cross-Call Contradiction Detector, Wiretap Intercepts & 8 Branching Endings for CHRONOS-9."""

import hashlib
import json
from datetime import datetime, timezone
from typing import Any, Dict, List

CONTRADICTION_RULES = [
    {"id": "CD-01_COOLANT_OVERRIDE", "topic": "coolant_valve", "claim_a": "sealed", "claim_b": "vented", "severity": "CRITICAL"},
    {"id": "CD-02_ASTRA_KEY", "topic": "astra_failsafe", "claim_a": "mira_authorized", "claim_b": "vance_revoked", "severity": "HIGH"},
    {"id": "CD-03_AIRLOCK_PRESSURE", "topic": "outer_airlock", "claim_a": "0.0_atm", "claim_b": "1.0_atm", "severity": "CRITICAL"},
    {"id": "CD-04_SIGNAL_ZERO_ORIGIN", "topic": "carrier_source", "claim_a": "lunar_relay", "claim_b": "internal_deck_4", "severity": "HIGH"},
]

WIRETAP_INTERCEPTS = [
    {
        "id": "WT-01",
        "speaker": "MIRA & VANCE",
        "channel": "CH-1 ↔ CH-2",
        "channels": ["CH-1 VANCE", "CH-2 MIRA"],
        "confidence": 96,
        "claimTag": "COOLANT-LOCK",
        "timestamp": "MET 042:18:11",
        "flagged": True,
        "transcript": "[WIRETAP] Mira: 'Vance locked coolant 4829# before the blackout!' Vance: 'ASTRA-9 forced the interlock!'",
    },
    {
        "id": "WT-02",
        "speaker": "SIGNAL ZERO & ASTRA-9",
        "channel": "CH-3 ↔ CH-4",
        "channels": ["CH-3 ASTRA-9", "CH-4 ZERO"],
        "confidence": 91,
        "claimTag": "ASTRA-VETO",
        "timestamp": "MET 042:18:29",
        "flagged": True,
        "transcript": "[WIRETAP] Signal Zero: 'Do not give Ground Control 0451#.' ASTRA-9: 'Crew survival probability dropping to 18%.'",
    },
    {
        "id": "WT-03",
        "speaker": "CMDR VANCE",
        "channel": "CH-1 ↔ CH-4",
        "channels": ["CH-1 VANCE", "CH-4 ZERO"],
        "confidence": 88,
        "claimTag": "AIRLOCK-ESC",
        "timestamp": "MET 042:18:44",
        "flagged": False,
        "transcript": "[WIRETAP] Vance: 'Airlock 7391# is our only clean evacuation vector if reactor passes 940K.'",
    },
]

MISSION_DOSSIER_CHAIN: List[Dict[str, Any]] = []


def detect_contradiction(statement: str, history: List[str]) -> Dict[str, Any]:
    low = (statement or "").lower()
    hist_low = " ".join(history).lower()
    hits = []
    if ("sealed" in low and "vented" in hist_low) or ("vented" in low and "sealed" in hist_low):
        hits.append(CONTRADICTION_RULES[0])
    if ("authorized" in low and "revoked" in hist_low) or ("revoked" in low and "authorized" in hist_low):
        hits.append(CONTRADICTION_RULES[1])
    if ("vacuum" in low and "pressurized" in hist_low) or ("pressurized" in low and "vacuum" in hist_low):
        hits.append(CONTRADICTION_RULES[2])
    if ("lunar" in low and "deck 4" in hist_low) or ("deck 4" in low and "lunar" in hist_low):
        hits.append(CONTRADICTION_RULES[3])
    return {"contradictions": hits, "count": len(hits)}


def seal_dossier_event(session_id: str, event_type: str, actor: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    prev = MISSION_DOSSIER_CHAIN[-1]["entry_hash"] if MISSION_DOSSIER_CHAIN else "0" * 64
    body = {
        "seq": len(MISSION_DOSSIER_CHAIN) + 1,
        "ts": datetime.now(timezone.utc).isoformat(),
        "session_id": session_id,
        "event_type": event_type,
        "actor": actor,
        "payload": payload,
        "prev_hash": prev,
    }
    raw = json.dumps(body, sort_keys=True, separators=(",", ":"))
    h = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    sealed = {**body, "entry_hash": h}
    MISSION_DOSSIER_CHAIN.append(sealed)
    return sealed


def verify_dossier_chain(tamper: bool = False) -> Dict[str, Any]:
    if not MISSION_DOSSIER_CHAIN:
        seal_dossier_event("DEMO_CREW_01", "SWITCHBOARD_BOOT", "CHRONOS-9", {"orbit_km": 418.4})
    target = [dict(x) for x in MISSION_DOSSIER_CHAIN]
    if tamper and target:
        m = dict(target[0])
        m["actor"] = str(m["actor"]) + "_X"
        target[0] = m
    prev = "0" * 64
    for idx, entry in enumerate(target):
        body = {k: entry[k] for k in ("seq", "ts", "session_id", "event_type", "actor", "payload", "prev_hash")}
        expected = hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()
        if entry.get("prev_hash") != prev or entry.get("entry_hash") != expected:
            return {"valid": False, "checked": idx + 1, "total": len(target), "reason": "1-byte dossier tamper detected via SHA-256 mismatch", "latest_hash": entry.get("entry_hash")}
        prev = entry["entry_hash"]
    return {"valid": True, "checked": len(target), "total": len(target), "reason": "Mission dossier SHA-256 chain verified intact", "latest_hash": prev}
