from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.core.exceptions import AIErrorCode


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        use_enum_values=True,
    )


class TokenUsage(CamelModel):
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None


class AIGenerationResponse(CamelModel):
    request_id: str
    status: Literal["ok", "error"]
    provider: str
    model: str
    content: str | None = None
    structured_data: dict[str, Any] | None = None
    usage: TokenUsage | None = None
    latency_ms: int
    error_code: AIErrorCode | None = None
    error_message: str | None = None
    retries: int = 0


class AIStatusResponse(CamelModel):
    service: str
    version: str
    ai_enabled: bool
    status: Literal["ready", "disabled", "not_configured"]
    provider: str
    provider_configured: bool
    model: str
    capabilities: list[str]
    smoke_test_enabled: bool


class HealthLiveResponse(CamelModel):
    status: Literal["ok"]
    service: str
    version: str
    timestamp: str


class HealthReadyResponse(CamelModel):
    status: Literal["ready", "disabled", "not_configured"]
    ready: bool
    ai_enabled: bool
    provider: str
    provider_configured: bool
    model: str
    error_code: AIErrorCode | None = None


class AIDataSourceMeta(CamelModel):
    tool: str
    applied_filters: dict[str, Any]
    latency_ms: int
    truncated: bool = False


class AIRelevantDateRange(CamelModel):
    start_date: str
    end_date: str
    timezone: str


class AIQueryOrchestrationResponse(CamelModel):
    request_id: str
    status: Literal["ok", "clarification_needed", "refused", "error"]
    answer: str
    data_sources: list[AIDataSourceMeta]
    applied_filters: dict[str, Any]
    relevant_date_range: AIRelevantDateRange | None = None
    structured_blocks: list[dict[str, Any]] = []
    limitations: list[str]
    usage: TokenUsage | None = None
    latency_ms: int
    provider: str
    model: str
    error_code: AIErrorCode | None = None


class BriefingComparisonNote(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    metric_key: str | None = Field(default=None, alias="metricKey")
    label: str
    summary: str


class BriefingNarrativePayload(CamelModel):
    executive_summary: str
    positive_observations: list[str]
    attention_required: list[str]
    suggested_follow_ups: list[str]
    period_comparison_notes: list[BriefingComparisonNote] = []


class InternalBriefingGenerateResponse(CamelModel):
    request_id: str
    status: Literal["ok", "error"]
    narrative: BriefingNarrativePayload | None = None
    usage: TokenUsage | None = None
    latency_ms: int
    provider: str
    model: str
    error_code: AIErrorCode | None = None


class AnomalyExplanationPayload(CamelModel):
    summary: str
    why_review_needed: str
    evidence_references: list[str] = []
    data_limitations: list[str] = []
    suggested_review_steps: list[str] = []


class InternalAnomalyExplainResponse(CamelModel):
    request_id: str
    status: Literal["ok", "error"]
    explanation: AnomalyExplanationPayload | None = None
    usage: TokenUsage | None = None
    latency_ms: int
    provider: str
    model: str
    error_code: AIErrorCode | None = None


class RecommendationEnhancementPayload(CamelModel):
    explanation: str
    why_relevant: str = Field(alias="whyRelevant")
    evidence_references: list[str] = Field(default_factory=list, alias="evidenceReferences")
    suggested_review_steps: list[str] = Field(default_factory=list, alias="suggestedReviewSteps")
    limitations: list[str] = []


class InternalRecommendationEnhanceResponse(CamelModel):
    request_id: str
    status: Literal["ok", "error"]
    enhancement: RecommendationEnhancementPayload | None = None
    usage: TokenUsage | None = None
    latency_ms: int
    provider: str
    model: str
    error_code: AIErrorCode | None = None


class ReportNarrativePayload(CamelModel):
    executive_summary: str = Field(alias="executiveSummary")
    key_findings: list[str] = Field(default_factory=list, alias="keyFindings")
    period_comparison_summary: str = Field(default="", alias="periodComparisonSummary")
    positive_observations: list[str] = Field(default_factory=list, alias="positiveObservations")
    attention_required: list[str] = Field(default_factory=list, alias="attentionRequired")
    recommendation_highlights: list[str] = Field(
        default_factory=list, alias="recommendationHighlights"
    )
    data_limitations: list[str] = Field(default_factory=list, alias="dataLimitations")
    management_review_suggestions: list[str] = Field(
        default_factory=list, alias="managementReviewSuggestions"
    )


class InternalReportGenerateResponse(CamelModel):
    request_id: str
    status: Literal["ok", "error"]
    narrative: ReportNarrativePayload | None = None
    usage: TokenUsage | None = None
    latency_ms: int
    provider: str
    model: str
    error_code: AIErrorCode | None = None
