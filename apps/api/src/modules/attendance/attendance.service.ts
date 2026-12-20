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
import {
  formatDateKeyInTimezone,
  sanitizeTimezone,
} from '@/modules/analytics/analytics-date.util';
import { AuditService } from '@/modules/audit/audit.service';
import { AttendancePunchDto, AttendanceQueryDto } from './dto/attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly auditService: AuditService,
  ) {}

  async getMyToday(actor: AuthenticatedUser) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access organization attendance records');
    }
    if (actor.role !== SystemRole.TEAM_LEADER && actor.role !== SystemRole.FIELD_AGENT) {
      throw new ForbiddenException('Personal daily attendance is available only for Team Leaders and Field Agents');
    }
    this.assertPlatformAllowedForSelfAttendance(actor);

    const organizationId = this.scopeService.requireOrganizationId(actor);
    const org = await this.prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { id: true, name: true, timezone: true, workdayStartHour: true, workdayEndHour: true, isActive: true },
    });
    if (!org || !org.isActive) {
      throw new ForbiddenException('Organization is inactive or unavailable');
    }

    const tz = sanitizeTimezone(org.timezone);
    const now = new Date();
    const todayKey = formatDateKeyInTimezone(now, tz);
    const attendanceDate = new Date(`${todayKey}T00:00:00.000Z`);

    const record = await this.prisma.attendance.findFirst({
      where: {
        organizationId,
        userId: actor.id,
        attendanceDate,
      },
      include: {
        organization: { select: { id: true, name: true, slug: true, timezone: true } },
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            employeeCode: true,
            jobTitle: true,
            role: { select: { systemRole: true } },
          },
        },
      },
    });

    return {
      dateKey: todayKey,
      timezone: tz,
      workdayStartHour: org.workdayStartHour,
      workdayEndHour: org.workdayEndHour,
      record: record ?? null,
    };
  }

  async findAll(actor: AuthenticatedUser, query: AttendanceQueryDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access organization attendance records');
    }

    const skip = (query.page - 1) * query.limit;
    const targetOrgId = this.scopeService.requireOrganizationId(actor);

    let scopedUserIds: string[] | undefined;
    let roleFilter: SystemRole | { in: SystemRole[] } | undefined;

    if (actor.role === SystemRole.TEAM_LEADER) {
      const requestedScope = query.scope ?? 'team';
      if (requestedScope === 'self') {
        if (query.teamId) {
          throw new ForbiddenException('Team filter cannot be applied to personal attendance');
        }
        if (query.userId && query.userId !== actor.id) {
          throw new ForbiddenException('You can only access your own attendance in self view');
        }
        if (query.role && query.role !== SystemRole.TEAM_LEADER) {
          throw new ForbiddenException('Role filter is not permitted on self attendance');
        }
        scopedUserIds = [actor.id];
      } else {
        const scope = await this.scopeService.getTeamLeaderScope(actor);
        if (query.teamId && !scope.teamIds.includes(query.teamId)) {
          throw new ForbiddenException('You can only filter attendance for your own team(s)');
        }
        if (query.role && query.role !== SystemRole.FIELD_AGENT) {
          throw new ForbiddenException('You cannot inspect attendance of other Team Leaders');
        }

        if (requestedScope === 'all') {
          const allowedIds = Array.from(new Set([actor.id, ...scope.employeeIds]));
          if (query.userId && !allowedIds.includes(query.userId)) {
            throw new ForbiddenException('You can only filter attendance within your authorized scope');
          }
          scopedUserIds = query.userId ? [query.userId] : allowedIds;
        } else {
          if (query.userId && !scope.employeeIds.includes(query.userId)) {
            throw new ForbiddenException('You can only filter attendance for employees in your team');
          }
          let teamFilteredIds = scope.employeeIds;
          if (query.teamId) {
            const members = await this.prisma.teamMember.findMany({
              where: {
                teamId: query.teamId,
                organizationId: targetOrgId,
                user: { deletedAt: null, role: { systemRole: SystemRole.FIELD_AGENT } },
              },
              select: { userId: true },
            });
            teamFilteredIds = members.map((m) => m.userId);
          }
          scopedUserIds = query.userId
            ? teamFilteredIds.filter((id) => id === query.userId)
            : teamFilteredIds;
        }
      }
    } else if (actor.role === SystemRole.FIELD_AGENT) {
      if (query.userId && query.userId !== actor.id) {
        throw new ForbiddenException('You can only access your own attendance records');
      }
      scopedUserIds = [actor.id];
    } else {
      // ORGANIZATION_ADMIN: allowed to inspect TEAM_LEADER and FIELD_AGENT within own organization
      if (query.role && query.role !== SystemRole.TEAM_LEADER && query.role !== SystemRole.FIELD_AGENT) {
        throw new ForbiddenException(
          'Attendance role filter only supports TEAM_LEADER or FIELD_AGENT accounts',
        );
      }
      roleFilter = query.role
        ? query.role
        : { in: [SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT] };

      if (query.teamId) {
        const [teamMembers, ledTeam] = await Promise.all([
          this.prisma.teamMember.findMany({
            where: {
              teamId: query.teamId,
              organizationId: targetOrgId,
              user: { deletedAt: null, role: { systemRole: roleFilter } },
            },
            select: { userId: true },
          }),
          this.prisma.team.findFirst({
            where: { id: query.teamId, organizationId: targetOrgId, deletedAt: null },
            select: { leaderId: true },
          }),
        ]);
        const memberSet = new Set(teamMembers.map((m) => m.userId));
        if (
          ledTeam?.leaderId &&
          (!query.role || query.role === SystemRole.TEAM_LEADER)
        ) {
          memberSet.add(ledTeam.leaderId);
        }
        const memberIds = Array.from(memberSet);
        scopedUserIds = query.userId
          ? memberIds.filter((id) => id === query.userId)
          : memberIds;
      } else if (query.userId) {
        scopedUserIds = [query.userId];
      }
    }

    const dateFilter: Prisma.DateTimeFilter = {};
    const startDateOnly = query.startDate ? this.parseDateOnlyInput(query.startDate) : undefined;
    const endDateOnly = query.endDate ? this.parseDateOnlyInput(query.endDate) : undefined;
    if (startDateOnly && endDateOnly && startDateOnly.getTime() > endDateOnly.getTime()) {
      throw new BadRequestException('startDate must not be later than endDate');
    }
    if (startDateOnly) {
      dateFilter.gte = startDateOnly;
    }
    if (endDateOnly) {
      dateFilter.lte = endDateOnly;
    }

    const userWhere: Prisma.UserWhereInput = {
      ...(roleFilter ? { role: { systemRole: roleFilter } } : {}),
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { employeeCode: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const where: Prisma.AttendanceWhereInput = {
      organizationId: targetOrgId,
      ...(scopedUserIds !== undefined ? { userId: { in: scopedUserIds } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.incompleteOnly === true
        ? { punchInAt: { not: null }, punchOutAt: null }
        : {}),
      ...(startDateOnly || endDateOnly ? { attendanceDate: dateFilter } : {}),
      ...(Object.keys(userWhere).length > 0 ? { user: userWhere } : {}),
    };

    const orderBy: Prisma.AttendanceOrderByWithRelationInput[] =
      query.sortBy === 'punchInAt'
        ? [{ punchInAt: query.sortOrder }, { attendanceDate: 'desc' }]
        : query.sortBy === 'totalMinutes'
          ? [{ totalMinutes: query.sortOrder }, { attendanceDate: 'desc' }]
          : [{ attendanceDate: query.sortOrder }, { punchInAt: 'desc' }];

    const [items, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        skip,
        take: query.limit,
        orderBy,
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
              role: { select: { systemRole: true } },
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
              ledTeams: {
                where: { deletedAt: null },
                select: { id: true, name: true },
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
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access organization attendance records');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const record = await this.prisma.attendance.findFirst({
      where: {
        id,
        organizationId,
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
            role: { select: { systemRole: true } },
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
            ledTeams: {
              where: { deletedAt: null },
              select: { id: true, name: true, region: true },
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

    if (actor.role === SystemRole.TEAM_LEADER && record.userId !== actor.id) {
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
    this.assertPlatformAllowedForSelfAttendance(actor);
    const organizationId = this.scopeService.requireOrganizationId(actor);
    this.assertValidCoordinatesAndAccuracy(actor, dto);

    const { org } = await this.verifyActorAndOrganizationActive(actor.id, organizationId);
    const tz = sanitizeTimezone(org.timezone);

    // Server clock is strictly authoritative; client timestamps are never used as attendance timestamps
    const punchInAt = new Date();
    const dateKey = formatDateKeyInTimezone(punchInAt, tz);
    const attendanceDate = new Date(`${dateKey}T00:00:00.000Z`);

    const localHour = this.getHourInTimezone(punchInAt, tz);
    const startHour = org.workdayStartHour ?? 9;
    const status = localHour > startHour ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;

    let record;
    try {
      record = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.attendance.findFirst({
          where: {
            organizationId,
            userId: actor.id,
            attendanceDate,
          },
        });

        if (existing?.punchInAt) {
          throw new ConflictException('Attendance punch-in has already been recorded for today');
        }

        const saved = existing
          ? await tx.attendance.update({
              where: { id: existing.id },
              data: {
                status,
                punchInAt,
                punchInLat: dto.latitude,
                punchInLng: dto.longitude,
                punchInAccuracyM: dto.accuracy ?? null,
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
                punchInAccuracyM: dto.accuracy ?? null,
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
            metadata: {
              platform: actor.platform,
              actorRole: actor.role,
              accuracyMeters: dto.accuracy ?? null,
            },
          },
        });

        return saved;
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException('Attendance punch-in has already been recorded for today');
      }
      throw err;
    }

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'attendance.punched_in',
      resourceType: 'Attendance',
      resourceId: record.id,
      afterState: {
        actorRole: actor.role,
        platform: actor.platform,
        status,
        attendanceDate: dateKey,
        timezone: tz,
        punchInAt: punchInAt.toISOString(),
        latitude: dto.latitude,
        longitude: dto.longitude,
        accuracyMeters: dto.accuracy ?? null,
        clientLocationTimestamp: dto.locationTimestamp ?? null,
      },
    });

    return record;
  }

  async punchOut(actor: AuthenticatedUser, dto: AttendancePunchDto) {
    this.assertPlatformAllowedForSelfAttendance(actor);
    const organizationId = this.scopeService.requireOrganizationId(actor);
    this.assertValidCoordinatesAndAccuracy(actor, dto);

    const { org } = await this.verifyActorAndOrganizationActive(actor.id, organizationId);
    const tz = sanitizeTimezone(org.timezone);

    // Server clock is strictly authoritative; client timestamps are never used as attendance timestamps
    const punchOutAt = new Date();
    const dateKey = formatDateKeyInTimezone(punchOutAt, tz);
    const attendanceDate = new Date(`${dateKey}T00:00:00.000Z`);

    const record = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.attendance.findFirst({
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

      const claimed = await tx.attendance.updateMany({
        where: { id: existing.id, punchOutAt: null },
        data: {
          status: nextStatus,
          punchOutAt,
          punchOutLat: dto.latitude,
          punchOutLng: dto.longitude,
          punchOutAccuracyM: dto.accuracy ?? null,
          totalMinutes,
          notes: dto.notes?.trim() ?? existing.notes,
        },
      });

      if (claimed.count === 0) {
        throw new ConflictException('Attendance punch-out has already been recorded for today');
      }

      const updated = await tx.attendance.findFirst({
        where: { id: existing.id, organizationId },
      });
      if (!updated) {
        throw new NotFoundException('Attendance record not found');
      }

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
          metadata: {
            platform: actor.platform,
            actorRole: actor.role,
            accuracyMeters: dto.accuracy ?? null,
          },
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
        actorRole: actor.role,
        platform: actor.platform,
        status: record.status,
        attendanceDate: dateKey,
        timezone: tz,
        totalMinutes: record.totalMinutes,
        punchOutAt: punchOutAt.toISOString(),
        latitude: dto.latitude,
        longitude: dto.longitude,
        accuracyMeters: dto.accuracy ?? null,
        clientLocationTimestamp: dto.locationTimestamp ?? null,
      },
    });

    return record;
  }

  private assertPlatformAllowedForSelfAttendance(actor: AuthenticatedUser): void {
    if (actor.role === SystemRole.SUPER_ADMIN || actor.role === SystemRole.ORGANIZATION_ADMIN) {
      throw new ForbiddenException(
        'Personal attendance punch-in and punch-out are permitted only for Team Leaders (web) and Field Agents (mobile)',
      );
    }
    if (actor.role === SystemRole.TEAM_LEADER && actor.platform !== 'web') {
      throw new ForbiddenException('Team Leaders must record self attendance via the web platform');
    }
    if (actor.role === SystemRole.FIELD_AGENT && actor.platform !== 'mobile') {
      throw new ForbiddenException('Field Agents must record self attendance via the mobile application');
    }
  }

  private assertValidCoordinatesAndAccuracy(actor: AuthenticatedUser, dto: AttendancePunchDto): void {
    if (
      !Number.isFinite(dto.latitude) ||
      !Number.isFinite(dto.longitude) ||
      dto.latitude < -90 ||
      dto.latitude > 90 ||
      dto.longitude < -180 ||
      dto.longitude > 180
    ) {
      throw new BadRequestException('Valid latitude and longitude coordinates are required');
    }

    if (actor.role === SystemRole.TEAM_LEADER) {
      if (
        dto.accuracy === undefined ||
        dto.accuracy === null ||
        !Number.isFinite(dto.accuracy) ||
        dto.accuracy < 0
      ) {
        throw new BadRequestException(
          'Valid browser location accuracy in meters is required for Team Leader attendance',
        );
      }
    } else if (
      dto.accuracy !== undefined &&
      dto.accuracy !== null &&
      (!Number.isFinite(dto.accuracy) || dto.accuracy < 0)
    ) {
      throw new BadRequestException('Location accuracy must be a non-negative finite number');
    }
  }

  private async verifyActorAndOrganizationActive(userId: string, organizationId: string) {
    const [account, org] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: userId, organizationId, deletedAt: null },
        select: { id: true, status: true },
      }),
      this.prisma.organization.findFirst({
        where: { id: organizationId, deletedAt: null },
        select: { id: true, timezone: true, workdayStartHour: true, isActive: true },
      }),
    ]);

    if (!account || account.status !== 'ACTIVE') {
      throw new ForbiddenException('Active user account is required to record attendance');
    }
    if (!org || !org.isActive) {
      throw new ForbiddenException('Active organization is required to record attendance');
    }

    return { account, org };
  }

  private getHourInTimezone(date: Date, timeZone: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    return Number(parts.find((p) => p.type === 'hour')?.value ?? date.getUTCHours());
  }

  private parseDateOnlyInput(raw: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
    if (match) {
      return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
    const parsed = new Date(raw);
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  }
}
