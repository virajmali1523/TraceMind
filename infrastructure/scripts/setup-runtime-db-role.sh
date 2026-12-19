#!/usr/bin/env bash
set -euo pipefail

# Provisions LOGIN credentials for the non-superuser `tracemind_app` PostgreSQL runtime role
# without storing runtime passwords in Prisma migrations or version control.
# Usage:
#   RUNTIME_DB_PASSWORD="your-strong-runtime-password" ./infrastructure/scripts/setup-runtime-db-role.sh

POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-tracemind-postgres}"
POSTGRES_ADMIN_USER="${POSTGRES_ADMIN_USER:-tracemind}"
POSTGRES_DB="${POSTGRES_DB:-tracemind_db}"
RUNTIME_ROLE="${RUNTIME_ROLE:-tracemind_app}"

if [[ -z "${RUNTIME_DB_PASSWORD:-}" ]]; then
  echo "Error: RUNTIME_DB_PASSWORD environment variable must be set." >&2
  exit 1
fi

docker exec -i "$POSTGRES_CONTAINER" psql -U "$POSTGRES_ADMIN_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${RUNTIME_ROLE}') THEN
    CREATE ROLE ${RUNTIME_ROLE} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${RUNTIME_DB_PASSWORD}';
  ELSE
    ALTER ROLE ${RUNTIME_ROLE} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${RUNTIME_DB_PASSWORD}';
  END IF;
END
\$\$;
SQL

echo "Configured least-privilege runtime role '${RUNTIME_ROLE}' (NOSUPERUSER NOBYPASSRLS)."
