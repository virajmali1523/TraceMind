# TraceMind — Field Operations Intelligence SaaS

TraceMind is a multi-tenant Field Operations Intelligence SaaS platform built with **Next.js (App Router)**, **NestJS**, **PostgreSQL + PostGIS**, and **Redis + BullMQ**.

## Monorepo Layout

- `apps/web` — Next.js enterprise web application (Tailwind CSS, shadcn-style UI tokens, TanStack Query, React Hook Form, Zod, Recharts, MapLibre GL JS)
- `apps/api` — NestJS modular-monolith REST & Socket.IO API (Prisma ORM, Argon2id auth, JWT + rotating refresh tokens, BullMQ, Swagger)
- `apps/ai` — Internal Python FastAPI + Google Gen AI (`google-genai`) AI Operations Intelligence service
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
- [AI Infrastructure Architecture](docs/architecture/ai-infrastructure.md)
- [Authorized AI Tools & Analytics Integration](docs/architecture/ai-tools.md)
- [Ask TraceMind Conversational Assistant](docs/architecture/ask-tracemind.md)
- [Automated Operational Briefings](docs/architecture/operational-briefings.md)
- [Intelligent Operational Anomaly Detection](docs/architecture/anomaly-detection.md)
- [Smart Recommendations & AI Report Generation](docs/architecture/recommendations-and-reports.md)
- [Python AI Service Guide](apps/ai/README.md)
- [AI Production Readiness Assessment](docs/ai-production-readiness.md)
- [Security Audit & Hardening Report](docs/security-audit.md)
- [AI Accuracy & Evaluation Guide](docs/ai-evaluation.md)
- [Performance & Benchmark Results](docs/performance-benchmarks.md)
- [Production Deployment Guide](docs/deployment-guide.md)
- [Backup, Recovery & Retention Guide](docs/backup-and-recovery.md)
- [Database Architecture](docs/database/database-architecture.md)
- [API Architecture](docs/api/api-architecture.md)
- [Development Workflow](docs/development/development-workflow.md)
