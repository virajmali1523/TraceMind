import { PrismaClient, SystemRole, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { ROLE_DESCRIPTIONS, SYSTEM_ROLE_PERMISSIONS } from '../../src/modules/auth/role-defaults';
import { EnterpriseSeedConfig } from './seed-config';
import { SyntheticCredentialEntry } from './seed-manifest';
import { OrganizationBlueprint } from './seed-organizations';
import {
  deterministicUuid,
  SeededRandom,
  SYNTHETIC_FIRST_NAMES,
  SYNTHETIC_LAST_NAMES,
} from './seed-random';

export interface SeededUserBlueprint {
  id: string;
  organizationId: string | null;
  orgKey: string | null;
  roleId: string;
  systemRole: SystemRole;
  teamIndex: number | null;
  teamId: string | null;
  teamName: string | null;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  employeeCode: string;
  jobTitle: string;
  status: UserStatus;
  createdAt: Date;
  isColdStart: boolean;
}

export interface PlannedWorkforce {
  superAdminRoleId: string;
  orgRoleIds: Map<string, Map<SystemRole, string>>;
  users: SeededUserBlueprint[];
  credentials: SyntheticCredentialEntry[];
  seedPassword: string;
}

const INDUSTRY_JOB_TITLES: Record<string, string> = {
  'Real Estate': 'Field Sales Advisor',
  'Pharmaceutical Sales': 'Medical Field Representative',
  'FMCG Distribution': 'Territory Sales Executive',
  'Solar and Energy Services': 'Field Solar Engineer',
  'Field Services': 'Field Service Technician',
};

function generateSyntheticPhone(rng: SeededRandom, index: number): string {
  const mid = String(100 + (index % 899)).padStart(3, '0');
  const tail = String(1000 + rng.int(0, 8999)).padStart(4, '0');
  return `+91-90000-${mid}${tail}`;
}

export function planWorkforce(
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  rng: SeededRandom,
  seedPassword: string,
): PlannedWorkforce {
  const refMs = config.referenceDate.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const orgRoleIds = new Map<string, Map<SystemRole, string>>();
  const users: SeededUserBlueprint[] = [];
  const credentials: SyntheticCredentialEntry[] = [];
  const usedEmails = new Set<string>();

  const superAdminRoleId = deterministicUuid('role', `${config.datasetVersion}:global:SUPER_ADMIN`);

  const reserveEmail = (baseLocal: string, orgKey: string): string => {
    const clean = baseLocal.toLowerCase().replace(/[^a-z0-9.]/g, '');
    let candidate = `${clean}.${orgKey}@example.com`;
    let suffix = 2;
    while (usedEmails.has(candidate)) {
      candidate = `${clean}.${orgKey}${suffix}@example.com`;
      suffix++;
    }
    usedEmails.add(candidate);
    return candidate;
  };

  // Global synthetic Super Admin
  const superAdminId = deterministicUuid('user', `${config.datasetVersion}:superadmin`);
  const saEmail = 'ent.superadmin@example.com';
  usedEmails.add(saEmail);
  users.push({
    id: superAdminId,
    organizationId: null,
    orgKey: null,
    roleId: superAdminRoleId,
    systemRole: SystemRole.SUPER_ADMIN,
    teamIndex: null,
    teamId: null,
    teamName: null,
    email: saEmail,
    firstName: 'Vikramaditya',
    lastName: 'Kulkarni',
    phone: '+91-90000-001001',
    employeeCode: 'ENT-SA-001',
    jobTitle: 'Platform Operations Director',
    status: UserStatus.ACTIVE,
    createdAt: new Date(refMs - (config.historyDays + 30) * dayMs),
    isColdStart: false,
  });
  credentials.push({
    role: SystemRole.SUPER_ADMIN,
    platform: 'WEB',
    email: saEmail,
    password: seedPassword,
    organizationId: null,
    organizationName: null,
    teamId: null,
    teamName: null,
    fullName: 'Vikramaditya Kulkarni',
  });

  let phoneCounter = 10;

  for (const org of orgs) {
    const rolesMap = new Map<SystemRole, string>();
    for (const r of [SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT]) {
      rolesMap.set(r, deterministicUuid('role', `${config.datasetVersion}:${org.slug}:${r}`));
    }
    orgRoleIds.set(org.id, rolesMap);

    const orgPrefix = org.key.slice(0, 3).toUpperCase();

    // 1 Organization Admin per org
    const oaFirst = rng.pick(SYNTHETIC_FIRST_NAMES);
    const oaLast = rng.pick(SYNTHETIC_LAST_NAMES);
    const oaEmail = reserveEmail(`${oaFirst}.${oaLast}`, `${org.key}.admin`);
    const oaId = deterministicUuid('user', `${config.datasetVersion}:${org.slug}:oa:1`);
    users.push({
      id: oaId,
      organizationId: org.id,
      orgKey: org.key,
      roleId: rolesMap.get(SystemRole.ORGANIZATION_ADMIN)!,
      systemRole: SystemRole.ORGANIZATION_ADMIN,
      teamIndex: null,
      teamId: null,
      teamName: null,
      email: oaEmail,
      firstName: oaFirst,
      lastName: oaLast,
      phone: generateSyntheticPhone(rng, phoneCounter++),
      employeeCode: `${orgPrefix}-OA-001`,
      jobTitle: 'Head of Field Operations',
      status: UserStatus.ACTIVE,
      createdAt: new Date(org.createdAt.getTime() + 1 * dayMs),
      isColdStart: false,
    });
    credentials.push({
      role: SystemRole.ORGANIZATION_ADMIN,
      platform: 'WEB',
      email: oaEmail,
      password: seedPassword,
      organizationId: org.id,
      organizationName: org.name,
      teamId: null,
      teamName: null,
      fullName: `${oaFirst} ${oaLast}`,
    });

    // 1 Team Leader + N Field Agents per team
    let empSeq = 1;
    for (let tIdx = 0; tIdx < org.teamCount; tIdx++) {
      const teamId = deterministicUuid('team', `${config.datasetVersion}:${org.slug}:t${tIdx + 1}`);
      const teamName = org.teamNames[tIdx] ?? `${org.regionLabel} Team ${tIdx + 1}`;
      const teamRegion = org.teamRegions[tIdx] ?? org.regionLabel;

      const tlFirst = rng.pick(SYNTHETIC_FIRST_NAMES);
      const tlLast = rng.pick(SYNTHETIC_LAST_NAMES);
      const tlEmail = reserveEmail(`${tlFirst}.${tlLast}.tl${tIdx + 1}`, org.key);
      const tlId = deterministicUuid(
        'user',
        `${config.datasetVersion}:${org.slug}:tl:${tIdx + 1}`,
      );

      users.push({
        id: tlId,
        organizationId: org.id,
        orgKey: org.key,
        roleId: rolesMap.get(SystemRole.TEAM_LEADER)!,
        systemRole: SystemRole.TEAM_LEADER,
        teamIndex: tIdx,
        teamId,
        teamName,
        email: tlEmail,
        firstName: tlFirst,
        lastName: tlLast,
        phone: generateSyntheticPhone(rng, phoneCounter++),
        employeeCode: `${orgPrefix}-TL-${String(tIdx + 1).padStart(2, '0')}`,
        jobTitle: `Team Lead — ${teamRegion}`,
        status: UserStatus.ACTIVE,
        createdAt: new Date(org.createdAt.getTime() + 2 * dayMs),
        isColdStart: false,
      });
      credentials.push({
        role: SystemRole.TEAM_LEADER,
        platform: 'WEB',
        email: tlEmail,
        password: seedPassword,
        organizationId: org.id,
        organizationName: org.name,
        teamId,
        teamName,
        fullName: `${tlFirst} ${tlLast}`,
      });

      const agentCount = org.teamEmployeeCounts[tIdx] ?? 0;
      for (let eIdx = 0; eIdx < agentCount; eIdx++) {
        const first = rng.pick(SYNTHETIC_FIRST_NAMES);
        const last = rng.pick(SYNTHETIC_LAST_NAMES);
        const email = reserveEmail(`${first}.${last}`, org.key);
        const empId = deterministicUuid(
          'user',
          `${config.datasetVersion}:${org.slug}:emp:${empSeq}`,
        );

        // Cold-start on last employee of first team when team >= 6
        const isColdStart = tIdx === 0 && eIdx === agentCount - 1 && agentCount >= 6;
        // Very small realistic minority suspended (~2.5%), excluding cold-start & first 4 employees per team
        const isSuspended = !isColdStart && eIdx >= 5 && rng.bool(0.06);

        const createdAt = isColdStart
          ? new Date(refMs - 5 * dayMs)
          : new Date(org.createdAt.getTime() + 3 * dayMs);

        users.push({
          id: empId,
          organizationId: org.id,
          orgKey: org.key,
          roleId: rolesMap.get(SystemRole.FIELD_AGENT)!,
          systemRole: SystemRole.FIELD_AGENT,
          teamIndex: tIdx,
          teamId,
          teamName,
          email,
          firstName: first,
          lastName: last,
          phone: generateSyntheticPhone(rng, phoneCounter++),
          employeeCode: `${orgPrefix}-FA-${String(empSeq).padStart(3, '0')}`,
          jobTitle: INDUSTRY_JOB_TITLES[org.industry] ?? 'Field Operations Specialist',
          status: isSuspended ? UserStatus.SUSPENDED : UserStatus.ACTIVE,
          createdAt,
          isColdStart,
        });

        // Include representative ACTIVE field agents from every organization cleanly
        if (tIdx === 0 && eIdx < 2 && !isSuspended) {
          credentials.push({
            role: SystemRole.FIELD_AGENT,
            platform: 'MOBILE_ONLY',
            email,
            password: seedPassword,
            organizationId: org.id,
            organizationName: org.name,
            teamId,
            teamName,
            fullName: `${first} ${last}`,
          });
        }

        empSeq++;
      }
    }
  }

  return {
    superAdminRoleId,
    orgRoleIds,
    users,
    credentials,
    seedPassword,
  };
}

export async function seedUsersAndRoles(
  prisma: PrismaClient,
  plan: PlannedWorkforce,
  orgs: OrganizationBlueprint[],
): Promise<{ createdRoleIds: string[]; createdUserIds: string[] }> {
  const createdRoleIds: string[] = [];
  const createdUserIds: string[] = [];

  // 1. Ensure permissions exist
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

  // 2. Ensure global SUPER_ADMIN role
  let saRole = await prisma.role.findFirst({
    where: { organizationId: null, systemRole: SystemRole.SUPER_ADMIN },
  });
  if (!saRole) {
    saRole = await prisma.role.create({
      data: {
        id: plan.superAdminRoleId,
        organizationId: null,
        name: 'SUPER_ADMIN',
        systemRole: SystemRole.SUPER_ADMIN,
        description: ROLE_DESCRIPTIONS[SystemRole.SUPER_ADMIN],
        isSystem: true,
      },
    });
    createdRoleIds.push(saRole.id);
  }
  const saPermIds = SYSTEM_ROLE_PERMISSIONS[SystemRole.SUPER_ADMIN]
    .map((code) => permissionMap.get(code))
    .filter((id): id is string => Boolean(id));
  await prisma.rolePermission.deleteMany({
    where: {
      roleId: saRole.id,
      ...(saPermIds.length > 0 ? { permissionId: { notIn: saPermIds } } : {}),
    },
  });
  if (saPermIds.length > 0) {
    await prisma.rolePermission.createMany({
      data: saPermIds.map((permissionId) => ({ roleId: saRole.id, permissionId })),
      skipDuplicates: true,
    });
  }

  // Remap super admin roleId to actual DB role id if global role already existed
  const actualSuperAdminRoleId = saRole.id;

  // 3. Ensure tenant roles for each enterprise organization
  for (const org of orgs) {
    const plannedMap = plan.orgRoleIds.get(org.id)!;
    for (const roleEnum of [
      SystemRole.ORGANIZATION_ADMIN,
      SystemRole.TEAM_LEADER,
      SystemRole.FIELD_AGENT,
    ] as const) {
      const targetId = plannedMap.get(roleEnum)!;
      const role = await prisma.role.upsert({
        where: { organizationId_name: { organizationId: org.id, name: roleEnum } },
        update: {},
        create: {
          id: targetId,
          organizationId: org.id,
          name: roleEnum,
          systemRole: roleEnum,
          description: ROLE_DESCRIPTIONS[roleEnum],
          isSystem: true,
        },
      });
      if (role.id === targetId) {
        createdRoleIds.push(role.id);
      }
      const rolePerms = SYSTEM_ROLE_PERMISSIONS[roleEnum]
        .map((code) => permissionMap.get(code))
        .filter((id): id is string => Boolean(id))
        .map((permissionId) => ({ roleId: role.id, permissionId }));
      if (rolePerms.length > 0) {
        await prisma.rolePermission.createMany({ data: rolePerms, skipDuplicates: true });
      }
    }
  }

  // 4. Hash synthetic password once (argon2id) and upsert users cleanly
  const passwordHash = await argon2.hash(plan.seedPassword, { type: argon2.argon2id });

  for (const u of plan.users) {
    const resolvedRoleId =
      u.systemRole === SystemRole.SUPER_ADMIN ? actualSuperAdminRoleId : u.roleId;

    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        id: u.id,
        organizationId: u.organizationId,
        roleId: resolvedRoleId,
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        phone: u.phone,
        employeeCode: u.employeeCode,
        jobTitle: u.jobTitle,
        status: u.status,
        createdAt: u.createdAt,
      },
    });
    createdUserIds.push(u.id);
  }

  return { createdRoleIds, createdUserIds };
}
