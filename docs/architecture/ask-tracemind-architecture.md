# TraceMind — Ask TraceMind Conversational AI Architecture

Updated in **Phase 2C.3.12**, this document describes the end-to-end architecture, security boundaries, state lifecycle, and UI contracts for the Ask TraceMind workspace (`/intelligence?tab=chat`).

---

## 1. End-to-End Execution Boundary

```
Next.js UI (ask-tracemind-workspace.tsx)
   │  TanStack Query + fetch EventSource (POST .../messages/stream)
   ▼
NestJS API Boundary (/api/v1/intelligence/conversations*)
   │  1. JWT + RolesGuard + PermissionsGuard + AllowPlatforms('web')
   │  2. Per-user conversation ownership check (organizationId + userId)
   │  3. AuthorizationScopeService + validateAndScopeFilters (<= 366d custom range)
   │  4. Redis distributed lock & quota check + clear stale cancel flag on lock acquire
   │  5. Signed HMAC short-lived AI execution context token (allowedTools[])
   ▼
FastAPI AI Orchestration Service (apps/ai -> AI_SERVICE_URL)
   │  Verifies internal service secret & selects allowlisted Gemini function tools
   │  (zero direct database access; zero arbitrary SQL)
   ▼
NestJS Internal Tool Endpoint (/api/v1/intelligence/internal/tools/execute)
   │  Verifies HMAC context token, enforces single-tool call limits, calls AnalyticsService
   ▼
PostgreSQL (RLS + Field-Agent / Team-Leader scoping)
```

---

## 2. Role & Access Boundaries

- **`SUPER_ADMIN`**: Platform governance only. Redirected away from `/intelligence` on the web frontend (`router.replace('/dashboard')`) and receives `403 Forbidden` on all `/intelligence/conversations*`, `/intelligence/query`, and `/analytics/filters` routes. Maintains read-only infrastructure visibility on `GET /intelligence/status` and `/platform/settings`.
- **`ORGANIZATION_ADMIN`**: Full Ask TraceMind access scoped to their own `organizationId`, with optional filtering across authorized teams, Field Agents, and Customer sites. Per-user conversation ownership prevents cross-user reading/renaming/deletion even within the same organization.
- **`TEAM_LEADER`**: Ask TraceMind access strictly scoped via `AuthorizationScopeService` to their assigned teams, employees, customers, and team-relevant anomalies/recommendations. Out-of-scope `teamId` or `employeeId` context filters are rejected with `403 Forbidden`.
- **`FIELD_AGENT`**: Mobile-only role; blocked (`403 Forbidden`) from all web AI endpoints.

---

## 3. Accuracy & Semantic Safeguards (`Phase 2C.3.11` -> `2C.3.12`)

- **Attendance Denominator Integrity (`ai-tool-sanitizer.ts`)**: `attendanceScope: 'FIELD_AGENT'` and denominator metadata are propagated into tool results and structured blocks. Card labels explicitly read **`Total Field Agents`** rather than ambiguous `Total Employees`.
- **Empty Denominators & Missing Coordinates**: Zero-denominator rates render `'—'`, never `0%`. Visits without evaluated coordinates render `'Not evaluated'` rather than `0%` geofence compliance.
- **Structured Block Validation (`structured-blocks.tsx` & `packages/shared-types`)**:
  - `AIStructuredBlock` formally supports `kpi`, `table`, `comparison`, `summary`, `recommendation`, and validated `chart` (`bar` / `line`) variants using the shared `@/features/analytics/charts-theme` palette (`#98272A`, `#334155`, `#1D4ED8`, `#166549`, `#92400E`).
  - Malformed or empty chart series fall back gracefully without crashing the thread.
- **Strict Markdown Sanitization (`safe-markdown.tsx` & `ask-tracemind-helpers.ts`)**: Zero `dangerouslySetInnerHTML` usage; links pass `sanitizeMarkdownHref` permitting only `https://`, `http://`, and relative `/` paths (`javascript:`, `data:`, `vbscript:` stripped).

---

## 4. Conversation State, Streaming & Concurrency Fixes

- **Cancellation Flag Lifecycle (`ai-conversation.service.ts` / `ai-execution-context.service.ts`)**:
  - Clicking **Stop** triggers `POST /intelligence/conversations/:id/cancel`, marking `ai:cancel:conv:${convId}` in Redis (`120s` TTL).
  - Acquiring the conversation lock in `sendMessage`, `streamMessage`, and `regenerateMessage` clears any lingering `ai:cancel:conv:${convId}` flag via `clearConversationCancellation` so the next prompt in the same thread never inherits a stale stop signal.
- **Regenerate Recovery**: `regenerateMessage` wraps message finalization in error handling that marks orphaned `PENDING` assistant records as `FAILED` if execution throws unexpectedly.
- **Smart Auto-Scroll & Mobile Composer (`message-list.tsx` / `ask-tracemind-workspace.tsx`)**:
  - Streaming follows output unless the user scrolls upward (`> 72px` from bottom), surfacing an accessible `Scroll to latest` control; sending a new user turn resets pause-on-scroll.
  - Composition-safe (`isComposing` / `keyCode === 229`) auto-resizing `<textarea>` composer with responsive mobile drawer (`History`) and `100dvh` clearance (`UX-028`).
  - Reloading mid-stream falls back to background polling (`refetchInterval`) while any assistant message remains `PENDING` or `STREAMING`.

---

## 5. Timezone-Aware Conversation History (`conversation-sidebar.tsx`)

- Sidebar buckets (`Today`, `Yesterday`, `Previous 7 Days`, `Older`) compute calendar boundaries in the active organization's IANA timezone (`Intl.DateTimeFormat` with safe UTC fallback via `groupConversationsByTimezone`).
- Rename and Soft-Delete actions use accessible `h-8`/`h-9` targets, visible without hover on touch viewports and active rows, with explicit soft-delete disclosure inside `<Modal />`.
