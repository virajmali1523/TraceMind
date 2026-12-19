import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import { SystemRole } from '@tracemind/shared-types';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import { ROLE_DESCRIPTIONS, SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import {
  CreatePlatformOrganizationDto,
  PlatformUsersQueryDto,
} from './dto/platform.dto';

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listOrganizations(query: PaginationQueryDto) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.OrganizationWhereInput = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { slug: { contains: query.search, mode: 'insensitive' } },
              { industry: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [orgs, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: query.sortOrder },
        include: {
          _count: {
            select: {
              users: { where: { deletedAt: null } },
              teams: { where: { deletedAt: null } },
            },
          },
        },
      }),
      this.prisma.organization.count({ where }),
    ]);

    return {
      items: orgs,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  async createOrganization(actorId: string, dto: CreatePlatformOrganizationDto) {
    const normalizedEmail = dto.adminEmail.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException('An account with this administrator email already exists');
    }

    const passwordHash = await argon2.hash(dto.adminPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const baseSlug = dto.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const permissions = await tx.permission.findMany();
      const permissionMap = new Map(permissions.map((p) => [p.code, p.id]));

      const organization = await tx.organization.create({
        data: {
          name: dto.organizationName.trim(),
          slug,
          industry: dto.industry ?? 'Real Estate Sales',
          timezone: dto.timezone ?? 'Asia/Kolkata',
        },
      });

      const tenantRoles = [
        SystemRole.ORGANIZATION_ADMIN,
        SystemRole.TEAM_LEADER,
        SystemRole.FIELD_AGENT,
      ];

      let orgAdminRoleId = '';
      for (const roleEnum of tenantRoles) {
        const role = await tx.role.create({
          data: {
            organizationId: organization.id,
            name: roleEnum,
            systemRole: roleEnum,
            description: ROLE_DESCRIPTIONS[roleEnum],
            isSystem: true,
          },
        });
        if (roleEnum === SystemRole.ORGANIZATION_ADMIN) {
          orgAdminRoleId = role.id;
        }
        const rolePerms = SYSTEM_ROLE_PERMISSIONS[roleEnum]
          .map((code) => permissionMap.get(code))
          .filter((id): id is string => Boolean(id))
          .map((permissionId) => ({ roleId: role.id, permissionId }));

        if (rolePerms.length > 0) {
          await tx.rolePermission.createMany({ data: rolePerms, skipDuplicates: true });
        }
      }

      const adminUser = await tx.user.create({
        data: {
          organizationId: organization.id,
          roleId: orgAdminRoleId,
          email: normalizedEmail,
          passwordHash,
          firstName: dto.adminFirstName.trim(),
          lastName: dto.adminLastName.trim(),
          jobTitle: 'Organization Owner',
          status: 'ACTIVE',
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
        },
      });

      return { organization, adminUser };
    });

    await this.auditService.record({
      organizationId: result.organization.id,
      actorId,
      action: 'platform.organization_created',
      resourceType: 'Organization',
      resourceId: result.organization.id,
      afterState: {
        name: result.organization.name,
        adminEmail: result.adminUser.email,
      },
    });

    return result;
  }

  async updateOrganizationStatus(actorId: string, organizationId: string, isActive: boolean) {
    const existing = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Organization not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.update({
        where: { id: organizationId },
        data: { isActive },
        select: {
          id: true,
          name: true,
          slug: true,
          isActive: true,
          updatedAt: true,
        },
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { organizationId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return org;
    });

    await this.auditService.record({
      organizationId,
      actorId,
      action: isActive ? 'platform.organization_activated' : 'platform.organization_suspended',
      resourceType: 'Organization',
      resourceId: organizationId,
      beforeState: { isActive: existing.isActive },
      afterState: { isActive },
    });

    return updated;
  }

  async listAllUsers(query: PlatformUsersQueryDto) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
      ...(query.role ? { role: { systemRole: query.role } } : {}),
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: query.sortOrder },
        select: {
          id: true,
          organizationId: true,
          email: true,
          firstName: true,
          lastName: true,
          employeeCode: true,
          jobTitle: true,
          status: true,
          lastLoginAt: true,
          createdAt: true,
          organization: {
            select: { id: true, name: true, slug: true, isActive: true },
          },
          role: {
            select: { id: true, name: true, systemRole: true },
          },
          teamMemberships: {
            select: {
              team: {
                select: {
                  id: true,
                  name: true,
                  leader: { select: { id: true, firstName: true, lastName: true, email: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  async getPlatformAnalytics() {
    const [orgs, users, totalTeams] = await Promise.all([
      this.prisma.organization.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          industry: true,
          isActive: true,
          createdAt: true,
        },
      }),
      this.prisma.user.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          organizationId: true,
          status: true,
          createdAt: true,
          role: { select: { systemRole: true } },
        },
      }),
      this.prisma.team.count({ where: { deletedAt: null } }),
    ]);

    const totalOrganizations = orgs.length;
    const activeOrganizations = orgs.filter((o) => o.isActive).length;
    const totalOrgAdmins = users.filter(
      (u) => u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
    ).length;
    const totalTeamLeaders = users.filter(
      (u) => u.role.systemRole === SystemRole.TEAM_LEADER,
    ).length;
    const totalEmployees = users.filter(
      (u) => u.role.systemRole === SystemRole.FIELD_AGENT,
    ).length;

    return {
      totalOrganizations,
      activeOrganizations,
      suspendedOrganizations: totalOrganizations - activeOrganizations,
      totalUsers: users.length,
      totalOrgAdmins,
      totalTeamLeaders,
      totalEmployees,
      totalTeams,
    };
  }

  async getPlatformHierarchy() {
    const organizations = await this.prisma.organization.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        industry: true,
        isActive: true,
        users: {
          where: { deletedAt: null },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            jobTitle: true,
            status: true,
            role: { select: { systemRole: true } },
            teamMemberships: { select: { teamId: true } },
          },
          orderBy: { firstName: 'asc' },
        },
        teams: {
          where: { deletedAt: null },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            region: true,
            leader: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                employeeCode: true,
                status: true,
              },
            },
            members: {
              where: {
                user: {
                  deletedAt: null,
                  role: { systemRole: SystemRole.FIELD_AGENT },
                },
              },
              select: {
                user: {
                  select: {
                    id: true,
                    email: true,
                    firstName: true,
                    lastName: true,
                    employeeCode: true,
                    jobTitle: true,
                    status: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return organizations.map((org) => {
      const orgAdmins = org.users.filter(
        (u) => u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
      );
      const assignedEmpIds = new Set(
        org.teams.flatMap((t) => t.members.map((m) => m.user.id)),
      );
      const unassignedEmployees = org.users.filter(
        (u) =>
          u.role.systemRole === SystemRole.FIELD_AGENT && !assignedEmpIds.has(u.id),
      );

      return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        industry: org.industry,
        isActive: org.isActive,
        orgAdmins,
        teams: org.teams.map((t) => ({
          id: t.id,
          name: t.name,
          region: t.region,
          leader: t.leader,
          employees: t.members.map((m) => m.user),
        })),
        unassignedEmployees,
      };
    });
  }
}
