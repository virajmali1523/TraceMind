# Anomaly Detection Architecture (Phase 2C.3.14)

**Status**: Implemented & Verified  
**Phase**: `2C.3.14` — Operational Anomaly Detection Workspace Redesign  
**Primary Frontend Surface**: `/intelligence?tab=anomalies` (`AnomaliesWorkspace`)

---

## 1. Module Overview & Capabilities

TraceMind's Anomaly Detection workspace provides deterministic and baseline-driven operational intelligence across five operational domains (`ATTENDANCE`, `VISIT`, `ASSIGNMENT`, `WORKFORCE`, `CUSTOMER`) powered by **17 registered detection rules** in [anomaly-rule-registry.ts](../../apps/api/src/modules/intelligence/anomaly-rule-registry.ts) and evaluated by [anomaly-detection-engine.service.ts](../../apps/api/src/modules/intelligence/anomaly-detection-engine.service.ts).

The Phase 2C.3.14 redesign aligns `/intelligence?tab=anomalies` with the enterprise workspace patterns established in Ask TraceMind (`2C.3.12`) and Operational Briefings (`2C.3.13`):
- **Deterministic Facts vs. AI Explanation Separation**: Observed metrics, rule thresholds, and supporting evidence are computed deterministically and remain fully inspectable even when `AI_ENABLED=false`. Optional AI explanations and contextual Ask TraceMind discussions are clearly badged and strictly bounded to authorized anomaly evidence.
- **Role-Scoped Authorization**: Strictly scoped to `ORGANIZATION_ADMIN` (organization-wide access + manual detection runs + rule threshold configuration) and `TEAM_LEADER` (managed-team & assigned-employee scope + read-only rule inspection + lifecycle review of team anomalies). `SUPER_ADMIN` and `FIELD_AGENT` are rejected (`403 Forbidden`).

---

## 2. Backend & Data Architecture

### Controller & Service Layer

Routes exposed in [intelligence.controller.ts](../../apps/api/src/modules/intelligence/intelligence.controller.ts) delegate to `AIAnomalyService` ([ai-anomaly.service.ts](../../apps/api/src/modules/intelligence/ai-anomaly.service.ts)) and validate query/body payloads via DTOs in [anomalies.dto.ts](../../apps/api/src/modules/intelligence/dto/anomalies.dto.ts):

- `GET /intelligence/anomalies/overview` (`AIAnomalyService.getOverview`): Role-scoped KPI summary, category/severity/status breakdowns, and org-timezone-aligned 30-day detection trend respecting all active filters (`teamId`, `employeeId`, `ruleCode`, `category`, `severity`, `status`, `startDate`, `endDate`, `search`).
- `GET /intelligence/anomalies` (`AIAnomalyService.listAnomalies`): Paginated anomaly list using a **lightweight Prisma `select` projection** that omits `evidence`, `baselineMetric`, `limitations`, `aiExplanation`, and `fingerprint` to minimize list payload overhead.
- `GET /intelligence/anomalies/:id` (`AIAnomalyService.getAnomaly`): Authorized full anomaly detail enriched with `ruleDefinition` (`AnomalyRuleMetadataSummary`), full `observedMetric`, `baselineMetric`, `evidence`, `limitations`, and `aiExplanation`.
- `GET /intelligence/anomalies/:id/history` (`AIAnomalyService.getAnomalyHistory`): Chronological audit trail of `AnomalyReviewEvent` mutations.
- `PATCH /intelligence/anomalies/:id/status` (`AIAnomalyService.updateAnomalyStatus`): Atomic `updateMany` optimistic concurrency check using optional `expectedStatus` (`409 Conflict` on stale transitions), server-side lifecycle validation (`OPEN`, `ACKNOWLEDGED`, `UNDER_REVIEW`, `RESOLVED`, `DISMISSED`), audit logging, and cache invalidation.
- `POST /intelligence/anomalies/:id/explain` (`AIAnomalyService.explainAnomaly`): On-demand AI interpretation when `AI_ENABLED=true`, or deterministic rule-grounded fallback when disabled.
- `POST /intelligence/anomalies/:id/discuss` (`AIAnomalyService.createDiscussionConversation`): Contextual Ask TraceMind conversation creation/reuse passing authorized identifiers, team/employee scope, and sanitized evidence (`sanitizeEvidenceForAI`).
- `GET /intelligence/anomaly-rules` / `PATCH /intelligence/anomaly-rules/:ruleCode`: Organization rule registry and threshold management (`PATCH` restricted to `ORGANIZATION_ADMIN`).
- `POST /intelligence/anomaly-detection/run` / `GET /intelligence/anomaly-detection/runs`: Manual evaluation queuing (`ORGANIZATION_ADMIN` only) and recent `AnomalyDetectionRun` history.

### Caching, Timezone Handling & Deduplication

