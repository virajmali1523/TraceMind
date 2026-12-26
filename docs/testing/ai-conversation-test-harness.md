# TraceMind — Deterministic AI Conversation Playwright Harness

Updated in **Phase 2C.3.13**, this document describes the isolated local Playwright harness used to verify Ask TraceMind (`ask-tracemind.spec.ts`), Operational Briefings (`operational-briefings.spec.ts`), and AI Intelligence workflows (`auth-and-intelligence.spec.ts`) with real PostgreSQL queries, real Redis controls, and zero paid Gemini API calls.

---

## 1. Execution Command

From repository root or `apps/web`:

```bash
pnpm --filter @tracemind/web test:e2e:ai-harness
```

Runner script: [apps/web/tests/e2e/run-ai-harness.mjs](../../apps/web/tests/e2e/run-ai-harness.mjs)

---

## 2. Isolated Ports & Environment

The harness leaves normal development ports (`:3000`, `:4000`, `:8000`) and production-mode build artifacts (`.next`) untouched:

| Process | Port | Purpose |
| :--- | :---: | :--- |
| Mock AI Service (`mock-ai-server.mjs`) | `8010` (`MOCK_AI_PORT`) | Deterministic FastAPI-compatible AI server invoking live NestJS internal tools |
| Isolated NestJS API (`apps/api/dist/main`) | `4010` (`HARNESS_API_PORT`) | Real NestJS server with `AI_ENABLED=true`, `AI_PROVIDER=gemini`, schedulers disabled (`false`), standard auth rate limits preserved |
| Isolated Next.js Web (`apps/web`, `NEXT_DIST_DIR=.next-e2e`) | `3010` (`HARNESS_WEB_PORT`) | Production Next.js build pointed at `http://localhost:4010/api/v1` |

Fixture metadata is written to `/tmp/tracemind-e2e-fixtures.json` (`PLAYWRIGHT_FIXTURES_PATH`) for Playwright consumption and deleted during teardown.

---

## 3. Disposable `[E2E_TMP]` Database Fixtures & Teardown

`run-ai-harness.mjs` inserts only isolated `[E2E_TMP]` records into `tracemind_db`:
- Organization: `[E2E_TMP] Browser Realty` (`Asia/Kolkata`)
- Users (`e2e.tmp.*`): Super Admin probe, Organization Admin, Team Leader, Field Agent
- Teams (`[E2E_TMP] Team Alpha`, `[E2E_TMP] Team Beta`, `[E2E_TMP] [E2E_AI_INVALID] Gamma`), Customer site, Assignment, Attendance, Visit, Operational Briefing, Anomaly, Recommendation, Intelligence Report
- In `finally`, `run-ai-harness.mjs` stops `:3010` / `:4010` / `:8010`, sweeps `[E2E_TMP]` AI artifacts, operational records, audit logs, users, org, and `/tmp/tracemind-e2e-fixtures.json`, preserving the seeded enterprise dataset (`191` persistent users, `7` persistent organizations).

---

## 4. Deterministic Mock Triggers (`mock-ai-server.mjs`)

For every normal question, [mock-ai-server.mjs](../../apps/web/tests/e2e/mock-ai-server.mjs) calls `POST /api/v1/intelligence/internal/tools/execute` on `:4010` using the NestJS-signed `X-AI-Execution-Context` HMAC token, returning live PostgreSQL metrics without hardcoded operational counts. Optional prompt tokens trigger deterministic UX states:

- `[E2E_MULTI_TOOL]` / `"performing"`: Combines `get_operational_overview`, `get_visit_analytics`, and `get_attendance_analytics`.
- `[E2E_CHART]`: Appends a validated Recharts `chart` structured block sourced from live metrics.
- `[E2E_LONG_MD]`: Emits GFM tables, fenced code blocks, blockquotes, and hostile `javascript:` links to assert Markdown sanitization (`0` unsafe links).
- `[E2E_SLOW_STREAM]`: Streams progressive deltas over SSE so **Stop Generation** (`POST /cancel`) and subsequent follow-up turns can be asserted.
- `[E2E_FAIL_PROVIDER]`: Returns `AI_SERVICE_UNAVAILABLE` so **Retry** / error UI states are testable.
- `[E2E_RATE_LIMIT]`: Returns `AI_RATE_LIMITED` so quota-limit notices are testable.
- `/internal/v1/intelligence/briefings/generate` deterministic branches:
  - `[E2E_AI_FAIL]`: Returns failure so `FAILED` briefing & **Retry** flows can be asserted.
  - `[E2E_AI_INVALID]`: Returns an intentionally ungrounded `99999` metric so `BriefingAccuracyValidator` rejects it and falls back cleanly (`Accuracy-Validated System Summary` provenance badge).
  - Zero-denominator / zero-record branches derive prose cleanly from the authoritative snapshot without emitting `0%` on zero-count visits/assignments.

---

## 5. Standalone vs Harness Modes

