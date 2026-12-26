import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import { UpdateOrganizationDto } from './dto/update-organization.dto';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly scopeService: AuthorizationScopeService,
  ) {}

  async getCurrent(user: AuthenticatedUser) {
    const organizationId = this.scopeService.requireOrganizationId(user);
    const organization = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        industry: true,
        timezone: true,
        subscriptionTier: true,
        subscriptionStatus: true,
        workdayStartHour: true,
        workdayEndHour: true,
        defaultGeofenceM: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return organization;
  }

  async updateCurrent(
    user: AuthenticatedUser,
    dto: UpdateOrganizationDto,
  ) {
    const organizationId = this.scopeService.requireOrganizationId(user);
    const existing = await this.getCurrent(user);

    if (dto.timezone !== undefined) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: dto.timezone });
      } catch {
        throw new BadRequestException(`Invalid IANA timezone "${dto.timezone}".`);
      }
    }

    const nextStart = dto.workdayStartHour ?? existing.workdayStartHour;
    const nextEnd = dto.workdayEndHour ?? existing.workdayEndHour;
    if (nextStart >= nextEnd) {
      throw new BadRequestException('Workday start hour must be earlier than workday end hour.');
    }

    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.industry !== undefined ? { industry: dto.industry } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
        ...(dto.workdayStartHour !== undefined ? { workdayStartHour: dto.workdayStartHour } : {}),
        ...(dto.workdayEndHour !== undefined ? { workdayEndHour: dto.workdayEndHour } : {}),
        ...(dto.defaultGeofenceM !== undefined ? { defaultGeofenceM: dto.defaultGeofenceM } : {}),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        industry: true,
        timezone: true,
        subscriptionTier: true,
        subscriptionStatus: true,
        workdayStartHour: true,
        workdayEndHour: true,
        defaultGeofenceM: true,
        isActive: true,
        updatedAt: true,
      },
    });

    await this.auditService.record({
      organizationId,
      actorId: user.id,
      action: 'organization.updated',
      resourceType: 'Organization',
      resourceId: organizationId,
      beforeState: { name: existing.name, timezone: existing.timezone },
      afterState: { name: updated.name, timezone: updated.timezone },
    });

    return updated;
  }

  async getHierarchy(user: AuthenticatedUser, requestedOrgId?: string) {
    if (user.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Use /platform/hierarchy for administrative directory visibility');
    }
    const organizationId = this.scopeService.requireOrganizationId(user);

    if (requestedOrgId && requestedOrgId !== organizationId) {
      throw new ForbiddenException('Cross-organization hierarchy access is denied');
    }

    const org = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        industry: true,
        isActive: true,
      },
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    const isTeamLeader = user.role === SystemRole.TEAM_LEADER;

    const teams = await this.prisma.team.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(isTeamLeader ? { leaderId: user.id } : {}),
      },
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
          orderBy: { user: { firstName: 'asc' } },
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
    });

    if (isTeamLeader) {
      return {
        ...org,
        orgAdmins: [],
        teams: teams.map((t) => ({
          id: t.id,
          name: t.name,
          region: t.region,
          leader: t.leader,
          employees: t.members.map((m) => m.user),
        })),
        unassignedEmployees: [],
      };
    }

    const orgUsers = await this.prisma.user.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { firstName: 'asc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        employeeCode: true,
        jobTitle: true,
        status: true,
        role: { select: { systemRole: true } },
      },
    });

    const orgAdmins = orgUsers.filter(
      (u) => u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
    );
    const assignedEmpIds = new Set(
      teams.flatMap((t) => t.members.map((m) => m.user.id)),
    );
    const unassignedEmployees = orgUsers.filter(
      (u) => u.role.systemRole === SystemRole.FIELD_AGENT && !assignedEmpIds.has(u.id),
    );

    return {
      ...org,
      orgAdmins,
      teams: teams.map((t) => ({
        id: t.id,
        name: t.name,
        region: t.region,
        leader: t.leader,
        employees: t.members.map((m) => m.user),
      })),
      unassignedEmployees,
    };
  }
}
