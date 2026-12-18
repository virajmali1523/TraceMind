# TraceMind API Architecture

## 1. Versioning & Documentation

- **Base URL**: `/api/v1` (NestJS URI versioning `VersioningType.URI`).
- **OpenAPI / Swagger**: Served at `/api/docs` in non-production environments with Bearer JWT authorization persistence.

## 2. Standardized Response Envelopes

### Success Response
```json
{
  "success": true,
  "data": {},
  "timestamp": "2026-12-18T07:30:00.000Z"
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid email or password",
    "statusCode": 401
  },
  "timestamp": "2026-12-18T07:30:00.000Z",
  "path": "/api/v1/auth/login"
}
```

## 3. Implemented Foundation Endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | API liveness probe |
| `GET` | `/api/v1/health/ready` | Public | PostgreSQL & Redis readiness probe |
| `POST` | `/api/v1/auth/register-organization` | Public | Provision organization, default roles, and initial admin |
| `POST` | `/api/v1/auth/login` | Public | Authenticate user (`web` cookie or `mobile` token payload) |
| `POST` | `/api/v1/auth/refresh` | Public | Rotate refresh token and issue new access token |
| `POST` | `/api/v1/auth/logout` | Bearer | Revoke refresh token and clear web cookie |
| `GET` | `/api/v1/auth/me` | Bearer | Current user profile, role, permissions, and organization |
| `POST` | `/api/v1/auth/forgot-password` | Public | Request password reset token |
| `POST` | `/api/v1/auth/reset-password` | Public | Complete password reset and revoke active sessions |
| `GET` | `/api/v1/organizations/current` | `organizations:read` | Fetch current authenticated organization |
| `PATCH` | `/api/v1/organizations/current` | `ORGANIZATION_ADMIN` | Update organization profile, work hours, and geofence defaults |
| `GET` | `/api/v1/users` | `users:read` | Paginated, searchable organization employee directory |
| `GET` | `/api/v1/analytics/overview` | `analytics:read` | Real-time database counts for dashboard overview |
| `GET` | `/api/v1/audit` | `audit:read` | Organization-scoped audit log stream |
| `GET` | `/api/v1/intelligence/status` | `intelligence:read` | External AI service readiness status |
