# TraceMind — Analytics Data Accuracy & SQL Reconciliation Verification (Phase 2C.3.11)

This document records the direct PostgreSQL SQL vs live Analytics API reconciliation performed against the populated local development database (`tracemind_db`) during Phase 2C.3.11, including root-cause explanations and verification of all fixed metric discrepancies.

---

## 1. Environment & Dataset Snapshot Verified

- **API Target**: `http://localhost:4000/api/v1` (production NestJS build `start:prod`)
- **Database**: `tracemind_db` (`PostgreSQL + PostGIS`)
- **Reconciled Accounts**:
  - `demo.org@gmail.com` — **Apex Realty Field Operations** (`ORGANIZATION_ADMIN`, timezone `America/New_York`)
  - `demo.tl1@gmail.com` — **Apex Realty Team 1** (`TEAM_LEADER`, `4` team memberships across `teams` led by actor)
  - `viraj@gmail.com` — **TraceMind Platform Owner** (`SUPER_ADMIN`, platform `UTC` scope)
- **Window Verified**: `preset=last_30_days` -> `America/New_York` (`2026-11-21` to `2026-12-20`, UTC bounds `2026-11-21T05:00:00.000Z` to `2026-12-21T04:59:59.999Z`).

---

## 2. Historical `751 vs 748` Attendance Discrepancy Root Cause

During Phase 2C.3.5A/2C.3.10 reviews, raw PostgreSQL `SELECT COUNT(*) FROM attendance WHERE ...` queries returned `3` higher counts (e.g., `751` vs `748` in Apex Realty over historical windows) than `GET /api/v1/analytics/attendance`:

1. **Team Leader Self-Attendance Records (`TEAM_LEADER` role)**:
   - Direct SQL count on `attendance` over `Apex Realty Field Operations` (`2026-11-21..2026-12-20`):
     - `FIELD_AGENT`: **`166`**
     - `TEAM_LEADER`: **`3`** (`166 + 3 = 169` unfiltered rows)
   - Across the full database (`24,033` total rows):
     - `FIELD_AGENT`: `21,671` (`17,017 PRESENT`, `2,230 LATE`, `1,274 ABSENT`, `1,150 HALF_DAY`)
     - `TEAM_LEADER`: `2,362` (`1,878 PRESENT`, `228 LATE`, `112 ABSENT`, `144 HALF_DAY`)
   - **Explanation**: `AnalyticsService` intentionally restricts operational metrics to active `FIELD_AGENT` staff (`buildEmployeeWhere`: `role.systemRole = 'FIELD_AGENT'`, `deletedAt IS NULL`). Raw SQL omitting `JOIN users / roles` + `system_role = 'FIELD_AGENT'` includes `TEAM_LEADER` web attendance rows (exact delta of `3` on Apex Realty windows).
2. **Whole-Second Timezone Boundary Rounding (Fixed in `analytics-date.util.ts`)**:
   - `getTimezoneOffsetMs` previously computed `(tzDate.getTime() - date.getTime())` using raw sub-second milliseconds, causing `localBoundaryToUtc(..., true)` (for example `23:59:59.999`) to drift `-999ms` (`endUtc = .998Z`) for non-UTC organizations (`America/New_York`, `Asia/Kolkata`). Rounding `date` to whole UTC seconds makes `endUtc` exact (`.999Z`).
3. **Overview UTC vs Organization Timezone (Fixed in `analytics.service.ts`)**:
   - `GET /analytics/overview` previously used server UTC midnight (`setUTCHours(0,0,0,0)`), whereas `/analytics/executive-overview` and `/analytics/attendance` used `organization.timezone`. `getOverview` now uses `resolveAnalyticsDateWindow({ preset: 'today', timezone })`.

---

## 3. Live PostgreSQL SQL vs API Reconciliation (`last_30_days`)

All numbers below were measured after applying Phase 2C.3.11 backend fixes and restarting the NestJS production build:

