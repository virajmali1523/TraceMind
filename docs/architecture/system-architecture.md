# TraceMind System Architecture

## 1. High-Level Overview

TraceMind is built as a **pnpm + Turborepo monorepo** containing a Next.js App Router web application (`apps/web`), a NestJS modular-monolith REST & WebSocket API (`apps/api`), and shared TypeScript packages (`packages/*`).

```
+-------------------------------------------------------------------+
|                        Client Surfaces                            |
|  Next.js Web App (apps/web)     Future React Native Mobile App    |
+---------------+---------------------------------+-----------------+
                | HTTPS (Cookie + Bearer)         | HTTPS (Bearer + Refresh JSON)
                v                                 v
+-------------------------------------------------------------------+
|                 NestJS Modular Monolith (apps/api)                |
|  - REST API (/api/v1/*)  - Socket.IO (/operations)  - Swagger     |
|  - Global Guards: Throttler -> JWT -> Roles -> Permissions        |
+---------------+------------------------+----------------+---------+
                |                        |                |
                v                        v                v
      +-------------------+    +-----------------+   +-------------------+
      | PostgreSQL 16     |    | Redis 7         |   | Future FastAPI    |
      | + PostGIS 3.4     |    | + BullMQ Queues |   | AI Service        |
      | (Primary + GIST)  |    | (Async Jobs)    |   | (Gemini boundary) |
      +-------------------+    +-----------------+   +-------------------+
```

## 2. Multi-Tenancy & Security Model

- **Tenant Derivation**: `organizationId` is never trusted from client request bodies or query strings. Every protected endpoint extracts `organizationId` from the verified JWT payload (`AuthenticatedUser`) validated against PostgreSQL in `JwtStrategy`.
- **RBAC + Permissions**: Four initial system roles (`SUPER_ADMIN`, `ORGANIZATION_ADMIN`, `TEAM_LEADER`, `FIELD_AGENT`) map to fine-grained permission codes (`users:read`, `visits:verify`, `organizations:update`, etc.) enforced by `RolesGuard` and `PermissionsGuard`.
- **Password Hashing**: Argon2id (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`).
- **Brute-Force Protection**: Per-account failed-attempt counters with configurable temporary lockouts (`AUTH_MAX_FAILED_ATTEMPTS`, `AUTH_LOCKOUT_MINUTES`) plus global & endpoint-level `@nestjs/throttler` rate limiting.
- **Refresh Token Rotation**: Opaque random refresh tokens are stored as SHA-256 hashes grouped by `familyId`. Replaying a previously rotated token revokes the entire token family immediately.
- **Audit Trail**: Sensitive mutations (organization registration, login failures/lockouts, password resets, organization settings updates) record immutable `AuditLog` entries.

## 3. Real-Time & Background Processing

- **Socket.IO (`/operations`)**: Verifies JWT during WebSocket handshake and joins clients exclusively into their organization room (`org:<organizationId>`).
- **Redis + BullMQ**: Six dedicated queues (`gps-processing`, `route-calculation`, `visit-verification`, `report-generation`, `notification-delivery`, `ai-analysis`) configured with exponential backoff retries (`attempts: 3`) and bounded retention.

## 4. Future Mobile & AI Integration Boundaries

- **Future React Native Mobile Client**: Auth endpoints accept `deviceType: "mobile"`, returning `refreshToken` in the JSON payload and accepting `refreshToken` in `POST /api/v1/auth/refresh` and `POST /api/v1/auth/logout` request bodies (while web uses `HttpOnly`, `SameSite=Lax` cookies). All business endpoints remain client-agnostic under `/api/v1/*`.
- **Future Python FastAPI + Gemini Intelligence Service**: Isolated behind `IntelligenceService` (`apps/api/src/modules/intelligence/`) using server-side environment variables (`INTELLIGENCE_SERVICE_URL`, `INTELLIGENCE_SERVICE_API_KEY`, `GEMINI_API_KEY`). Credentials are never exposed to browsers.
