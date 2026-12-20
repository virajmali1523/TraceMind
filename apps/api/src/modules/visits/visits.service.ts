import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AuthenticatedUser,
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { StorageService } from '@/common/storage/storage.service';
import { PrismaService } from '@/database/prisma.service';
import { localBoundaryToUtc, sanitizeTimezone } from '@/modules/analytics/analytics-date.util';
import { AuditService } from '@/modules/audit/audit.service';
import { GeofencingService } from '@/modules/geofencing/geofencing.module';
import { OperationsGateway } from '@/modules/gps/operations.gateway';
import {
  ReviewVisitDto,
  UploadVisitEvidenceDto,
  VisitCheckInDto,
  VisitCheckOutDto,
  VisitsQueryDto,
} from './dto/visits.dto';

@Injectable()
export class VisitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly geofencingService: GeofencingService,
    private readonly storageService: StorageService,
    private readonly auditService: AuditService,
    private readonly operationsGateway: OperationsGateway,
  ) {}

  async findAll(actor: AuthenticatedUser, query: VisitsQueryDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access organization customer visits');
    }

    const skip = (query.page - 1) * query.limit;
    const targetOrgId = this.scopeService.requireOrganizationId(actor);

    let scopedAgentIds: string[] | undefined;

    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      if (query.teamId && !scope.teamIds.includes(query.teamId)) {
        throw new ForbiddenException('You can only filter visits for your own team(s)');
      }
      if (query.agentId && !scope.employeeIds.includes(query.agentId)) {
        throw new ForbiddenException('You can only filter visits for employees in your team');
      }
      scopedAgentIds = query.agentId ? [query.agentId] : scope.employeeIds;
    } else if (actor.role === SystemRole.FIELD_AGENT) {
      scopedAgentIds = [actor.id];
    } else if (query.teamId) {
      const members = await this.prisma.teamMember.findMany({
        where: {
          teamId: query.teamId,
          ...(targetOrgId ? { organizationId: targetOrgId } : {}),
          user: { deletedAt: null, role: { systemRole: SystemRole.FIELD_AGENT } },
        },
        select: { userId: true },
      });
      const memberIds = members.map((m) => m.userId);
      scopedAgentIds = query.agentId
        ? memberIds.filter((id) => id === query.agentId)
        : memberIds;
    } else if (query.agentId) {
      scopedAgentIds = [query.agentId];
    }

    const orgRow = await this.prisma.organization?.findFirst?.({
      where: { id: targetOrgId, deletedAt: null },
      select: { timezone: true },
    });
    const tz = sanitizeTimezone(orgRow?.timezone);

    const startKey = query.startDate?.slice(0, 10);
    const endKey = query.endDate?.slice(0, 10);
    if (startKey && endKey && startKey > endKey) {
      throw new BadRequestException('startDate cannot be after endDate');
    }

    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (startKey) {
      createdAtFilter.gte = localBoundaryToUtc(startKey, tz, false);
    }
    if (endKey) {
      createdAtFilter.lte = localBoundaryToUtc(endKey, tz, true);
    }

    const andClauses: Prisma.VisitWhereInput[] = [];
    if (query.incompleteOnly) {
      andClauses.push({
        status: VisitStatus.CHECKED_IN,
        checkedInAt: { not: null },
        checkedOutAt: null,
      });
    }
    if (query.geofenceStatus === 'WITHIN') {
      andClauses.push({ isWithinGeofence: true, distanceFromSiteM: { not: null } });
    } else if (query.geofenceStatus === 'OUTSIDE') {
      andClauses.push({ isWithinGeofence: false, distanceFromSiteM: { not: null } });
    } else if (query.geofenceStatus === 'NOT_EVALUATED') {
      andClauses.push({ distanceFromSiteM: null });
    }

    const where: Prisma.VisitWhereInput = {
      deletedAt: null,
      ...(targetOrgId ? { organizationId: targetOrgId } : {}),
      ...(scopedAgentIds !== undefined ? { agentId: { in: scopedAgentIds } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.verificationStatus
        ? { verificationStatus: query.verificationStatus }
        : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(startKey || endKey ? { createdAt: createdAtFilter } : {}),
      ...(andClauses.length > 0 ? { AND: andClauses } : {}),
      ...(query.search
        ? {
            OR: [
              { customer: { name: { contains: query.search, mode: 'insensitive' } } },
              { agent: { firstName: { contains: query.search, mode: 'insensitive' } } },
              { agent: { lastName: { contains: query.search, mode: 'insensitive' } } },
              { agent: { email: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const sortField =
      query.sortBy === 'checkedInAt' || query.sortBy === 'checkedOutAt'
        ? query.sortBy
        : 'createdAt';

    const [items, total] = await Promise.all([
      this.prisma.visit.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { [sortField]: query.sortOrder },
        include: {
          organization: { select: { id: true, name: true, slug: true, timezone: true } },
          customer: {
            select: {
              id: true,
              name: true,
              companyName: true,
              addressLine1: true,
              city: true,
              latitude: true,
              longitude: true,
              geofenceRadiusM: true,
            },
          },
          agent: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              employeeCode: true,
              teamMemberships: {
                select: {
                  team: { select: { id: true, name: true } },
                },
              },
            },
          },
          verifiedBy: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          _count: { select: { evidences: true } },
        },
      }),
      this.prisma.visit.count({ where }),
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
      throw new ForbiddenException('Platform owners cannot access organization customer visits');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const visit = await this.prisma.visit.findFirst({
      where: {
        id,
        deletedAt: null,
        organizationId,
      },
      include: {
        organization: { select: { id: true, name: true, slug: true, timezone: true } },
        customer: {
          select: {
            id: true,
            name: true,
            companyName: true,
            addressLine1: true,
            city: true,
            state: true,
            latitude: true,
            longitude: true,
            geofenceRadiusM: true,
          },
        },
        assignment: {
          select: { id: true, title: true, status: true, priority: true },
        },
        agent: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            employeeCode: true,
            teamMemberships: {
              select: {
                team: {
                  select: {
                    id: true,
                    name: true,
                    leader: { select: { id: true, firstName: true, lastName: true } },
                  },
                },
              },
            },
          },
        },
        verifiedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        evidences: {
          orderBy: { capturedAt: 'desc' },
          select: {
            id: true,
            fileName: true,
            mimeType: true,
            fileSizeBytes: true,
            caption: true,
            capturedAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!visit) {
      throw new NotFoundException('Visit not found');
    }

    await this.assertCanAccessVisit(actor, visit);

    const reviewHistory =
      (await this.prisma.auditLog?.findMany?.({
        where: {
          organizationId,
          resourceType: 'Visit',
          resourceId: id,
          action: { in: ['visit.verified', 'visit.flagged', 'visit.rejected'] },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          action: true,
          createdAt: true,
          beforeState: true,
          afterState: true,
          actor: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      })) ?? [];

    return {
      ...visit,
      reviewHistory,
    };
  }

  async checkIn(actor: AuthenticatedUser, dto: VisitCheckInDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot perform visit check-in');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const [customer, org] = await Promise.all([
      this.prisma.customer.findFirst({
        where: { id: dto.customerId, organizationId, deletedAt: null },
        select: {
          id: true,
          name: true,
          latitude: true,
          longitude: true,
          geofenceRadiusM: true,
        },
      }),
      this.prisma.organization.findFirst({
        where: { id: organizationId, deletedAt: null },
        select: { defaultGeofenceM: true },
      }),
    ]);

    if (!customer) {
      throw new BadRequestException('Customer not found in your organization');
    }

    if (dto.assignmentId) {
      const assignment = await this.prisma.assignment.findFirst({
        where: { id: dto.assignmentId, organizationId, deletedAt: null },
        select: { id: true, assigneeId: true, customerId: true, status: true },
      });
      if (!assignment) {
        throw new BadRequestException('Assignment not found in your organization');
      }
      if (assignment.assigneeId && assignment.assigneeId !== actor.id) {
        throw new ForbiddenException('You cannot check in against another employee assignment');
      }
    }

    const geofence = this.geofencingService.evaluateGeofence({
      siteLat: customer.latitude,
      siteLng: customer.longitude,
      siteRadiusM: customer.geofenceRadiusM,
      defaultRadiusM: org?.defaultGeofenceM ?? 150,
      actualLat: dto.latitude,
      actualLng: dto.longitude,
    });

    const checkedInAt = new Date();

    const visit = await this.prisma.$transaction(async (tx) => {
      const created = await tx.visit.create({
        data: {
          organizationId,
          customerId: customer.id,
          assignmentId: dto.assignmentId ?? null,
          agentId: actor.id,
          status: VisitStatus.CHECKED_IN,
          verificationStatus: VisitVerificationStatus.PENDING,
          checkedInAt,
          checkInLat: dto.latitude,
          checkInLng: dto.longitude,
          distanceFromSiteM: geofence.distanceFromSiteM,
          isWithinGeofence: geofence.isWithinGeofence,
          summary: dto.summary?.trim() ?? null,
        },
        include: {
          customer: { select: { id: true, name: true, city: true } },
          agent: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      await tx.$executeRaw`
        UPDATE visits
        SET check_in_location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
        WHERE id = ${created.id}::uuid AND organization_id = ${organizationId}::uuid
      `;

      if (dto.assignmentId) {
        await tx.assignment.update({
          where: { id: dto.assignmentId },
          data: { status: 'IN_PROGRESS' },
        });
      }

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: 'visit.checked_in',
          entityType: 'Visit',
          entityId: created.id,
          summary: `${actor.firstName} ${actor.lastName} checked in at ${customer.name}`,
        },
      });

      return created;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'visit.checked_in',
      resourceType: 'Visit',
      resourceId: visit.id,
      afterState: {
        customerId: customer.id,
        isWithinGeofence: geofence.isWithinGeofence,
        distanceFromSiteM: geofence.distanceFromSiteM,
      },
    });

    this.operationsGateway.emitToOrganization(organizationId, 'visit.updated', {
      visitId: visit.id,
      status: visit.status,
      isWithinGeofence: visit.isWithinGeofence,
    });

    return visit;
  }

  async checkOut(actor: AuthenticatedUser, visitId: string, dto: VisitCheckOutDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot perform visit check-out');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const existing = await this.prisma.visit.findFirst({
      where: { id: visitId, organizationId, deletedAt: null },
      include: { customer: { select: { id: true, name: true } } },
    });

    if (!existing) {
      throw new NotFoundException('Visit not found in current organization');
    }

    if (existing.agentId !== actor.id) {
      throw new ForbiddenException('You can only check out of your own visits');
    }

    if (existing.status !== VisitStatus.CHECKED_IN) {
      throw new BadRequestException(
        `Cannot check out from visit with status "${existing.status}". Visit must be CHECKED_IN.`,
      );
    }

    const checkedOutAt = new Date();
    if (existing.checkedInAt && checkedOutAt.getTime() < existing.checkedInAt.getTime()) {
      throw new BadRequestException('Check-out timestamp cannot precede check-in');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.visit.update({
        where: { id: visitId },
        data: {
          status: VisitStatus.CHECKED_OUT,
          checkedOutAt,
          checkOutLat: dto.latitude,
          checkOutLng: dto.longitude,
          summary: dto.summary?.trim() ?? existing.summary,
        },
        include: {
          customer: { select: { id: true, name: true } },
          agent: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      await tx.$executeRaw`
        UPDATE visits
        SET check_out_location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
        WHERE id = ${visitId}::uuid AND organization_id = ${organizationId}::uuid
      `;

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: 'visit.checked_out',
          entityType: 'Visit',
          entityId: visitId,
          summary: `${actor.firstName} ${actor.lastName} checked out from ${existing.customer.name}`,
        },
      });

      return saved;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'visit.checked_out',
      resourceType: 'Visit',
      resourceId: visitId,
      afterState: { status: VisitStatus.CHECKED_OUT },
    });

    this.operationsGateway.emitToOrganization(organizationId, 'visit.updated', {
      visitId: updated.id,
      status: updated.status,
    });

    return updated;
  }

  async uploadEvidence(
    actor: AuthenticatedUser,
    visitId: string,
    dto: UploadVisitEvidenceDto,
  ) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot upload visit evidence');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, organizationId, deletedAt: null },
      select: { id: true, agentId: true, status: true },
    });

    if (!visit) {
      throw new NotFoundException('Visit not found in current organization');
    }

    if (visit.agentId !== actor.id) {
      throw new ForbiddenException('You can only upload evidence for your own visits');
    }

    if (visit.status === VisitStatus.CANCELLED || visit.status === VisitStatus.MISSED) {
      throw new BadRequestException(
        `Cannot upload evidence for visit with status "${visit.status}"`,
      );
    }

    const base64Clean = dto.contentBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Clean, 'base64');
    if (buffer.byteLength === 0) {
      throw new BadRequestException('Invalid or empty base64 file content');
    }

    const stored = await this.storageService.putObject({
      organizationId,
      folder: 'evidence',
      originalName: dto.fileName,
      mimeType: dto.mimeType,
      buffer,
    });

    const evidence = await this.prisma.visitEvidence.create({
      data: {
        organizationId,
        visitId,
        uploadedById: actor.id,
        fileKey: stored.fileKey,
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        fileSizeBytes: stored.fileSizeBytes,
        caption: dto.caption?.trim() ?? null,
        capturedAt: dto.capturedAt ? new Date(dto.capturedAt) : new Date(),
      },
      select: {
        id: true,
        visitId: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        caption: true,
        capturedAt: true,
        createdAt: true,
      },
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'visit.evidence_uploaded',
      resourceType: 'VisitEvidence',
      resourceId: evidence.id,
      afterState: { visitId, fileName: evidence.fileName, mimeType: evidence.mimeType },
    });

    return evidence;
  }

  async getEvidenceFile(
    actor: AuthenticatedUser,
    visitId: string,
    evidenceId: string,
  ) {
    const visit = await this.findOne(actor, visitId);

    const evidence = await this.prisma.visitEvidence.findFirst({
      where: {
        id: evidenceId,
        visitId,
        organizationId: visit.organizationId,
      },
    });

    if (!evidence) {
      throw new NotFoundException('Visit evidence not found');
    }

    const buffer = await this.storageService.readLocalObject(
      evidence.fileKey,
      visit.organizationId,
    );

    return {
      buffer,
      fileName: evidence.fileName,
      mimeType: evidence.mimeType,
    };
  }

  async review(actor: AuthenticatedUser, visitId: string, dto: ReviewVisitDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot review organization customer visits');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, organizationId, deletedAt: null },
      include: {
        customer: { select: { id: true, name: true } },
      },
    });

    if (!visit) {
      throw new NotFoundException('Visit not found in current organization');
    }

    await this.assertCanAccessVisit(actor, visit);

    if (
      visit.status !== VisitStatus.CHECKED_IN &&
      visit.status !== VisitStatus.CHECKED_OUT
    ) {
      throw new BadRequestException(
        `Only CHECKED_IN or CHECKED_OUT visits can be reviewed (current status: "${visit.status}")`,
      );
    }

    const normalizedNotes = dto.reviewNotes?.trim() || null;

    if (
      (dto.verificationStatus === VisitVerificationStatus.FLAGGED ||
        dto.verificationStatus === VisitVerificationStatus.REJECTED) &&
      !normalizedNotes
    ) {
      throw new BadRequestException(
        'Review notes are required when flagging or rejecting a visit',
      );
    }

    if (
      dto.expectedVerificationStatus !== undefined &&
      visit.verificationStatus !== dto.expectedVerificationStatus
    ) {
      throw new ConflictException(
        `Visit verification status has changed to ${visit.verificationStatus} since you loaded it. Refresh and retry.`,
      );
    }

    if (
      visit.verificationStatus === dto.verificationStatus &&
      (visit.reviewNotes?.trim() || null) === normalizedNotes
    ) {
      throw new ConflictException('Visit already has this verification status and review notes');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const atomic = await tx.visit.updateMany({
        where: {
          id: visitId,
          organizationId,
          deletedAt: null,
          verificationStatus: visit.verificationStatus,
        },
        data: {
          verificationStatus: dto.verificationStatus,
          reviewNotes: normalizedNotes,
          verifiedById: actor.id,
          verifiedAt: new Date(),
        },
      });

      if (atomic.count === 0) {
        throw new ConflictException(
          'Visit verification was concurrently updated by another reviewer. Refresh and retry.',
        );
      }

      const saved = await tx.visit.findFirst({
        where: { id: visitId, organizationId },
        include: {
          customer: { select: { id: true, name: true } },
          agent: { select: { id: true, firstName: true, lastName: true } },
          verifiedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      });

      if (!saved) {
        throw new NotFoundException('Visit not found in current organization');
      }

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: `visit.${dto.verificationStatus.toLowerCase()}`,
          entityType: 'Visit',
          entityId: visitId,
          summary: `${actor.firstName} ${actor.lastName} marked visit at ${visit.customer.name} as ${dto.verificationStatus}`,
        },
      });

      await tx.notification.create({
        data: {
          organizationId,
          userId: visit.agentId,
          channel: 'IN_APP',
          title: `Visit ${dto.verificationStatus}`,
          body: `Your visit at ${visit.customer.name} was marked ${dto.verificationStatus}.`,
          metadata: { visitId },
        },
      });

      return saved;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: `visit.${dto.verificationStatus.toLowerCase()}`,
      resourceType: 'Visit',
      resourceId: visitId,
      beforeState: { verificationStatus: visit.verificationStatus },
      afterState: {
        verificationStatus: dto.verificationStatus,
        reviewNotes: normalizedNotes,
      },
    });

    this.operationsGateway.emitToOrganization(organizationId, 'visit.reviewed', {
      visitId: updated.id,
      verificationStatus: updated.verificationStatus,
    });

    return updated;
  }

  private async assertCanAccessVisit(
    actor: AuthenticatedUser,
    visit: { agentId: string },
  ) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access organization customer visits');
    }

    if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      return;
    }

    if (actor.role === SystemRole.FIELD_AGENT) {
      if (visit.agentId !== actor.id) {
        throw new ForbiddenException('You can only access your own visits');
      }
      return;
    }

    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      if (!scope.employeeIds.includes(visit.agentId)) {
        throw new ForbiddenException(
          'You can only access visits belonging to employees in your assigned team',
        );
      }
    }
  }
}
