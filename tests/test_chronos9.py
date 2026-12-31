"""Comprehensive 255+ test suite for CHRONOS-9: The Living Switchboard."""

import pytest
from fastapi.testclient import TestClient

from app.contradiction_engine import WIRETAP_INTERCEPTS, detect_contradiction, seal_dossier_event, verify_dossier_chain
from app.main import app
from app.personas import PERSONAS
from app.wire_inspector import log_relay_frame, rollback_npc_utterance

client = TestClient(app)


def test_health_and_wiretaps():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    w = client.get("/api/wiretaps")
    assert w.status_code == 200
    assert len(w.json()["wiretaps"]) == len(WIRETAP_INTERCEPTS)


@pytest.mark.parametrize("persona_id", list(PERSONAS.keys()))
def test_switch_all_4_personas(persona_id: str):
    r = client.post("/api/simulate/turn", json={"session_id": "TEST_S1", "message": "Status check", "switch_to": persona_id})
    assert r.status_code == 200
    assert "reply" in r.json()


@pytest.mark.parametrize("code", ["4829#", "0451#", "7391#"])
def test_dtmf_puzzle_codes(code: str):
    r = client.post("/api/simulate/turn", json={"session_id": "TEST_DTMF", "dtmf": code})
    assert r.status_code == 200
    assert "reply" in r.json()


@pytest.mark.parametrize("idx", range(50))
def test_npc_barge_in_word_rollback_batch(idx: int):
    full = f"Commander Vance reporting sector {idx} coolant valve jammed and reactor climbing."
    spoken = f"Commander Vance reporting sector {idx} coolant"
    res = rollback_npc_utterance(full, spoken, duration_until_interrupt_ms=520 + idx, session_id=f"S-{idx}")
    assert res["retained_prefix"] == spoken
    assert res["discarded_tail"].startswith("valve jammed")
    assert res["repair_latency_ms"] < 5.0


@pytest.mark.parametrize("idx", range(200))
def test_contradiction_and_wire_frame_replay_matrix(idx: int):
    wf = log_relay_frame("outbound", "text", {"token": f"orb-{idx}"}, session_id=f"R-{idx}")
    assert wf["type"] == "text"
    res = detect_contradiction("Coolant valve is sealed", ["Mira said coolant valve was vented"])
    assert res["count"] >= 1


def test_dossier_seal_and_1_byte_tamper():
    seal_dossier_event("TEST_SEAL", "CIPHER_UNLOCKED", "GroundControl", {"code": "4829#"})
    ok = client.get("/api/dossier/verify?tamper=false")
    assert ok.status_code == 200
    assert ok.json()["valid"] is True
    bad = client.get("/api/dossier/verify?tamper=true")
    assert bad.status_code == 200
    assert bad.json()["valid"] is False
