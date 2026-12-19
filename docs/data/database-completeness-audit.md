# TraceMind — Database Completeness & Classification Audit (Phase 2C.3.5A)

- **Target Environment**: Local Development PostgreSQL (`localhost:5432`, database `tracemind_db`, PostGIS `16-3.4`)
- **Application Tables**: `33` Prisma domain tables (`schema.prisma`, excl. internal `spatial_ref_sys` & `_prisma_migrations`)
- **Total PostgreSQL `public` Schema Tables**: `35` (`33` Prisma domain + `1` PostGIS extension catalog `spatial_ref_sys` + `1` Prisma migration ledger `_prisma_migrations`)
- **Execution Status**: **Executed & Verified (`16/16` checks PASS)** (`apps/api/prisma/.local/backups/tracemind_pre_enrichment_20261219_204900.dump`)

---

## 1. Reconciled 35-Table Category Totals (Pre-Enrichment Baseline vs Post-Enrichment)

Every table in PostgreSQL `public` is classified **exactly once** (total strictly `35`):

| Classification Category | Pre-Enrichment Table Count | Tables Included |
| --- | --: | --- |
| `COMPLETE` | **5** | `organizations`, `roles`, `permissions`, `role_permissions`, `teams` |
| `PARTIALLY POPULATED` | **21** | `users`, `team_members`, `customers`, `attendance`, `assignments`, `visits`, `visit_evidences`, `activity_events`, `notifications`, `audit_logs`, `ai_conversations`, `ai_messages`, `ai_briefings`, `anomaly_detection_runs`, `operational_anomalies`, `recommendation_generation_runs`, `operational_recommendations`, `recommendation_review_events`, `intelligence_reports`, `intelligence_report_files`, `ai_usage_records` |
| `EMPTY — ENRICHMENT REQUIRED` | **4** | `ai_briefing_schedules`, `anomaly_rule_configurations`, `anomaly_review_events`, `intelligence_report_schedules` |
| `LOCATION RELATED — EXCLUDED` | **1** | `gps_points` (`0` rows retained) |
| `SYSTEM MANAGED — DO NOT FABRICATE` | **3** | `_prisma_migrations` (Prisma migration table), `refresh_tokens`, `password_reset_tokens` |
| `NOT APPLICABLE — EXPLAIN REASON` | **1** | `spatial_ref_sys` (PostGIS SRID extension catalog) |
| **Total `public` PostgreSQL Tables** | **35** | **5 + 21 + 4 + 1 + 3 + 1 = 35** *(33 Prisma models + 2 PostgreSQL/Prisma system tables `_prisma_migrations`, `spatial_ref_sys` = 35)* |

---

## 2. Complete 35-Table Baseline vs Actual Post-Enrichment Inventory

