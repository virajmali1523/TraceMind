import re
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

ANALYTICS_PRESETS = [
    "today",
    "yesterday",
    "last_7_days",
    "last_30_days",
    "this_month",
    "last_month",
    "custom",
]

BASE_ANALYTICS_JSON_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "preset": {"type": "string", "enum": ANALYTICS_PRESETS},
        "startDate": {"type": "string", "description": "YYYY-MM-DD (for custom preset)"},
        "endDate": {"type": "string", "description": "YYYY-MM-DD (for custom preset)"},
        "organizationId": {"type": "string", "description": "Org UUID (Super Admin only)"},
        "teamId": {"type": "string", "description": "Authorized team UUID"},
        "employeeId": {"type": "string", "description": "Authorized employee UUID"},
        "customerId": {"type": "string", "description": "Authorized customer UUID"},
        "detailLevel": {
            "type": "string",
            "enum": ["summary", "detailed"],
            "description": (
                "Use summary by default; detailed only for per-employee or daily trends."
            ),
        },
    },
    "additionalProperties": False,
}

AVAILABLE_FILTERS_JSON_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        **BASE_ANALYTICS_JSON_SCHEMA["properties"],
        "search": {"type": "string", "description": "Partial name or code to resolve UUIDs"},
        "limit": {"type": "integer", "description": "Max items per list (1-25)"},
    },
    "additionalProperties": False,
}


class ToolAnalyticsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    preset: Literal[
        "today",
        "yesterday",
        "last_7_days",
        "last_30_days",
        "this_month",
        "last_month",
        "custom",
    ] | None = None
    start_date: str | None = Field(default=None, alias="startDate")
    end_date: str | None = Field(default=None, alias="endDate")
    organization_id: str | None = Field(default=None, alias="organizationId")
    team_id: str | None = Field(default=None, alias="teamId")
    employee_id: str | None = Field(default=None, alias="employeeId")
    customer_id: str | None = Field(default=None, alias="customerId")
    detail_level: Literal["summary", "detailed"] | None = Field(
        default=None, alias="detailLevel"
    )

    @field_validator("start_date", "end_date")
    @classmethod
    def validate_date_format(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()[:10]
        if not DATE_RE.match(trimmed):
            raise ValueError("Date must use YYYY-MM-DD format")
        return trimmed

    @field_validator("organization_id", "team_id", "employee_id", "customer_id")
    @classmethod
    def validate_uuid_format(cls, value: str | None) -> str | None:
        if value is None:
            return None
        UUID(value.strip())
        return value.strip()

    @model_validator(mode="after")
    def validate_custom_dates(self) -> "ToolAnalyticsArgs":
        if self.preset == "custom" and (not self.start_date or not self.end_date):
            raise ValueError("startDate and endDate are required when preset is custom")
        if self.start_date and self.end_date and self.start_date > self.end_date:
            raise ValueError("startDate cannot be after endDate")
        return self


class ToolAvailableFiltersArgs(ToolAnalyticsArgs):
    search: str | None = Field(default=None, max_length=80)
    limit: int | None = Field(default=None, ge=1, le=25)


@dataclass(frozen=True)
class RegisteredToolSpec:
    name: str
    description: str
    parameters_schema: dict[str, Any]
    args_model: type[ToolAnalyticsArgs]


APPROVED_TOOL_REGISTRY: dict[str, RegisteredToolSpec] = {
    "get_operational_overview": RegisteredToolSpec(
        name="get_operational_overview",
        description="Executive KPIs, verification breakdown, and period comparisons.",
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_attendance_analytics": RegisteredToolSpec(
        name="get_attendance_analytics",
        description="Attendance rates, punctuality, duration, incomplete/missing days, breakdowns.",
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_visit_analytics": RegisteredToolSpec(
        name="get_visit_analytics",
        description="Visit counts, completion, verification statuses, geofence compliance.",
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_assignment_analytics": RegisteredToolSpec(
        name="get_assignment_analytics",
        description="Assignment statuses, completion rate, overdue count, priorities.",
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_workforce_performance": RegisteredToolSpec(
        name="get_workforce_performance",
        description=(
            "Employee and team leader operational attendance, visit, and assignment metrics."
        ),
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_customer_analytics": RegisteredToolSpec(
        name="get_customer_analytics",
        description="Authorized customer engagement, visit frequency, assignment completion.",
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_platform_analytics": RegisteredToolSpec(
        name="get_platform_analytics",
        description="Platform-wide organization counts, growth, comparisons (Super Admin only).",
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_available_filters": RegisteredToolSpec(
        name="get_available_filters",
        description="Search bounded authorized organizations, teams, employees, and customers.",
        parameters_schema=AVAILABLE_FILTERS_JSON_SCHEMA,
        args_model=ToolAvailableFiltersArgs,
    ),
    "get_operational_anomalies": RegisteredToolSpec(
        name="get_operational_anomalies",
        description=(
            "Read-only detected operational anomalies, severity counts, review statuses, "
            "and sanitized evidence summaries within authorized scope."
        ),
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_operational_recommendations": RegisteredToolSpec(
        name="get_operational_recommendations",
        description=(
            "Read-only advisory management recommendations, deterministic priorities, "
            "and bound evidence metric references within authorized scope."
        ),
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
    "get_intelligence_report_summary": RegisteredToolSpec(
        name="get_intelligence_report_summary",
        description=(
            "Read-only summaries of recently generated operational intelligence reports, "
            "key findings, reporting periods, and KPI comparisons (never raw export files)."
        ),
        parameters_schema=BASE_ANALYTICS_JSON_SCHEMA,
        args_model=ToolAnalyticsArgs,
    ),
}


def get_allowed_tool_specs(allowed_tool_names: list[str]) -> list[RegisteredToolSpec]:
    specs: list[RegisteredToolSpec] = []
    for name in allowed_tool_names:
        spec = APPROVED_TOOL_REGISTRY.get(name)
        if spec is not None:
            specs.append(spec)
    return specs


def validate_tool_arguments(
    tool_name: str,
    raw_arguments: dict[str, Any] | None,
    allowed_tool_names: set[str],
) -> tuple[bool, dict[str, Any], str | None]:
    if tool_name not in APPROVED_TOOL_REGISTRY:
        return False, {}, f"Unknown tool '{tool_name}' is not in the TraceMind allowlist."
    if tool_name not in allowed_tool_names:
        return False, {}, f"Tool '{tool_name}' is not authorized for the current user role."

    spec = APPROVED_TOOL_REGISTRY[tool_name]
    try:
        validated = spec.args_model.model_validate(raw_arguments or {})
    except ValidationError as exc:
        first_err = exc.errors()[0]["msg"] if exc.errors() else "Invalid arguments"
        return False, {}, f"Invalid arguments for '{tool_name}': {first_err}"

    return True, validated.model_dump(by_alias=True, exclude_none=True), None
