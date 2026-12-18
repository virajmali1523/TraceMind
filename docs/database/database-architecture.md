# TraceMind Database Architecture

## 1. Engine & Spatial Extensions

- **Primary Database**: PostgreSQL 16 with **PostGIS 3.4** (`postgis/postgis:16-3.4`).
- **Required Extensions**: `postgis` and `pgcrypto`, initialized via `infrastructure/docker/postgres/init-extensions.sql` and ensured in the initial SQL migration (`apps/api/prisma/migrations/0001_init/migration.sql`).
- **Spatial Coordinate Reference**: `GEOGRAPHY(Point, 4326)` (WGS 84) for accurate meter-based distance and geofence calculations, backed by PostgreSQL `GIST` spatial indexes.

## 2. Core Entities

| Domain | Tables |
| --- | --- |
| Tenancy & RBAC | `organizations`, `roles`, `permissions`, `role_permissions`, `users`, `refresh_tokens`, `password_reset_tokens` |
| Workforce & Customers | `teams`, `team_members`, `customers` |
| Field Operations | `assignments`, `visits`, `visit_evidences`, `attendance`, `gps_points`, `activity_events` |
| Governance | `notifications`, `audit_logs` |

## 3. Multi-Tenant Constraints & Indexing Strategy

- Every business table carries an `organization_id` UUID foreign key referencing `organizations(id)`.
- Primary operational queries are covered by composite indexes beginning with `organization_id` (e.g., `(organization_id, status, deleted_at)`, `(organization_id, user_id, recorded_at)`).
- Soft deletion (`deleted_at`) is applied only to business entities (`organizations`, `users`, `teams`, `customers`, `assignments`, `visits`) and excluded from immutable telemetry/audit tables (`gps_points`, `activity_events`, `audit_logs`, `refresh_tokens`).

## 4. Defense-in-Depth Row-Level Security (RLS)

`PrismaService.withTenantContext(organizationId, fn)` sets transaction-local `app.current_organization_id` via `set_config(..., true)`. A production RLS policy template is provided in `infrastructure/docker/postgres/rls-policies.sql` for use with a non-superuser application database role.
