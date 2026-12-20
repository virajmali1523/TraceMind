# TraceMind — Analytics Workspace Architecture (Phase 2C.3.11)

This document describes the end-to-end architecture, role isolation model, timezone boundaries, aggregation semantics, CSV export security, frontend state/chart system, and remaining architectural limitations of the TraceMind `/analytics` workspace.

---

## 1. Module Overview & API Surface

Backend implementation lives in `apps/api/src/modules/analytics/`:

- **Controller & Route Module**: `analytics.module.ts` (`@Controller('analytics')`, guarded by `JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`)
- **Service**: `analytics.service.ts` (`AnalyticsService`)
- **Date & Comparison Utilities**: `analytics-date.util.ts` (`resolveAnalyticsDateWindow`, `buildKpiComparison`, `toDateKeyInTimezone`)
- **DTO Validation**: `dto/analytics-query.dto.ts` (`AnalyticsQueryDto`, `AnalyticsExportQueryDto`)

| Endpoint | Roles Allowed | Permission | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/analytics/overview` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | Lightweight daily KPI summary used across operational dashboards & headers |
| `GET /api/v1/analytics/filters` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | Role-scoped teams, active Field Agents (up to `250`), and customers (`250`) |
| `GET /api/v1/analytics/executive-overview` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | 8 KPI cards (current vs previous equal-length period), daily trends, team breakdown |
| `GET /api/v1/analytics/attendance` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | Field Agent attendance summary, status mix, daily trends, agent table |
| `GET /api/v1/analytics/visits` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | Visit lifecycle, verification mix, geofence compliance, team & agent tables |
| `GET /api/v1/analytics/assignments` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | Assignment workload, completion latency, overdue backlog, trend & agent table |
| `GET /api/v1/analytics/workforce` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | Team comparisons & individual Field Agent operational scorecards |
| `GET /api/v1/analytics/customers` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | Customer engagement counts, visit/assignment volumes, verification breakdown |
| `GET /api/v1/analytics/export` | `ORGANIZATION_ADMIN`, `TEAM_LEADER` | `analytics:read` | CSV download (`attendance`, `visits`, `assignments`, `workforce`, `customers`) |
| `GET /api/v1/analytics/platform` | `SUPER_ADMIN` | `platform:analytics:read` | Platform governance metrics: organization/user/team counts and role mix |

Note: `/analytics/executive-overview` + the 6 operational drilldown tabs are also consumed read-only by `AiToolRegistryService`, `BriefingSnapshotService`, and `ReportSnapshotService`. All Phase 2C.3.11 response additions (`attendanceScope`, `denominators`, extended geofence counters, `totalSuperAdmins`) are additive and strictly backward-compatible.

---

## 2. Role & Tenant Isolation Matrix

| Role | `/analytics` Experience | Accessible Backend Endpoints | Scoping Enforced |
| :--- | :--- | :--- | :--- |
| **`SUPER_ADMIN`** | Governance-only `Platform Overview` tab (`platform` query + AI Infrastructure overview `aiAdmin`) | `GET /analytics/platform`, `GET /platform/organizations`, `GET /intelligence/admin/overview` | Zero operational endpoints called; operational analytics return `403`. Filter bar renders `All Client Organizations` + date preset/range only; no CSV operational export. |
| **`ORGANIZATION_ADMIN`** | Operational tabs (`Overview`, `Attendance`, `Visits`, `Assignments`, `Workforce`, `Customers`) | All 9 operational endpoints + `/analytics/filters` + `/activity` | Strict `organizationId = actor.organizationId` via `AuthorizationScopeService.getScope(user)`; can filter across all teams, active Field Agents, and customers within own organization. |
| **`TEAM_LEADER`** | Operational tabs scoped strictly to assigned team(s) | Same 9 operational endpoints + `/analytics/filters` + `/activity` | `AuthorizationScopeService` restricts `teamIds`, `employeeIds`, and `customerIds` (engaged or team-assigned) to teams led by actor; cross-team or cross-org query IDs throw `403 ForbiddenException`. |
| **`FIELD_AGENT`** | Blocked from Web Dashboard | Blocked by Web `RolesGuard` / `analytics:read` absent | No access to `/analytics` UI or endpoints. |

---

## 3. Timezone Boundary & Period Comparison Architecture

- **Organization Timezone (`ORGANIZATION` scope)**: Every operational endpoint resolves `user.organization.timezone` (default `UTC`) via `Intl.DateTimeFormat(..., { timeZone })`. Date keys (`YYYY-MM-DD`) match civil calendar days in the organization's local timezone.
- **`attendanceDate` vs Timestamp Columns**:
  - `attendance.attendanceDate` is stored as PostgreSQL `@db.Date` (`YYYY-MM-DD`), so queries compare `[startDateKey, endDateKey]` using UTC calendar Date boundaries (`dateKeyToUtcDate`).
  - Timestamp columns (`visits.createdAt`, `visits.completedAt`, `assignments.createdAt`, `assignments.completedAt`, `users.createdAt`, `organizations.createdAt`) compare exact timezone-converted UTC bounds `[startUtc, endUtc]`, with whole-second offset lookup (`getTimezoneOffsetMs`) guaranteeing `.999Z` end-of-day precision (`<= 2026-12-21T04:59:59.999Z` for `America/New_York` `2026-12-20`).
  - In Phase 2C.3.11, `GET /analytics/overview` switched from raw UTC `setUTCHours(0,0,0,0)` to `resolveAnalyticsDateWindow({ preset: 'today', timezone })`, aligning dashboard overview metrics with `/analytics`.
- **Platform Scope (`PLATFORM_UTC`)**: Platform-level analytics for `SUPER_ADMIN` explicitly evaluate `UTC` dates since organizations span multiple timezones.
- **Previous Period Comparison (`buildKpiComparison`)**: Computes equal-day previous windows (`prevStartDateKey..prevEndDateKey`), returning `null` delta / `direction: 'na'` when either current or previous denominator cannot produce a valid rate (fixing misleading `0% -> 57.6%` when previous-period eligible visits = `0`), and `previous: null` on snapshot metrics (`totalEmployees`, `activeEmployees`, `pendingAssignments`, `overdueAssignments`).
- **Custom Date Span Validation**: Maximum span is `366` days; client and DTO reject inverted bounds (`startDate > endDate`).

---

## 4. Population & Missing-Data Semantics

### A. Field Agent Population Purity vs Team Leader Self-Attendance

- **Current Scope (`attendanceScope: 'FIELD_AGENT'`)**: All operational attendance, visit, assignment, and workforce aggregates query `role.systemRole = FIELD_AGENT` via `buildEmployeeWhere`.
- **Why Team Leaders Are Excluded from Operational Attendance**:
  - As implemented in Phase 2C.3.5A (`TEAM_LEADER` web punch-in/out), Team Leaders record rows in `attendance` (`2,362` backfilled rows across `tracemind_db`, `3` recent rows in Apex Realty).
  - Including `TEAM_LEADER` attendance rows directly inside `/analytics/attendance` or `executive-overview` without separation would inflate the Field Agent headcount denominator, dilute Org Admin Team Leader vs Field Agent comparisons, and skew Team Leader's own team metrics (`team-leader` viewing their managed agents vs self) as well as Anomaly Rules and AI Reporting snapshots that consume `AnalyticsService`.
  - Every `attendance` and `executive-overview` response now exposes `attendanceScope: 'FIELD_AGENT'`, and the UI displays a transparent disclosure banner explaining that operational KPIs cover `FIELD_AGENT` staff while Team Leader personal attendance lives in `/attendance` -> `My Attendance`.
- **Feasibility Proposal for Separate Team Leader Attendance Analytics (Future Phase)**:
  1. Add optional additive query/summary fields (e.g. `roleScope?: 'FIELD_AGENT' | 'TEAM_LEADER'` on `/analytics/attendance` for `ORGANIZATION_ADMIN` only, or a separate `teamLeaderAttendanceSummary` block).
  2. Enforce RBAC: `ORGANIZATION_ADMIN` may view all org `TEAM_LEADER` attendance; `TEAM_LEADER` may view only self (`userId = actor.id`), never peer Team Leaders.
  3. Keep AI tool schemas (`get_attendance_analytics`), automated briefings, and anomaly baselines anchored to `FIELD_AGENT` unless explicitly opted in.

### B. Visit Geofence Missing-Data Alignment (Phase 2C.3.10 Consistency)

- Prior to Phase 2C.3.11, `getVisitAnalytics` treated `checkInLat != null` on `COMPLETED`/`CHECKED_IN` visits as "geofence evaluated", causing visits without customer coordinates or distance evaluation (`distanceFromSiteM == null`) to count as geofence failures and depress `geofenceComplianceRate` to `0%`.
- `getVisitAnalytics` now matches `/visits` (`visit-helpers.ts`):
  - **Evaluated** (`geofenceEvaluatedCount`): checked-in/completed visits with `distanceFromSiteM !== null`.
  - **Within** (`withinGeofenceCount`): evaluated visits with `isWithinGeofence === true`.
  - **Outside** (`geofenceOutsideCount`): evaluated visits with `isWithinGeofence === false`.
  - **Not Evaluated** (`geofenceNotEvaluatedCount`): checked-in/completed visits without `distanceFromSiteM`, broken down into `geofenceNoCustomerCoordsCount` vs `geofenceNoCheckInCoordsCount`.
  - **Rate**: `withinGeofenceCount / geofenceEvaluatedCount * 100` (`0` returned for legacy contract numeric compatibility when `geofenceEvaluatedCount === 0`, while the UI renders `'Not Evaluated'` + `"—"` instead of `0%`).

---

## 5. CSV Export Security & Escaping

`AnalyticsService.exportAnalyticsCsv` enforces:
1. Full `AuthorizationScopeService` scoping identical to interactive analytics tabs (`ORGANIZATION_ADMIN` & `TEAM_LEADER` only; `SUPER_ADMIN` receives `403`).
2. `csvEscape(value)`:
   - Neutralizes spreadsheet CSV formula injection by prefixing leading `=`, `+`, `-`, `@`, `\t`, `\r` characters with a single quote (`'`) before RFC-4180 quote wrapping.
   - Prevents cross-cell corruption cleanly while streaming `text/csv; charset=utf-8` with `Content-Disposition: attachment`.

