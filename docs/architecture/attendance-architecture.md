# TraceMind — Attendance Architecture & Team Leader Web Extension

Established during **Phase 2C.3.5A**, this document defines the unified attendance model across **Field Agents (mobile)** and **Team Leaders (web)** while preserving multi-tenant authorization, server-authoritative clock integrity, and operational analytics boundaries.

---

## 1. Role & Platform Access Matrix

| Role | Self Punch-In / Out | Self Attendance Read | Organizational / Team Read | Client Platform Restriction |
| --- | --- | --- | --- | --- |
| `SUPER_ADMIN` | Denied (`403`) | Denied (`403`) | Denied (`403`) | Platform Governance only (zero tenant attendance access) |
| `ORGANIZATION_ADMIN` | Denied (`403`) | N/A | All `TEAM_LEADER` + `FIELD_AGENT` records in own org (`role`, `teamId`, `userId`, date, status filters) | Web (`web` only) |
| `TEAM_LEADER` | Authorized (`attendance:write`) | Authorized (`scope=self`, `GET /attendance/me/today`) | Assigned team `FIELD_AGENT` records only (`scope=team`); other Team Leaders denied (`403`) | Web (`web` only for self punch-in/out) |
| `FIELD_AGENT` | Authorized (`attendance:write`) | Authorized (own records only) | Denied (`403`) | Mobile (`mobile` only; web blocked at login & guards) |

### RBAC Migration
Migration [20261219160000_team_leader_attendance_and_accuracy/migration.sql](../../apps/api/prisma/migrations/20261219160000_team_leader_attendance_and_accuracy/migration.sql):
- Idempotently ensures `attendance:write` permission exists and grants it to all `TEAM_LEADER` role records (`SUPER_ADMIN` untouched with strictly 8 `platform:*` codes).
- Synchronized in [apps/api/src/modules/auth/role-defaults.ts](../../apps/api/src/modules/auth/role-defaults.ts).

---

## 2. Database Storage & Schema Extension

TraceMind reuses the single `Attendance` model (`attendance` table) for both `FIELD_AGENT` and `TEAM_LEADER` shifts:
- Separate punch-in and punch-out fields:
  - `punch_in_at`, `punch_in_lat`, `punch_in_lng`, `punch_in_location` (`geography(Point, 4326)`)
  - `punch_out_at`, `punch_out_lat`, `punch_out_lng`, `punch_out_location` (`geography(Point, 4326)`)
- **Minimal Nullable Accuracy Extension**:
  - `punch_in_accuracy_m DOUBLE PRECISION` (`punchInAccuracyM Float?`)
  - `punch_out_accuracy_m DOUBLE PRECISION` (`punchOutAccuracyM Float?`)
  - Both columns are nullable so historical records and legacy clients remain 100% valid.
- **No GPS Telemetry Creation**: Attendance actions never write to `gps_points`, never invoke `watchPosition()`, and never call external routing/geocoding APIs.

---

## 3. Backend Validation & Business Rules

Implemented in [apps/api/src/modules/attendance/attendance.module.ts](../../apps/api/src/modules/attendance/attendance.module.ts), [attendance.service.ts](../../apps/api/src/modules/attendance/attendance.service.ts), and [dto/attendance.dto.ts](../../apps/api/src/modules/attendance/dto/attendance.dto.ts):

1. **Endpoints**:
   - `GET /api/v1/attendance`: Role-scoped listing supporting `scope=self|team|all` (`TEAM_LEADER`), `role=TEAM_LEADER|FIELD_AGENT` (`ORGANIZATION_ADMIN`), `teamId`, `userId`, `status`, `startDate`, `endDate`, `incompleteOnly`, `sortBy` (`attendanceDate` | `punchInAt` | `totalMinutes`), and `search` (`startDate > endDate` rejected with `400`).
   - `GET /api/v1/attendance/me/today`: Returns today's attendance state for the authenticated `TEAM_LEADER` or `FIELD_AGENT` using the organization's configured timezone (`formatDateKeyInTimezone`).
   - `GET /api/v1/attendance/:id`: Role-scoped detail view (allows `TEAM_LEADER` self record OR assigned team Field Agent records only).
   - `POST /api/v1/attendance/punch-in` & `POST /api/v1/attendance/punch-out`: Uses authenticated `actor.id`; rejects arbitrary `userId` (`forbidNonWhitelisted`), checks active user & active organization status in PostgreSQL, enforces `TEAM_LEADER` on `web` and `FIELD_AGENT` on `mobile`.
