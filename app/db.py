"""SQLite persistence layer for CHRONOS-9 world state and event logs."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import settings


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def default_world_state(session_id: str, caller_number: str = "SIMULATOR") -> dict[str, Any]:
    """Return a fresh initial world state for a caller/session."""
    now = _utc_now()
    return {
        "session_id": session_id,
        "caller_number": caller_number,
        "active_persona": "vance",
        "chapter": "ACT_1_SWITCHBOARD",
        "oxygen_pct": 84,
        "reactor_stability": 62,
        "crisis_level": "ELEVATED",
        "trust": {
            "vance": 45,
            "mira": 60,
            "astra": 50,
            "zero": 25,
        },
        "panic": {
            "vance": 35,
            "mira": 78,
            "astra": 10,
            "zero": 15,
        },
        "locks": {
            "reactor_override": False,
            "airlock_seal": False,
            "astra_failsafe": False,
        },
        "evidence": ["LOG_01_BLACKBOX"],
        "contradictions": [],
        "claims": {
            "vance_reactor_claim": False,
            "mira_spike_claim": False,
            "astra_evac_claim": False,
            "zero_hull_claim": False,
        },
        "decision_nodes": [
            {
                "id": "NODE_START",
                "label": "Switchboard Connected",
                "persona": "vance",
                "status": "active",
                "ts": now,
            }
        ],
        "history": [],
        "ending_id": None,
        "call_count": 1,
        "dtmf_buffer": "",
        "created_at": now,
        "updated_at": now,
    }


def _get_conn(db_path: str | None = None) -> sqlite3.Connection:
    path = db_path or settings.database_path
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


def init_db(db_path: str | None = None) -> None:
    """Initialize SQLite schema if not present."""
    with _get_conn(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT PRIMARY KEY,
                caller_number TEXT NOT NULL,
                active_persona TEXT NOT NULL,
                chapter TEXT NOT NULL,
                oxygen_pct INTEGER NOT NULL,
                reactor_stability INTEGER NOT NULL,
                crisis_level TEXT NOT NULL,
                trust_json TEXT NOT NULL,
                panic_json TEXT NOT NULL,
                locks_json TEXT NOT NULL,
                evidence_json TEXT NOT NULL,
                contradictions_json TEXT NOT NULL,
                claims_json TEXT NOT NULL,
                decision_nodes_json TEXT NOT NULL,
                history_json TEXT NOT NULL,
                ending_id TEXT,
                call_count INTEGER NOT NULL DEFAULT 1,
                dtmf_buffer TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                source TEXT NOT NULL,
                detail TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def _row_to_state(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "session_id": row["session_id"],
        "caller_number": row["caller_number"],
        "active_persona": row["active_persona"],
        "chapter": row["chapter"],
        "oxygen_pct": row["oxygen_pct"],
        "reactor_stability": row["reactor_stability"],
        "crisis_level": row["crisis_level"],
        "trust": json.loads(row["trust_json"]),
        "panic": json.loads(row["panic_json"]),
        "locks": json.loads(row["locks_json"]),
        "evidence": json.loads(row["evidence_json"]),
        "contradictions": json.loads(row["contradictions_json"]),
        "claims": json.loads(row["claims_json"]),
        "decision_nodes": json.loads(row["decision_nodes_json"]),
        "history": json.loads(row["history_json"]),
        "ending_id": row["ending_id"],
        "call_count": row["call_count"],
        "dtmf_buffer": row["dtmf_buffer"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_or_create_session(
    session_id: str, caller_number: str = "SIMULATOR", db_path: str | None = None
) -> dict[str, Any]:
    """Fetch existing session state or create a new one."""
    init_db(db_path)
    with _get_conn(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM sessions WHERE session_id = ?", (session_id,)
        ).fetchone()
        if row:
            return _row_to_state(row)
        state = default_world_state(session_id, caller_number)
        _insert_state(conn, state)
        conn.commit()
        return state


def _insert_state(conn: sqlite3.Connection, state: dict[str, Any]) -> None:
    conn.execute(
        """
        INSERT OR REPLACE INTO sessions (
            session_id, caller_number, active_persona, chapter,
            oxygen_pct, reactor_stability, crisis_level,
            trust_json, panic_json, locks_json, evidence_json,
            contradictions_json, claims_json, decision_nodes_json,
            history_json, ending_id, call_count, dtmf_buffer,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            state["session_id"],
            state["caller_number"],
            state["active_persona"],
            state["chapter"],
            state["oxygen_pct"],
            state["reactor_stability"],
            state["crisis_level"],
            json.dumps(state["trust"]),
            json.dumps(state["panic"]),
            json.dumps(state["locks"]),
            json.dumps(state["evidence"]),
            json.dumps(state["contradictions"]),
            json.dumps(state["claims"]),
            json.dumps(state["decision_nodes"]),
            json.dumps(state["history"][-40:]),
            state["ending_id"],
            state["call_count"],
            state["dtmf_buffer"],
            state["created_at"],
            state["updated_at"],
        ),
    )


def save_session(state: dict[str, Any], db_path: str | None = None) -> dict[str, Any]:
    """Persist updated session state."""
    state["updated_at"] = _utc_now()
    with _get_conn(db_path) as conn:
        _insert_state(conn, state)
        conn.commit()
    return state


def reset_session(
    session_id: str, caller_number: str = "SIMULATOR", db_path: str | None = None
) -> dict[str, Any]:
    """Reset session to fresh initial world state."""
    state = default_world_state(session_id, caller_number)
    with _get_conn(db_path) as conn:
        _insert_state(conn, state)
        conn.execute("DELETE FROM events WHERE session_id = ?", (session_id,))
        conn.commit()
    log_event(session_id, "SYSTEM", "DB", "World state reset to ACT_1_SWITCHBOARD.", db_path)
    return state


def log_event(
    session_id: str,
    event_type: str,
    source: str,
    detail: str,
    db_path: str | None = None,
) -> dict[str, Any]:
    """Append an event to the Twilio/HUD event log."""
    now = _utc_now()
    with _get_conn(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO events (session_id, event_type, source, detail, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (session_id, event_type, source, detail, now),
        )
        conn.commit()
        return {
            "id": cur.lastrowid,
            "session_id": session_id,
            "event_type": event_type,
            "source": source,
            "detail": detail,
            "created_at": now,
        }


def get_events(
    session_id: str, limit: int = 40, db_path: str | None = None
) -> list[dict[str, Any]]:
    """Fetch recent events for a session."""
    with _get_conn(db_path) as conn:
        rows = conn.execute(
            """
            SELECT id, session_id, event_type, source, detail, created_at
            FROM events
            WHERE session_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (session_id, limit),
        ).fetchall()
    return [dict(r) for r in reversed(rows)]


def list_sessions(db_path: str | None = None) -> list[dict[str, Any]]:
    """Return summary of all sessions in DB."""
    init_db(db_path)
    with _get_conn(db_path) as conn:
        rows = conn.execute(
            "SELECT session_id, caller_number, active_persona, chapter, crisis_level, ending_id, updated_at FROM sessions ORDER BY updated_at DESC LIMIT 20"
        ).fetchall()
    return [dict(r) for r in rows]
