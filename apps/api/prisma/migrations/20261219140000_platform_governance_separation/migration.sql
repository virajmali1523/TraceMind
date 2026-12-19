-- Phase 2C.3.4A: Platform Governance & Operational Access Separation
-- Idempotently reconciles SUPER_ADMIN permissions to strictly platform-governance permissions
-- and disables any active platform-scoped operational intelligence schedules while preserving
-- historical intelligence records and client-organization data untouched.

-- 1. Ensure platform governance permission definitions exist
INSERT INTO permissions (id, code, module, description)
VALUES
  (gen_random_uuid(), 'platform:organizations:read', 'platform', 'Allows listing and inspecting platform client organizations'),
  (gen_random_uuid(), 'platform:organizations:write', 'platform', 'Allows provisioning and updating client organization status'),
  (gen_random_uuid(), 'platform:users:read', 'platform', 'Allows listing global platform user directory accounts'),
  (gen_random_uuid(), 'platform:analytics:read', 'platform', 'Allows reading platform-wide governance adoption metrics'),
  (gen_random_uuid(), 'platform:settings:read', 'platform', 'Allows reading platform governance settings'),
  (gen_random_uuid(), 'platform:settings:write', 'platform', 'Allows updating platform governance settings'),
  (gen_random_uuid(), 'platform:audit:read', 'platform', 'Allows reading platform administrative audit events'),
  (gen_random_uuid(), 'platform:ai-admin:read', 'platform', 'Allows inspecting AI platform usage, quotas, and service health')
ON CONFLICT (code) DO NOTHING;

-- 2. Reconcile global SUPER_ADMIN role permissions to Platform Governance only
WITH super_admin_roles AS (
  SELECT id FROM roles
  WHERE organization_id IS NULL
    AND system_role = 'SUPER_ADMIN'::"SystemRole"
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
  WHERE organization_id IS NULL
    AND system_role = 'SUPER_ADMIN'::"SystemRole"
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

-- Update SUPER_ADMIN description cleanly
UPDATE roles
SET description = 'Platform owner managing tenant governance and AI infrastructure (no tenant operational data access)'
WHERE organization_id IS NULL
  AND system_role = 'SUPER_ADMIN'::"SystemRole";

-- 3. Disable any SUPER_ADMIN-owned or PLATFORM-scoped operational intelligence schedules
--    without deleting historical records
UPDATE ai_briefing_schedules
SET enabled = false
WHERE scope_type = 'PLATFORM'::"AIBriefingScopeType"
   OR owner_user_id IN (
     SELECT u.id FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE r.system_role = 'SUPER_ADMIN'::"SystemRole"
   );

UPDATE intelligence_report_schedules
SET enabled = false
WHERE scope_type = 'PLATFORM'::"AIBriefingScopeType"
   OR owner_user_id IN (
     SELECT u.id FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE r.system_role = 'SUPER_ADMIN'::"SystemRole"
   );
