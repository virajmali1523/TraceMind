# TraceMind Performance & Database Index Benchmarks

## 1. Test Environment & Dataset Caveat

All measurements below were collected on a local Apple Silicon MacBook Air development host running Docker Desktop (`postgis/postgis:16-3.4`, `redis:7-alpine`), compiled Node 22 NestJS (`dist/main.js`) with `RUNTIME_DATABASE_URL` (`NOSUPERUSER NOBYPASSRLS`), and a deterministic local HTTP AI mock (`mock-ai-server.mjs`) to avoid unbounded Gemini API costs and external network variance. Small local datasets reflect index plan behavior rather than multi-million-row production volumes.

## 2. Database Composite Indexes Added (`20261219113000_production_readiness_hardening`)

| Table | Index | Covered Query Pattern |
| :--- | :--- | :--- |
| `assignments` | `(organization_id, deleted_at, status, due_at)` | Analytics & anomaly overdue assignment scans |
| `visits` | `(organization_id, deleted_at, checked_in_at)` | Visit cadence & verification window filters |
| `audit_logs` | `(organization_id, created_at)` | Settings & governance audit history pagination |
| `ai_messages` | `(status, created_at)` | Stale `PENDING`/`STREAMING` startup & interval recovery |
| `ai_briefings` | `(generation_status, created_at)` | Stale `QUEUED`/`GENERATING` briefing sweep |
| `intelligence_reports` | `(generation_status, created_at)` & `(expires_at)` | Stale report recovery & TTL artifact cleanup |
| `ai_usage_records` | `(organization_id, created_at)`, `(user_id, created_at)`, `(feature, status, created_at)` | Org/Platform AI Administration & billing telemetry |

## 3. PostgreSQL `EXPLAIN (ANALYZE, FORMAT JSON)` Verification

Executed on the local database under real connection pooling:
- `assignments_status_due`: `executionTimeMs = 0.127`, `planningTimeMs = 0.793`, top node `Limit`
- `visits_checked_in`: `executionTimeMs = 0.017`, `planningTimeMs = 0.927`, top node `Sort`
- `audit_logs_org_created`: `executionTimeMs = 0.018`, `planningTimeMs = 0.129`, top node `Limit`
- `ai_usage_org_created`: `executionTimeMs = 0.029`, `planningTimeMs = 0.053`, top node `Limit`

## 4. Bounded Concurrency Load Measurements