- **Ask TraceMind (`ask-tracemind.spec.ts`)**:
  - **Harness mode** (`PLAYWRIGHT_FIXTURES_PATH` set, `:3010`): Runs full end-to-end Ask TraceMind verification (`UX-025` mobile tabs, `UX-028` mobile `390px` composer clearance, suggested question composer population, multi-tool SSE + Recharts charts + Markdown XSS sanitization, mid-stream reload, Stop + follow-up turn verifying cleared Redis cancel flag, simulated failure + Retry, rate-limit UI, sidebar Rename + Delete modal, Team Leader scoping, `SUPER_ADMIN` `/intelligence` redirect, and cross-account isolation) while capturing screenshots under `apps/web/verification-artifacts/phase2c3-12-ask-tracemind/`.
  - **Standalone mode** (`http://localhost:3000`, `AI_ENABLED=false`): Verifies `SUPER_ADMIN` redirect & zero operational AI API requests, OA & TL graceful AI-unavailable notice + working context filters, `0` unlabelled inputs, `0` horizontal overflow across `1920..390px`, and account-switch cache isolation without triggering paid Gemini calls.
- **Operational Briefings (`operational-briefings.spec.ts`)**:
  - **Harness mode** (`PLAYWRIGHT_FIXTURES_PATH` set, `:3010`): Verifies loading shimmer (`OperationalBriefingsWorkspaceSkeleton`), `Cancelled` empty filter state, `Generate Briefing` modal + BullMQ completion (`DAILY` / `WEEKLY` / `MONTHLY` / `CUSTOM` + inverted range validation + empty Team Beta `—` rendering + cached period reuse), `[E2E_AI_INVALID]` accuracy-validator fallback (`Accuracy-Validated System Summary`), simulated `GENERATING` & `FAILED` + `Retry Generation`, automated schedule CRUD modal, `Discuss with AI` -> Ask TraceMind handoff, confirmation-modal soft delete, Team Leader scope restriction, `SUPER_ADMIN` redirect + zero operational calls, and `1920..390px` responsive overflow checks.
  - **Standalone mode** (`http://localhost:3000`, `AI_ENABLED=false`): Verifies seeded enterprise briefings (`Daily`/`Weekly`/`Monthly`), filter controls (`Cadence`/`Status`/`Scope`/org-TZ date filters), stored `MetricSnapshot` metrics & chronological trend chart (`charts-theme.ts`), `Schedule` modal validation, `SUPER_ADMIN` redirect, TL scope isolation, and `0` horizontal overflow across `1920..390px`.
- **Anomaly Detection (`anomalies.spec.ts`)**:
  - **Harness mode** (`PLAYWRIGHT_FIXTURES_PATH` set, `:3010`): Seeds two `[E2E_TMP]` anomalies (`Team Alpha` HIGH + `Team Beta` MEDIUM) via `run-ai-harness.mjs` and verifies `SUPER_ADMIN` redirect, loading skeleton (`AnomaliesWorkspaceSkeleton`), 4 role-scoped KPI cards, single-day stacked `BarChart` visibility (`UX-004`) + distribution toggle (`Type`/`Severity`/`Status`), `<Select />` filters (`Severity`, `Status`, `Type`, `Rule`, `Team`, `Sort`), inverted date range error + reset, server-backed search & pagination, `AnomalyDetailView` (`Observed vs Expected`, `Unavailable` metric handling, supporting evidence, `View Rules` / `Evaluation Runs` modals), lifecycle confirmation modals (`Acknowledge`, `Resolve`, `Dismiss`, `Reopen`), `Discuss with AI` -> Ask TraceMind handoff, Team Leader isolation (`Team Alpha` only + read-only rules), and responsive screenshots (`1440px`, `768px`, `390px`).
  - **Standalone mode** (`http://localhost:3000`, `AI_ENABLED=false`): Exercises seeded enterprise anomaly records in read-safe mode (cancelling confirmation modal without mutating DB), verifies filters, chart visibility, TL read-only isolation, `0` unlabelled inputs (`assertA11yFormHygiene`), and `0` horizontal overflow across `1920..390px`.
- **Smart Recommendations (`recommendations.spec.ts`)**:
  - **Harness mode** (`PLAYWRIGHT_FIXTURES_PATH` set, `:3010`): Seeds two `[E2E_TMP]` recommendations (`Team Alpha` `ANOMALY_LINKED` HIGH `ATTENDANCE` + `Team Beta` `DIRECT_OPERATIONAL` MEDIUM `CUSTOMERS`) via `run-ai-harness.mjs` and verifies `SUPER_ADMIN` redirect, loading skeleton (`SmartRecommendationsWorkspaceSkeleton`), 4 KPI cards, stacked trend & `Category`/`Priority`/`Status`/`Source` distribution charts, `<Select />` + `More Filters` + inverted date validation + search empty/reset states, `View Rules` (17 rules) & `Evaluation Runs` modals, `Inspect Anomaly` navigation, `AI Explain` (`mock-ai-server.mjs`), full lifecycle confirmation (`Acknowledge` -> `Start Review` -> `Confirm Implemented` -> `Reopen`), `Discuss with AI` -> Ask TraceMind handoff, Team Leader scope isolation, and responsive screenshots (`1440px`, `768px`, `390px`).
  - **Standalone mode** (`http://localhost:3000`, `AI_ENABLED=false`): Exercises seeded enterprise recommendations in read-safe mode (cancelling confirmation modal cleanly without DB mutation), verifies deterministic evidence & outcome status rendering when AI is disabled, TL scope isolation, `0` native `<select>`s / `0` unlabelled inputs, and `0` horizontal overflow across `1920..390px`.