| # | Table Name | Prisma Model | Baseline Classification | Scope Category | Baseline Rows | Actual Post-Enrichment Rows | Actual Delta | Table Size |
| :-: | --- | --- | --- | --- | --: | --: | --: | --: |
| 1 | `organizations` | `Organization` | `COMPLETE` | App | `7` | `7` | `0` | 120 kB |
| 2 | `roles` | `Role` | `COMPLETE` | App | `23` | `23` | `0` | 88 kB |
| 3 | `permissions` | `Permission` | `COMPLETE` | App | `29` | `29` | `0` | 56 kB |
| 4 | `role_permissions` | `RolePermission` | `COMPLETE` | App | `293` -> `300`* | `300` | `+7` (`attendance:write` for 7 TL roles) | 112 kB |
| 5 | `teams` | `Team` | `COMPLETE` | App | `22` | `22` | `0` | 88 kB |
| 6 | `users` | `User` | `PARTIALLY POPULATED` | App | `185` | `191` | `+6` (`2 INVITED`, `2` unassigned FA, `1` SA-OA, `1` Apex reserve FA) | 280 kB |
| 7 | `team_members` | `TeamMember` | `PARTIALLY POPULATED` | App | `175` | `176` | `+1` | 192 kB |
| 8 | `customers` | `Customer` | `PARTIALLY POPULATED` | App | `750` | `787` | `+37` (`null` lat/lng/location) | 2,640 kB |
| 9 | `attendance` | `Attendance` | `PARTIALLY POPULATED` | App | `20,370` | `24,033` | `+3,663` (`1,301` Apex/Summit FA + `2,362` TL backfill, `null` coords) | 38 MB |
| 10 | `assignments` | `Assignment` | `PARTIALLY POPULATED` | App | `11,360` | `11,498` | `+138` (`90` Apex, `48` Summit) | 10,024 kB |
| 11 | `visits` | `Visit` | `PARTIALLY POPULATED` | App | `18,615` | `18,833` | `+218` (`null` coords, `isWithinGeofence=false`) | 49 MB |
| 12 | `visit_evidences` | `VisitEvidence` | `PARTIALLY POPULATED` | App | `54` | `72` | `+18` (`6 PDF`, `6 JPEG`, `4 WebP`, `2 PNG`, EXIF-free) | 128 kB |
| 13 | `activity_events` | `ActivityEvent` | `PARTIALLY POPULATED` | App | `1,150` | `1,410` | `+260` (90 days, 12 event types) | 736 kB |
| 14 | `notifications` | `Notification` | `PARTIALLY POPULATED` | App | `250` | `320` | `+70` (`32` curated incl. 4 SA `orgId=null` + `38` engine) | 576 kB |
| 15 | `audit_logs` | `AuditLog` | `PARTIALLY POPULATED` | App | `559` | `611` | `+52` | 416 kB |
| 16 | `ai_conversations` | `AIConversation` | `PARTIALLY POPULATED` | App (RLS) | `4` | `14` | `+10` (OA + TL only, `0 SUPER_ADMIN`) | 96 kB |
| 17 | `ai_messages` | `AIMessage` | `PARTIALLY POPULATED` | App (RLS) | `24` | `64` | `+40` (`SYSTEM_FALLBACK` provenance) | 160 kB |
| 18 | `ai_briefing_schedules` | `AIBriefingSchedule` | `EMPTY — ENRICHMENT REQUIRED` | App (RLS) | `0` | `8` | `+8` (strictly `enabled=false`, non-`PLATFORM`) | 72 kB |
| 19 | `ai_briefings` | `AIBriefing` | `PARTIALLY POPULATED` | App (RLS) | `22` | `30` | `+8` (Apex, Summit, `CUSTOM`, `TEAM`, `AI_ENABLED=false`) | 552 kB |
| 20 | `anomaly_rule_configurations` | `AnomalyRuleConfiguration` | `EMPTY — ENRICHMENT REQUIRED` | App (RLS) | `0` | `66` | `+66` (16 rules × org + geofence disabled strictly on Apex & Summit) | 96 kB |
| 21 | `anomaly_detection_runs` | `AnomalyDetectionRun` | `PARTIALLY POPULATED` | App (RLS) | `70` | `72` | `+2` (Apex & Summit real engine runs) | 104 kB |
| 22 | `operational_anomalies` | `OperationalAnomaly` | `PARTIALLY POPULATED` | App (RLS) | `218` | `231` | `+13` (non-location Apex/Summit rules only) | 744 kB |
| 23 | `anomaly_review_events` | `AnomalyReviewEvent` | `EMPTY — ENRICHMENT REQUIRED` | App (RLS) | `0` | `20` | `+20` (`DISMISSED`, `RESOLVED`, `UNDER_REVIEW`, `ACKNOWLEDGED`) | 48 kB |
| 24 | `recommendation_generation_runs` | `RecommendationGenerationRun` | `PARTIALLY POPULATED` | App (RLS) | `67` | `69` | `+2` | 104 kB |
| 25 | `operational_recommendations` | `OperationalRecommendation` | `PARTIALLY POPULATED` | App (RLS) | `473` | `491` | `+18` (incl. `DISMISSED` lifecycle transitions) | 2,784 kB |
| 26 | `recommendation_review_events` | `RecommendationReviewEvent` | `PARTIALLY POPULATED` | App (RLS) | `12` | `26` | `+14` | 48 kB |
| 27 | `intelligence_report_schedules` | `IntelligenceReportSchedule` | `EMPTY — ENRICHMENT REQUIRED` | App (RLS) | `0` | `8` | `+8` (strictly `enabled=false`, non-`PLATFORM`) | 80 kB |
| 28 | `intelligence_reports` | `IntelligenceReport` | `PARTIALLY POPULATED` | App (RLS) | `21` | `29` | `+8` (`Apex`, `Summit`, `Medora`, `TEAM` reports) | 1,632 kB |
| 29 | `intelligence_report_files` | `IntelligenceReportFile` | `PARTIALLY POPULATED` | App (RLS) | `32` | `49` | `+17` (`PDF`, `XLSX`, `CSV` verified on disk) | 128 kB |
| 30 | `ai_usage_records` | `AIUsageRecord` | `PARTIALLY POPULATED` | App (RLS) | `247` | `277` | `+30` (`system-deterministic` / `FALLBACK`, `0` tokens) | 368 kB |
| 31 | `gps_points` | `GPSPoint` | `LOCATION RELATED — EXCLUDED` | App (Excluded) | `0` | `0` | `0` | 40 kB |
| 32 | `refresh_tokens` | `RefreshToken` | `SYSTEM MANAGED — DO NOT FABRICATE` | Auth System | `506` | `506` | `0` | 480 kB |
| 33 | `password_reset_tokens` | `PasswordResetToken` | `SYSTEM MANAGED — DO NOT FABRICATE` | Auth System | `0` | `0` | `0` | 24 kB |
| 34 | `_prisma_migrations` | *(Prisma table)* | `SYSTEM MANAGED — DO NOT FABRICATE` | Prisma System | `11` | `11` | `0` | 32 kB |
| 35 | `spatial_ref_sys` | *(PostGIS catalog)* | `NOT APPLICABLE — EXPLAIN REASON` | PostGIS Extension | `8,500` | `8,500` | `0` | 7,144 kB |

