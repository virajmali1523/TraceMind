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
