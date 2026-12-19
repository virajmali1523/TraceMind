-- Phase 2C.3.5A: Team Leader Self-Attendance & Nullable Location Accuracy
-- 1. Add minimal nullable accuracy columns to attendance (zero impact on historical records)
ALTER TABLE "attendance"
  ADD COLUMN IF NOT EXISTS "punch_in_accuracy_m" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "punch_out_accuracy_m" DOUBLE PRECISION;

-- 2. Ensure attendance:write permission exists and idempotently grant it to TEAM_LEADER roles
INSERT INTO permissions (id, code, module, description)
VALUES (
  gen_random_uuid(),
  'attendance:write',
  'attendance',
  'Allows recording self attendance punch-in and punch-out'
)
ON CONFLICT (code) DO NOTHING;

WITH tl_roles AS (
  SELECT id FROM roles
  WHERE system_role = 'TEAM_LEADER'::"SystemRole"
),
att_write_perm AS (
  SELECT id FROM permissions
  WHERE code = 'attendance:write'
)
INSERT INTO role_permissions (role_id, permission_id)
SELECT tlr.id, awp.id
FROM tl_roles tlr
CROSS JOIN att_write_perm awp
ON CONFLICT (role_id, permission_id) DO NOTHING;

UPDATE roles
SET description = 'Manages assigned field team, self attendance, visits, and team analytics'
WHERE system_role = 'TEAM_LEADER'::"SystemRole";
