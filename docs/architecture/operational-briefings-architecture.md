# TraceMind — Operational Briefings Architecture (Phase 2C.3.13)

This document details the production architecture of the **Operational Briefings** workspace (`/intelligence?tab=briefings`) across Next.js, NestJS, Prisma/PostgreSQL, Redis/BullMQ, and the FastAPI AI orchestration layer.

---

## 1. Access Control & Multi-Tenant Isolation

| Role | Briefing & Schedule Access | Enforced Guarantees |
| :--- | :--- | :--- |
| **`SUPER_ADMIN`** | **Blocked (`403 Forbidden`)** | Holds platform governance permissions only; all `/intelligence/briefings*`, `/intelligence/briefing-schedules*`, and `/analytics/filters*` routes reject requests with `403`. Frontend redirects `/intelligence` to `/dashboard`. |
| **`ORGANIZATION_ADMIN`** | Full organization (`ORGANIZATION` + any `TEAM` in org) | Can view, generate, retry, soft-delete, discuss, and schedule briefings within their own `organizationId`. |
| **`TEAM_LEADER`** | Strictly assigned team(s) (`TEAM` scope only) | Blocked (`403`) on `ORGANIZATION` scope creation/scheduling, cross-team TL2 resources, or org-wide briefing reads/mutations/deletions. Multi-team TLs use distinct `scopeQualifier` cache keys (`tl:<userId>`). |
| **`FIELD_AGENT`** | **Blocked (`403 Forbidden`)** | Mobile-only operational role with no web or intelligence access. |

At the database layer, `ai_briefings` and `ai_briefing_schedules` enforce PostgreSQL **Row-Level Security (RLS)** for the `tracemind_app` runtime role (`rolsuper=false`, `rolbypassrls=false`).

---

## 2. Backend Contracts & Data Flow

### REST API Endpoints (`/api/v1`)
- `GET /intelligence/briefings` — Server-paginated history (`page`, `limit`, `briefingType`, `status`, `scopeType`, `teamId`, `startDate`, `endDate`). Rejects inverted ranges (`startDate > endDate`) with `400 Bad Request`.
- `POST /intelligence/briefings/generate` — Queues an on-demand `DAILY`, `WEEKLY`, `MONTHLY`, or `CUSTOM` briefing (or returns a matching cached `COMPLETED` snapshot when `forceRegenerate` is `false`).
- `GET /intelligence/briefings/:id` — Returns the full `AIBriefingRecord` including `metricSnapshot`, 31-day `trends`, `structuredContent`, `dataSources`, `limitations`, and `tokenUsage`.
- `POST /intelligence/briefings/:id/retry` — Re-queues failed generation via BullMQ (`briefing-generation`).
- `DELETE /intelligence/briefings/:id` — Soft-deletes the briefing record while preserving compliance audit trail metadata.
- `POST /intelligence/briefings/:id/discuss` — Creates an `AIConversation` seeded with the briefing context and opens `/intelligence?tab=chat&conversationId=...`.
- `GET / POST / PATCH / DELETE /intelligence/briefing-schedules` — Manages recurring automated schedules (`DAILY`, `WEEKLY`, `MONTHLY` evaluated in `organization.timezone`).

### List Payload Optimization
`AIBriefingService.listBriefings` uses explicit Prisma projection omitting `metricSnapshot`, `structuredContent`, `dataSources`, `limitations`, and `tokenUsage` (serializing heavy JSON fields as `null` on list responses while preserving `executiveSummary` for dashboard `StoredIntelligenceCard` widgets):
- **Apex OA list (`5` items)**: `67,149 B` (`22.3 ms`) → **`7,355 B` (`16.6 ms`)** (**-89.0% bytes**).
- **TL1 list (`1` item)**: `11,043 B` (`32.4 ms`) → **`1,598 B` (`8.7 ms`)** (**-85.5% bytes**, **3.7x faster**).

---

## 3. Grounded Snapshot, Metric Semantics & Accuracy Validator

1. **Snapshot Construction (`BriefingSnapshotService`)**:
   - Sources operational KPIs from `AnalyticsService`, ensuring single-definition parity across `/analytics` and AI briefings.
   - `extractAuthoritativeMetrics` computes explicit `numerator`, `denominator`, and `scopeNote` (`'Field Agents only'`) per metric and formats zero-denominator rates (`attendanceRate`, `visitVerificationRate`, `assignmentCompletionRate`) as **`'—'`** rather than misleading `'0%'`.
   - Adds `geofenceCompliance` reporting **`'Not evaluated (missing coordinates)'`** whenever `geofenceEvaluatedCount === 0`.
   - Embeds up to `31` daily chronological `trends` entries inside `metricSnapshot` for non-platform briefings.
2. **Grounding Validation & Deterministic Fallback (`BriefingAccuracyValidator`)**:
   - When `AI_ENABLED=true`, FastAPI invokes Gemini (or deterministic test harness on `:8010`) with read-only metrics; NestJS validates AI numbers, percentages, and reporting dates against the stored snapshot before persistence.
   - Ungrounded AI narratives (e.g., hallucinated counts) or unavailable providers automatically fall back to deterministic prose (`usedFallback: true`), surfaced transparently in UI provenance badges (`Accuracy-Validated System Summary` vs `System Summary (AI Disabled / Fallback)` vs `AI Synthesized (<model>)`).

---

## 4. Scheduler Deduplication & Asynchronous Processing

- Recurring schedules are evaluated on a `60s` interval by `AIBriefingSchedulerService` in the tenant's configured `organization.timezone`.
- Redis locks + Prisma `AIBriefing.schedulePeriodKey` (`@unique`) guarantee at most **one** scheduled briefing per `(scheduleId, periodStartKey, periodEndKey)` window even under repeated or concurrent `triggerDueSchedules()` runs.
- Execution happens asynchronously on the BullMQ `briefing-generation` queue with non-blocking workspace polling (`2.5s`) while status is `QUEUED` or `GENERATING`.

---

## 5. Modular Frontend Workspace & Skeleton Alignment

Implemented under [apps/web/src/features/intelligence/](../../apps/web/src/features/intelligence/):
- `briefings-workspace.tsx`: 3-card KPI header strip, `<Select />` filters (`Cadence`, `Status`, `Scope`, `Team`, org-TZ `Start Date` / `End Date`), `xl:` (`>= 1280px`) master-detail split layout, and `<xl:` single-pane `History` / `View Briefing` toggle resolving `UX-017` for briefings.
- `briefing-detail-view.tsx`: Provenance indicators, Executive Summary, `Authoritative Operational Metrics` grid (`—` zero-denominator disclosure), chronological daily `BriefingTrendChart` importing shared `@/features/analytics/charts-theme` tokens (`UX-021`), structured tabs/sections (Operational Highlights, Anomalies, Recommendations, Immediate Focus), `Discuss with AI`, `Retry Generation`, and `Delete`.
- `briefing-dialogs.tsx`: `GenerateBriefingModal` (cadence + resolved period preview + scope/team validation + `forceRegenerate`), `BriefingSchedulesModal` (`24h` schedule CRUD), and confirmation `DeleteBriefingModal`.
- `briefings-helpers.ts`: Pure date-window preview (`Intl.DateTimeFormat`), KPI `'—'` formatting, provenance classifier, schedule summary builder, and filter permission helper (`briefings-helpers.test.ts`).
- `skeleton-presets.tsx`: `OperationalBriefingsWorkspaceSkeleton`, `BriefingHistorySkeleton`, `BriefingDetailSkeleton`, and `BriefingScheduleSkeleton` matched to workspace and modal geometry (`skeleton.test.tsx`).
