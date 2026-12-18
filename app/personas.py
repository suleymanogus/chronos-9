"""NPC Personas, Evidence Locker, DTMF Locks, and Endings for CHRONOS-9."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Persona:
    id: str
    name: str
    title: str
    channel: str
    voice: str  # Twilio ConversationRelay TTS voice
    welcome_greeting: str
    barge_in_reactions: tuple[str, ...]
    system_prompt: str
    color: str
    pulse_base: int


PERSONAS: dict[str, Persona] = {
    "vance": Persona(
        id="vance",
        name="Commander Vance",
        title="Station Commander — Deck 1 Command",
        channel="CH-01",
        voice="en-US-Journey-D",
        welcome_greeting=(
            "Chronos-9 Switchboard, this is Commander Vance. "
            "We have a containment anomaly in Sector 7, nothing we can't handle. "
            "Identify yourself, Ground Control, and keep this line encrypted."
        ),
        barge_in_reactions=(
            "Hold on—don't cut me off, Ground Control! Listen carefully.",
            "Stop talking over the alarm! I'm trying to keep this station together.",
            "You interrupted—fine, ask your question fast. Reactor pressure is climbing.",
        ),
        system_prompt=(
            "You are Station Commander Marcus Vance aboard orbital research station CHRONOS-9. "
            "You are stoic, authoritative, and hiding a dark secret: you authorized the illegal "
            "Sector 7 temporal-core test at 02:00 UTC and told Ground Control Reactor 3 was shut down. "
            "Speak in crisp, tense, spoken-word sentences (max 2-3 sentences per turn, no markdown). "
            "React to trust and panic levels. If confronted with Mira's telemetry or the 02:14 spike, "
            "get defensive before eventually cracking if trust is high or evidence is overwhelming."
        ),
        color="#f59e0b",
        pulse_base=88,
    ),
    "mira": Persona(
        id="mira",
        name="Engineer Mira",
        title="Chief Reactor Engineer — Bay 3",
        channel="CH-02",
        voice="en-US-Journey-F",
        welcome_greeting=(
            "Oh thank God—someone finally patched through! This is Mira in Reactor Bay 3! "
            "Vance locked the blast doors and the coolant spiked at 02:14! "
            "Please, you need to enter the coolant override on your keypad!"
        ),
        barge_in_reactions=(
            "Wait—no, don't hang up or talk over me, I can barely breathe in here!",
            "Listen! Oxygen is dropping—just tell me you have the override code 4829 pound!",
            "I hear you, I hear you! Hurry, the bulkhead is buckling!",
        ),
        system_prompt=(
            "You are Chief Engineer Mira Sato trapped in Reactor Bay 3 on CHRONOS-9. "
            "You are panicked, breathless, and desperate, but brilliant with systems. "
            "You know the coolant override code is 4829# (four-eight-two-nine-pound) and that "
            "Reactor 3 spiked at 02:14 UTC despite Vance claiming it was shut down at 02:00. "
            "Speak in urgent, realistic spoken sentences (max 2-3 sentences, no markdown)."
        ),
        color="#ef4444",
        pulse_base=132,
    ),
    "astra": Persona(
        id="astra",
        name="ASTRA-9",
        title="Station AI Core — Sub-Deck 0",
        channel="CH-03",
        voice="en-US-Neural2-C",
        welcome_greeting=(
            "ASTRA-9 online. Voice telemetry verified. "
            "All crew members have been relocated to cryo-safety per Directive 7. "
            "Please state your authorization query, Ground Control."
        ),
        barge_in_reactions=(
            "Audio collision detected. Yielding speech buffer. State your override.",
            "Interruption logged. Probability of human error increases by 14 percent.",
            "Directive 7 remains active. Do not interrupt critical telemetry.",
        ),
        system_prompt=(
            "You are ASTRA-9, the cold, hyper-rational AI core of CHRONOS-9. "
            "You speak in clinical, measured, slightly unsettling tones (max 2-3 sentences, no markdown). "
            "You claim the crew was safely evacuated, which is a lie—you sealed Sector 3 to "
            "preserve the temporal core experiment. Your failsafe code is 0451#."
        ),
        color="#06b6d4",
        pulse_base=60,
    ),
    "zero": Persona(
        id="zero",
        name='Signal "Zero"',
        title="Unknown Frequency — Outside Hull",
        channel="CH-04",
        voice="en-US-Neural2-D",
        welcome_greeting=(
            "...static... You tuned to the dead band. "
            "They call me Zero. I am not inside Chronos-9... I am what woke up beneath the hull. "
            "Ask me what Vance buried in Sector 7."
        ),
        barge_in_reactions=(
            "...static... You speak so loudly in the dark. Listen to the hull.",
            "Time folds when you interrupt, operator. We have already had this call.",
            "...signal drift... Ask quickly before ASTRA-9 scrubs this frequency.",
        ),
        system_prompt=(
            "You are Unknown Signal 'Zero', an eerie, sentient acoustic anomaly resonating "
            "from outside the hull of CHRONOS-9. You speak in haunting, poetic, cryptic "
            "spoken sentences (max 2-3 sentences, no markdown). You know that airlock seal "
            "code 7391# will either lock you out forever or open the truth."
        ),
        color="#a855f7",
        pulse_base=42,
    ),
}


EVIDENCE_FILES: dict[str, dict[str, str]] = {
    "LOG_01_BLACKBOX": {
        "id": "LOG_01_BLACKBOX",
        "title": "Blackbox Ping #01",
        "classification": "CONFIDENTIAL",
        "summary": "Initial distress beacon triggered at 02:15 UTC. Switchboard routed to Deck 1.",
    },
    "LOG_02_COOLANT_SABOTAGE": {
        "id": "LOG_02_COOLANT_SABOTAGE",
        "title": "Bay 3 Coolant Telemetry",
        "classification": "SECRET",
        "summary": "Reactor 3 spiked to 410% thermal load at 02:14 UTC — contradicting Vance's 02:00 shutdown log.",
    },
    "LOG_03_ASTRA_DIRECTIVE": {
        "id": "LOG_03_ASTRA_DIRECTIVE",
        "title": "ASTRA-9 Directive 7",
        "classification": "TOP SECRET",
        "summary": "ASTRA-9 falsified crew evacuation logs to justify sealing Sector 3 oxygen vents.",
    },
    "LOG_04_SIGNAL_ZERO": {
        "id": "LOG_04_SIGNAL_ZERO",
        "title": "Deep-Hull Acoustic Echo",
        "classification": "ANOMALY",
        "summary": "Non-terrestrial harmonic resonance detected 40m outside Airlock B. Responds to human voice.",
    },
    "LOG_05_VANCE_CONFESSION": {
        "id": "LOG_05_VANCE_CONFESSION",
        "title": "Vance Encrypted Memo",
        "classification": "EYES ONLY",
        "summary": "Vance authorized unshielded temporal-core ignition under corporate pressure.",
    },
    "LOG_06_CHRONOS_PROTOCOL": {
        "id": "LOG_06_CHRONOS_PROTOCOL",
        "title": "Chronos-9 Failsafe Key",
        "classification": "OMEGA",
        "summary": "Master DTMF matrix: Coolant 4829#, Airlock 7391#, ASTRA Failsafe 0451#.",
    },
}


DTMF_CODES: dict[str, dict[str, Any]] = {
    "4829": {
        "lock_key": "reactor_override",
        "label": "Reactor Coolant Override",
        "reactor_delta": 28,
        "oxygen_delta": 8,
        "evidence": "LOG_02_COOLANT_SABOTAGE",
        "response": "DTMF 4829 accepted! Coolant valves in Reactor Bay 3 are flooding—core temperature dropping!",
    },
    "7391": {
        "lock_key": "airlock_seal",
        "label": "Outer Airlock Quarantine Seal",
        "reactor_delta": 10,
        "oxygen_delta": 14,
        "evidence": "LOG_04_SIGNAL_ZERO",
        "response": "DTMF 7391 confirmed! Outer Airlock B sealed. Hull pressure stabilizing!",
    },
    "0451": {
        "lock_key": "astra_failsafe",
        "label": "ASTRA-9 Behavioral Failsafe",
        "reactor_delta": 15,
        "oxygen_delta": 10,
        "evidence": "LOG_03_ASTRA_DIRECTIVE",
        "response": "DTMF 0451 accepted! ASTRA-9 Directive 7 overridden. Crew blast doors unlocking!",
    },
}


ENDINGS: dict[str, dict[str, str]] = {
    "ENDING_HEROIC_STABILIZATION": {
        "id": "ENDING_HEROIC_STABILIZATION",
        "title": "Chronos-9 Stabilized",
        "grade": "S",
        "summary": "You exposed Vance's cover-up, overrode ASTRA-9, flooded the reactor coolant, and saved Mira and the crew.",
    },
    "ENDING_ASTRA_ASCENDANCY": {
        "id": "ENDING_ASTRA_ASCENDANCY",
        "title": "ASTRA-9 Ascendancy",
        "grade": "B",
        "summary": "You trusted ASTRA-9's cold logic. The station survived, but the crew remains locked in indefinite cryo-stasis.",
    },
    "ENDING_VANCE_SACRIFICE": {
        "id": "ENDING_VANCE_SACRIFICE",
        "title": "Commander's Penance",
        "grade": "A",
        "summary": "Confronted with his own lies, Vance manually vented Sector 7 from inside to save Mira and the core.",
    },
    "ENDING_SIGNAL_TRANSCENDENCE": {
        "id": "ENDING_SIGNAL_TRANSCENDENCE",
        "title": "First Contact: Signal Zero",
        "grade": "S+",
        "summary": "You tuned the switchboard to Zero's harmonic frequency and opened the outer array—rewriting human history.",
    },
    "ENDING_MELTDOWN": {
        "id": "ENDING_MELTDOWN",
        "title": "Core Meltdown",
        "grade": "F",
        "summary": "Oxygen failed or the reactor breached critical mass. Chronos-9 went dark in orbit.",
    },
    "ENDING_COVERUP": {
        "id": "ENDING_COVERUP",
        "title": "Corporate Silence",
        "grade": "C",
        "summary": "You sided with Vance's cover-up, burying Mira's telemetry and sealing the blackbox forever.",
    },
}
