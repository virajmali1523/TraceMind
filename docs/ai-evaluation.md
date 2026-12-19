# TraceMind AI Accuracy, Grounding & Evaluation Architecture

## 1. Zero-Trust Tool Boundary & Grounding Principles

1. **No Direct AI Database Access**: Neither Google Gemini nor `apps/ai` holds database credentials, executes SQL, or accesses Prisma directly. Every analytical read routes through `apps/api` (`POST /api/v1/intelligence/internal/tools/execute`), signed by short-lived `AIExecutionContextService` HMAC tokens bound to `requestId`, `userId`, `organizationId`, `role`, and explicit allowlisted tools.
2. **Allowlisted Read-Only Tools (`AI_TOOL_NAMES`)**: All 11 approved tools map strictly to read-only analytical aggregations inside `AIToolRegistryService` and `AuthorizationScopeService`. Prompt-injected arguments (`organizationId`, `teamId`, SQL keywords, unsupported tool names) are rejected cleanly with `403`/`401`/`400`.
3. **Deterministic Core + Optional AI Narrative Layer**:
   - **Briefings**: Deterministic `BriefingSnapshotService` computes all KPIs and deltas; `BriefingAccuracyValidatorService` rejects ungrounded Gemini numerical claims (`SYSTEM_FALLBACK`).
   - **Anomaly Detection**: Deterministic + statistical rule engine across 17 versioned rules detects anomalies strictly from PostgreSQL rows; Gemini provides post-detection explanatory prose only (`explainAnomaly`) and never creates, alters severity, scores employees, or mutates records.
   - **Smart Recommendations**: Deterministic rule registry across 17 versioned rules synthesizes evidence-backed advisories reusing persisted anomalies and analytics snapshots; Gemini only enhances narrative explanations (`enhanceRecommendation`).
   - **Reports**: Deterministic `ReportSnapshotService` computes metrics; `ReportExporterService` renders PDF, XLSX, and CSV synchronously from persisted audited snapshots without extra AI calls.

## 2. Deterministic AI Evaluation Framework (`AIAccuracyEvaluator`)

`apps/api/src/modules/intelligence/ai-accuracy.evaluator.ts` binds every numerical verification assertion explicitly to:
- `metricKey` and authoritative value/tolerance (`0.25` numeric rounding tolerance)
- `unit`, `periodStart` / `periodEnd`, `scopeLabel`, and optional `direction` (`up`, `down`, `flat`)
- Detection of unsupported causal/HR claims (`guarantees X%`, `proves misconduct`, `caused by employee laziness`, `predicts termination`)
- Cross-tenant and role scope leakage checks (`unauthorizedEntityNames`)

## 3. Resilience & Circuit Breaker Verification

- **Python `GeminiProvider` (`apps/ai/app/providers/gemini.py`)**: Uses singleton client caching, bounded retries (`AI_MAX_RETRIES`) strictly clamped to request deadline, no retries on permanent auth/validation errors, and an asyncio **Circuit Breaker** (`AI_CIRCUIT_BREAKER_THRESHOLD=5`, `AI_CIRCUIT_BREAKER_COOLDOWN_MS=30000`) preventing cascading upstream outages.
- **Fallback Guarantees**: When AI is disabled, rate-limited, circuit-open, or returns invalid/ungrounded numbers, TraceMind degrades cleanly to deterministic `SYSTEM_FALLBACK` outputs for briefings and reports, preserves partial/failed terminal `AIMessage` states cleanly without hanging streams, and records real provider token telemetry in `ai_usage_records` without fabricating synthetic token counts.