| Scope / Metric | Direct PostgreSQL SQL Result | Live Analytics API Result | Variance |
| :--- | :---: | :---: | :---: |
| **Apex OA — Field Agent Attendance (`2026-11-21..2026-12-20`)** | `166` rows (`FIELD_AGENT`), `3` rows (`TEAM_LEADER` excluded) | `totalRecorded = 166` (`attendanceScope: "FIELD_AGENT"`), `attendanceRate = 97.0%`, `present = 138`, `late = 17`, `halfDay = 6`, `absent = 5`, `incomplete = 3` | **`0`** |
| **Apex OA — Assignments (`2026-11-21..2026-12-20`)** | `PENDING = 5`, `ASSIGNED = 10`, `IN_PROGRESS = 10`, `COMPLETED = 7`, `CANCELLED = 1` (`total = 33`) | `totalAssignments = 33`, `pending = 5`, `assigned = 10`, `inProgress = 10`, `completed = 7`, `cancelled = 1`, `completionRate = 21.9%` (`7/32`) | **`0`** |
| **Apex OA — Visits (`2026-11-21..2026-12-20`)** | Verified directly against `visits` (`52` total; `33` completed) | `totalVisits = 52`, `scheduled = 9`, `checkedIn = 0`, `completed = 33`, `missed = 2`, `cancelled = 8`, `verified = 19`, `flagged = 4`, `rejected = 5`, `pendingVerification = 24`, `visitCompletionRate = 75%` (`33/44`), `visitVerificationRate = 57.6%` (`19/33`) | **`0`** |
| **Apex OA — Geofence Evaluation (`2026-11-21..2026-12-20`)** | All `33` completed Apex visits in 30d had `check_in_lat IS NULL` & `distance_from_site_m IS NULL` | `geofenceEvaluatedCount = 0`, `geofenceNotEvaluatedCount = 33`, `geofenceNoCheckInCoordsCount = 33`, `geofenceOutsideCount = 0`, `geofenceComplianceRate = 0` (rendered as `Not Evaluated` / `—` in UI) | **`0`** |
| **Global DB Visits Geofence Distribution (`18,833` active rows)** | `EVALUATED_WITHIN = 15,450`, `EVALUATED_OUTSIDE = 70`, `NO_COORDS_AT_ALL = 174`, `NON_CHECKED_STATUS = 3,139` (`18,833` sum) | Matches `distanceFromSiteM !== null` evaluated semantics across `/visits` and `/analytics/visits` | **`0`** |
| **Apex TL1 — Overview (`last_30_days`)** | `tl1MemberCount = 4` (including `3` `FIELD_AGENT` + `TEAM_LEADER` self where applicable); `9` pending, `9` verified, `2` flagged, `1` rejected over eligible cohort | `totalEmployees = 3` (`FIELD_AGENT`), `activeEmployees = 3`, `attendanceRate = 100.0%`, `completedVisits = 13`, `visitVerificationRate = 69.2%` (`9/13`), `assignmentCompletionRate = 9.1%`, `pendingAssignments = 10`, `overdueAssignments = 4` | **`0`** |
| **Super Admin — Platform Analytics (`last_30_days`)** | `7` orgs, `191` users (`2 SA`, `9 OA`, `23 TL`, `157 FA`), `22` teams | `totalOrganizations = 7` (`7` active, `0` suspended), `totalUsers = 191`, `totalSuperAdmins = 2`, `totalOrgAdmins = 9`, `totalTeamLeaders = 23`, `totalEmployees = 157`, `totalTeams = 22` | **`0`** |

---

## 4. Reproducible Verification Script & Database Index Inventory

- **PostgreSQL Index Count**: `31` verified indexes across `attendance`, `visits`, `assignments`, `customers`, `users`, `teams`.
- **Reconciled API Latency (`last_30_days`, localhost production build)**:
  - `GET /analytics/filters`: `84.1 ms` (`5,878 B`)
  - `GET /analytics/executive-overview`: `95.5 ms` (`6,682 B`, `18.6 ms` when team-scoped)
  - `GET /analytics/attendance`: `72.0 ms` (`6,772 B`)
  - `GET /analytics/visits`: `26.2 ms` (`5,642 B`)
  - `GET /analytics/assignments`: `29.5 ms` (`4,285 B`)
  - `GET /analytics/workforce`: `12.6 ms` (`4,052 B`)
  - `GET /analytics/customers`: `8.1 ms` (`10,809 B`)
  - `GET /analytics/export`: `9.3 ms` (`871 B`)
  - `GET /analytics/platform`: `8.4 ms` (`2,969 B`)
- **Automated Backend Regression Proof**:
  - `apps/api/src/modules/analytics/analytics-date.util.spec.ts` (`5/5 PASS`, including whole-second DST boundary check)
  - `apps/api/src/modules/analytics/analytics.service.spec.ts` (`5/5 PASS`, testing empty-denominator `null` comparison, `getOverview` org timezone boundary, geofence missing-coord vs outside separation, workforce eligible-visit verification denominator, CSV formula-injection guard, and platform `totalSuperAdmins` reconciliation)
  - `apps/api/test/analytics.e2e-spec.ts` (`5/5 PASS`)
