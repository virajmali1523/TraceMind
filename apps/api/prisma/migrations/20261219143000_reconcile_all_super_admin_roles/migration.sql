-- Ensure EVERY role row with system_role = 'SUPER_ADMIN' (including any legacy org-scoped rows)
-- holds ONLY platform:* governance permissions and zero client operational permissions.

WITH super_admin_roles AS (
  SELECT id FROM roles
  WHERE system_role = 'SUPER_ADMIN'::"SystemRole"
),
governance_perms AS (
  SELECT id FROM permissions
  WHERE code IN (
    'platform:organizations:read',
    'platform:organizations:write',
    'platform:users:read',
    'platform:analytics:read',
    'platform:settings:read',
    'platform:settings:write',
    'platform:audit:read',
    'platform:ai-admin:read'
  )
)
DELETE FROM role_permissions rp
USING super_admin_roles sar
WHERE rp.role_id = sar.id
  AND rp.permission_id NOT IN (SELECT id FROM governance_perms);

WITH super_admin_roles AS (
  SELECT id FROM roles
  WHERE system_role = 'SUPER_ADMIN'::"SystemRole"
),
governance_perms AS (
  SELECT id FROM permissions
  WHERE code IN (
    'platform:organizations:read',
    'platform:organizations:write',
    'platform:users:read',
    'platform:analytics:read',
    'platform:settings:read',
    'platform:settings:write',
    'platform:audit:read',
    'platform:ai-admin:read'
  )
)
INSERT INTO role_permissions (role_id, permission_id)
SELECT sar.id, gp.id
FROM super_admin_roles sar
CROSS JOIN governance_perms gp
ON CONFLICT (role_id, permission_id) DO NOTHING;
