import { Controller, ForbiddenException, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { PrismaService } from '@/database/prisma.service';

@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
  ) {}

  async findRecent(actor: AuthenticatedUser, query: PaginationQueryDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access organization operational activity timelines');
    }
    const skip = (query.page - 1) * query.limit;

    const organizationId = this.scopeService.requireOrganizationId(actor);

    let scopedActorIds: string[] | undefined;
    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      scopedActorIds = [actor.id, ...scope.employeeIds];
    }

    const where = {
      ...(organizationId ? { organizationId } : {}),
      ...(scopedActorIds ? { actorId: { in: scopedActorIds } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.activityEvent.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { occurredAt: query.sortOrder },
        include: {
          actor: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.activityEvent.count({ where }),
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
}

@ApiTags('Activity Timeline')
@ApiBearerAuth()
@AllowPlatforms('web')
@Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
@Controller({ path: 'activity', version: '1' })
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List role-scoped operational activity events' })
  findRecent(@CurrentUser() actor: AuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.activityService.findRecent(actor, query);
  }
}

@Module({
  controllers: [ActivityController],
  providers: [ActivityService],
  exports: [ActivityService],
})
export class ActivityModule {}
