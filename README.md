# CHRONOS-9: The Living Switchboard

> **Twilio Voice AI Hackathon — Track 2: The Voice-First NPC**  
> An interactive, stateful orbital-crisis audio drama powered by **Twilio ConversationRelay**, **DTMF Switchboard Puzzles**, **Proactive Outbound Danger Callbacks**, **Twilio SMS Clues**, **Browser WebRTC Radio**, and a **Retro-Futuristic Radar HUD**.

---

## Architecture

```mermaid
flowchart LR
    Caller["Phone / WebRTC Radio"] -->|"Voice + DTMF"| Twilio["Twilio Voice & ConversationRelay"]
    Twilio -->|"POST /twiml/inbound"| FastAPI["FastAPI Switchboard (app/main.py)"]
    Twilio <-->|"WS /ws/relay (setup, prompt, interrupt, dtmf)"| Relay["ConversationRelay Handler"]
    Relay --> Engine["Story & Memory Engine (app/story_engine.py)"]
    Engine <-->|"Persistent World State"| SQLite[("SQLite (chronos9.db)")]
    Engine -->|"Optional OpenAI / Gemini"| LLM["LLM Brain / Stateful Fallback"]
    FastAPI -->|"Outbound Ring / SMS Clue"| TwilioREST["Twilio REST API"]
    FastAPI <-->|"WS /ws/hud (Live Telemetry)"| HUD["Radar & Switchboard HUD (static/index.html)"]
```

---

## Core Features

1. **4 Distinct Voice-First NPCs** (`app/personas.py`):
   - **CH-01 Commander Vance** (`en-US-Journey-D`) — Hiding the Sector 7 temporal-core ignition.
   - **CH-02 Engineer Mira** (`en-US-Journey-F`) — Trapped in Reactor Bay 3, oxygen dropping.
   - **CH-03 ASTRA-9** (`en-US-Neural2-C`) — Station AI enforcing Directive 7.
   - **CH-04 Signal "Zero"** (`en-US-Neural2-D`) — Unknown acoustic anomaly outside the hull.
2. **Real-Time ConversationRelay (`WS /ws/relay`)**:
   - Handles `setup`, `prompt`, `interrupt` (in-character barge-in reactions), `dtmf`, and `error`.
   - Dynamic voice & channel switching via spoken intent or HUD switchboard.
3. **DTMF Keypad Puzzle Matrix (`1-9 * #`)**:
   - `4829#` — Reactor Coolant Override
   - `0451#` — ASTRA-9 Behavioral Failsafe
   - `7391#` — Outer Airlock Quarantine Seal
4. **Cross-Call Contradiction Detector & Evidence Locker**:
   - Tracks claims across NPCs in SQLite and triggers live contradiction alerts + classified lore unlocks (`LOG_01` – `LOG_06`).
5. **Proactive Outbound Danger Callback (`POST /api/proactive-callback` & `/twiml/callback`)**:
   - Rings the caller back after hangup when Chronos-9 is in crisis.
6. **Encrypted Twilio SMS Clues (`POST /api/sms-clue`)** & **1-Click WebRTC Radio (`POST /api/token`)**.
7. **Judge Quick-Crisis Scene (`POST /api/simulate/scene`)**:
   - Instantly jumps into `ACT_3_CONFRONTATION` (O2 36%, Reactor 28%) for rapid evaluation, with **6 branching endings** and a **shareable Mission Scorecard**.

---

## Quick Start (Local)

```bash
cd /home/suleyman/Masaüstü/Twilio_Chronos9
uv venv
source .venv/bin/activate
uv pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Open `http://localhost:8000` in your browser and click **⚡ Judge Quick-Crisis Scene**!

### Running Tests

```bash
pytest -v
```

### Connecting Live Twilio Phone Calls

1. Expose local port 8000 with `ngrok http 8000` (or deploy via `render.yaml` / `Dockerfile`).
2. Set `PUBLIC_BASE_URL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_PHONE_NUMBER` in `.env`.
3. In Twilio Console, set your Phone Number's **Voice Webhook (A Call Comes In)** to `POST https://<your-host>/twiml/inbound`.