---

## 6. Frontend Workspace, Charts & Skeleton Architecture

- **Workspace Container**: `apps/web/src/app/(dashboard)/analytics/page.tsx` keeps `#activity` embedded anchor (`RecentActivitySection`) with smooth scroll/focus handling on `/analytics#activity`, syncs selected tab in `?tab=` query param, and uses a horizontal scrollable tablist (`overflow-x-auto`) on narrow screens (`390px`, `768px`).
- **Tenant/Role Cache Isolation**: Every TanStack Query key (`analyticsFilters`, `analyticsOverview`, `analyticsAttendance`, `analyticsVisits`, `analyticsAssignments`, `analyticsWorkforce`, `analyticsCustomers`, `analyticsPlatform`, `analyticsPlatformOrgs`, `analyticsPlatformAiAdmin`, `analyticsActivity`) embeds `[user.id, user.role, user.organizationId, ...]`. Section errors are isolated: an `/activity` failure renders an inline `ErrorState` with Retry inside the Activity section without unmounting Analytics KPIs or charts.
- **Filter Bar (`analytics-filters.tsx`)**:
  - Replaces narrow `lg:grid-cols-6` columns (which clipped `"All Authorized Teams"` -> `"All Authorized T..."`, `UX-002`) with spacious `sm:grid-cols-2 lg:grid-cols-4` grids, reusable accessible `<Select />`, searchable `VisitEntityPicker` comboboxes for `Employee` and `Customer` (`UX-019`, with explicit disclosure when lists are truncated at `250`), dependent team->employee filter reset, client-side date validation feedback, and collapsible mobile filter drawer toggle (`UX-013`) at `<lg:`.
