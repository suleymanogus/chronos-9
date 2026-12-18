"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    port: int = int(os.getenv("PORT", "8000"))
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "").rstrip("/")
    database_path: str = os.getenv("DATABASE_PATH", "./chronos9.db")

    # Twilio credentials
    twilio_account_sid: str = os.getenv("TWILIO_ACCOUNT_SID", "")
    twilio_auth_token: str = os.getenv("TWILIO_AUTH_TOKEN", "")
    twilio_phone_number: str = os.getenv("TWILIO_PHONE_NUMBER", "")
    twilio_api_key: str = os.getenv("TWILIO_API_KEY", "")
    twilio_api_secret: str = os.getenv("TWILIO_API_SECRET", "")
    twilio_twiml_app_sid: str = os.getenv("TWILIO_TWIML_APP_SID", "")

    # LLM providers
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    openai_base_url: str = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    openai_model: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")

    # Proactive danger callback
    proactive_callback_delay_seconds: int = int(
        os.getenv("PROACTIVE_CALLBACK_DELAY_SECONDS", "15")
    )

    @property
    def twilio_configured(self) -> bool:
        return bool(
            self.twilio_account_sid
            and self.twilio_auth_token
            and self.twilio_phone_number
            and not self.twilio_account_sid.startswith("ACxxxx")
        )

    @property
    def webrtc_configured(self) -> bool:
        return bool(
            self.twilio_account_sid
            and self.twilio_api_key
            and self.twilio_api_secret
            and self.twilio_twiml_app_sid
            and not self.twilio_account_sid.startswith("ACxxxx")
        )

    @property
    def llm_provider(self) -> str:
        if self.openai_api_key:
            return "openai"
        if self.gemini_api_key:
            return "gemini"
        return "story-engine-fallback"


settings = Settings()
