import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AttendanceStatus,
  AuthenticatedUser,
  SystemRole,
} from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import { AttendancePunchDto, AttendanceQueryDto } from './dto/attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(actor: AuthenticatedUser, query: AttendanceQueryDto) {
    const skip = (query.page - 1) * query.limit;
    const isSuperAdmin = actor.role === SystemRole.SUPER_ADMIN;

    const targetOrgId = isSuperAdmin
      ? query.organizationId
      : this.scopeService.requireOrganizationId(actor);

    let scopedUserIds: string[] | undefined;

    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      if (query.teamId && !scope.teamIds.includes(query.teamId)) {
        throw new ForbiddenException('You can only filter attendance for your own team(s)');
      }
      if (query.userId && !scope.employeeIds.includes(query.userId)) {
        throw new ForbiddenException('You can only filter attendance for employees in your team');
      }
      scopedUserIds = query.userId ? [query.userId] : scope.employeeIds;
    } else if (actor.role === SystemRole.FIELD_AGENT) {
      scopedUserIds = [actor.id];
    } else if (query.teamId) {
      const teamMembers = await this.prisma.teamMember.findMany({
        where: {
          teamId: query.teamId,
          ...(targetOrgId ? { organizationId: targetOrgId } : {}),
          user: {
            deletedAt: null,
            role: { systemRole: SystemRole.FIELD_AGENT },
          },
        },
        select: { userId: true },
      });
      const memberIds = teamMembers.map((m) => m.userId);
      scopedUserIds = query.userId
        ? memberIds.filter((id) => id === query.userId)
        : memberIds;
    } else if (query.userId) {
      scopedUserIds = [query.userId];
    }

    const dateFilter: Prisma.DateTimeFilter = {};
    if (query.startDate) {
      dateFilter.gte = this.toDateOnly(new Date(query.startDate));
    }
    if (query.endDate) {
      dateFilter.lte = this.toDateOnly(new Date(query.endDate));
    }

    const where: Prisma.AttendanceWhereInput = {
      ...(targetOrgId ? { organizationId: targetOrgId } : {}),
      ...(scopedUserIds !== undefined ? { userId: { in: scopedUserIds } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.startDate || query.endDate ? { attendanceDate: dateFilter } : {}),
      ...(query.search
        ? {
            user: {
              OR: [
                { firstName: { contains: query.search, mode: 'insensitive' } },
                { lastName: { contains: query.search, mode: 'insensitive' } },
                { email: { contains: query.search, mode: 'insensitive' } },
                { employeeCode: { contains: query.search, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [{ attendanceDate: query.sortOrder }, { punchInAt: 'desc' }],
        include: {
          organization: {
            select: { id: true, name: true, slug: true },
          },
          user: {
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
        },
      }),
      this.prisma.attendance.count({ where }),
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
    const isSuperAdmin = actor.role === SystemRole.SUPER_ADMIN;
    const organizationId = isSuperAdmin
      ? undefined
      : this.scopeService.requireOrganizationId(actor);

    const record = await this.prisma.attendance.findFirst({
      where: {
        id,
        ...(organizationId ? { organizationId } : {}),
      },
      include: {
        organization: {
          select: { id: true, name: true, slug: true, timezone: true },
        },
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            employeeCode: true,
            jobTitle: true,
            teamMemberships: {
              select: {
                team: {
                  select: {
                    id: true,
                    name: true,
                    region: true,
                    leader: { select: { id: true, firstName: true, lastName: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!record) {
      throw new NotFoundException('Attendance record not found');
    }

    if (actor.role === SystemRole.FIELD_AGENT && record.userId !== actor.id) {
      throw new ForbiddenException('You can only access your own attendance records');
    }

    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      if (!scope.employeeIds.includes(record.userId)) {
        throw new ForbiddenException(
          'You can only access attendance records of employees in your assigned team',
        );
      }
    }

    return record;
  }

  async punchIn(actor: AuthenticatedUser, dto: AttendancePunchDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const punchInAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();
    if (Number.isNaN(punchInAt.getTime())) {
      throw new BadRequestException('Invalid punch-in timestamp');
    }

    const attendanceDate = this.toDateOnly(punchInAt);

    const existing = await this.prisma.attendance.findFirst({
      where: {
        organizationId,
        userId: actor.id,
        attendanceDate,
      },
    });

    if (existing?.punchInAt) {
      throw new ConflictException('Attendance punch-in has already been recorded for today');
    }

    const org = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { workdayStartHour: true },
    });

    const startHour = org?.workdayStartHour ?? 9;
    const status =
      punchInAt.getUTCHours() > startHour
        ? AttendanceStatus.LATE
        : AttendanceStatus.PRESENT;

    const record = await this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.attendance.update({
            where: { id: existing.id },
            data: {
              status,
              punchInAt,
              punchInLat: dto.latitude,
              punchInLng: dto.longitude,
              notes: dto.notes?.trim() ?? existing.notes,
            },
          })
        : await tx.attendance.create({
            data: {
              organizationId,
              userId: actor.id,
              attendanceDate,
              status,
              punchInAt,
              punchInLat: dto.latitude,
              punchInLng: dto.longitude,
              notes: dto.notes?.trim() ?? null,
            },
          });

      await tx.$executeRaw`
        UPDATE attendance
        SET punch_in_location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
        WHERE id = ${saved.id}::uuid AND organization_id = ${organizationId}::uuid
      `;

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: 'attendance.punched_in',
          entityType: 'Attendance',
          entityId: saved.id,
          summary: `${actor.firstName} ${actor.lastName} punched in (${status})`,
        },
      });

      return saved;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'attendance.punched_in',
      resourceType: 'Attendance',
      resourceId: record.id,
      afterState: {
        status,
        punchInAt: punchInAt.toISOString(),
        latitude: dto.latitude,
        longitude: dto.longitude,
      },
    });

    return record;
  }

  async punchOut(actor: AuthenticatedUser, dto: AttendancePunchDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const punchOutAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();
    if (Number.isNaN(punchOutAt.getTime())) {
      throw new BadRequestException('Invalid punch-out timestamp');
    }

    const attendanceDate = this.toDateOnly(punchOutAt);

    const existing = await this.prisma.attendance.findFirst({
      where: {
        organizationId,
        userId: actor.id,
        attendanceDate,
      },
    });

    if (!existing || !existing.punchInAt) {
      throw new BadRequestException('Cannot punch out before punching in for today');
    }

    if (existing.punchOutAt) {
      throw new ConflictException('Attendance punch-out has already been recorded for today');
    }

    if (punchOutAt.getTime() < existing.punchInAt.getTime()) {
      throw new BadRequestException('Punch-out time cannot be earlier than punch-in time');
    }

    const totalMinutes = Math.max(
      0,
      Math.round((punchOutAt.getTime() - existing.punchInAt.getTime()) / 60000),
    );
    const nextStatus =
      totalMinutes < 240 ? AttendanceStatus.HALF_DAY : existing.status;

    const record = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.attendance.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          punchOutAt,
          punchOutLat: dto.latitude,
          punchOutLng: dto.longitude,
          totalMinutes,
          notes: dto.notes?.trim() ?? existing.notes,
        },
      });

      await tx.$executeRaw`
        UPDATE attendance
        SET punch_out_location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
        WHERE id = ${updated.id}::uuid AND organization_id = ${organizationId}::uuid
      `;

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: 'attendance.punched_out',
          entityType: 'Attendance',
          entityId: updated.id,
          summary: `${actor.firstName} ${actor.lastName} punched out (${totalMinutes} mins)`,
        },
      });

      return updated;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'attendance.punched_out',
      resourceType: 'Attendance',
      resourceId: record.id,
      afterState: {
        status: nextStatus,
        totalMinutes,
        punchOutAt: punchOutAt.toISOString(),
      },
    });

    return record;
  }

  private toDateOnly(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  }
}