- **Charts (`charts-theme.ts` + 7 tab modules)**:
  - Unified palette, tooltips, and grids via `charts-theme.ts`.
  - Animations disabled (`isAnimationActive={false}`) for crisp deterministic rendering.
  - **Single-day / single-point visibility**: `isSingleDayRange` / `hasSinglePlottedPoint` switches daily `<Line />` dot visibility from hidden (`false`) to `{ r: 5, fill, stroke: '#FFFFFF', strokeWidth: 2 }` so single-day presets (`Today`) never appear blank.
  - **Dual-axis separation**: `VisitsAnalyticsTab` separates raw visit count bars (left axis) from `Verification Rate %` line (right `0–100%` axis), fixing prior scale distortion.
  - **No `NaN` / `0` fabrication**: `KpiStatCard` displays `'—'` when rate denominators are empty (`isUnavailable`).
- **Synchronized Skeletons (`skeleton-presets.tsx`, `analytics/loading.tsx`)**:
  - `PlatformAnalyticsSkeleton` matches `SUPER_ADMIN` governance layout (`header + simplified date filter + 6 KPI cards + role bar chart + org table`).
  - `AnalyticsSectionSkeleton` matches operational filter grid + KPI cards + 2 chart cards + breakdown table.

---

## 7. Performance Notes & Remaining Limitations

- **Indexed Query Latency**: Existing PostgreSQL indexes (31 indexes across `attendance`, `visits`, `assignments`, `customers`, `users`, `teams`) keep 30-day operational endpoints fast (`< 100ms` cold local latency, `< 30ms` warmed): see `docs/analytics/data-accuracy-verification.md` and `docs/performance-benchmarks.md`.
- **Filter Dropdown Scale Cap**: `/analytics/filters` caps `employees` and `customers` at `250` active rows. While adequate for current organization sizes (`<= 50` agents, `<= 150` customers per org), Phase 2C.5 server-side filter search will remove that ceiling for multi-thousand customer deployments.
- **No GPS Distance Metrics**: GPS route points (`gps_points = 0`), odometer travel distances, and route reconstruction remain strictly out of scope until the dedicated GPS Intelligence phase.
- **Legacy Playwright Harness**: `apps/web/tests/e2e/auth-and-intelligence.spec.ts` targets an unprovisioned port `:3010` mock-AI fixture harness (`Not Run` in this phase).
