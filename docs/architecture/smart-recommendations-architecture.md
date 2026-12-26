# Smart Recommendations Architecture (Phase 2C.3.15)

**Status**: Implemented & Verified  
**Phase**: `2C.3.15` — Smart Operational Recommendations Workspace Redesign  
**Primary Frontend Surface**: `/intelligence?tab=recommendations` (`RecommendationsWorkspace`)

---

## 1. Module Overview & Capabilities

TraceMind's Smart Recommendations workspace converts deterministic operational detections and explicit operational conditions into evidence-backed management advisories across five domains (`ATTENDANCE`, `VISITS`, `ASSIGNMENTS`, `CUSTOMERS`, `WORKFORCE`) evaluated by **17 versioned rules** (`ruleVersion: 1`) in [recommendation-rule-registry.ts](../../apps/api/src/modules/intelligence/recommendation-rule-registry.ts) and [recommendation-engine.service.ts](../../apps/api/src/modules/intelligence/recommendation-engine.service.ts).

Phase 2C.3.15 aligns `/intelligence?tab=recommendations` with Ask TraceMind (`2C.3.12`), Operational Briefings (`2C.3.13`), and Anomaly Detection (`2C.3.14`):
- **Deterministic Decision Support**: Recommendations are advisory only and never autonomously mutate attendance, visits, assignments, customers, or employment records. Observed metrics, thresholds, suggested review steps, and linked anomaly references remain fully accessible even when `AI_ENABLED=false`.
- **Two Provenance Sources**: Recommendations distinguish between `ANOMALY_LINKED` (synthesized from persisted `OPEN` / `ACKNOWLEDGED` / `UNDER_REVIEW` anomalies) and `DIRECT_OPERATIONAL` (synthesized directly from explicit missed/overdue customer visits and assignments).
- **Strict Role & Tenant Boundaries**: Strictly accessible to `ORGANIZATION_ADMIN` (organization scope + manual `Evaluate Now` trigger) and `TEAM_LEADER` (managed-team & assigned-employee scope + lifecycle review). `SUPER_ADMIN` and `FIELD_AGENT` are rejected (`403 Forbidden`).

---

## 2. Backend & Data Architecture

### Controller & Service Layer

Routes in [intelligence.controller.ts](../../apps/api/src/modules/intelligence/intelligence.controller.ts) delegate to `AIRecommendationService` ([ai-recommendation.service.ts](../../apps/api/src/modules/intelligence/ai-recommendation.service.ts)) validated by DTOs in [recommendations.dto.ts](../../apps/api/src/modules/intelligence/dto/recommendations.dto.ts):

- `GET /intelligence/recommendations/overview` (`AIRecommendationService.getOverview`): Role-scoped KPI summary, breakdowns (`byCategory`, `byPriority`, `byStatus`, `bySource`), and org-timezone-aligned 30-day `recentTrend` respecting all active filters (`teamId`, `employeeId`, `ruleCode`, `category`, `priority`, `status`, `source`, `startDate`, `endDate`, `search`).
- `GET /intelligence/recommendations` (`AIRecommendationService.listRecommendations`): Server-paginated list using a **lightweight Prisma `select` projection** omitting `evidence`, `suggestedActions`, `limitations`, `aiExplanation`, and `fingerprint` to eliminate heavy JSON bloat on list pages.
- `GET /intelligence/recommendations/:id` (`AIRecommendationService.getRecommendation`): Authorized full detail response enriched with `ruleDefinition` (`RecommendationRuleMetadataSummary`), `source`, `sourceAnomalyStatus`, `sourceAnomalyRuleCode`, full `metricReferences`, `evidence`, `suggestedActions`, `limitations`, and `aiExplanation`.
- `GET /intelligence/recommendations/:id/history` (`AIRecommendationService.getRecommendationHistory`): Chronological `RecommendationReviewEvent` audit timeline.
- `PATCH /intelligence/recommendations/:id/status` (`AIRecommendationService.updateRecommendationStatus`): Validates allowed lifecycle transitions (`OPEN`, `ACKNOWLEDGED`, `IN_PROGRESS`, `IMPLEMENTED`, `DISMISSED`, `EXPIRED`), requires `>= 5`-character notes on `IMPLEMENTED`, `DISMISSED`, and reopen from closed/expired states, enforces atomic `updateMany` optimistic concurrency via optional `expectedStatus` (`409 Conflict` on stale transitions), writes `RecommendationReviewEvent` + `AuditLog`, and invalidates org caches.
- `POST /intelligence/recommendations/:id/enhance` (`AIRecommendationService.enhanceRecommendation`): On-demand AI narrative explanation via FastAPI (`/internal/v1/intelligence/recommendations/enhance`) checked against unbound numeric and disallowed HR/compensation guardrails (`SYSTEM_FALLBACK` when disabled or rejected).
- `POST /intelligence/recommendations/:id/discuss` (`AIRecommendationService.createDiscussionConversation`): Contextual Ask TraceMind conversation creation/reuse carrying authorized team/employee scope, linked anomaly metadata, and metric reference summaries.
- `POST /intelligence/recommendations/generate` / `GET /intelligence/recommendation-runs`: Manual evaluation run queuing (`ORGANIZATION_ADMIN` only) and `RecommendationGenerationRun` inspection.
- `GET /intelligence/recommendation-rules` (`AIRecommendationService.listRuleDefinitions`): Read-only rule registry metadata (`17` rules) for `ORGANIZATION_ADMIN` and `TEAM_LEADER`.

