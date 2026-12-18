import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';

export class CreateTeamDto {
  @ApiProperty({ example: 'South Zone Field Team' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ example: 'South Metro' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  region?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(255)
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: 'Team Leader user UUID in the same organization' })
  @IsUUID()
  @IsOptional()
  leaderId?: string;
}

export class ReassignTeamMemberDto {
  @ApiProperty({ description: 'Employee user UUID' })
  @IsUUID()
  userId!: string;

  @ApiProperty({ description: 'Target team UUID within the same organization' })
  @IsUUID()
  targetTeamId!: string;
}

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(actor: AuthenticatedUser, query: PaginationQueryDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const skip = (query.page - 1) * query.limit;

    const where = {
      organizationId,
      deletedAt: null,
      ...(actor.role === SystemRole.TEAM_LEADER ? { leaderId: actor.id } : {}),
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' as const } }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.team.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: query.sortOrder },
        include: {
          leader: { select: { id: true, firstName: true, lastName: true, email: true } },
          _count: { select: { members: true } },
        },
      }),
      this.prisma.team.count({ where }),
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

  async create(actor: AuthenticatedUser, dto: CreateTeamDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const existingTeam = await this.prisma.team.findFirst({
      where: { organizationId, name: dto.name.trim(), deletedAt: null },
      select: { id: true },
    });
    if (existingTeam) {
      throw new ConflictException('A team with this name already exists in your organization');
    }

    if (dto.leaderId) {
      const leader = await this.prisma.user.findFirst({
        where: { id: dto.leaderId, organizationId, deletedAt: null },
        include: { role: { select: { systemRole: true } } },
      });
      if (!leader || leader.role.systemRole !== SystemRole.TEAM_LEADER) {
        throw new BadRequestException(
          'Assigned leader must be an active Team Leader in your organization',
        );
      }
    }

    const team = await this.prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          organizationId,
          leaderId: dto.leaderId ?? null,
          name: dto.name.trim(),
          region: dto.region?.trim() ?? null,
          description: dto.description?.trim() ?? null,
        },
        include: {
          leader: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      });

      if (dto.leaderId) {
        await tx.teamMember.create({
          data: {
            organizationId,
            teamId: created.id,
            userId: dto.leaderId,
          },
        });
      }

      return created;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'team.created',
      resourceType: 'Team',
      resourceId: team.id,
      afterState: { name: team.name, leaderId: dto.leaderId ?? null },
    });

    return team;
  }

  async reassignMember(actor: AuthenticatedUser, dto: ReassignTeamMemberDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);

    const [employee, targetTeam] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: dto.userId, organizationId, deletedAt: null },
        include: { role: { select: { systemRole: true } } },
      }),
      this.prisma.team.findFirst({
        where: { id: dto.targetTeamId, organizationId, deletedAt: null },
        select: { id: true, name: true },
      }),
    ]);

    if (!employee) {
      throw new NotFoundException('Employee not found in your organization');
    }
    if (employee.role.systemRole !== SystemRole.FIELD_AGENT) {
      throw new BadRequestException('Only Field Employees can be assigned to a team member slot');
    }
    if (!targetTeam) {
      throw new NotFoundException('Target team not found in your organization');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.deleteMany({
        where: {
          organizationId,
          userId: dto.userId,
        },
      });

      await tx.teamMember.create({
        data: {
          organizationId,
          teamId: dto.targetTeamId,
          userId: dto.userId,
        },
      });
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'team.member_reassigned',
      resourceType: 'TeamMember',
      resourceId: dto.userId,
      afterState: { userId: dto.userId, targetTeamId: dto.targetTeamId },
    });

    return {
      userId: dto.userId,
      teamId: targetTeam.id,
      teamName: targetTeam.name,
    };
  }
}

@ApiTags('Teams')
@ApiBearerAuth()
@AllowPlatforms('web')
@Controller({ path: 'teams', version: '1' })
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Get()
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.TEAMS_READ)
  @ApiOperation({
    summary:
      'List teams (Organization Admin sees all organization teams; Team Leader sees only assigned teams)',
  })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.teamsService.findAll(actor, query);
  }

  @Post()
  @Roles(SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.TEAMS_WRITE)
  @ApiOperation({ summary: 'Create a team in the authenticated organization' })
  create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateTeamDto) {
    return this.teamsService.create(actor, dto);
  }

  @Post('reassign-member')
  @Roles(SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.TEAMS_WRITE)
  @ApiOperation({ summary: 'Assign or reassign an employee to a team within the same organization' })
  reassignMember(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: ReassignTeamMemberDto,
  ) {
    return this.teamsService.reassignMember(actor, dto);
  }
}

@Module({
  controllers: [TeamsController],
  providers: [TeamsService],
  exports: [TeamsService],
})
export class TeamsModule {}
