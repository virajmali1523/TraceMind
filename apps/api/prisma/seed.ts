import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient, SystemRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { ROLE_DESCRIPTIONS, SYSTEM_ROLE_PERMISSIONS } from '../src/modules/auth/role-defaults';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const prisma = new PrismaClient();

async function upsertUser(params: {
  organizationId: string | null;
  roleId: string;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  employeeCode: string;
  jobTitle: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  return prisma.user.upsert({
    where: { email: normalizedEmail },
    update: {
      organizationId: params.organizationId,
      roleId: params.roleId,
      passwordHash: params.passwordHash,
      firstName: params.firstName,
      lastName: params.lastName,
      employeeCode: params.employeeCode,
      jobTitle: params.jobTitle,
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
    },
    create: {
      organizationId: params.organizationId,
      roleId: params.roleId,
      email: normalizedEmail,
      passwordHash: params.passwordHash,
      firstName: params.firstName,
      lastName: params.lastName,
      employeeCode: params.employeeCode,
      jobTitle: params.jobTitle,
      status: 'ACTIVE',
    },
  });
}

async function ensureTenantRoles(
  organizationId: string,
  permissionMap: Map<string, string>,
) {
  const tenantRoles = [
    SystemRole.ORGANIZATION_ADMIN,
    SystemRole.TEAM_LEADER,
    SystemRole.FIELD_AGENT,
  ] as const;

  const roleIdByEnum = new Map<SystemRole, string>();

  for (const roleEnum of tenantRoles) {
    const role = await prisma.role.upsert({
      where: {
        organizationId_name: {
          organizationId,
          name: roleEnum,
        },
      },
      update: {
        systemRole: roleEnum,
        description: ROLE_DESCRIPTIONS[roleEnum],
      },
      create: {
        organizationId,
        name: roleEnum,
        systemRole: roleEnum,
        description: ROLE_DESCRIPTIONS[roleEnum],
        isSystem: true,
      },
    });

    roleIdByEnum.set(roleEnum, role.id);

    const rolePerms = SYSTEM_ROLE_PERMISSIONS[roleEnum]
      .map((code) => permissionMap.get(code))
      .filter((id): id is string => Boolean(id))
      .map((permissionId) => ({
        roleId: role.id,
        permissionId,
      }));

    if (rolePerms.length > 0) {
      await prisma.rolePermission.createMany({
        data: rolePerms,
        skipDuplicates: true,
      });
    }
  }

  return roleIdByEnum;
}

async function main() {
  console.log('Seeding TraceMind multi-tenant role hierarchy dataset...');

  // 1. Ensure all permissions exist
  const allCodes = Array.from(new Set(Object.values(SYSTEM_ROLE_PERMISSIONS).flat()));

  for (const code of allCodes) {
    await prisma.permission.upsert({
      where: { code },
      update: {},
      create: {
        code,
        module: code.split(':')[0] ?? 'general',
        description: `Allows ${code.replaceAll(':', ' ')}`,
      },
    });
  }

  const permissions = await prisma.permission.findMany();
  const permissionMap = new Map(permissions.map((p) => [p.code, p.id]));

  // 2. Global platform-level SUPER_ADMIN role (organizationId = null)
  let superAdminRole = await prisma.role.findFirst({
    where: {
      organizationId: null,
      systemRole: SystemRole.SUPER_ADMIN,
    },
  });

  if (!superAdminRole) {
    superAdminRole = await prisma.role.create({
      data: {
        organizationId: null,
        name: SystemRole.SUPER_ADMIN,
        systemRole: SystemRole.SUPER_ADMIN,
        description: ROLE_DESCRIPTIONS[SystemRole.SUPER_ADMIN],
        isSystem: true,
      },
    });
  }

  const superAdminPermIds = SYSTEM_ROLE_PERMISSIONS[SystemRole.SUPER_ADMIN]
    .map((code) => permissionMap.get(code))
    .filter((id): id is string => Boolean(id));

  await prisma.rolePermission.deleteMany({
    where: {
      roleId: superAdminRole.id,
      ...(superAdminPermIds.length > 0 ? { permissionId: { notIn: superAdminPermIds } } : {}),
    },
  });

  if (superAdminPermIds.length > 0) {
    await prisma.rolePermission.createMany({
      data: superAdminPermIds.map((permissionId) => ({
        roleId: superAdminRole.id,
        permissionId,
      })),
      skipDuplicates: true,
    });
  }

  const demoPasswordHash = await argon2.hash('pass@123', {
    type: argon2.argon2id,
  });

  // 3. Platform-level Super Admin (not tied to a single client organization)
  const superAdmin = await upsertUser({
    organizationId: null,
    roleId: superAdminRole.id,
    email: 'viraj@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Viraj',
    lastName: 'Mali',
    employeeCode: 'TM-SA-001',
    jobTitle: 'Platform Owner (Super Admin)',
  });

  // 4. Organization A: Apex Realty Field Operations
  const orgA = await prisma.organization.upsert({
    where: { slug: 'apex-realty-demo' },
    update: {},
    create: {
      name: 'Apex Realty Field Operations',
      slug: 'apex-realty-demo',
      industry: 'Real Estate Sales',
      timezone: 'Asia/Kolkata',
      subscriptionTier: 'ENTERPRISE',
      workdayStartHour: 9,
      workdayEndHour: 18,
      defaultGeofenceM: 150,
    },
  });

  const orgARoles = await ensureTenantRoles(orgA.id, permissionMap);

  await upsertUser({
    organizationId: orgA.id,
    roleId: orgARoles.get(SystemRole.ORGANIZATION_ADMIN)!,
    email: 'demo.org@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Demo',
    lastName: 'OrgAdmin',
    employeeCode: 'TM-ORG-001',
    jobTitle: 'Organization Owner',
  });

  const tl1 = await upsertUser({
    organizationId: orgA.id,
    roleId: orgARoles.get(SystemRole.TEAM_LEADER)!,
    email: 'demo.tl1@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Team',
    lastName: 'Lead 1',
    employeeCode: 'TM-TL-001',
    jobTitle: 'Team Lead — Zone 1',
  });

  const tl2 = await upsertUser({
    organizationId: orgA.id,
    roleId: orgARoles.get(SystemRole.TEAM_LEADER)!,
    email: 'demo.tl2@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Team',
    lastName: 'Lead 2',
    employeeCode: 'TM-TL-002',
    jobTitle: 'Team Lead — Zone 2',
  });

  const orgAEmpEmails = [
    ['demo.emp1@gmail.com', 'Employee', 'One', 'TM-EMP-001'],
    ['demo.emp2@gmail.com', 'Employee', 'Two', 'TM-EMP-002'],
    ['demo.emp3@gmail.com', 'Employee', 'Three', 'TM-EMP-003'],
    ['demo.emp4@gmail.com', 'Employee', 'Four', 'TM-EMP-004'],
    ['demo.emp5@gmail.com', 'Employee', 'Five', 'TM-EMP-005'],
    ['demo.emp6@gmail.com', 'Employee', 'Six', 'TM-EMP-006'],
  ] as const;

  const orgAEmployees = [];
  for (const [email, firstName, lastName, employeeCode] of orgAEmpEmails) {
    const emp = await upsertUser({
      organizationId: orgA.id,
      roleId: orgARoles.get(SystemRole.FIELD_AGENT)!,
      email,
      passwordHash: demoPasswordHash,
      firstName,
      lastName,
      employeeCode,
      jobTitle: 'Field Sales Advisor',
    });
    orgAEmployees.push(emp);
  }

  const team1 = await prisma.team.upsert({
    where: {
      organizationId_name: {
        organizationId: orgA.id,
        name: 'Alpha Field Team (TL 1)',
      },
    },
    update: { leaderId: tl1.id },
    create: {
      organizationId: orgA.id,
      leaderId: tl1.id,
      name: 'Alpha Field Team (TL 1)',
      region: 'Zone 1',
      description: 'Field sales team managed by Team Lead 1',
    },
  });

  const team2 = await prisma.team.upsert({
    where: {
      organizationId_name: {
        organizationId: orgA.id,
        name: 'Bravo Field Team (TL 2)',
      },
    },
    update: { leaderId: tl2.id },
    create: {
      organizationId: orgA.id,
      leaderId: tl2.id,
      name: 'Bravo Field Team (TL 2)',
      region: 'Zone 2',
      description: 'Field sales team managed by Team Lead 2',
    },
  });

  await prisma.teamMember.createMany({
    data: [
      { organizationId: orgA.id, teamId: team1.id, userId: tl1.id },
      { organizationId: orgA.id, teamId: team1.id, userId: orgAEmployees[0]!.id },
      { organizationId: orgA.id, teamId: team1.id, userId: orgAEmployees[1]!.id },
      { organizationId: orgA.id, teamId: team1.id, userId: orgAEmployees[2]!.id },
      { organizationId: orgA.id, teamId: team2.id, userId: tl2.id },
      { organizationId: orgA.id, teamId: team2.id, userId: orgAEmployees[3]!.id },
      { organizationId: orgA.id, teamId: team2.id, userId: orgAEmployees[4]!.id },
      { organizationId: orgA.id, teamId: team2.id, userId: orgAEmployees[5]!.id },
    ],
    skipDuplicates: true,
  });

  // 5. Organization B: Summit Property Inspections (for multi-tenant & cross-org isolation)
  const orgB = await prisma.organization.upsert({
    where: { slug: 'summit-inspections-demo' },
    update: {},
    create: {
      name: 'Summit Property Inspections',
      slug: 'summit-inspections-demo',
      industry: 'Property Inspection',
      timezone: 'Asia/Kolkata',
      subscriptionTier: 'GROWTH',
      workdayStartHour: 9,
      workdayEndHour: 18,
      defaultGeofenceM: 150,
    },
  });

  const orgBRoles = await ensureTenantRoles(orgB.id, permissionMap);

  await upsertUser({
    organizationId: orgB.id,
    roleId: orgBRoles.get(SystemRole.ORGANIZATION_ADMIN)!,
    email: 'orgb.admin@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Rohan',
    lastName: 'Deshmukh',
    employeeCode: 'SM-ORG-001',
    jobTitle: 'Organization Owner',
  });

  const tl3 = await upsertUser({
    organizationId: orgB.id,
    roleId: orgBRoles.get(SystemRole.TEAM_LEADER)!,
    email: 'orgb.tl3@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Sneha',
    lastName: 'Kulkarni',
    employeeCode: 'SM-TL-003',
    jobTitle: 'Inspection Team Lead',
  });

  const emp7 = await upsertUser({
    organizationId: orgB.id,
    roleId: orgBRoles.get(SystemRole.FIELD_AGENT)!,
    email: 'orgb.emp7@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Amit',
    lastName: 'Patil',
    employeeCode: 'SM-EMP-007',
    jobTitle: 'Property Inspector',
  });

  const emp8 = await upsertUser({
    organizationId: orgB.id,
    roleId: orgBRoles.get(SystemRole.FIELD_AGENT)!,
    email: 'orgb.emp8@gmail.com',
    passwordHash: demoPasswordHash,
    firstName: 'Neha',
    lastName: 'Joshi',
    employeeCode: 'SM-EMP-008',
    jobTitle: 'Property Inspector',
  });

  const team3 = await prisma.team.upsert({
    where: {
      organizationId_name: {
        organizationId: orgB.id,
        name: 'Metro Inspection Team (TL 3)',
      },
    },
    update: { leaderId: tl3.id },
    create: {
      organizationId: orgB.id,
      leaderId: tl3.id,
      name: 'Metro Inspection Team (TL 3)',
      region: 'West Metro',
      description: 'Property inspection team led by Team Lead 3',
    },
  });

  await prisma.teamMember.createMany({
    data: [
      { organizationId: orgB.id, teamId: team3.id, userId: tl3.id },
      { organizationId: orgB.id, teamId: team3.id, userId: emp7.id },
      { organizationId: orgB.id, teamId: team3.id, userId: emp8.id },
    ],
    skipDuplicates: true,
  });

  console.log(
    `Seeded Platform SuperAdmin (${superAdmin.email}) + Org A (${orgA.name}) + Org B (${orgB.name})`,
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
