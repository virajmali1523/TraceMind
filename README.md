# TraceMind — Field Operations Intelligence SaaS

TraceMind is a multi-tenant Field Operations Intelligence SaaS platform built with **Next.js (App Router)**, **NestJS**, **PostgreSQL + PostGIS**, and **Redis + BullMQ**.

## Monorepo Layout

- `apps/web` — Next.js enterprise web application (Tailwind CSS, shadcn-style UI tokens, TanStack Query, React Hook Form, Zod, Recharts, MapLibre GL JS)
- `apps/api` — NestJS modular-monolith REST & Socket.IO API (Prisma ORM, Argon2id auth, JWT + rotating refresh tokens, BullMQ, Swagger)
- `packages/shared-types` — Shared TypeScript domain enums, RBAC permission constants, and API envelopes
- `packages/validation` — Shared Zod validation schemas for web forms and contract consistency
- `packages/shared-config` — Shared TypeScript configs and design/API constants
- `infrastructure/` — Docker PostGIS/Redis init SQL, RLS policy template, and bootstrap scripts
- `docs/` — System, database, API, and development documentation

## Quick Start

1. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL (PostGIS) and Redis:
   ```bash
   docker compose up -d
   ```
3. Install dependencies and prepare the database:
   ```bash
   pnpm install
   pnpm db:generate
   pnpm db:migrate:deploy
   pnpm db:seed
   ```
4. Run the web and API applications:
   ```bash
   pnpm dev
   ```

## Documentation

- [System Architecture](docs/architecture/system-architecture.md)
- [Database Architecture](docs/database/database-architecture.md)
- [API Architecture](docs/api/api-architecture.md)
- [Development Workflow](docs/development/development-workflow.md)
