# TraceMind — Phase 2C.5 Performance Optimization Backlog

**Collected**: 2026-12-26 (Phase 2C.3.19 Baseline)
**Test Environment**: Single-node local Apple Silicon macOS host, Docker PostgreSQL (`postgis/postgis:16-3.4`) + Redis (`7-alpine`), compiled NestJS (`dist/main.js` on `:4000`, `AI_ENABLED=false`), Next.js (`next start -p 3000`). **Local single-host development measurements (`n = 3` warmed requests per endpoint); not production-scale load benchmarks.**

---

## 1. Local Baseline Latency & Payload Measurements (`n = 3`)

| Operation / Endpoint | Avg Latency (`ms`) | Min–Max (`ms`) | Payload (`B`) |
| :--- | :---: | :---: | :---: |
| Audit Logs (`GET /audit?page=1&limit=20`) | `4.25` | `3.27–5.47` | `12,182` |
| Notifications (`GET /notifications?page=1&limit=20`) | `5.65` | `4.00–7.41` | `14,181` |
| Recommendations Overview (`.../recommendations/overview`) | `4.21` | `2.75–6.96` | `2,443` |
| Anomalies Overview (`.../anomalies/overview`) | `4.33` | `2.49–7.85` | `2,291` |
| Analytics Filters (`GET /analytics/filters?preset=last_30_days`) | `5.23` | `4.24–6.82` | `5,879` |
| Assignments Directory (`GET /assignments?page=1&limit=20`) | `5.18` | `4.32–5.91` | `22,193` |
| Workforce Users (`GET /users?page=1&limit=20`) | `5.24` | `4.25–6.13` | `8,402` |
| Reports List (`.../reports?page=1&limit=15`) | `6.15` | `5.28–7.69` | `5,430` |
| Anomalies List (`.../anomalies?page=1&limit=15`) | `6.32` | `5.75–7.41` | `18,650` |
| Recommendations List (`.../recommendations?page=1&limit=12`) | `6.74` | `5.99–7.88` | `18,035` |
| Visits Directory (`GET /visits?page=1&limit=20`) | `6.83` | `5.90–7.84` | `32,052` |
| Briefings List (`.../briefings?page=1&limit=15`) | `6.85` | `5.27–9.99` | `7,356` |
| Attendance Directory (`GET /attendance?page=1&limit=20`) | `7.72` | `5.48–9.42` | `23,707` |
| Analytics Visits (`GET /analytics/visits?preset=last_30_days`) | `9.43` | `8.66–10.82` | `5,646` |
| Analytics Attendance (`GET /analytics/attendance?preset=last_30_days`) | `12.84` | `10.13–17.90` | `6,778` |
| Customers Directory (`GET /customers?page=1&limit=20`) | `14.00` | `11.73–17.34` | `13,031` |
| SA Platform Analytics (`GET /analytics/platform?preset=last_30_days`) | `20.67` | `5.76–45.94` | `2,968` |
| Platform Organizations (`GET /platform/organizations?page=1&limit=20`) | `26.43` | `12.07–52.77` | `3,174` |
| **Dashboard Exec Overview (`GET /analytics/executive-overview?preset=last_30_days`)** | **`49.32`** | `27.30–85.72` | `6,683` |

---

## 2. Initial Browser Route Telemetry (`Organization Admin`, Chromium)

| Screen | Route | API Requests | Duplicate Requests | Settled (`ms`) |
| :--- | :--- | :---: | :---: | :---: |
| OA Dashboard (`1920`) | `/dashboard` | `10` | `0` | `1,607` |
| OA Workforce | `/workforce` | `5` | `0` | `1,516` |
| OA Customers | `/customers` | `4` | `0` | `1,482` |
| OA Assignments | `/assignments` | `7` | `0` | `1,481` |
| OA Attendance | `/attendance` | `6` | `0` | `1,521` |
| OA Visits | `/visits` | `7` | `0` | `1,468` |
| OA Analytics | `/analytics` | `5` | `0` | `1,529` |
| OA Intelligence Chat | `/intelligence` | `5` | `0` | `1,764` |

*(No duplicate client API requests observed across any measured screen load.)*

---

## 3. Prioritized Phase 2C.5 Optimization Candidates

| Priority | Target Area | Observed Signal | Recommended Phase 2C.5 Optimization |
| :---: | :--- | :--- | :--- |
| **P1** | `AnalyticsService.getExecutiveOverview` | Highest API avg latency (`49.32 ms`, max `85.72 ms`) across operational endpoints due to multi-table aggregation + team comparison calculations | Introduce short-TTL (`30s`–`60s`) Redis tenant/team overview caching + indexed partial aggregates (matching `ai:anomaly:ov` & `ai:rec:ov` pattern) |
| **P1** | `/analytics/filters` & `VisitEntityPicker` | Eagerly fetches up to `250` employees + `250` customers per filter mount; truncates >250 rows | Convert filter entity pickers to server-backed debounced async search for large enterprise tenants (`> 250` entities) |
| **P2** | `VisitsService` & `CustomersService` directory queries | Largest JSON list payloads (`Visits: 32.0 KB`, `Attendance: 23.7 KB`, `Assignments: 22.2 KB`) and repeated org-timezone lookups + `ILIKE` customer/user text scans | Add short-TTL org timezone memoization, slim list DTO projections where unused fields exist, and PostgreSQL trigram (`pg_trgm`) GIN indexes for high-volume text search |
| **P2** | `/dashboard` Client Waterfall | Initial mount fires `10` distinct API calls (`exec-overview`, activity, briefings, anomalies, notifications, etc.) | Evaluate coalescing/SSR prefetching or shared dashboard bootstrap projection once Phase 2C.4 stabilizes |
| **P3** | Header Notification Polling & Socket Sync | Periodic poll + Socket.IO coexistence | Tune poll interval backoff when `/operations` WebSocket is healthy |