### Caching, Deduplication & Outcome Evaluation Audit

- **Role-Scoped Versioned Redis Cache**: `getOverview` caches filtered results under `ai:rec:ov:v{ver}:org:{orgId}:{roleScope}:{hash}` (`30s` TTL). `updateRecommendationStatus`, `enhanceRecommendation`, and `executeGenerationRunJob` invoke `bumpOrgRecommendationCacheVersion`.
- **Organization Timezone Date Validation**: `validateAndResolveDateRange` validates ISO `YYYY-MM-DD`, chronological order (`startDate <= endDate`), and maximum `366`-day spans (`400 Bad Request` on invalid bounds) against `localBoundaryToUtc`.
- **Two-Layer Deduplication**:
  - **Scheduler-Run Deduplication**: `RecommendationSchedulerService` (`recommendation-scheduler.service.ts`) triggers `triggerScheduledEvaluations` using interval-bucketed Redis NX locks (`ai:rec:sched:org:{orgId}:{bucket}`).
  - **Record Deduplication & Human-State Preservation**: `upsertWithDeduplication` keys records by `${organizationId}:${ruleCode}:${entityKey}` fingerprint and SHA-256 `evidenceHash`, preserves finalized `IMPLEMENTED` / `DISMISSED` decisions across ticks, supersedes cleanly on materially changed evidence, and restricts automatic TTL expiry strictly to `OPEN` items.
- **Outcome Evaluation Scope**: The schema stores initial trigger metrics (`metricReferences`), `firstGeneratedAt`, `lastEvaluatedAt`, `implementedAt`, and `evidenceVersion`. Automated counterfactual post-implementation outcome attribution is not currently modeled and is explicitly disclosed in the UI rather than fabricated.
- **PostgreSQL RLS**: Executed inside `withPrismaRls` under non-superuser `tracemind_app` (`FORCE ROW LEVEL SECURITY` on `operational_recommendations`, `recommendation_review_events`, and `recommendation_generation_runs`).

---

## 3. Frontend Workspace Architecture

Shared contracts live in [domain.ts](../../packages/shared-types/src/domain.ts) (`RecommendationGenerationSource`, `RecommendationRuleMetadataSummary`, updated `OperationalRecommendationRecord` & `RecommendationOverviewStats`) and API helpers in [intelligence.service.ts](../../apps/web/src/services/intelligence.service.ts).

| Module | Responsibilities |
| :--- | :--- |
| [recommendations-workspace.tsx](../../apps/web/src/features/intelligence/recommendations-workspace.tsx) | `RecommendationsWorkspace`: 4-card role-scoped KPI summary strip (reflecting complete filtered dataset), shared `<Select />` filters (`Priority`, `Status`, `Category`, `Source`, `Rule`, `Team`, `Sort`), searchable `<VisitEntityPicker />` (`Employee`), org-timezone `Date Range`, debounced `Search`, `Reset Filters`, desktop `xl:` master-detail split, `<xl:` `toggle-recommendation-view-btn`, server pagination (`limit = 15`), and `409 Conflict` auto-sync. |
| [recommendation-charts.tsx](../../apps/web/src/features/intelligence/recommendation-charts.tsx) | `RecommendationChartsSection`: Recharts visualizations styled via [charts-theme.ts](../../apps/web/src/features/analytics/charts-theme.ts) (`UX-021`): stacked daily `BarChart` (`isAnimationActive={false}`) plus interactive `Category` / `Priority` / `Status` / `Source` horizontal distribution explorer. |
| [recommendation-detail-view.tsx](../../apps/web/src/features/intelligence/recommendation-detail-view.tsx) | `PriorityBadge` (icon + label), `RecStatusBadge`, deterministic trigger context, `Related Operational Anomaly` card with deep link (`Inspect Anomaly`), `Observed vs Expected / Threshold` table (`Unavailable` fallback for nulls), structured operational evidence, `Recommended Corrective Action`, honest `Implementation & Outcome Evaluation Status`, limitations, `AI-Generated Advisory Interpretation`, accessible `<Label htmlFor="recommendation-review-notes">`, lifecycle actions, and `Lifecycle Audit History`. |
| [recommendation-dialogs.tsx](../../apps/web/src/features/intelligence/recommendation-dialogs.tsx) | `RecommendationStatusConfirmModal`, `RecommendationRulesModal`, and `RecommendationRunsModal`. |
| [recommendations-helpers.ts](../../apps/web/src/features/intelligence/recommendations-helpers.ts) | Pure helpers (`formatRecMetricValue`, `formatRecommendationEvidence`, `buildOutcomeEvaluationSummary`, `buildRecommendationEntityLabel`, `buildRecommendationModuleLink`, `computeRecommendationDatePresetRange`, `validateRecommendationDateRange`, `buildRecommendationKpiSummary`, `getAvailableRecommendationTransitions`, `doesRecTransitionRequireNotes`, `canRoleAccessRecommendationControls`). |
| [skeleton-presets.tsx](../../apps/web/src/components/ui/skeleton-presets.tsx) | `SmartRecommendationsWorkspaceSkeleton`, `RecommendationListSkeleton`, and `RecommendationDetailSkeleton` wired into `IntelligenceWorkspaceSkeleton mode="recommendations"`. |