2. **Server-Authoritative Timestamps & Timezone Rules**:
   - `punchInAt` and `punchOutAt` are computed strictly from `new Date()` on the server; client-supplied `recordedAt` is ignored and `locationTimestamp` is recorded purely as non-authoritative audit metadata.
   - Attendance date key (`attendanceDate`) and `LATE` threshold (`localHour > org.workdayStartHour`) are evaluated in the organization's configured `timezone`.
   - Shifts under `240` minutes (`< 4 hours`) transition `status` to `HALF_DAY` upon punch-out.
3. **Concurrency Protection**:
   - Transactions + PostgreSQL `@@unique([organizationId, userId, attendanceDate])` (`P2002` mapped to `409 ConflictException`) prevent duplicate daily punch-ins under concurrent requests, and `punchOut` claims `updateMany({ where: { id, punchOutAt: null } })` atomically so concurrent punch-out requests return `409 ConflictException` without duplicate audit events.
4. **Known Overnight Shift Limitation**:
   - `Attendance` indexes one row per `(organizationId, userId, attendanceDate)` in the organization timezone without a dedicated shift-schedule engine; therefore shifts crossing local midnight are treated as separate calendar dates until a future shift-schedule module is introduced.

---

## 4. Web Geolocation Capture & UI Integration

- **Hook**: [apps/web/src/hooks/use-browser-geolocation.ts](../../apps/web/src/hooks/use-browser-geolocation.ts) uses one-time `navigator.geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 })` triggered strictly on button click.
- **Validation & Failure Handling**: Rejects unsupported browsers, non-HTTPS contexts (outside localhost), permission denial (`PERMISSION_DENIED`), unavailable positions (`POSITION_UNAVAILABLE`), timeouts (`TIMEOUT`), and invalid coordinates/accuracy with explicit retry UI and zero fabricated fallback / IP location.
- **Limitation Disclosure**: Both UI and docs explicitly disclose that single-point browser geolocation is approximate and does not guarantee physical site presence or prevent client spoofing.
- **Frontend Screens**:
  - Team Leader Dashboard [team-leader-dashboard.tsx](../../apps/web/src/features/dashboard/team-leader-dashboard.tsx) embeds [MyAttendanceCard](../../apps/web/src/features/dashboard/my-attendance-card.tsx) (`Today` status, times, coordinates/accuracy, elapsed open timer vs finalized duration, location state, retry error, stale-refresh protection, and link to `/attendance?view=self`).
  - [AttendancePage](../../apps/web/src/app/(dashboard)/attendance/page.tsx) separates `Team Attendance` (`scope=team`) and `My Attendance` (`scope=self`) for Team Leaders, consumes `/api/v1/analytics/attendance` KPIs (distinct from `My Attendance`), exposes org-timezone daily/historical presets, collapsible mobile filters, searchable employee filtering, and [AttendanceDetailDrawer](../../apps/web/src/features/attendance/attendance-detail-drawer.tsx) + [AttendanceLocationMap](../../apps/web/src/features/attendance/attendance-location-map.tsx) (dual markers without route lines).

---

## 5. Analytics & Intelligence Population Separation

Implemented in [apps/api/src/modules/analytics/analytics.service.ts](../../apps/api/src/modules/analytics/analytics.service.ts) and [anomaly-detection-engine.service.ts](../../apps/api/src/modules/intelligence/anomaly-detection-engine.service.ts):
- Operational Analytics (`getExecutiveOverview`, `getAttendanceAnalytics`, `getWorkforcePerformance`, `buildTeamComparisons`, `buildOrganizationComparisons`), Briefings, Intelligence Reports, and Anomaly Detection explicitly scope attendance queries to `FIELD_AGENT` populations (`employees.map(e => e.id)`).
- Adding historical or live `TEAM_LEADER` attendance records never inflates or distorts Field Agent KPI denominators, punctuality rates, or triggers Field Agent workload/visit/attendance anomalies against Team Leaders.
