# Ask TraceMind Conversational AI Assistant (Phase 2B.3.3)

## 1. Conversation Architecture

Ask TraceMind adds persistent, role-scoped multi-turn conversations, SSE streaming, Redis-backed distributed security controls, and token-budgeted Gemini function calling on top of the Phase 2B.3.1/2B.3.2 infrastructure:

```text
Next.js (/intelligence UI)
  │  POST /api/v1/intelligence/conversations/:id/messages/stream (Bearer JWT + SSE)
  ▼
NestJS (AIConversationService + Redis + Prisma)
  │  1. Enforce JWT, 'web' platform, ownership, current org/role/team scope
  │  2. Acquire Redis user/org rate limits, user concurrency cap, & conversation lock
  │  3. Persist USER + PENDING/STREAMING ASSISTANT messages (idempotent)
  │  4. Build bounded multi-turn history (summaryText + last 8 completed turns)
  │  5. Mint HMAC-signed AIExecutionContext (90s TTL, jti, maxToolCalls)
  ▼  POST /internal/v1/intelligence/conversations/stream
Python FastAPI (IntelligenceService + GeminiProvider)
  │  6. Stream via google-genai generate_content_stream preserving thought_signature
  │  7. Execute allowlisted tools -> NestJS /intelligence/internal/tools/execute
  ▼  Stream SSE deltas back -> NestJS persists COMPLETED / CANCELLED / FAILED + metrics
```

## 2. Database Schema & Retention

- **`ai_conversations` (`AIConversation`)**: Stores `id` (UUID), `owner_user_id`, nullable `organization_id`, `title`, `role_at_creation`, `scope_metadata`, `active_filters`, rolling `summary_text`, `last_message_at`, timestamps, and soft-delete `deleted_at`. Indexed on `(owner_user_id, deleted_at, last_message_at)` and `(organization_id, owner_user_id, deleted_at)`.
- **`ai_messages` (`AIMessage`)**: Stores `id`, `conversation_id`, `role` (`USER` | `ASSISTANT`), `status` (`PENDING` | `STREAMING` | `COMPLETED` | `FAILED` | `CANCELLED`), `content`, `request_id`, unique `(conversation_id, idempotency_key)`, `applied_filters`, `relevant_date_range`, `data_sources`, `structured_blocks`, `limitations`, `provider`, `model`, token counts, `latency_ms`, `error_code`, timestamps.
- **Retention & Deletion**: Soft deletion (`deleted_at`) preserves foreign-key integrity and auditability; deleting or cascading user/organization records cascades conversation deletion via foreign key (`ON DELETE CASCADE`).

## 3. Streaming Protocol & Cancellation

- **SSE Endpoint**: `POST /api/v1/intelligence/conversations/:id/messages/stream`
- **SSE Events**:
  - `message.started` — `{ requestId, conversationId, title, userMessage, assistantMessageId }`
  - `tool.started` — `{ tool, appliedFilters }`
  - `tool.completed` — `{ tool, appliedFilters, latencyMs, truncated, ok }`
  - `response.delta` — `{ delta, assistantMessageId }` (real incremental model chunks from Gemini `generate_content_stream`)
  - `response.completed` — `{ assistantMessage, conversation }`
  - `response.cancelled` — `{ assistantMessage }` (partial content persisted as `CANCELLED`)
  - `response.failed` — `{ errorCode, message, assistantMessage }`
- **Cancellation**: `POST /api/v1/intelligence/conversations/:id/cancel` sets a Redis cancellation flag (`ai:cancel:conv:{id}` TTL 120s), aborts the in-process `AbortController`, propagates client disconnect to FastAPI, and transitions active assistant messages to `CANCELLED`.

## 4. Multi-Turn Context & Token Optimization

