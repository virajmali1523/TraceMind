import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  AuthenticatedUser,
  SystemRole,
} from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import {
  AssignmentsQueryDto,
  CreateAssignmentDto,
  UpdateAssignmentDto,
} from './dto/assignments.dto';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(actor: AuthenticatedUser, query: AssignmentsQueryDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access client organization assignments');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const skip = (query.page - 1) * query.limit;

    const andClauses: Array<Record<string, unknown>> = [];

    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      andClauses.push({
        OR: [
          { teamId: { in: scope.teamIds } },
          { assigneeId: { in: scope.employeeIds } },
        ],
      });
    } else if (actor.role === SystemRole.FIELD_AGENT) {
      andClauses.push({ assigneeId: actor.id });
    }

    if (query.status) {
      andClauses.push({ status: query.status });
    }
    if (query.priority) {
      andClauses.push({ priority: query.priority });
    }
    if (query.assigneeId && actor.role !== SystemRole.FIELD_AGENT) {
      andClauses.push({ assigneeId: query.assigneeId });
    }
    if (query.teamId && actor.role !== SystemRole.FIELD_AGENT) {
      andClauses.push({ teamId: query.teamId });
    }
    if (query.customerId) {
      andClauses.push({ customerId: query.customerId });
    }
    if (query.overdue === true) {
      andClauses.push({
        dueAt: { lt: new Date() },
        status: {
          in: [
            AssignmentStatus.PENDING,
            AssignmentStatus.ASSIGNED,
            AssignmentStatus.IN_PROGRESS,
          ],
        },
      });
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      andClauses.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' as const } },
          { customer: { name: { contains: term, mode: 'insensitive' as const } } },
          { assignee: { firstName: { contains: term, mode: 'insensitive' as const } } },
          { assignee: { lastName: { contains: term, mode: 'insensitive' as const } } },
        ],
      });
    }

    const where = {
      organizationId,
      deletedAt: null,
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
    };

    const orderBy =
      query.sortBy === 'dueAt'
        ? [{ dueAt: query.sortOrder }, { createdAt: query.sortOrder }]
        : { createdAt: query.sortOrder };

    const [items, total] = await Promise.all([
      this.prisma.assignment.findMany({
        where,
        skip,
        take: query.limit,
        orderBy,
        include: {
          customer: {
            select: { id: true, name: true, city: true, addressLine1: true },
          },
          assignee: {
            select: { id: true, firstName: true, lastName: true, email: true, employeeCode: true },
          },
          team: {
            select: { id: true, name: true },
          },
        },
      }),
      this.prisma.assignment.count({ where }),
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

  async findOne(actor: AuthenticatedUser, id: string) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access client organization assignments');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const assignment = await this.prisma.assignment.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            companyName: true,
            city: true,
            addressLine1: true,
            latitude: true,
            longitude: true,
            geofenceRadiusM: true,
          },
        },
        assignee: {
          select: { id: true, firstName: true, lastName: true, email: true, employeeCode: true },
        },
        team: {
          select: { id: true, name: true, leaderId: true },
        },
        createdBy: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException('Assignment not found in current organization');
    }

    await this.assertCanAccessAssignment(actor, assignment);
    return assignment;
  }

  async create(actor: AuthenticatedUser, dto: CreateAssignmentDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const customer = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, organizationId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!customer) {
      throw new BadRequestException('Customer not found in your organization');
    }

    let resolvedTeamId = dto.teamId;

    if (dto.teamId) {
      const team = await this.prisma.team.findFirst({
        where: { id: dto.teamId, organizationId, deletedAt: null },
        select: { id: true, leaderId: true },
      });
      if (!team) {
        throw new BadRequestException('Team not found in your organization');
      }
      if (actor.role === SystemRole.TEAM_LEADER && team.leaderId !== actor.id) {
        throw new ForbiddenException('Team Leaders can only create assignments for their own team');
      }
    }

    if (dto.assigneeId) {
      const employee = await this.prisma.user.findFirst({
        where: { id: dto.assigneeId, organizationId, deletedAt: null },
        include: {
          role: { select: { systemRole: true } },
          teamMemberships: { select: { teamId: true } },
        },
      });
      if (!employee || employee.role.systemRole !== SystemRole.FIELD_AGENT) {
        throw new BadRequestException('Assignee must be an active Field Employee in your organization');
      }

      if (actor.role === SystemRole.TEAM_LEADER) {
        const scope = await this.scopeService.getTeamLeaderScope(actor);
        if (!scope.employeeIds.includes(dto.assigneeId)) {
          throw new ForbiddenException(
            'Team Leaders can only assign tasks to employees in their own team',
          );
        }
        if (!resolvedTeamId) {
          const matchingTeam = employee.teamMemberships.find((tm) =>
            scope.teamIds.includes(tm.teamId),
          );
          resolvedTeamId = matchingTeam?.teamId;
        }
      } else if (!resolvedTeamId && employee.teamMemberships[0]) {
        resolvedTeamId = employee.teamMemberships[0].teamId;
      }
    } else if (actor.role === SystemRole.TEAM_LEADER && !resolvedTeamId) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      resolvedTeamId = scope.teamIds[0];
    }

    const initialStatus =
      dto.assigneeId || resolvedTeamId ? AssignmentStatus.ASSIGNED : AssignmentStatus.PENDING;

    const assignment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.assignment.create({
        data: {
          organizationId,
          customerId: dto.customerId,
          assigneeId: dto.assigneeId ?? null,
          teamId: resolvedTeamId ?? null,
          createdById: actor.id,
          title: dto.title.trim(),
          description: dto.description?.trim() ?? null,
          status: initialStatus,
          priority: dto.priority ?? 'MEDIUM',
          scheduledStart: dto.scheduledStart ? new Date(dto.scheduledStart) : null,
          scheduledEnd: dto.scheduledEnd ? new Date(dto.scheduledEnd) : null,
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
        },
        include: {
          customer: { select: { id: true, name: true, city: true } },
          assignee: { select: { id: true, firstName: true, lastName: true, email: true } },
          team: { select: { id: true, name: true } },
        },
      });

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: 'assignment.created',
          entityType: 'Assignment',
          entityId: created.id,
          summary: `Created assignment "${created.title}" for ${customer.name}`,
        },
      });

      if (dto.assigneeId) {
        await tx.notification.create({
          data: {
            organizationId,
            userId: dto.assigneeId,
            channel: 'IN_APP',
            title: 'New Field Assignment',
            body: `You have been assigned "${created.title}" at ${customer.name}.`,
            metadata: { assignmentId: created.id },
          },
        });
      }

      return created;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'assignment.created',
      resourceType: 'Assignment',
      resourceId: assignment.id,
      afterState: {
        title: assignment.title,
        status: assignment.status,
        assigneeId: assignment.assigneeId,
      },
    });

    return assignment;
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateAssignmentDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const existing = await this.findOne(actor, id);

    if (dto.customerId) {
      const customer = await this.prisma.customer.findFirst({
        where: { id: dto.customerId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!customer) {
        throw new BadRequestException('Customer not found in your organization');
      }
    }

    if (dto.teamId) {
      const team = await this.prisma.team.findFirst({
        where: { id: dto.teamId, organizationId, deletedAt: null },
        select: { id: true, leaderId: true },
      });
      if (!team) {
        throw new BadRequestException('Team not found in your organization');
      }
      if (actor.role === SystemRole.TEAM_LEADER && team.leaderId !== actor.id) {
        throw new ForbiddenException(
          'Team Leaders can only update assignments within their own team',
        );
      }
    }

    if (dto.assigneeId) {
      const employee = await this.prisma.user.findFirst({
        where: { id: dto.assigneeId, organizationId, deletedAt: null },
        include: { role: { select: { systemRole: true } } },
      });
      if (!employee || employee.role.systemRole !== SystemRole.FIELD_AGENT) {
        throw new BadRequestException('Assignee must be an active Field Employee in your organization');
      }
      if (actor.role === SystemRole.TEAM_LEADER) {
        const scope = await this.scopeService.getTeamLeaderScope(actor);
        if (!scope.employeeIds.includes(dto.assigneeId)) {
          throw new ForbiddenException(
            'Team Leaders can only assign tasks to employees in their own team',
          );
        }
      }
    }

    const updated = await this.prisma.assignment.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
        ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
        ...(dto.assigneeId !== undefined ? { assigneeId: dto.assigneeId || null } : {}),
        ...(dto.teamId !== undefined ? { teamId: dto.teamId || null } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.scheduledStart !== undefined
          ? { scheduledStart: dto.scheduledStart ? new Date(dto.scheduledStart) : null }
          : {}),
        ...(dto.scheduledEnd !== undefined
          ? { scheduledEnd: dto.scheduledEnd ? new Date(dto.scheduledEnd) : null }
          : {}),
        ...(dto.dueAt !== undefined ? { dueAt: dto.dueAt ? new Date(dto.dueAt) : null } : {}),
      },
      include: {
        customer: { select: { id: true, name: true, city: true, addressLine1: true } },
        assignee: {
          select: { id: true, firstName: true, lastName: true, email: true, employeeCode: true },
        },
        team: { select: { id: true, name: true } },
      },
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'assignment.updated',
      resourceType: 'Assignment',
      resourceId: id,
      beforeState: { title: existing.title, assigneeId: existing.assigneeId },
      afterState: { title: updated.title, assigneeId: updated.assigneeId },
    });

    return updated;
  }

  async updateStatus(
    actor: AuthenticatedUser,
    id: string,
    status: AssignmentStatus,
  ) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const existing = await this.findOne(actor, id);

    if (
      actor.role === SystemRole.FIELD_AGENT &&
      status !== AssignmentStatus.IN_PROGRESS &&
      status !== AssignmentStatus.COMPLETED
    ) {
      throw new ForbiddenException(
        'Field Employees can only transition assignments to IN_PROGRESS or COMPLETED',
      );
    }

    if (
      actor.role === SystemRole.FIELD_AGENT &&
      existing.status === AssignmentStatus.CANCELLED
    ) {
      throw new BadRequestException('Cannot transition a cancelled assignment');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.assignment.update({
        where: { id },
        data: {
          status,
          completedAt: status === AssignmentStatus.COMPLETED ? new Date() : null,
        },
        include: {
          customer: { select: { id: true, name: true, city: true, addressLine1: true } },
          assignee: {
            select: { id: true, firstName: true, lastName: true, email: true, employeeCode: true },
          },
          team: { select: { id: true, name: true } },
        },
      });

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: 'assignment.status_changed',
          entityType: 'Assignment',
          entityId: id,
          summary: `Updated assignment "${record.title}" to ${status}`,
        },
      });

      return record;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'assignment.status_changed',
      resourceType: 'Assignment',
      resourceId: id,
      beforeState: { status: existing.status },
      afterState: { status },
    });

    return updated;
  }

  private async assertCanAccessAssignment(
    actor: AuthenticatedUser,
    assignment: { teamId: string | null; assigneeId: string | null },
  ) {
    if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      return;
    }

    if (actor.role === SystemRole.FIELD_AGENT) {
      if (assignment.assigneeId !== actor.id) {
        throw new ForbiddenException('You can only access assignments assigned to you');
      }
      return;
    }

    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      const inTeam = assignment.teamId && scope.teamIds.includes(assignment.teamId);
      const assignedToMember =
        assignment.assigneeId && scope.employeeIds.includes(assignment.assigneeId);

      if (!inTeam && !assignedToMember) {
        throw new ForbiddenException(
          'You can only access assignments belonging to your assigned team',
        );
      }
    }
  }
}
