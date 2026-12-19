# TraceMind Deployment Guide

## 1. Container & Service Topology

TraceMind runs as a four-service architecture isolated on the `tracemind_internal` bridge network in [docker-compose.yml](../docker-compose.yml):

1. `web` (`apps/web/Dockerfile`): Next.js 16 standalone frontend (`node:22-slim`, non-root `tracemind`, port `3000`).
2. `api` (`apps/api/Dockerfile`): NestJS API & BullMQ workers (`node:22-slim`, non-root `tracemind`, port `4000`, `RUNTIME_DATABASE_URL`).
3. `ai` (`apps/ai/Dockerfile`): Internal Python 3.12 FastAPI + `google-genai` orchestration service (internal `expose: 8000` only; never mapped to public ports).
4. `postgres` + `redis`: `postgis/postgis:16-3.4` and `redis:7-alpine` bound strictly to `127.0.0.1` on host interfaces when local ports are exposed.

## 2. Environment Separation & Secret Requirements

In `NODE_ENV=production`:
- `RUNTIME_DATABASE_URL` (`tracemind_app`: `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEDB`, `NOCREATEROLE`) is **mandatory**; `PrismaService` refuses startup without it and never falls back to `DATABASE_URL`.
- `DATABASE_URL` is reserved exclusively for Prisma migrations (`prisma migrate deploy`) and role provisioning (`infrastructure/scripts/setup-runtime-db-role.sh`).
- `AI_EXECUTION_CONTEXT_SECRET` must be set to a distinct `>= 32`-character random secret when `AI_ENABLED=true`; falling back to `JWT_ACCESS_SECRET` or `AI_INTERNAL_SERVICE_TOKEN` is rejected in production.
- `AI_INTERNAL_SERVICE_TOKEN` (`>= 24` chars) authenticates NestJS <-> FastAPI internal traffic.
- `GEMINI_API_KEY` belongs exclusively to the `ai` service (`apps/ai`) and must never be supplied to `apps/web`.
- `AI_ALLOW_SMOKE_TEST_IN_PROD=false` by default to prevent accidental external Gemini test traffic in production.
- When `STORAGE_DRIVER=s3`, `S3_BUCKET` and valid AWS/S3-compatible credentials or IAM task role credentials are required.

Provision the least-privilege PostgreSQL role before first start:

```bash
RUNTIME_DB_PASSWORD="replace-with-strong-password" ./infrastructure/scripts/setup-runtime-db-role.sh
```

## 3. Rollout Procedure

1. Apply database migrations using the migration credential (`DATABASE_URL`):
   ```bash
   pnpm --filter @tracemind/api db:migrate:deploy
   ```
2. Verify all 8 migrations and 15 RLS-enforced tables are active:
   ```bash
   pnpm --filter @tracemind/api prisma migrate status --schema=apps/api/prisma/schema.prisma
   ```
3. Build and start services:
   ```bash
   docker compose --profile full-stack up -d --build
   ```
4. Validate readiness and observability endpoints:
   - Liveness: `GET /api/v1/health`
   - Readiness (`database`, `redis`, `storage`, `ai`): `GET /api/v1/health/ready`
   - Prometheus metrics (requires `SUPER_ADMIN` JWT or `X-Internal-Service-Token`): `GET /api/v1/health/metrics`

## 4. Rollback & Safe Degraded Mode

- If Gemini experiences outages or quota exhaustion, the `ai` circuit breaker opens after `AI_CIRCUIT_BREAKER_THRESHOLD` transient failures (default `5`) for `AI_CIRCUIT_BREAKER_COOLDOWN_MS` (`30000` ms), while NestJS falls back to deterministic system summaries/explanations where supported.
- Setting `AI_ENABLED=false` cleanly disables external Gemini execution while keeping all core workforce, attendance, visit, assignment, analytics, and previously generated exports operational.
