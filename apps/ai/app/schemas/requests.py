from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SmokeTestRequest(BaseModel):
    """Strict empty/optional body for controlled infrastructure smoke test."""

    model_config = ConfigDict(extra="forbid")


AnalyticsPresetType = Literal[
    "today",
    "yesterday",
    "last_7_days",
    "last_30_days",
    "this_month",
    "last_month",
    "custom",
]


class FilterContextInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    preset: AnalyticsPresetType | None = None
    start_date: str | None = Field(default=None, alias="startDate")
    end_date: str | None = Field(default=None, alias="endDate")
    organization_id: str | None = Field(default=None, alias="organizationId")
    team_id: str | None = Field(default=None, alias="teamId")
    employee_id: str | None = Field(default=None, alias="employeeId")
    customer_id: str | None = Field(default=None, alias="customerId")


class ConversationTurnItem(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    role: Literal["user", "model"]
    content: str = Field(min_length=1, max_length=2500)
    metadata_hint: str | None = Field(default=None, alias="metadataHint", max_length=400)


class InternalOperationsQueryRequest(BaseModel):
    """Validated query payload forwarded by NestJS to FastAPI for tool orchestration."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    request_id: str = Field(alias="requestId", min_length=1, max_length=128)
    question: str = Field(min_length=1, max_length=1000)
    allowed_tools: list[str] = Field(alias="allowedTools", min_length=1, max_length=12)
    default_filters: FilterContextInput = Field(
        default_factory=FilterContextInput, alias="defaultFilters"
    )
    role_summary: str = Field(alias="roleSummary", max_length=64)
    has_organization_scope: bool = Field(alias="hasOrganizationScope")
    execution_context_token: str = Field(
        alias="executionContextToken", min_length=16, max_length=4096
    )
    conversation_summary: str | None = Field(
        default=None, alias="conversationSummary", max_length=1500
    )
    history: list[ConversationTurnItem] = Field(default_factory=list, max_length=12)

    @model_validator(mode="after")
    def validate_history_budget(self) -> "InternalOperationsQueryRequest":
        total_chars = len(self.conversation_summary or "") + sum(
            len(item.content) + len(item.metadata_hint or "") for item in self.history
        )
        if total_chars > 6500:
            raise ValueError("Conversation context exceeds maximum allowed character budget.")
        return self


class BriefingPeriodInput(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    start_date: str = Field(alias="startDate", min_length=10, max_length=16)
    end_date: str = Field(alias="endDate", min_length=10, max_length=16)
    prev_start_date: str | None = Field(default=None, alias="prevStartDate", max_length=16)
    prev_end_date: str | None = Field(default=None, alias="prevEndDate", max_length=16)
    timezone: str = Field(default="UTC", max_length=80)
    is_partial_period: bool = Field(default=False, alias="isPartialPeriod")


class InternalBriefingGenerateRequest(BaseModel):
    """Sanitized analytics snapshot payload sent by NestJS to generate structured briefing prose."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    request_id: str = Field(alias="requestId", min_length=1, max_length=128)
    briefing_type: Literal["DAILY", "WEEKLY", "MONTHLY", "CUSTOM"] = Field(alias="briefingType")
    scope_type: Literal["PLATFORM", "ORGANIZATION", "TEAM"] = Field(alias="scopeType")
    scope_label: str = Field(alias="scopeLabel", min_length=1, max_length=160)
    period: BriefingPeriodInput
    metric_snapshot: dict[str, Any] = Field(alias="metricSnapshot")
    max_output_tokens: int = Field(default=1600, alias="maxOutputTokens", ge=256, le=4096)


class InternalAnomalyExplainRequest(BaseModel):
    """Sanitized evidence payload forwarded by NestJS to explain a detected operational anomaly."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    request_id: str = Field(alias="requestId", min_length=1, max_length=128)
    rule_code: str = Field(alias="ruleCode", min_length=2, max_length=80)
    category: str = Field(min_length=2, max_length=40)
    severity: Literal["LOW", "MEDIUM", "HIGH"]
    detection_method: str = Field(alias="detectionMethod", max_length=64)
    title: str = Field(min_length=2, max_length=200)
    summary: str = Field(min_length=2, max_length=1000)
    scope_label: str = Field(alias="scopeLabel", min_length=1, max_length=160)
    observation_start: str = Field(alias="observationStart", max_length=40)
    observation_end: str = Field(alias="observationEnd", max_length=40)
    observed_metric: dict[str, Any] = Field(alias="observedMetric")
    baseline_metric: dict[str, Any] | None = Field(default=None, alias="baselineMetric")
    evidence: dict[str, Any]
    limitations: list[str] = Field(default_factory=list, max_length=10)
    max_output_tokens: int = Field(default=800, alias="maxOutputTokens", ge=128, le=2048)


class InternalRecommendationEnhanceRequest(BaseModel):
    """Sanitized evidence payload forwarded by NestJS to enhance a deterministic recommendation."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    request_id: str = Field(alias="requestId", min_length=1, max_length=128)
    rule_code: str = Field(alias="ruleCode", min_length=2, max_length=80)
    rule_version: int = Field(alias="ruleVersion", ge=1)
    category: str = Field(min_length=2, max_length=40)
    priority: Literal["LOW", "MEDIUM", "HIGH"]
    title: str = Field(min_length=2, max_length=200)
    summary: str = Field(min_length=2, max_length=1500)
    scope_label: str = Field(alias="scopeLabel", min_length=1, max_length=160)
    reporting_period_start: str = Field(alias="reportingPeriodStart", max_length=40)
    reporting_period_end: str = Field(alias="reportingPeriodEnd", max_length=40)
    metric_references: list[dict[str, Any]] = Field(alias="metricReferences", max_length=10)
    suggested_actions: list[str] = Field(
        alias="suggestedActions", default_factory=list, max_length=8
    )
    limitations: list[str] = Field(default_factory=list, max_length=10)
    max_output_tokens: int = Field(default=800, alias="maxOutputTokens", ge=128, le=2048)


class InternalReportGenerateRequest(BaseModel):
    """Sanitized deterministic report snapshot payload for narrative report generation."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    request_id: str = Field(alias="requestId", min_length=1, max_length=128)
    report_type: str = Field(alias="reportType", min_length=2, max_length=64)
    scope_type: Literal["PLATFORM", "ORGANIZATION", "TEAM"] = Field(alias="scopeType")
    scope_label: str = Field(alias="scopeLabel", min_length=1, max_length=160)
    period: BriefingPeriodInput
    report_snapshot: dict[str, Any] = Field(alias="reportSnapshot")
    max_output_tokens: int = Field(default=1800, alias="maxOutputTokens", ge=256, le=4096)
