from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app.api.dependencies import get_ai_provider, get_internal_tool_client
from app.main import create_app
from app.prompts.system_prompts import TRACEMIND_OPERATIONS_SYSTEM_PROMPT
from app.providers.base import OrchestratedQueryRequest
from app.providers.gemini import GeminiProvider
from app.schemas.requests import InternalOperationsQueryRequest
from app.tools.executor import InternalToolClient, ToolDispatchOutcome
from app.tools.registry import get_allowed_tool_specs
from tests.conftest import make_settings


class StreamingFakeModelsAPI:
    def __init__(self, chunk_batches):
        self._chunk_batches = list(chunk_batches)
        self.calls = 0

    async def generate_content_stream(self, **kwargs):
        self.calls += 1
        batch = self._chunk_batches.pop(0)
        if isinstance(batch, Exception):
            raise batch

        async def _gen():
            for item in batch:
                if isinstance(item, Exception):
                    raise item
                yield item

        return _gen()


def fake_stream_client(models_api):
    return SimpleNamespace(aio=SimpleNamespace(models=models_api))


def test_context_budget_validation_rejects_oversized_history():
    with pytest.raises(ValidationError, match="character budget"):
        InternalOperationsQueryRequest(
            requestId="req-budget-1",
            question="Compare last month",
            allowedTools=["get_visit_analytics"],
            roleSummary="ORGANIZATION_ADMIN",
            hasOrganizationScope=True,
            executionContextToken="signed-token-min-16-chars",
            conversationSummary="s" * 1500,
            history=[
                {"role": "user", "content": "x" * 2500},
                {"role": "model", "content": "y" * 2500},
                {"role": "user", "content": "z" * 500},
            ],
        )


async def test_stream_orchestration_emits_tool_events_and_real_deltas():
    round1_chunks = [
        SimpleNamespace(
            function_calls=[
                SimpleNamespace(
                    id="fc-1",
                    name="get_visit_analytics",
                    args={"preset": "last_7_days", "detailLevel": "summary"},
                )
            ],
            text=None,
            usage_metadata=SimpleNamespace(
                prompt_token_count=90, candidates_token_count=15, total_token_count=105
            ),
        )
    ]
    round2_chunks = [
        SimpleNamespace(
            function_calls=None,
            text="[CLARIFICATION_NEEDED] Completed visits ",
            usage_metadata=None,
        ),
        SimpleNamespace(
            function_calls=None,
            text="were 12 across your scope (2026-12-12 to 2026-12-18 UTC).",
            usage_metadata=SimpleNamespace(
                prompt_token_count=160, candidates_token_count=20, total_token_count=180
            ),
        ),
    ]

    api = StreamingFakeModelsAPI([round1_chunks, round2_chunks])
    provider = GeminiProvider(
        make_settings(),
        client_factory=lambda _k, _t: fake_stream_client(api),
    )

    async def runner(tool_name: str, args: dict):
        return ToolDispatchOutcome(
            ok=True,
            tool=tool_name,
            applied_filters=args,
            data={
                "period": {
                    "startDate": "2026-12-12",
                    "endDate": "2026-12-18",
                    "timezone": "UTC",
                },
                "metrics": {"totalVisits": 12},
            },
            structured_blocks=[{"type": "kpi_summary", "title": "Visit Metrics", "items": []}],
            latency_ms=14,
        )

    events = []
    async for evt in provider.orchestrate_query_stream(
        OrchestratedQueryRequest(
            request_id="req-stream-1",
            question="Compare visits",
            system_prompt=TRACEMIND_OPERATIONS_SYSTEM_PROMPT,
            tool_specs=get_allowed_tool_specs(["get_visit_analytics"]),
            default_filters={"preset": "last_7_days"},
            history=[{"role": "user", "content": "Show visits"}],
            conversation_summary="Prior topic: visits",
            tool_runner=runner,
        )
    ):
        events.append(evt)

    names = [e["event"] for e in events]
    assert names[0] == "message.started"
    assert "tool.started" in names
    assert "tool.completed" in names
    assert "response.delta" in names
    assert names[-1] == "response.completed"

    completed = events[-1]["data"]
    assert completed["status"] == "clarification_needed"
    assert (
        completed["answer"]
        == "Completed visits were 12 across your scope (2026-12-12 to 2026-12-18 UTC)."
    )
    assert "[CLARIFICATION_NEEDED]" not in completed["answer"]
    assert completed["usage"]["totalTokens"] == 285
    assert len(completed["structuredBlocks"]) == 1


