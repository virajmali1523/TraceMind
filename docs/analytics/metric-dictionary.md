# TraceMind — Analytics Metric Dictionary (Phase 2C.3.11)

This dictionary defines every metric rendered in the TraceMind `/analytics` workspace and returned by `/api/v1/analytics/*`, including its exact data source, mathematical formula, denominator, filter/timezone rules, and missing-data handling.

---

## 1. Executive Overview (`/analytics/executive-overview` -> `Overview` Tab)

**Population**: Active `FIELD_AGENT` users within authorized org/team/employee scope (`attendanceScope: 'FIELD_AGENT'`).  
**Date Boundaries**: Organization timezone (`user.organization.timezone`, fallback `UTC`).

| Metric | Source Table(s) | Formula / Logic | Numerator / Denominator | Date Field | Missing-Data / Edge Handling | Prev-Period Comparison |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Field Workforce** (`totalEmployees`) | `users`, `team_members` | Count of `FIELD_AGENT` users matching filter scope (`deletedAt IS NULL`) | Point-in-time count | Snapshot (no date filter) | N/A | `previous: null`, `direction: 'na'` |
| **Active Agents** (`activeEmployees`) | `users`, `team_members` | Subset of `totalEmployees` with `status = 'ACTIVE'` | Point-in-time count | Snapshot | Subcaption shows `X% active` or `'—'` when `totalEmployees = 0` | `previous: null`, `direction: 'na'` |
| **Attendance Rate** (`attendanceRate`) | `attendance` | `(PRESENT + LATE + HALF_DAY) / totalRecorded × 100` | Attended / Total `attendance` rows (`ABSENT` included in denom) | `attendance.attendanceDate` (`@db.Date`) | When `totalRecorded = 0`, UI renders `'—'` (`No data`) instead of `0%` | Equal-length previous period (`na` if either period has `0` records) |
| **Completed Visits** (`completedVisits`) | `visits` | Count of visits with `status = 'COMPLETED'` | Visit count | `visits.createdAt` (org TZ UTC range) | Returns `0` count when zero matching visits | Equal-length previous period (`delta`, `deltaPercent`) |
| **Visit Verification Rate** (`visitVerificationRate`) | `visits` | `VERIFIED / (CHECKED_IN + COMPLETED) × 100` | Verified visits / Checked-in or Completed visits | `visits.createdAt` | Shows `'—'` when eligible denom `= 0` (`visitEligibleForVerification = 0`) | `na` when previous or current eligible denom `= 0` |
| **Assignment Completion Rate** (`assignmentCompletionRate`) | `assignments` | `COMPLETED / (totalAssignments - CANCELLED) × 100` | Completed assignments / Non-cancelled assignments | `assignments.createdAt` | Shows `'—'` when non-cancelled denom `= 0` (`assignmentEligible = 0`) | `na` when previous or current non-cancelled denom `= 0` |
| **Open Workload** (`pendingAssignments`) | `assignments` | Point-in-time count where `status IN ('PENDING','ASSIGNED','IN_PROGRESS')` matching customer/team/agent filters | Point-in-time open backlog | Snapshot | Always current open state regardless of period preset | `previous: null`, `direction: 'na'` |
| **Overdue Open Tasks** (`overdueAssignments`) | `assignments` | Subset of Open Workload with `dueDate < now` | Point-in-time overdue count | `assignments.dueDate < now()` | N/A | `previous: null`, `direction: 'na'` |

---

## 2. Workforce Attendance (`/analytics/attendance` -> `Attendance` Tab)

**Population**: Active `FIELD_AGENT` users (`attendanceScope: 'FIELD_AGENT'`). Does **not** mix `TEAM_LEADER` web punch-ins into Field Agent attendance totals.  
**Date Field**: `attendance.attendanceDate` (`[startDateKey, endDateKey]`).

| Metric | Formula | Denominator | Missing-Data Handling |
| :--- | :--- | :--- | :--- |
| **Recorded Days** (`totalRecorded`) | Count of `attendance` rows in range | N/A | Excludes unrecorded days (does not fabricate `ABSENT`) |
| **Present** (`presentRecords`) | `status = 'PRESENT'` | `totalRecorded` | Subtitle shows share of recorded rows |
| **Late** (`lateRecords`) | `status = 'LATE'` | `totalRecorded` | Punctuality compares `PRESENT / (PRESENT + LATE)` |
| **Half Day** (`halfDayRecords`) | `status = 'HALF_DAY'` | `totalRecorded` | Included in attended numerator |
| **Absent** (`absentRecords`) | `status = 'ABSENT'` | `totalRecorded` | Explicit absence records only |
| **Incomplete Punches** (`incompleteRecords`) | `punchInAt IS NOT NULL AND punchOutAt IS NULL` | `totalRecorded` | Highlighted separately for supervisor follow-up |
| **Attendance Rate (%)** (`attendanceRate`) | `(presentRecords + lateRecords + halfDayRecords) / totalRecorded × 100` | `totalRecorded` | Renders `'—'` when `totalRecorded = 0` |
| **Punctuality Rate (%)** (`punctualityRate`) | `presentRecords / (presentRecords + lateRecords) × 100` | `presentRecords + lateRecords` | Renders `'—'` when `present + late = 0` |
| **Avg Shift Duration** (`avgWorkingMinutes`) | Mean `(punchOutAt - punchInAt)` in minutes across records with both timestamps (`> 0` mins) | Valid closed shifts (`totalMinutes / validCount`) | `null` -> UI renders `'—'`, never `0m` when no closed shifts exist |
| **Daily Trend & Agent Breakdown** | Grouped by `attendanceDate` / `agent` | Agent `recordedDays` & `attendanceRate` | Excludes inactive metrics distortion; paginated 20 agents/page |

