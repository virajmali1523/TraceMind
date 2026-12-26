# TraceMind — Independent Database SQL vs API Metric Reconciliation (Phase 2C.3.19)

**Date**: 2026-12-26
**Script Verified**: `verify_sql_reconciliation_2c3_19.ts` (Direct PostgreSQL `psql` / `$queryRawUnsafe` vs compiled `dist/main.js` HTTP endpoints)
**Total Assertions**: **`537` independent SQL-vs-API comparisons — `537 PASS`, `0 FAIL` (`0` variance)**

---

## 1. Environments, Organizations & Timezones Reconciled

| Actor / Scope | Organization | IANA Timezone | Presets / Ranges Tested |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` (`viraj@gmail.com`) | Platform Governance | `UTC` | `last_30_days` |
| `ORGANIZATION_ADMIN` (`demo.org@gmail.com`) | Apex Realty Field Operations | `America/New_York` | `today`, `yesterday`, `last_7_days`, `last_30_days`, `this_month`, `last_month`, `custom` (`2026-11-15..2026-12-15`), **empty range** (`2024-01-01..2024-01-05`) |
| `TEAM_LEADER` (`demo.tl1@gmail.com`) | Apex Realty (Team 1 scoped) | `America/New_York` | `last_30_days`, `today`, **empty range** (`2024-01-01..2024-01-05`) |
| `ORGANIZATION_ADMIN` (`orgb.admin@gmail.com`) | Summit Property Inspections | `Asia/Kolkata` | `today`, `last_7_days`, `last_30_days`, `this_month`, `last_month`, `custom` (`2026-11-15..2026-12-15`) |

---

## 2. Explicit Metric Semantics & Reconciled Boundaries

1. **Field Agent Analytics vs Directory Attendance Scope**:
   - `/api/v1/analytics/attendance` and `/api/v1/analytics/executive-overview` (`attendanceScope: "FIELD_AGENT"`) aggregate **active `FIELD_AGENT` users only** (`Apex Realty FA = 1,026` total rows).
   - `/api/v1/attendance` directory exposes both `TEAM_LEADER` self-attendance (`3` historical rows on Apex Realty) and `FIELD_AGENT` attendance (`1,026 + 3 = 1,029` rows) for authorized Organization Admins.
   - This explains the previously noted delta (`3` rows on Apex Realty, `2,362` rows across all `7` orgs database-wide) cleanly with **`0` variance** when joining `users` + `roles`.
2. **Executive Overview Backlog vs Assignments Tab Overdue Count**:
   - `GET /api/v1/analytics/executive-overview` returns **point-in-time** `overdueAssignments` (`25` open overdue in Apex Realty) across all non-terminal backlog (`PENDING`, `ASSIGNED`, `IN_PROGRESS` where `due_at < NOW()`).
   - `GET /api/v1/analytics/assignments` returns **`overdueCount` within the selected `created_at` period cohort** (`0` for `today` / empty ranges, `15` for `2026-11-15..2026-12-15` in Apex Realty; `7` for Summit `2026-11-15..2026-12-15`).
3. **Geofence Not-Evaluated Semantics vs UI Compliance**:
   - When `distance_from_site_m IS NULL`, visits are classified as `NOT_EVALUATED` (`geofenceNotEvaluatedCount`) rather than geofence compliance failure.
   - `/visits` KPI card (`apps/web/src/app/(dashboard)/visits/page.tsx`) now displays `—` (`isUnavailable`) when `geofenceEvaluatedCount === 0`, preventing misleading `0.0%` failure framing on unevaluated periods.
4. **Missing Attendance vs Explicit `ABSENT`**:
   - Days without attendance rows remain tracked as `missingDays = calendarDaysInRange - recordedDays` rather than fabricated `ABSENT` records.
5. **DST Transition Support**:
   - Validated in `analytics-date.util.spec.ts` (`computeNextBriefingRunAt` across `America/New_York` `2026-03-08` spring-forward `-05:00 -> -04:00` and `2026-11-01` fall-back `-04:00 -> -05:00`) alongside `round1`/whole-second `getTimezoneOffsetMs`.

---

## 3. Domain Reconciliation Summary (`537 / 537 PASS`)

| Domain Verified | SQL vs Live API Checks | Outcome |
| :--- | :--- | :---: |
| **Platform Governance** (`/analytics/platform`) | `organizations=7`, `users=191`, `superAdmins=2`, `orgAdmins=9`, `teamLeaders=23`, `fieldAgents=157`, `teams=22` | **PASS** (`0` delta) |
| **Executive Overview** (`/analytics/executive-overview`) | `attendanceRate.current`, `attendanceRate.previous` (incl. `null` on empty previous periods), `completedVisits`, `pendingAssignments`, `overdueAssignments` | **PASS** (`0` delta) |
| **Attendance** (`/analytics/attendance` + `/attendance`) | `totalRecorded`, `presentRecords`, `lateRecords`, `halfDayRecords`, `absentRecords`, `incompleteRecords`, `attendanceRate`, `avgWorkingMinutes`, `missingDays`, OA Directory TL+FA scope (`1,029`) | **PASS** (`0` delta) |
| **Visits & Geofence** (`/analytics/visits`) | `totalVisits`, `completedVisits`, `cancelledVisits`, `verifiedVisits`, `visitVerificationRate`, `geofenceEvaluatedCount`, `geofenceNotEvaluatedCount`, `withinGeofenceCount`, `geofenceComplianceRate` | **PASS** (`0` delta) |
| **Assignments** (`/analytics/assignments`) | `totalAssignments`, `completedCount`, `cancelledCount`, `completionRate`, `overdueCount` (cohort) | **PASS** (`0` delta) |
| **Customers & Workforce** (`/analytics/customers`, `/analytics/workforce`) | `totalCustomers` (`deleted_at IS NULL`), `employeeScorecards.length` | **PASS** (`0` delta) |
| **Intelligence & Notifications** | Apex `anomalies=26`, `recommendations=37`, `briefings`, `reports`, OA `unreadCount` | **PASS** (`0` delta) |
