import { Controller, Get, Module, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AnalyticsService } from './analytics.service';
import {
  AnalyticsExportQueryDto,
  AnalyticsQueryDto,
} from './dto/analytics-query.dto';

@ApiTags('Analytics')
@ApiBearerAuth()
@AllowPlatforms('web')
@Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
@Controller({ path: 'analytics', version: '1' })
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get role-scoped operational overview metrics' })
  getOverview(@CurrentUser() actor: AuthenticatedUser) {
    return this.analyticsService.getOverview(actor);
  }

  @Get('filters')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get role-scoped dependent filter options for analytics' })
  getFilterOptions(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getFilterOptions(actor, query);
  }

  @Get('executive-overview')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get period-compared executive KPIs, trends, and comparisons' })
  getExecutiveOverview(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getExecutiveOverview(actor, query);
  }

  @Get('attendance')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get attendance analytics, status breakdown, and employee report' })
  getAttendanceAnalytics(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getAttendanceAnalytics(actor, query);
  }

  @Get('visits')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get visit completion, verification, and geofence analytics' })
  getVisitAnalytics(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getVisitAnalytics(actor, query);
  }

  @Get('assignments')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get assignment status, priority, overdue, and completion analytics' })
  getAssignmentAnalytics(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getAssignmentAnalytics(actor, query);
  }

  @Get('workforce')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get employee productivity and team leader scorecards' })
  getWorkforcePerformance(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getWorkforcePerformance(actor, query);
  }

  @Get('customers')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get customer engagement and visit frequency analytics' })
  getCustomerAnalytics(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getCustomerAnalytics(actor, query);
  }

  @Get('platform')
  @Roles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.PLATFORM_ANALYTICS_READ)
  @ApiOperation({ summary: 'Get platform-wide Super Admin analytics and organization comparison' })
  getPlatformAnalytics(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analyticsService.getPlatformAnalytics(actor, query);
  }

  @Get('export')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Export scoped analytics report table as CSV' })
  async exportCsv(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnalyticsExportQueryDto,
    @Res() res: Response,
  ) {
    const result = await this.analyticsService.exportReportCsv(
      actor,
      query.section ?? 'attendance',
      query,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.csv);
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
