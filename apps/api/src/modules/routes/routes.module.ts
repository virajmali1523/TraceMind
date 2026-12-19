import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { PrismaService } from '@/database/prisma.service';
import { GpsModule } from '@/modules/gps/gps.module';
import { OperationsGateway } from '@/modules/gps/operations.gateway';

export class SubmitGpsPointDto {
  @ApiProperty({ example: 19.0653, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 72.8681, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({ example: 12.5 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  accuracyM?: number;

  @ApiPropertyOptional({ example: 4.2 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  speedMps?: number;

  @ApiPropertyOptional({ example: 180 })
  @IsNumber()
  @Min(0)
  @Max(360)
  @IsOptional()
  headingDeg?: number;

  @ApiPropertyOptional({ example: 84 })
  @IsInt()
  @Min(0)
  @Max(100)
  @IsOptional()
  batteryPct?: number;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  isMocked?: boolean = false;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  recordedAt?: string;
}

@Injectable()
export class RoutesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly operationsGateway: OperationsGateway,
  ) {}

  async findRoutes(actor: AuthenticatedUser, query: PaginationQueryDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access employee GPS coordinates');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const skip = (query.page - 1) * query.limit;

    let scopedUserIds: string[] | undefined;
    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      scopedUserIds = scope.employeeIds;
    } else if (actor.role === SystemRole.FIELD_AGENT) {
      scopedUserIds = [actor.id];
    }

    const where = {
      organizationId,
      ...(scopedUserIds !== undefined ? { userId: { in: scopedUserIds } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.gPSPoint.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { recordedAt: query.sortOrder },
        select: {
          id: true,
          userId: true,
          latitude: true,
          longitude: true,
          accuracyM: true,
          speedMps: true,
          recordedAt: true,
        },
      }),
      this.prisma.gPSPoint.count({ where }),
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

  async submitPoint(actor: AuthenticatedUser, dto: SubmitGpsPointDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const recordedAt = dto.recordedAt ? new Date(dto.recordedAt) : new Date();

    const point = await this.prisma.$transaction(async (tx) => {
      const created = await tx.gPSPoint.create({
        data: {
          organizationId,
          userId: actor.id,
          latitude: dto.latitude,
          longitude: dto.longitude,
          accuracyM: dto.accuracyM ?? null,
          speedMps: dto.speedMps ?? null,
          headingDeg: dto.headingDeg ?? null,
          batteryPct: dto.batteryPct ?? null,
          isMocked: dto.isMocked ?? false,
          recordedAt,
        },
        select: {
          id: true,
          userId: true,
          latitude: true,
          longitude: true,
          accuracyM: true,
          speedMps: true,
          isMocked: true,
          recordedAt: true,
        },
      });

      await tx.$executeRaw`
        UPDATE gps_points
        SET location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
        WHERE id = ${created.id}::uuid AND organization_id = ${organizationId}::uuid
      `;

      return created;
    });

    this.operationsGateway.emitToOrganization(organizationId, 'gps.updated', {
      userId: actor.id,
      latitude: point.latitude,
      longitude: point.longitude,
      recordedAt: point.recordedAt,
    });

    return point;
  }
}

@ApiTags('Routes & GPS')
@ApiBearerAuth()
@Controller({ path: 'gps', version: '1' })
export class RoutesController {
  constructor(private readonly routesService: RoutesService) {}

  @Get('routes')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.GPS_READ)
  @ApiOperation({ summary: 'Query role-scoped GPS route points' })
  findRoutes(@CurrentUser() actor: AuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.routesService.findRoutes(actor, query);
  }

  @Post('points')
  @AllowPlatforms('mobile')
  @Roles(SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.GPS_WRITE)
  @ApiOperation({
    summary: 'Mobile-only GPS coordinate telemetry submission with PostGIS persistence',
  })
  submitPoint(@CurrentUser() actor: AuthenticatedUser, @Body() dto: SubmitGpsPointDto) {
    return this.routesService.submitPoint(actor, dto);
  }
}

@Module({
  imports: [GpsModule],
  controllers: [RoutesController],
  providers: [RoutesService],
  exports: [RoutesService],
})
export class RoutesModule {}