async def test_stream_orchestration_cancellation_and_timeout():
    round_chunks = [
        SimpleNamespace(function_calls=None, text="Partial chunk before ", usage_metadata=None),
        SimpleNamespace(function_calls=None, text="cancellation happens.", usage_metadata=None),
    ]
    api = StreamingFakeModelsAPI([round_chunks])
    provider = GeminiProvider(
        make_settings(),
        client_factory=lambda _k, _t: fake_stream_client(api),
    )

    chunk_seen = 0

    async def cancel_after_one():
        return chunk_seen >= 1

    async def noop_runner(_name, _args):
        raise AssertionError("No tool expected")

    events = []
    async for evt in provider.orchestrate_query_stream(
        OrchestratedQueryRequest(
            request_id="req-cancel-1",
            question="Stream test",
            system_prompt=TRACEMIND_OPERATIONS_SYSTEM_PROMPT,
            tool_specs=[],
            default_filters={},
            tool_runner=noop_runner,
        ),
        is_cancelled=cancel_after_one,
    ):
        if evt["event"] == "response.delta":
            chunk_seen += 1
        events.append(evt)

    assert events[-1]["event"] == "response.cancelled"

    timeout_api = StreamingFakeModelsAPI([TimeoutError("stream timeout")])
    timeout_provider = GeminiProvider(
        make_settings(),
        client_factory=lambda _k, _t: fake_stream_client(timeout_api),
    )
    timeout_events = []
    async for evt in timeout_provider.orchestrate_query_stream(
        OrchestratedQueryRequest(
            request_id="req-to-1",
            question="Timeout test",
            system_prompt=TRACEMIND_OPERATIONS_SYSTEM_PROMPT,
            tool_specs=[],
            default_filters={},
            tool_runner=noop_runner,
        )
    ):
        timeout_events.append(evt)

    assert timeout_events[-1]["event"] == "response.failed"
    assert timeout_events[-1]["data"]["errorCode"] == "AI_PROVIDER_TIMEOUT"


async def test_internal_stream_route_requires_auth_and_streams_sse():
    internal_token = "internal-shared-secret-token-987654"
    app = create_app(make_settings(ai_internal_service_token=SecretStr(internal_token)))

    class MockStreamProvider(GeminiProvider):
        async def orchestrate_query_stream(self, request, is_cancelled=None):
            yield {"event": "message.started", "data": {"requestId": request.request_id}}
            yield {"event": "response.delta", "data": {"delta": "Hello!"}}
            yield {
                "event": "response.completed",
                "data": {"status": "ok", "answer": "Hello!", "dataSources": []},
            }

    app.dependency_overrides[get_ai_provider] = lambda: MockStreamProvider(make_settings())
    app.dependency_overrides[get_internal_tool_client] = lambda: InternalToolClient(make_settings())

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        unauth = await client.post("/internal/v1/intelligence/conversations/stream", json={})
        assert unauth.status_code == 401

        res = await client.post(
            "/internal/v1/intelligence/conversations/stream",
            headers={"X-Internal-Service-Token": internal_token},
            json={
                "requestId": "req-sse-1",
                "question": "Hi",
                "allowedTools": ["get_visit_analytics"],
                "defaultFilters": {"preset": "today"},
                "roleSummary": "ORGANIZATION_ADMIN",
                "hasOrganizationScope": True,
                "executionContextToken": "signed-context-token-placeholder",
            },
        )
        assert res.status_code == 200
        assert "event: message.started" in res.text
        assert "event: response.delta" in res.text
        assert "event: response.completed" in res.text