| Scenario | Requests | Concurrency | Throughput | p50 | p95 | p99 | Error Rate |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/v1/health/ready` | 40 | 20 | 474.2 req/s | 18.3 ms | 71.9 ms | 77.1 ms | 0.00% |
| `GET /api/v1/analytics/executive-overview` | 40 | 20 | 232.3 req/s | 50.1 ms | 150.5 ms | 153.6 ms | 0.00% |
| `POST /api/v1/intelligence/query` (mocked AI + real PG/RLS + tool) | 12 | 2 | 192.4 req/s | 7.5 ms | 25.3 ms | 25.3 ms | 0.00% |

*Note*: Sending 12 simultaneous `POST /api/v1/intelligence/query` calls from a single user triggers the Redis distributed execution concurrency guard (max 2 concurrent active AI requests per user), returning HTTP 429 cleanly for excess requests as designed. Also fixed a `RedisService.getConnectedClient()` concurrent cold-start connection race (`connectPromise`), eliminating a prior 17.5% readiness error spike under 20-way startup bursts.

## 5. Phase 2C.5 Performance Backlog

- **Visits Directory & Search Latency Delta (Phase 2C.3.10)**:
  - `GET /api/v1/visits?page=1&limit=20`: `7.6 ms` → `12.6 ms` (`+5.0 ms`)
  - `GET /api/v1/visits?page=1&limit=20&search=Stamford`: `14.7 ms` → `16.7 ms` (`+2.0 ms`)
  - `GET /api/v1/visits/:id`: `6.6 ms` → `7.6 ms` (`+1.0 ms`)
  - *Root Cause*: Added per-request `organization.timezone` lookup in `VisitsService.findAll`, optional `auditLog.findMany` (`reviewHistory`) in `findOne`, and extended `Visit` search/filter clauses. Absolute latency stays `< 20 ms`; Phase 2C.5 hardening can evaluate caching/JWT-sourcing organization timezone and indexed trigram/GIN search optimization on `customers.name` + `users` if row counts scale further.
- **Analytics Workspace Endpoint Latencies & Filter Picker Scaling (Phase 2C.3.11)**:
  - Cold-boot production local run (`last_30_days`, `America/New_York`, Apex Realty): `/analytics/filters` `84.1 ms` (`5,878 B`), `/analytics/executive-overview` `95.5 ms` (`6,682 B`; `18.6 ms` team-scoped), `/analytics/attendance` `72.0 ms` (`6,772 B`), `/analytics/visits` `26.2 ms` (`5,642 B`), `/analytics/assignments` `29.5 ms` (`4,285 B`), `/analytics/workforce` `12.6 ms` (`4,052 B`), `/analytics/customers` `8.1 ms` (`10,809 B`), `/analytics/export` `9.3 ms` (`871 B`), `/analytics/platform` `8.4 ms` (`2,969 B`). Warmed runs stay `< 15 ms` for drilldown tabs.
  - *Backlog Item*: `/analytics/filters` currently returns up to `250` employees and `250` customers in one payload (`VisitEntityPicker` shows a truncation banner when `>= 250`). In Phase 2C.5, consider adding server-backed async filter search queries for enterprise tenants with thousands of customers/agents.
- **Ask TraceMind Workspace & Filter Context Latencies (Phase 2C.3.12)**:
  - `GET /api/v1/analytics/filters?preset=last_30_days`: `60.9 ms` → `84.0 ms` (`5,878 B`; warms down to `15.2 ms` on repeated calls; carried into Phase 2C.5 alongside `VisitEntityPicker` async search backlog).
- **Operational Briefings List Payload Optimization & Endpoint Latencies (Phase 2C.3.13)**:
  - `GET /api/v1/intelligence/briefings?page=1&limit=15` (Apex OA, `5` briefings): `22.3 ms`, `67,149 B` → **`16.6 ms`, `7,355 B`** (**-89.0% payload**; `metricSnapshot` & `structuredContent` omitted in list items while retaining `executiveSummary` for dashboard cards).
  - `GET /api/v1/intelligence/briefings?page=1&limit=15` (TL1, `1` briefing): `32.4 ms`, `11,043 B` → **`8.7 ms`, `1,598 B`** (**-85.5% payload**, **3.7x faster**).
  - `GET /api/v1/intelligence/briefings/:id` (Full detail): `6.5 ms` → **`6.2 ms`, `13,485 B`** (retains full `metricSnapshot`, 31-day chronological `trends`, and `structuredContent`).
  - `GET /api/v1/intelligence/briefing-schedules`: OA `4.9 ms` (`81 B`), TL1 `3.8 ms` (`82 B`).
- **Anomaly Detection List Projection & Role-Scoped Overview Cache (Phase 2C.3.14)**:
  - `GET /api/v1/intelligence/anomalies?page=1&limit=15` (Apex OA, lightweight `select` omitting `evidence`, `baselineMetric`, `limitations`, `aiExplanation`, `fingerprint`):
    - Baseline: `9.37 ms` cold / `8.83 ms` warm, `9,322 B` (`evidenceBytesInList: 958 B`).
    - Redesigned: `12.33 ms` cold / **`4.98 ms` warm**, **`7,609 B`** (**-18.4% total payload**; **`evidenceBytesInList: 19 B` (-98.0%)**).
  - `GET /api/v1/intelligence/anomalies?page=1&limit=15` (Apex TL1): `6.70 ms`, `4,815 B` → **`5.74 ms`, `3,881 B`** (**-19.4% total payload**).
  - `GET /api/v1/intelligence/anomalies/overview` (versioned Redis cache `ai:anomaly:ov:v{ver}:org:{orgId}:{roleScope}:{hash}`, `30s` TTL):
    - Apex OA: `13.32 ms` cold / `9.65 ms` warm (`2,002 B`) → `11.81 ms` cold / **`2.76 ms` warm** (**3.5x faster warm**, `2,284 B` including `highSeverityCount`, `timezone`, `periodStart`, `periodEnd`, `byStatus`).
    - Apex TL1: `7.48 ms` cold / `5.12 ms` warm → `13.18 ms` cold / **`3.25 ms` warm** (`2,284 B`).
  - `GET /api/v1/intelligence/anomalies/:id` (Full detail + `ruleDefinition`): `5.45 ms` (`1,548 B`) → **`4.44 ms` (`1,951 B`)**.
  - `GET /api/v1/intelligence/anomalies/:id/history`: `6.33 ms` (`82 B`) → **`5.88 ms` (`82 B`)**.
- **Smart Recommendations List Projection & Role-Scoped Overview Cache (Phase 2C.3.15)**:
  - `GET /api/v1/intelligence/recommendations?page=1&limit=12` (Apex OA, lightweight `select` omitting `evidence`, `suggestedActions`, `limitations`, `aiExplanation`, `fingerprint`):
    - Baseline: `14.28 ms` cold / `6.28 ms` warm, `29,773 B` (`evidenceBytesInList: 7,005 B`).
    - Redesigned: `17.83 ms` cold / `7.58 ms` warm, **`16,132 B`** (**-45.8% total payload**; **`evidenceBytesInList: 20 B` (-99.7%)**; warm delta `+1.30 ms` within local variance while slicing payload nearly in half).
  - `GET /api/v1/intelligence/recommendations?page=1&limit=12` (Apex TL1): `6.95 ms` cold / `6.03 ms` warm, `12,381 B` → `6.96 ms` cold / **`5.84 ms` warm**, **`6,738 B`** (**-45.6% total payload**, **`evidenceBytesInList: 8 B` (-99.7%)**).
  - `GET /api/v1/intelligence/recommendations/overview` (versioned Redis cache `ai:rec:ov:v{ver}:org:{orgId}:{roleScope}:{hash}`, `30s` TTL):
    - Apex OA: `8.27 ms` cold / `4.76 ms` warm (`541 B`) → `12.81 ms` cold / **`3.72 ms` warm** (`2,436 B` adding filtered `byStatus`, `bySource`, 30-day `recentTrend`, `highPriorityCount`, `timezone`).
    - Apex TL1: `16.42 ms` cold / `4.62 ms` warm → `18.39 ms` cold / **`3.46 ms` warm** (`2,435 B`).
  - `GET /api/v1/intelligence/recommendations/:id` (Full detail + `ruleDefinition` metadata): `5.23 ms` (`3,113 B`) → **`5.55 ms` (`4,007 B`)** (OA); `5.28 ms` (`3,205 B`) → **`4.70 ms` (`4,099 B`)** (TL1).
  - `GET /api/v1/intelligence/recommendation-rules` (17 deterministic rules): OA `2.20 ms` (`12,532 B`), TL1 `1.79 ms` (`12,532 B`).