---

## 3. Visits & Verification (`/analytics/visits` -> `Visits` Tab)

**Population**: Visits by `FIELD_AGENT` staff within org/team/agent/customer scope (`visits.deletedAt IS NULL`).  
**Date Field**: `visits.createdAt` (org TZ UTC range).

| Metric | Formula | Denominator | Missing-Data / Semantics Note |
| :--- | :--- | :--- | :--- |
| **Total Visits** (`totalVisits`) | All non-deleted scoped visits created in period | N/A | Includes `SCHEDULED`, `CHECKED_IN`, `COMPLETED`, `MISSED`, `CANCELLED` |
| **Completed Visits** (`completedVisits`) | `status = 'COMPLETED'` | N/A | Lifecycle state only |
| **Missed / Cancelled** (`missedVisits`, `cancelledVisits`) | Respective lifecycle counts | N/A | Cancelled excluded from Active Outcome denominator |
| **Visit Completion Rate (%)** (`visitCompletionRate`) | `completedVisits / (totalVisits - cancelledVisits) × 100` | `activeOutcomeDenominator` | Renders `'—'` when `activeOutcomeDenominator = 0` |
| **Visit Verification Rate (%)** (`visitVerificationRate`) | `verifiedVisits / (checkedInVisits + completedVisits) × 100` | `verificationEligibleDenominator` | Independent from lifecycle; `'—'` when eligible denom `= 0` |
| **Geofence Evaluated** (`geofenceEvaluatedCount`) | `status IN ('CHECKED_IN','COMPLETED') AND distanceFromSiteM IS NOT NULL` | Subset of eligible visits | Matches `/visits` (`visit-helpers.ts`) |
| **Within / Outside Geofence** (`withinGeofenceCount`, `geofenceOutsideCount`) | Evaluated visits with `isWithinGeofence = true` / `false` | `geofenceEvaluatedCount` | Separated clearly from `geofenceNotEvaluatedCount` |
| **Not Evaluated** (`geofenceNotEvaluatedCount`) | Eligible visits with `distanceFromSiteM IS NULL` | Broken down by `geofenceNoCustomerCoordsCount` and `geofenceNoCheckInCoordsCount` | Prevents false `0%` compliance when coords missing |
| **Geofence Compliance (%)** (`geofenceComplianceRate`) | `withinGeofenceCount / geofenceEvaluatedCount × 100` | `geofenceEvaluatedCount` | UI displays `'—'` / `'Not Evaluated'` when `geofenceEvaluatedCount = 0` |
| **Avg Visit Duration** (`avgCompletedDurationMinutes`) | Mean `(completedAt - checkedInAt)` across visits with both timestamps (`> 0` mins) | Completed visits with valid check-in/out | `null` -> renders `'—'` |
| **Team Comparison Dual-Axis Chart** | Team bars: `Completed Visits` (left integer axis) + line: `Verification Rate %` (right `0–100%` axis) | Per team (`total` vs `checkedIn + completed`) | Avoids mixing raw count and percentage scales on one axis |

---

## 4. Field Assignments (`/analytics/assignments` -> `Assignments` Tab)

**Population**: Non-deleted assignments assigned to `FIELD_AGENT` users within org/team/employee/customer scope.

