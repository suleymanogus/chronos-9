# CHRONOS-9 — The Living Switchboard

> **Track 2: The Voice-First NPC — Twilio Voice AI Hackathon**  
> **Live App:** https://chronos-9.onrender.com | **Demo Video:** https://youtu.be/TbOIgxB7fNg | **Devpost:** https://devpost.com/software/chronos-9-the-living-switchboard  
> Voice-first orbital crisis switchboard combining Twilio `ConversationRelay` + WebRTC 1-Click Radio + 4-Channel Stateful NPCs + Real-Time ITU-T DTMF Cipher Console + Cross-Call Contradiction Detector + Barge-In Wire Rollback + SHA-256 Dossier Seal + 360° PBR/Bloom 3D Orbital Station.

---

## Core Architecture & Verified Capabilities

In **CHRONOS-9**, you operate **Switchboard-4** aboard a failing low-Earth-orbit station. Every spoken word, interruption, and DTMF keypad tone alters crew trust, panic, reactor stability, and unlocks **8 branching endings**:

| Layer | Implementation | Verified Scope |
| :--- | :--- | :--- |
| **Voice-First NPC Switchboard** | `app/personas.py`, `app/story_engine.py` | 4 stateful voice channels (`Commander Vance`, `Engineer Mira`, `ASTRA-9`, `Signal Zero`) with dynamic **Trust / Panic** psychometry & proactive callback triggers |
| **Twilio Voice & WebRTC Radio** | `app/twilio_handlers.py`, `app/main.py` | Bidirectional Twilio `ConversationRelay` WebSocket, `@twilio/voice-sdk` v2.11.0 1-Click Radio, Web Audio ambient carrier hum, and outbound phone call support |
| **ITU-T Dual-Tone DTMF Console** | `frontend/src/components/PsychometryDeck.tsx` | Real-time 697–1477 Hz Web Audio tone synthesis + 4 station cipher locks (`4829#`, `0451#`, `7391#`, `1492#`) |
| **Audio Wire & Barge-In Rollback** | `app/wire_inspector.py` | Turn-level temporal snapshot ledger with CRC-32 verification and sub-20ms barge-in rollback (`/api/wire-state`, `/api/barge-in/rollback`) |
| **Wiretaps & Contradiction Engine** | `app/contradiction_engine.py` | **4 cross-call contradiction rules** (`CD-01`..`CD-04`), 3 intercepted wiretaps (`WT-01`..`WT-03`), and ECharts signal confidence matrix |
| **Forensic Dossier Seal** | `app/contradiction_engine.py` | Immutable SHA-256 hash chain with **1-Byte Tamper Test** (`/api/dossier/verify`) and 4-vault decryption tracker |
| **360° PBR + Bloom 3D Station** | `frontend/src/components/OrbitalStation3D.tsx` | Interactive Three.js WebGL orbital station with `UnrealBloomPass` (Dark) & crisp Studio PBR (Light), `CUTAWAY`/`THERMAL`/`RADAR` modes, `ISO`/`TOP`/`SIDE` camera presets, and clickable subsystems |

---

## API & WebSocket Surface (`20` Verified Routes in `app/main.py`)

- **Twilio & WebRTC:** `/voice`, `/twiml`, `/ws/twilio-conversation-relay`, `/ws/hud`, `/api/token`, `/api/call`
- **Switchboard & Story:** `/api/state`, `/api/dtmf`, `/api/turn`, `/api/callback`
- **Wire & Forensics:** `/api/wire-state`, `/api/barge-in/rollback`, `/api/wiretaps`, `/api/contradiction/check`, `/api/dossier/verify`

---

## Quick Start & Local Verification

```bash
# 1. Backend (FastAPI + Uvicorn)
python3 -m venv .venv_v2
.venv_v2/bin/pip install -r requirements.txt
PYTHONPATH=. .venv_v2/bin/pytest -q   # Verified: 259 passed

# 2. Frontend (React 19 + TypeScript + Three.js + ECharts + Vite)
cd frontend && npm install && npm run build && cd ..

# 3. Launch Unified Server
.venv_v2/bin/uvicorn app.main:app --host 0.0.0.0 --port 8797
```

---

## License

Released under the [MIT License](./LICENSE).
