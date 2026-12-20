# TraceMind — Visit Management & Evidence Verification Architecture

## 1. Purpose & Lifecycle Boundary

Customer visit tracking and verification govern the operational lifecycle between field check-in, customer site presence, supporting field evidence, and managerial review.

- **Web Platform (`/visits`)**: Authorized monitoring, geofence & telemetry audit, lazy authenticated evidence inspection/download, and managerial verification confirmation (`VERIFIED`, `FLAGGED`, `REJECTED`) for `ORGANIZATION_ADMIN` and `TEAM_LEADER`.
- **Mobile Platform (Future Phase)**: `FIELD_AGENT` visit execution endpoints (`POST /visits/check-in`, `POST /visits/:id/check-out`, `POST /visits/:id/evidences`) are implemented and secured on the backend (`@AllowPlatforms('mobile')`) without exposing write actions in the web dashboard.

---

## 2. Independent Status & Geofence Data Semantics

`Visit` maintains two orthogonal state machines:

1. **Execution Lifecycle (`VisitStatus`)**: `SCHEDULED`, `CHECKED_IN`, `CHECKED_OUT`, `MISSED`, `CANCELLED`.
2. **Compliance Verification (`VisitVerificationStatus`)**: `PENDING`, `VERIFIED`, `FLAGGED`, `REJECTED`.

Managers can review visits only when execution has begun (`CHECKED_IN` or `CHECKED_OUT`).

### 2.1 Five-State Geofence Presentation

`GeofencingService.evaluateGeofence` records `distanceFromSiteM: null, isWithinGeofence: false` whenever customer site coordinates are missing. Frontend helper `evaluateVisitGeofence` prevents false `"Outside Geofence"` alerts by distinguishing:

- `WITHIN` (`distanceFromSiteM !== null && isWithinGeofence === true`) → `Within Geofence` (`success`)
- `OUTSIDE` (`distanceFromSiteM !== null && isWithinGeofence === false`) → `Outside Geofence` (`danger`)
- `NO_CUSTOMER_COORDS` (`distanceFromSiteM === null` and site lat/lng missing) → `Not Evaluated` (`neutral`, *"Customer site has no coordinates configured"*)
- `NO_CHECKIN_COORDS` (`distanceFromSiteM === null`, check-in lat/lng missing, site configured) → `Location Not Recorded` (`neutral`)
- `NOT_EVALUATED` (`distanceFromSiteM === null`, neither recorded) → `Not Evaluated` (`neutral`)

### 2.2 Location Visualization Scope

`VisitLocationMap` uses MapLibre GL JS to place distinct markers for Customer Site (`#1D4ED8`), Check-In (`#98272A`), and Check-Out (`#334155`). No traveled path, polyline, or OSRM route reconstruction is performed or rendered.

---

## 3. Authorization & Concurrency Controls

| Role | `GET /visits` & `GET /visits/:id` | `GET /visits/:id/evidences/:evidenceId/file` | `PATCH /visits/:id/review` |
| --- | --- | --- | --- |
| `SUPER_ADMIN` | `403 Forbidden` | `403 Forbidden` | `403 Forbidden` |
| `ORGANIZATION_ADMIN` | All visits in own organization | Authorized within own organization | Verify / Flag / Reject within own organization |
| `TEAM_LEADER` | Visits of employees assigned to led teams only | Authorized for led team employees only | Verify / Flag / Reject for led team employees only |
| `FIELD_AGENT` | Mobile self-visits only | Mobile self-visits only | `403 Forbidden` |

### 3.1 Review Concurrency & Audit Trail

- `ReviewVisitDto` accepts optional `expectedVerificationStatus` (`VisitVerificationStatus`).
- `VisitsService.review` enforces mandatory `reviewNotes` for `FLAGGED` and `REJECTED`, rejects no-op identical resubmissions (`409 ConflictException`), and performs an atomic `tx.visit.updateMany` conditioned on `{ id, organizationId, deletedAt: null, verificationStatus: visit.verificationStatus }` (`409 ConflictException` if `count === 0`) so concurrent reviewers never emit duplicate `ActivityEvent`, `Notification`, or `AuditLog` entries.
- `VisitsService.findOne` queries `auditLog` rows (`action IN ['visit.verified', 'visit.flagged', 'visit.rejected']`) to display `reviewHistory` chronologically alongside latest `verifiedBy` / `verifiedAt` metadata.

---

## 4. Authenticated Evidence Streaming

- Supported MIME types (via `StorageService`): `image/jpeg`, `image/png`, `image/webp`, `application/pdf` (10 MiB limit, traversal-guarded org-prefixed local path).
- `GET /api/v1/visits/:id/evidences/:evidenceId/file` verifies both visit access scope and `(evidenceId, visitId, organizationId)` match (`404` on mismatch), and sets `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.
- `VisitEvidencePanel` streams files **lazily per user Preview/Download click** via `fetch(..., { Authorization, credentials: 'include', signal })`, displays `VisitEvidenceSkeleton` while streaming, revokes `blob:` URLs cleanly on visit change or unmount, and avoids eager downloads across list rows.

---

## 5. Filtering, Timezone Boundaries & Analytics Parity

- `GET /api/v1/visits` parses `startDate` / `endDate` against the organization's `timezone` (`localBoundaryToUtc` from `analytics-date.util.ts`), rejects `startDate > endDate` (`400 Bad Request`), and supports `incompleteOnly`, `geofenceStatus` (`WITHIN` / `OUTSIDE` / `NOT_EVALUATED`), `teamId`, `agentId`, `customerId`, `status`, `verificationStatus`, `search`, and `sortBy` (`createdAt` / `checkedInAt` / `checkedOutAt`).
- Top summary KPIs reuse `GET /api/v1/analytics/visits` directly (`Total Visits`, `Verification Rate`, `Geofence Compliance`, `Flagged & Pending`) rather than duplicating calculations on the frontend.
- *(Analytics Phase 2C.3.11 Note)*: Analytics endpoints (`/analytics/attendance` vs `/analytics/overview`) should keep the `FIELD_AGENT` vs `TEAM_LEADER` attendance boundary explicitly documented so `TEAM_LEADER` self-attendance does not skew Field Agent KPIs.