| Metric | Formula / Definition | Date Field | Missing-Data / Edge Handling |
| :--- | :--- | :--- | :--- |
| **Period Volume** (`totalAssignments`) | All scoped assignments created in range | `assignments.createdAt` | Shows breakdown across 5 statuses (`PENDING`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`) |
| **Completed** (`completedCount`) | `status = 'COMPLETED'` created in range | `assignments.createdAt` | Period-created completion cohort |
| **Active Backlog** | `pendingCount + assignedCount + inProgressCount` within created cohort | `assignments.createdAt` | Shown alongside completion KPI |
| **Completion Rate (%)** (`completionRate`) | `completedCount / (totalAssignments - cancelledCount) × 100` | `assignments.createdAt` | `'—'` when non-cancelled denom `= 0` |
| **Overdue Assignments** (`overdueCount`) | Point-in-time non-terminal (`PENDING`, `ASSIGNED`, `IN_PROGRESS`) with `dueDate < now()` | Snapshot (`dueDate < now()`) | Matches operational urgency regardless of creation preset |
| **Avg Turnaround** (`avgCompletionHours`) | Mean `(completedAt - createdAt)` in hours (`1 decimal` in hrs) across completed assignments | `assignments.createdAt` | `null` -> UI renders `'—'` |

---

## 5. Team & Agent Performance (`/analytics/workforce` -> `Workforce` Tab)

**Population**: Teams & active `FIELD_AGENT` scorecards matching org/team/employee filter.

| Metric | Formula | Denominator | Fix Applied in Phase 2C.3.11 |
| :--- | :--- | :--- | :--- |
| **Team Attendance Rate (%)** | `(PRESENT + LATE + HALF_DAY) / totalRecorded × 100` | Team FA attendance rows | `'—'` if `attendanceRecorded = 0` |
| **Team Completed Visits / Completion Rate** | `completedVisits / nonCancelledVisits × 100` | Team non-cancelled visits | Consistent across tabs |
| **Team & Agent Verification Rate (%)** (`visitVerificationRate`) | `verifiedVisits / (checkedInVisits + completedVisits) × 100` | Eligible visits (`checkedIn + completed`) | Aligned denominator with Overview & Visits (previously used `totalVisits`) |
| **Team & Agent Assignment Completion (%)** | `completedAssignments / (totalAssignments - cancelledAssignments) × 100` | Non-cancelled assignments | Consistent across tabs |

---

## 6. Customer Coverage (`/analytics/customers` -> `Customers` Tab)

**Population**: Non-deleted customers matching org/team/customer scope (for `TEAM_LEADER`, scoped to team-engaged or team-assigned customers).

| Metric | Formula / Logic | Period Rule | Missing-Data / Edge Handling |
| :--- | :--- | :--- | :--- |
| **Customers in Scope** (`totalCustomers`) | Active (`deletedAt IS NULL`) scoped customers | Snapshot / scoped | For `TEAM_LEADER`, counts customers with team visits/assignments |
| **Engaged Customers** (`engagedCustomers`) | Customers with `>= 1` visit OR assignment in period | `visits.createdAt` / `assignments.createdAt` | Renders engagement ratio (`engaged / total`) or `'—'` |
| **Total Visits in Period** (`totalVisitsInPeriod`) | Sum of scoped customer visits created in range | `visits.createdAt` | Excludes deleted visits |
| **Total Assignments in Period** (`totalAssignmentsInPeriod`) | Sum of scoped customer assignments created in range | `assignments.createdAt` | Excludes deleted assignments |
| **Last Visit Date** (`lastVisitAt`) | Most recent `visits.createdAt` (falling back across period/record) per customer | ISO timestamp | UI renders `'No visit recorded'` when `null` |

---

## 7. Platform Governance (`/analytics/platform` -> `Platform` Tab, `SUPER_ADMIN` Only)

**Population**: Cross-platform non-operational metadata (`organizations`, `users`, `teams`). **Zero client operational records accessed.**  
**Date Boundaries**: Platform `UTC` (`timezoneScope: 'PLATFORM_UTC'`).

| Metric | Formula | Denominator / Rule | Scope Notes |
| :--- | :--- | :--- | :--- |
| **Organizations** (`totalOrganizations`) | Count of `organizations` (`deletedAt IS NULL`) | Filtered by `organizationId` when selected | `activeOrganizations` (`status = 'ACTIVE'`), `suspendedOrganizations` (`status = 'SUSPENDED'`) |
| **Total Accounts** (`totalUsers`) | Count of non-deleted `users` across selected org(s) | Includes all 4 `SystemRole`s | Subcaption shows Org Admins + Team Leaders + Field Agents |
| **Super Admins** (`totalSuperAdmins`) | Count of non-deleted `users` where `systemRole = 'SUPER_ADMIN'` | `0` when an individual client organization filter is applied (since Super Admins are platform-scoped) | Added in Phase 2C.3.11 so role bar chart + KPI cards reconcile exactly to `totalUsers` (`2 + 9 + 23 + 157 = 191`) |
| **Organization Admins** (`totalOrgAdmins`) | Non-deleted `ORGANIZATION_ADMIN` users | Scoped by `organizationId` if filtered | Platform-to-org admin count |
| **Team Leaders** (`totalTeamLeaders`) | Non-deleted `TEAM_LEADER` users | Scoped by `organizationId` if filtered | Management tier count |
| **Field Agents** (`totalEmployees`) | Non-deleted `FIELD_AGENT` users | Scoped by `organizationId` if filtered | Field workforce capacity |
| **Teams** (`totalTeams`) | Non-deleted `teams` | Scoped by `organizationId` if filtered | Operational team units |
| **AI Infrastructure Summary** (`aiAdmin`) | `GET /intelligence/admin/overview` (metadata-only quota/queue/token summary) | Last 30 days platform AI usage metadata | Contains zero prompt text, zero operational PII, zero org operational counts |
