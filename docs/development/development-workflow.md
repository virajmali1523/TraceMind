# TraceMind Development Workflow

## 1. Prerequisites

- **Node.js**: `>= 20.19.0` (verified on Node `26.x`)
- **pnpm**: `>= 10.0.0` (`npm install -g pnpm@10` or `npx pnpm@10.34.10`)
- **Docker & Docker Compose**: Required to run PostgreSQL 16 + PostGIS 3.4 and Redis 7 locally

## 2. Initial Setup

1. Copy `.env.example` to `.env` (and configure `apps/api/.env` / `apps/web/.env.local` if overriding per-app):
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL/PostGIS and Redis:
   ```bash
   docker compose up -d
   ```
3. Install workspace dependencies:
   ```bash
   pnpm install
   ```
4. Generate Prisma client, apply migrations, and seed demo data:
   ```bash
   pnpm db:generate
   pnpm db:migrate:deploy
   pnpm db:seed
   ```
5. Start development servers:
   ```bash
   pnpm dev
   ```
   - Web Frontend: `http://localhost:3000`
   - NestJS API: `http://localhost:4000/api/v1`
   - Swagger Docs: `http://localhost:4000/api/docs`

## 3. Verification Commands

- `pnpm typecheck` — Strict TypeScript checks across all packages and apps
- `pnpm lint` — ESLint checks across web and API
- `pnpm test` — Jest unit tests (plus `pnpm --filter @tracemind/api test:e2e` for API e2e)
- `pnpm build` — Full Turborepo production build