- **Bounded Window**: Up to the last `8` completed messages within a `5,000`-character budget (`6,500`-char Pydantic ceiling in FastAPI) are forwarded alongside a compact extractive `summary_text` updated deterministically when a conversation exceeds `8` messages (no extra paid LLM calls for summaries or titles).
- **No Raw Tool JSON in History**: Only compact metadata hints (`[Prior turn metadata: tools=..., period=... (tz)]`) accompany prior assistant answers so historical answers cannot be mistaken for live operational data.
- **Summary vs Detailed Tool Projections**: Analytics tools accept `detailLevel: 'summary' | 'detailed'` (default `'summary'`), omitting large `employeeBreakdown` and `dailyTrend` arrays when only aggregate KPIs are needed while transparently marking `summaryMode: true` and `omittedSections`.

## 5. Redis Distributed Execution Controls

Implemented in [RedisService](file:///Users/virajmali/My%20Projects%20/TraceMind/apps/api/src/common/redis/redis.service.ts) and [AIExecutionContextService](file:///Users/virajmali/My%20Projects%20/TraceMind/apps/api/src/modules/intelligence/ai-execution-context.service.ts):
- `ai:ctx:{jti}` — Atomic Lua `INCR`/`EXPIRE` replay & tool-budget counter.
- `ai:rl:user:{userId}` / `ai:rl:org:{organizationId}` — 60s sliding-window rate limits.
- `ai:conc:user:{userId}` — Per-user concurrent query limit.
- `ai:lock:conv:{conversationId}` — Distributed `SET NX EX 120` conversation generation lock (`409 Conflict` if locked).
- `ai:cancel:conv:{conversationId}` — Distributed cancellation flag.
- **Fail-Closed Policy**: Outside `NODE_ENV=test`, Redis unavailability fails closed with `503 AI_SECURITY_STORE_UNAVAILABLE` rather than bypassing security or rate controls.

## 6. Conversation Security

- Strict user ownership: every conversation query checks `ownerUserId === actor.id` (even `SUPER_ADMIN` cannot inspect another user's private conversations).
- Revalidation on access & follow-up: `findAuthorizedConversation` denies access if a user's `organizationId` changed away from the historical conversation (`403 Forbidden`), and surfaces `accessWarning` if their role or assigned teams changed.
- XSS-safe Markdown rendering via [SafeMarkdown](file:///Users/virajmali/My%20Projects%20/TraceMind/apps/web/src/features/intelligence/safe-markdown.tsx) without `dangerouslySetInnerHTML` or unsafe `javascript:`/`data:` URLs.

## 7. API Endpoints & Frontend Components

- **Endpoints (`/api/v1/intelligence`)**: `POST /conversations`, `GET /conversations`, `GET /conversations/:id`, `PATCH /conversations/:id`, `DELETE /conversations/:id`, `GET /conversations/:id/messages`, `POST /conversations/:id/messages`, `POST /conversations/:id/messages/stream`, `POST /conversations/:id/messages/:messageId/regenerate`, `POST /conversations/:id/cancel` (plus preserved `POST /query`, `GET /status`, `POST /smoke-test`).
- **Frontend (`apps/web/src/features/intelligence/`)**:
  - `ask-tracemind-workspace.tsx` — Split workspace, composer, SSE handler, Super Admin diagnostics modal.
  - `conversation-sidebar.tsx` — Search, date grouping, inline rename, delete dialog, load-more pagination, mobile drawer.
  - `filter-context-bar.tsx` — Dependent org/team/employee/customer/date filter bar reusing `GET /api/v1/analytics/filters`.
  - `message-list.tsx` — Empty state suggestions, streaming tool chips, `SafeMarkdown`, `StructuredBlocksView`, clickable source links, copy/regenerate actions.

## 8. Known Limitations

- Pre-stream `401`/`403`/`409` checks return JSON before SSE starts; if a client disconnects mid-turn after FastAPI completes a round, partial content is persisted as `CANCELLED`.
- Rolling `summary_text` uses extractive topic lines to avoid paid summarization calls.
- Scheduled briefings, anomaly alerts, and GPS route intelligence remain deferred to future phases.
