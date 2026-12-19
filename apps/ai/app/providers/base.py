from abc import ABC, abstractmethod
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from app.schemas.responses import TokenUsage
from app.tools.executor import ToolDispatchOutcome
from app.tools.registry import RegisteredToolSpec


@dataclass(frozen=True)
class ProviderGenerationRequest:
    prompt: str
    system_prompt: str | None = None
    max_output_tokens: int | None = None
    timeout_seconds: float | None = None
    response_schema: dict[str, Any] | None = None
    temperature: float | None = 0.0
    max_input_chars: int | None = None


@dataclass(frozen=True)
class ProviderGenerationResult:
    provider: str
    model: str
    text: str | None
    structured_data: dict[str, Any] | None
    usage: TokenUsage | None
    latency_ms: int
    retries: int = 0


ToolRunnerCallback = Callable[[str, dict[str, Any]], Awaitable[ToolDispatchOutcome]]
CancellationCheckCallback = Callable[[], Awaitable[bool]]


@dataclass(frozen=True)
class OrchestratedQueryRequest:
    request_id: str
    question: str
    system_prompt: str
    tool_specs: list[RegisteredToolSpec]
    default_filters: dict[str, Any]
    tool_runner: ToolRunnerCallback
    conversation_summary: str | None = None
    history: list[dict[str, str | None]] = field(default_factory=list)
    max_tool_calls: int = 6
    max_rounds: int = 4
    max_output_tokens: int | None = None
    timeout_seconds: float | None = None


@dataclass
class OrchestratedQueryResult:
    status: Literal["ok", "clarification_needed", "refused"]
    answer: str
    provider: str
    model: str
    data_sources: list[dict[str, Any]] = field(default_factory=list)
    applied_filters: dict[str, Any] = field(default_factory=dict)
    relevant_date_range: dict[str, str] | None = None
    structured_blocks: list[dict[str, Any]] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    usage: TokenUsage | None = None
    latency_ms: int = 0


class AIProvider(ABC):
    """Provider-independent contract for text, structured, and tool-orchestrated generation."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Human-readable identifier of the provider."""

    @abstractmethod
    def validate_configuration(self) -> None:
        """Raise AINotConfiguredError if required provider credentials/settings are missing."""

    @abstractmethod
    async def generate_text(self, request: ProviderGenerationRequest) -> ProviderGenerationResult:
        """Execute a bounded text generation request."""

    @abstractmethod
    async def generate_structured(
        self, request: ProviderGenerationRequest
    ) -> ProviderGenerationResult:
        """Execute a bounded structured JSON generation request."""

    @abstractmethod
    async def orchestrate_query(
        self, request: OrchestratedQueryRequest
    ) -> OrchestratedQueryResult:
        """Execute a bounded function-calling orchestration loop."""

    @abstractmethod
    async def orchestrate_query_stream(
        self,
        request: OrchestratedQueryRequest,
        is_cancelled: CancellationCheckCallback | None = None,
    ) -> AsyncIterator[dict[str, Any]]:
        """Stream tool execution progress and answer deltas."""
        yield {}
