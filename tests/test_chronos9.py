"""Smoke & integration tests for CHRONOS-9: The Living Switchboard."""

from __future__ import annotations

import os
import tempfile

import pytest
from fastapi.testclient import TestClient

# Isolate test database before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_PATH"] = _tmp_db.name

from app.main import app  # noqa: E402


@pytest.fixture()
def client() -> TestClient:
    with TestClient(app) as c:
        yield c


def test_health_and_static_hud(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert data["service"] == "CHRONOS-9: The Living Switchboard"

    hud = client.get("/static/index.html")
    assert hud.status_code == 200
    assert "CHRONOS-9" in hud.text
    assert "radarCanvas" in hud.text


def test_twiml_inbound_and_callback(client: TestClient) -> None:
    r = client.post("/twiml/inbound", data={"From": "+15550001111"})
    assert r.status_code == 200
    assert "application/xml" in r.headers["content-type"]
    assert "<ConversationRelay" in r.text
    assert 'dtmfDetection="true"' in r.text
    assert 'interruptible="true"' in r.text
    assert "/ws/relay" in r.text

    cb = client.post("/twiml/callback?session_id=%2B15550001111")
    assert cb.status_code == 200
    assert "URGENT CHRONOS-9 CALLBACK" in cb.text


def test_ws_relay_lifecycle_and_dtmf_puzzle(client: TestClient) -> None:
    sid = "TEST_WS_RELAY_01"
    client.post(f"/api/reset/{sid}")

    with client.websocket_connect(f"/ws/relay?session_id={sid}") as ws:
        ws.send_json({"type": "setup", "callSid": "CA123", "from": "+15559990000"})

        ws.send_json({"type": "prompt", "voicePrompt": "Patch me to Mira in Bay 3"})
        msg1 = ws.receive_json()
        assert msg1["type"] == "text"
        assert msg1["last"] is True
        assert "4829" in msg1["token"] or "Bay 3" in msg1["token"]

        ws.send_json({"type": "interrupt", "utteranceUntilInterrupt": "Wait—"})
        msg2 = ws.receive_json()
        assert msg2["type"] == "text"
        assert len(msg2["token"]) > 5

        # Solve reactor coolant lock via DTMF 4829#
        for d in ["4", "8", "2", "9", "#"]:
            ws.send_json({"type": "dtmf", "digit": d})
            dtmf_resp = ws.receive_json()
            assert dtmf_resp["type"] == "text"
        assert "4829 accepted" in dtmf_resp["token"]


def test_judge_quick_crisis_and_ending(client: TestClient) -> None:
    sid = "TEST_CRISIS_01"
    client.post(f"/api/reset/{sid}")

    scene = client.post("/api/simulate/scene", json={"session_id": sid})
    assert scene.status_code == 200
    sdata = scene.json()
    assert sdata["state"]["crisis_level"] == "CRITICAL"
    assert sdata["state"]["active_persona"] == "mira"

    # Unlock all 3 DTMF locks to reach Heroic Stabilization ending
    for code in ("4829#", "0451#", "7391#"):
        res = client.post("/api/simulate/turn", json={"session_id": sid, "dtmf": code})
        assert res.status_code == 200

    sc = client.get(f"/api/scorecard/{sid}")
    assert sc.status_code == 200
    sc_data = sc.json()
    assert sc_data["locks_solved"] == "3/3"
    assert sc_data["ending"]["id"] == "ENDING_HEROIC_STABILIZATION"


def test_token_sms_and_proactive_callback(client: TestClient) -> None:
    tok = client.post("/api/token", json={"identity": "judge-01"})
    assert tok.status_code == 200
    assert "demo_mode" in tok.json()

    sms = client.post("/api/sms-clue", json={"session_id": "TEST_SMS_01"})
    assert sms.status_code == 200
    assert sms.json()["status"] in ("simulated", "sent")

    cb = client.post(
        "/api/proactive-callback",
        json={"session_id": "TEST_SMS_01", "delay_seconds": 0},
    )
    assert cb.status_code == 200
    assert cb.json()["status"] in ("simulated", "dispatched")
