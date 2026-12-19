import json
from types import SimpleNamespace

import httpx
from pydantic import SecretStr

from app.api.dependencies import get_ai_provider, get_internal_tool_client
from app.main import create_app
from app.prompts.system_prompts import TRACEMIND_OPERATIONS_SYSTEM_PROMPT
from app.providers.base import OrchestratedQueryRequest
from app.providers.gemini import GeminiProvider
from app.tools.executor import InternalToolClient, ToolDispatchOutcome
from app.tools.registry import get_allowed_tool_specs
from tests.conftest import make_settings
from tests.test_conversation_streaming import StreamingFakeModelsAPI, fake_stream_client


async def test_stream_matches_function_response_count_when_budget_exhausted_mid_round():
    # Gemini returns 2 function calls in round 1 when max_tool_calls=1
    fc1 = SimpleNamespace(id="fc-1", name="get_visit_analytics", args={"preset": "last_7_days"})
    fc2 = SimpleNamespace(
        id="fc-2", name="get_attendance_analytics", args={"preset": "last_7_days"}
    )

    recorded_contents = []

    class InspectingStreamAPI(StreamingFakeModelsAPI):
        async def generate_content_stream(self, **kwargs):
            recorded_contents.append(kwargs.get("contents"))
            return await super().generate_content_stream(**kwargs)

    round1_chunks = [SimpleNamespace(function_calls=[fc1, fc2], text=None, usage_metadata=None)]
    round2_chunks = [
        SimpleNamespace(
            function_calls=None,
            text="Final summary based on visit tool.",
            usage_metadata=None,
        )
    ]

    api = InspectingStreamAPI([round1_chunks, round2_chunks])
    provider = GeminiProvider(
        make_settings(ai_max_tool_calls=1, ai_max_orchestration_rounds=2),
        client_factory=lambda _k, _t: fake_stream_client(api),
    )

    calls = []

    async def runner(tool_name: str, args: dict):
        calls.append(tool_name)
        return ToolDispatchOutcome(
            ok=True,
            tool=tool_name,
            applied_filters=args,
            data={
                "period": {
                    "startDate": "2026-12-10",
                    "endDate": "2026-12-17",
                    "timezone": "UTC",
                }
            },
            latency_ms=5,
        )

    events = []
    async for evt in provider.orchestrate_query_stream(
        OrchestratedQueryRequest(
            request_id="req-budget-match",
            question="Summarize visits and attendance",
            system_prompt=TRACEMIND_OPERATIONS_SYSTEM_PROMPT,
            tool_specs=get_allowed_tool_specs(["get_visit_analytics", "get_attendance_analytics"]),
            default_filters={},
            tool_runner=runner,
            max_tool_calls=1,
            max_rounds=2,
        )
    ):
        events.append(evt)

    assert len(calls) == 1
    assert events[-1]["event"] == "response.completed"
    # Second round user content must contain 2 FunctionResponse parts matching 2 FunctionCall parts
    second_round_contents = recorded_contents[1]
    assert len(second_round_contents[-1].parts) == 2


async def test_stream_emits_failed_terminal_event_if_rounds_exhausted_without_completion():
    fc1 = SimpleNamespace(id="fc-1", name="get_visit_analytics", args={"preset": "last_7_days"})
    round_fc_chunks = [SimpleNamespace(function_calls=[fc1], text=None, usage_metadata=None)]
    round_empty_chunks = [SimpleNamespace(function_calls=None, text="   ", usage_metadata=None)]

    api = StreamingFakeModelsAPI([round_fc_chunks, round_empty_chunks])
    provider = GeminiProvider(
        make_settings(ai_max_orchestration_rounds=1),
        client_factory=lambda _k, _t: fake_stream_client(api),
    )

    async def runner(tool_name: str, args: dict):
        return ToolDispatchOutcome(
            ok=True,
            tool=tool_name,
            applied_filters=args,
            data={
                "period": {
                    "startDate": "2026-12-10",
                    "endDate": "2026-12-17",
                    "timezone": "UTC",
                }
            },
            latency_ms=4,
        )

    events = []
    async for evt in provider.orchestrate_query_stream(
        OrchestratedQueryRequest(
            request_id="req-empty-synth",
            question="Check visits",
            system_prompt=TRACEMIND_OPERATIONS_SYSTEM_PROMPT,
            tool_specs=get_allowed_tool_specs(["get_visit_analytics"]),
            default_filters={},
            tool_runner=runner,
            max_rounds=1,
        )
    ):
        events.append(evt)

    assert events[-1]["event"] == "response.failed"
    assert events[-1]["data"]["errorCode"] == "AI_INVALID_RESPONSE"


async def test_internal_briefing_generate_route_auth_and_structured_output():
    internal_token = "internal-shared-secret-token-987654"
    settings = make_settings(
        ai_internal_service_token=SecretStr(internal_token),
        ai_max_input_chars=4000,
        ai_max_briefing_snapshot_chars=28000,
    )
    app = create_app(settings)

    sample_narrative = {
        "executiveSummary": "Completed 4 visits with 75% verification and 90% attendance.",
        "positiveObservations": ["Attendance reached 90% across recorded entries."],
        "attentionRequired": ["1 visit remains pending verification."],
        "suggestedFollowUps": ["Review pending visit verification in the Visits workspace."],
        "periodComparisonNotes": [
            {"metricKey": "attendanceRate", "label": "Attendance Rate", "summary": "90% recorded."}
        ],
    }

    class MockModelsAPI:
        async def generate_content(self, **_kwargs):
            return SimpleNamespace(
                text=json.dumps(sample_narrative),
                usage_metadata=SimpleNamespace(
                    prompt_token_count=410, candidates_token_count=95, total_token_count=505
                ),
            )

    provider = GeminiProvider(
        settings,
        client_factory=lambda _k, _t: SimpleNamespace(aio=SimpleNamespace(models=MockModelsAPI())),
    )
    app.dependency_overrides[get_ai_provider] = lambda: provider
    app.dependency_overrides[get_internal_tool_client] = lambda: InternalToolClient(settings)

    payload = {
        "requestId": "briefing-req-1",
        "briefingType": "DAILY",
        "scopeType": "ORGANIZATION",
        "scopeLabel": "Demo Realty",
        "period": {
            "startDate": "2026-12-17",
            "endDate": "2026-12-17",
            "prevStartDate": "2026-12-16",
            "prevEndDate": "2026-12-16",
            "timezone": "Asia/Kolkata",
            "isPartialPeriod": False,
        },
        "metricSnapshot": {
            "hasOperationalRecords": True,
            "kpis": {"attendanceRate": {"current": 90}},
            "padding": "a" * 5000,  # > ai_max_input_chars (4000) but <= briefing limit (28000)
        },
        "maxOutputTokens": 1200,
    }

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        unauth = await client.post("/internal/v1/intelligence/briefings/generate", json=payload)
        assert unauth.status_code == 401

        res = await client.post(
            "/internal/v1/intelligence/briefings/generate",
            headers={"X-Internal-Service-Token": internal_token},
            json=payload,
        )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert body["provider"] == "gemini"
        assert body["usage"]["totalTokens"] == 505
        assert body["narrative"]["executiveSummary"].startswith("Completed 4 visits")