- **Role-Scoped Versioned Redis Cache**: `getOverview` caches filtered overview payloads under `ai:anomaly:ov:v{ver}:org:{orgId}:{roleScope}:{hash}` (`30s` TTL). Status updates, completed detection runs, and rule configuration changes invoke `bumpOrgAnomalyCacheVersion` to invalidate stale organization views without affecting other tenants.
- **Organization Timezone Validation**: `validateAndResolveDateRange` enforces ISO date validity, chronological ordering (`startDate <= endDate`), and a maximum window of `366` days (`400 Bad Request` on invalid bounds) using organization timezone boundaries.
- **Scheduler Deduplication & Fingerprint Upsert**: `AnomalySchedulerService` (`anomaly-scheduler.service.ts`) ticks every 5 minutes and calls `triggerScheduledEvaluations`, deduplicating runs via minute-bucketed `dedupeKey` (`scheduled:{orgId}:{YYYY-MM-DDTHH:MM}`). `upsertAnomalyWithDeduplication` preserves active anomaly lifecycle identity by fingerprint + window rather than creating duplicate rows on repeated ticks.
- **Row-Level Security**: Database queries execute inside `withPrismaRls` using the non-superuser runtime role `tracemind_app` (`rolsuper = false`, `rolbypassrls = false`), blocking cross-tenant reads/writes at the PostgreSQL policy layer.

---

## 3. Frontend Workspace Architecture

Shared TypeScript contracts live in [domain.ts](../../packages/shared-types/src/domain.ts) (`OperationalAnomalyRecord`, `AnomalyOverviewStats`, `AnomalyRuleMetadataSummary`) and API client helpers in [intelligence.service.ts](../../apps/web/src/services/intelligence.service.ts).

### Modular Feature Components (`apps/web/src/features/intelligence/`)

| Module | Responsibilities |
| :--- | :--- |
| [anomalies-workspace.tsx](../../apps/web/src/features/intelligence/anomalies-workspace.tsx) | `AnomaliesWorkspace`: 4-card role-scoped KPI summary strip (reflecting full filtered dataset), shared `<Select />` filters (`Severity`, `Status`, `Anomaly Type`, `Detection Rule`, `Team`, `Sort`), searchable `<VisitEntityPicker />` (`Employee`), org-timezone `Date Range`, debounced `Search`, `Reset Filters`, desktop `xl:` master-detail split, `<xl:` `toggle-anomaly-view-btn` navigation preserving filters/selection, and server pagination (`limit = 15`). |
| [anomaly-charts.tsx](../../apps/web/src/features/intelligence/anomaly-charts.tsx) | `AnomalyChartsSection`: Imports centralized palette tokens from [charts-theme.ts](../../apps/web/src/features/analytics/charts-theme.ts) (`UX-021`), renders stacked daily `BarChart` (`isAnimationActive={false}`) so single-day spikes remain clearly visible (`UX-004`), and provides a `Type` / `Severity` / `Status` horizontal distribution explorer synchronized to active filters. |
| [anomaly-detail-view.tsx](../../apps/web/src/features/intelligence/anomaly-detail-view.tsx) | `SeverityBadge` (paired icon + text, never color-only) and `AnomalyDetailView`: displays observed facts, `Observed vs Expected` comparison table, formatted operational metrics (`Unavailable` instead of misleading `0`), structured supporting evidence, detection limitations, deterministic vs. AI interpretation framing, accessible review notes (`<Label htmlFor="anomaly-review-notes">`), authorized lifecycle actions, and audit history. |
| [anomaly-dialogs.tsx](../../apps/web/src/features/intelligence/anomaly-dialogs.tsx) | `AnomalyStatusConfirmModal` (`Resolve`, `Dismiss`, `Reopen` confirmation + review notes), `AnomalyRulesModal` (OA threshold editing / TL read-only view), and `AnomalyRunsModal` (`Detection Evaluation Runs`). |
| [anomalies-helpers.ts](../../apps/web/src/features/intelligence/anomalies-helpers.ts) | Pure helper functions: `formatMetricValue`, `formatMetricRecord`, `buildActualVsExpectedRows`, `formatSupportingEvidence`, `buildAnomalyEntityLabel`, `buildAnomalyModuleLink`, `computeAnomalyDatePresetRange`, `validateAnomalyDateRange`, `getAvailableStatusTransitions`, `buildAnomalyKpiSummary`, `canRoleAccessAnomalyControls`. |

### Synchronized Loading States (`skeleton-presets.tsx`)

Layout-matched skeletons in [skeleton-presets.tsx](../../apps/web/src/components/ui/skeleton-presets.tsx) prevent layout shift across initial load, tab switching, and master-detail updates:
- `AnomaliesWorkspaceSkeleton` (rendered via `IntelligenceWorkspaceSkeleton mode="anomalies"`)
- `AnomalyListSkeleton`
- `AnomalyDetailSkeleton`
