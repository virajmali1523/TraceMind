# TraceMind — Platform Governance & Operational Access Separation Model

Established in **Phase 2C.3.4A**, this document defines the strict multi-tenant authorization boundary separating **Platform Governance** (`SUPER_ADMIN`) from **Organization Operations** (`ORGANIZATION_ADMIN`, `TEAM_LEADER`, `FIELD_AGENT`).

---

## 1. Core Architectural Principle

TraceMind preserves the four-role hierarchy (`SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`, `FIELD_AGENT`), but **does not grant unrestricted operational permission inheritance to `SUPER_ADMIN`**:

1. **Platform Governance Domain (`SUPER_ADMIN`)**
   - Manages client organizations (`provisioning`, `activation`, `suspension`), the global user directory, administrative hierarchy structure (identities and org/team membership counts only), aggregated platform growth/role distribution analytics, AI infrastructure telemetry/quotas/queue health, and platform/authentication governance audit events.
   - Zero access to private tenant operational data (`customers`, `assignments`, `attendance`, `visits`, `visit_evidences`, `gps_points`, `activity_events`, tenant operational analytics, `Ask TraceMind` conversations, operational briefings, operational anomalies, smart recommendations, intelligence reports/exports, `/operations` WebSocket rooms, or organization-scoped operational notifications).
2. **Organization Operations Domain (`ORGANIZATION_ADMIN`, `TEAM_LEADER`, `FIELD_AGENT`)**
   - `ORGANIZATION_ADMIN`: Full operational, analytics, workforce, team, customer, assignment, read-only attendance (across `TEAM_LEADER` & `FIELD_AGENT` within own org), visit verification, and tenant-scoped AI intelligence visibility strictly inside their own organization (`organizationId`).
   - `TEAM_LEADER`: Team-scoped workforce, visit review, analytics, and team-scoped AI intelligence strictly within their assigned team(s), plus self web attendance (`attendance:write` via browser geolocation and `scope=self` / `/attendance/me/today`) separated from `scope=team` Field Agent attendance.
   - `FIELD_AGENT`: Mobile-only client access; strictly blocked (`403`) on web login, refresh, and web-only routes; mobile self attendance preserved (`platform = 'mobile'`).

---

## 2. Guard & RBAC Permission Matrix

### Guards (`apps/api/src/common/guards/`)
- **`RolesGuard`**: Strictly enforces `@Roles(...)` without any `SUPER_ADMIN` bypass.
- **`PermissionsGuard`**: Strictly checks both all-required `@RequirePermissions(...)` and any-of `@RequireAnyPermissions(...)` against the authenticated user's role permissions without any `SUPER_ADMIN` bypass.

### `SUPER_ADMIN` Scoped Permissions (`SYSTEM_ROLE_PERMISSIONS`)
Defined in [packages/shared-types/src/auth.ts](../../packages/shared-types/src/auth.ts) and [apps/api/src/modules/auth/role-defaults.ts](../../apps/api/src/modules/auth/role-defaults.ts), synchronized across every `SUPER_ADMIN` role row in PostgreSQL by migrations [20261219140000_platform_governance_separation/migration.sql](../../apps/api/prisma/migrations/20261219140000_platform_governance_separation/migration.sql) and [20261219143000_reconcile_all_super_admin_roles/migration.sql](../../apps/api/prisma/migrations/20261219143000_reconcile_all_super_admin_roles/migration.sql):

- `PERMISSIONS.PLATFORM_ORGANIZATIONS_READ`
- `PERMISSIONS.PLATFORM_ORGANIZATIONS_WRITE`
- `PERMISSIONS.PLATFORM_USERS_READ`
- `PERMISSIONS.PLATFORM_ANALYTICS_READ`
- `PERMISSIONS.PLATFORM_SETTINGS_READ`
- `PERMISSIONS.PLATFORM_SETTINGS_WRITE`
- `PERMISSIONS.PLATFORM_AUDIT_READ`
- `PERMISSIONS.PLATFORM_AI_ADMIN_READ`

### Endpoint Access Boundaries

