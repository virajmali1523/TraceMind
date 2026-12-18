import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import { CreateOrganizationUserDto, UsersQueryDto } from './dto/users.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(actor: AuthenticatedUser, query: UsersQueryDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const skip = (query.page - 1) * query.limit;

    let scopedUserIds: string[] | undefined;
    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      scopedUserIds = scope.employeeIds;
    }

    const where: Prisma.UserWhereInput = {
      organizationId,
      deletedAt: null,
      ...(scopedUserIds !== undefined ? { id: { in: scopedUserIds } } : {}),
      ...(query.role ? { role: { systemRole: query.role } } : {}),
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
          phone: true,
          employeeCode: true,
          jobTitle: true,
          status: true,
          lastLoginAt: true,
          createdAt: true,
          role: {
            select: {
              id: true,
              name: true,
              systemRole: true,
            },
          },
          teamMemberships: {
            select: {
              team: {
                select: {
                  id: true,
                  name: true,
                  leader: {
                    select: { id: true, firstName: true, lastName: true, email: true },
                  },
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

  async findOne(actor: AuthenticatedUser, id: string) {
    const organizationId = this.scopeService.requireOrganizationId(actor);

    if (actor.role === SystemRole.TEAM_LEADER && id !== actor.id) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      if (!scope.employeeIds.includes(id)) {
        throw new ForbiddenException('You can only access employees assigned to your team');
      }
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        organizationId: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        employeeCode: true,
        jobTitle: true,
        avatarUrl: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        role: {
          select: {
            id: true,
            name: true,
            systemRole: true,
          },
        },
        teamMemberships: {
          select: {
            team: {
              select: { id: true, name: true },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found in current organization');
    }

    return user;
  }

  async create(actor: AuthenticatedUser, dto: CreateOrganizationUserDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    const role = await this.prisma.role.findFirst({
      where: {
        organizationId,
        systemRole: dto.role,
      },
      select: { id: true },
    });
    if (!role) {
      throw new BadRequestException(`Role ${dto.role} is not configured for this organization`);
    }

    if (dto.teamId) {
      const team = await this.prisma.team.findFirst({
        where: { id: dto.teamId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!team) {
        throw new BadRequestException('Target team does not exist in your organization');
      }
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          organizationId,
          roleId: role.id,
          email: normalizedEmail,
          passwordHash,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          phone: dto.phone?.trim() ?? null,
          employeeCode: dto.employeeCode?.trim() ?? null,
          jobTitle:
            dto.jobTitle?.trim() ??
            (dto.role === SystemRole.TEAM_LEADER ? 'Team Leader' : 'Field Employee'),
          status: 'ACTIVE',
        },
        select: {
          id: true,
          organizationId: true,
          email: true,
          firstName: true,
          lastName: true,
          employeeCode: true,
          jobTitle: true,
          status: true,
          createdAt: true,
          role: { select: { id: true, name: true, systemRole: true } },
        },
      });

      if (dto.teamId) {
        if (dto.role === SystemRole.TEAM_LEADER) {
          await tx.team.update({
            where: { id: dto.teamId },
            data: { leaderId: user.id },
          });
        }
        await tx.teamMember.create({
          data: {
            organizationId,
            teamId: dto.teamId,
            userId: user.id,
          },
        });
      }

      return user;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'user.created',
      resourceType: 'User',
      resourceId: createdUser.id,
      afterState: {
        email: createdUser.email,
        role: dto.role,
        teamId: dto.teamId ?? null,
      },
    });

    return createdUser;
  }

  async updateStatus(actor: AuthenticatedUser, targetUserId: string, isActive: boolean) {
    const organizationId = this.scopeService.requireOrganizationId(actor);

    if (targetUserId === actor.id) {
      throw new BadRequestException('You cannot change your own account status');
    }

    const target = await this.prisma.user.findFirst({
      where: {
        id: targetUserId,
        organizationId,
        deletedAt: null,
      },
      include: {
        role: { select: { systemRole: true } },
      },
    });

    if (!target) {
      throw new NotFoundException('User not found in current organization');
    }

    if (
      target.role.systemRole === SystemRole.SUPER_ADMIN ||
      target.role.systemRole === SystemRole.ORGANIZATION_ADMIN
    ) {
      throw new ForbiddenException(
        'Cannot modify status of platform or organization administrators',
      );
    }

    const nextStatus = isActive ? 'ACTIVE' : 'SUSPENDED';

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetUserId },
        data: { status: nextStatus },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          status: true,
        },
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return user;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: isActive ? 'user.activated' : 'user.deactivated',
      resourceType: 'User',
      resourceId: targetUserId,
      beforeState: { status: target.status },
      afterState: { status: nextStatus },
    });

    return updated;
  }
}