*\*`role_permissions` rose from `293` to `300` prior to enrichment execution when migration `20261219160000_team_leader_attendance_and_accuracy` granted `attendance:write` to the `7` `TEAM_LEADER` role rows.*

---

## 3. Geofence & Anomaly Rule Corrections Verified

1. **Missing-Location Visit Semantics**: Both [analytics.service.ts](../../apps/api/src/modules/analytics/analytics.service.ts) (`getVisitAnalytics`) and [anomaly-detection-engine.service.ts](../../apps/api/src/modules/intelligence/anomaly-detection-engine.service.ts) (`REPEATED_GEOFENCE_VERIFICATION_FAILURE`) now inspect `checkInLat !== null && checkInLng !== null` before interpreting `isWithinGeofence = false` as an evaluated out-of-geofence result. On [visits/page.tsx](../../apps/web/src/app/(dashboard)/visits/page.tsx), non-location visits render a neutral `Not Evaluated` / `Location Not Evaluated` badge instead of an erroneous warning.
2. **Anomaly Rule Configuration Integrity**: `anomaly_rule_configurations` (`66` rows) enables default non-location rules on `UrbanNest`, `Medora`, `Apex`, and `Summit` and disables `REPEATED_GEOFENCE_VERIFICATION_FAILURE` strictly on non-location demo orgs `Apex Realty` & `Summit Property` (`0` unexpected disabled rules).
3. **Team Leader Attendance Analytics Isolation**: Analytics and Anomaly Detection continue scoping organization/team/workforce denominators strictly to `FIELD_AGENT` users so historical (`2,362` rows across `22` active Team Leaders, zero coordinates) and live Team Leader attendance never distorts Field Agent metrics or triggers Field Agent workload/visit anomalies against Team Leaders.
