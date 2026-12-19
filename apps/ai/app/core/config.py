import re
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MODEL_NAME_PATTERN = re.compile(r"^gemini-[a-z0-9][a-z0-9.-]*$")
DEPRECATED_MODEL_PREFIXES = ("gemini-1.0", "gemini-pro", "text-bison", "chat-bison")


class Settings(BaseSettings):
    """Environment-driven settings for the internal TraceMind AI service."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    ai_env: Literal["development", "test", "production"] = "development"
    ai_service_name: str = "tracemind-ai"
    ai_service_version: str = "0.1.0"
    ai_host: str = "0.0.0.0"
    ai_port: int = Field(default=8000, ge=1, le=65535)

    ai_enabled: bool = False
    ai_internal_service_token: SecretStr = SecretStr("")
    ai_request_timeout_ms: int = Field(default=30000, ge=1000, le=120000)
    ai_allow_smoke_test_in_prod: bool = False

    api_internal_tool_url: str = "http://127.0.0.1:4000/api/v1/intelligence/internal/tools/execute"
    ai_tool_timeout_ms: int = Field(default=8000, ge=1000, le=30000)
    ai_max_tool_calls: int = Field(default=6, ge=1, le=15)
    ai_max_orchestration_rounds: int = Field(default=4, ge=1, le=10)
    ai_max_concurrent_requests: int = Field(default=8, ge=1, le=100)

    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-3.5-flash-lite"
    ai_max_output_tokens: int = Field(default=2048, ge=1, le=8192)
    ai_max_input_chars: int = Field(default=4000, ge=100, le=50000)
    ai_max_briefing_snapshot_chars: int = Field(default=28000, ge=2000, le=65536)
    ai_max_retries: int = Field(default=2, ge=0, le=5)
    ai_circuit_breaker_threshold: int = Field(default=5, ge=2, le=50)
    ai_circuit_breaker_cooldown_ms: int = Field(default=60000, ge=5000, le=600000)
    ai_log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    @field_validator("gemini_model")
    @classmethod
    def validate_gemini_model(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            return "gemini-3.5-flash-lite"
        if normalized.startswith(DEPRECATED_MODEL_PREFIXES):
            raise ValueError(
                f"Configured GEMINI_MODEL '{normalized}' uses a deprecated model family."
            )
        if not MODEL_NAME_PATTERN.match(normalized):
            raise ValueError(
                f"Invalid GEMINI_MODEL '{normalized}'. Expected a valid Gemini model identifier."
            )
        return normalized

    @model_validator(mode="after")
    def validate_enabled_requirements(self) -> "Settings":
        if self.ai_enabled:
            token = self.ai_internal_service_token.get_secret_value().strip()
            if len(token) < 16:
                raise ValueError(
                    "AI_INTERNAL_SERVICE_TOKEN must be at least 16 characters when AI_ENABLED=true."
                )
        return self

    @property
    def has_gemini_api_key(self) -> bool:
        return bool(self.gemini_api_key.get_secret_value().strip())

    @property
    def is_provider_ready(self) -> bool:
        return self.ai_enabled and self.has_gemini_api_key

    @property
    def request_timeout_seconds(self) -> float:
        return self.ai_request_timeout_ms / 1000.0

    @property
    def tool_timeout_seconds(self) -> float:
        return self.ai_tool_timeout_ms / 1000.0

    @property
    def smoke_test_enabled(self) -> bool:
        if not self.ai_enabled:
            return False
        if self.ai_env == "production" and not self.ai_allow_smoke_test_in_prod:
            return False
        return True

    def registered_secrets(self) -> list[str]:
        secrets: list[str] = []
        for secret in (self.gemini_api_key, self.ai_internal_service_token):
            val = secret.get_secret_value().strip()
            if val:
                secrets.append(val)
        return secrets


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