| Module / Route Group | `SUPER_ADMIN` | `ORGANIZATION_ADMIN` | `TEAM_LEADER` | `FIELD_AGENT` (Mobile) |
| :--- | :---: | :---: | :---: | :---: |
| `/platform/organizations`, `/platform/users`, `/platform/hierarchy`, `/platform/analytics` | `200` (governance-only, no visit/operational counts) | `403` | `403` | `403` |
| `/analytics/platform` | `200` (`summary`, `organizationGrowth`, `userGrowth`, `roleDistribution`, `organizationSummaries`) | `403` | `403` | `403` |
| `/intelligence/admin/overview`, `/intelligence/status`, `/intelligence/smoke-test` | `200` (platform AI quotas, queue health & diagnostics) | `403` (`admin/overview`, `smoke-test`) / `200` (`status`) | `403` (`admin/overview`, `smoke-test`) / `200` (`status`) | `403` |
| `/audit` | `200` (`platform.*` & `auth.*` actions only; `beforeState`/`afterState` omitted) | `200` (org-scoped) | `403` | `403` |
| `/notifications` | `200` (`organizationId: null` system notices only; operational prefixes excluded) | `200` (org-scoped) | `200` (team/actor-scoped) | `200` (self-scoped) |
| `/customers`, `/assignments`, `/visits`, `/visits/*/evidences/*/file`, `/gps/routes`, `/activity` | `403` | `200` | `200` (team-scoped) | `200` (mobile endpoints) / `403` (web-only) |
| `/attendance`, `/attendance/:id` | `403` | `200` (org `TEAM_LEADER` & `FIELD_AGENT` read + role filter) | `200` (`scope=self` own rows; `scope=team` led Field Agents only) | `200` (own rows only) / `403` (web routes) |
| `/attendance/me/today`, `/attendance/punch-in`, `/attendance/punch-out` | `403` | `403` (read-only attendance management) | `200` (strictly `web` platform, self-only, browser geolocation + accuracy required) | `200` (strictly `mobile` platform, self-only) |
| `/organizations/hierarchy`, `/users`, `/teams` | `403` | `200` | `200` (team-scoped) | `403` |
| `/analytics/overview`, `/analytics/filters`, `executive-overview`, `attendance`, `visits`, `assignments`, `workforce`, `customers`, `export` | `403` | `200` | `200` (team-scoped) | `403` |
| `/intelligence/query`, `/conversations*`, `/briefings*`, `/anomalies*`, `/recommendations*`, `/reports*` | `403` | `200` | `200` (team-scoped) | `403` |
| `/intelligence/internal/tools/execute` (`AIExecutionContextService` / `InternalToolExecutionGuard`) | `403` (`allowedTools = []`) | `200` (signed request context) | `200` (signed team context) | `403` |
| WebSocket `/operations` (`OperationsGateway`) | Disconnected immediately | Connected (`org:${organizationId}`) | Connected (`org:${organizationId}`) | Disconnected |

---

## 3. Fail-Closed Service & Historical AI Protection

- **Service-Layer Guards**: Operational services (`CustomersService`, `AssignmentsService`, `AttendanceService`, `VisitsService`, `OrganizationsService`, `AnalyticsService`, `IntelligenceService`, `AIConversationService`, `AIBriefingService`, `AIAnomalyService`, `AIRecommendationService`, `AIReportService`) explicitly throw `ForbiddenException` for `SystemRole.SUPER_ADMIN`, preventing forged stale JWT claims (such as an injected `orgId`) from accessing tenant records.
- **Background AI Schedules**: `20261219140000_platform_governance_separation` disables legacy `SUPER_ADMIN` / `PLATFORM` briefing and report schedules in `ai_briefing_schedules` and `intelligence_report_schedules` while preserving historical database rows intact; background schedule loaders fail closed (`return null`) when schedule role/scope belongs to `SUPER_ADMIN`.
- **Frontend Shell & Routes**:
  - `apps/web/src/lib/navigation.ts` hides operational routes and `/intelligence` for `SUPER_ADMIN`.
  - `apps/web/src/components/layout/app-shell.tsx` redirects `SUPER_ADMIN` away from `/workforce`, `/customers`, `/assignments`, `/attendance`, `/visits`, `/live-tracking`, and `/intelligence` to `/dashboard` without mounting children or firing operational queries.
  - `SuperAdminDashboard` renders purely governance metrics, `Organization Growth Over Time`, `Platform Role Distribution`, `Organization Directory Summary`, `AI Infrastructure & Quotas`, and `Recent Platform Audit Trail`.

---

## 4. Automated Verification Coverage

- **Backend Jest E2E**: [apps/api/test/platform-governance.e2e-spec.ts](../../apps/api/test/platform-governance.e2e-spec.ts) (`403` across all operational & AI routes, forged `orgId` token rejection, clean governance projections, internal tool rejection, `/operations` WebSocket disconnect, and OA/TL/FA boundaries).
- **Playwright Browser E2E**: [apps/web/tests/e2e/dashboard.spec.ts](../../apps/web/tests/e2e/dashboard.spec.ts) and [apps/web/tests/e2e/shell-navigation.spec.ts](../../apps/web/tests/e2e/shell-navigation.spec.ts) verify `SUPER_ADMIN` fires zero operational API calls, hides operational links, and redirects restricted routes cleanly.
