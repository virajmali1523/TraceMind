import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AttendanceService } from './attendance.service';
import { AttendancePunchDto, AttendanceQueryDto } from './dto/attendance.dto';

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller({ path: 'attendance', version: '1' })
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get()
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ATTENDANCE_READ)
  @ApiOperation({
    summary:
      'List attendance records with date range, status, role, scope, team, and employee filters (role-scoped)',
  })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: AttendanceQueryDto) {
    return this.attendanceService.findAll(actor, query);
  }

  @Get('me/today')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ATTENDANCE_READ)
  @ApiOperation({
    summary: 'Get the authenticated employee or Team Leader attendance status for today in org timezone',
  })
  getMyToday(@CurrentUser() actor: AuthenticatedUser) {
    return this.attendanceService.getMyToday(actor);
  }

  @Get(':id')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ATTENDANCE_READ)
  @ApiOperation({ summary: 'Get attendance record details with coordinates and duration' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.attendanceService.findOne(actor, id);
  }

  @Post('punch-in')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ATTENDANCE_WRITE)
  @ApiOperation({
    summary:
      'Self attendance punch-in with location capture (Team Leader on web, Field Agent on mobile)',
  })
  punchIn(@CurrentUser() actor: AuthenticatedUser, @Body() dto: AttendancePunchDto) {
    return this.attendanceService.punchIn(actor, dto);
  }

  @Post('punch-out')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ATTENDANCE_WRITE)
  @ApiOperation({
    summary:
      'Self attendance punch-out with location capture and duration calculation (Team Leader on web, Field Agent on mobile)',
  })
  punchOut(@CurrentUser() actor: AuthenticatedUser, @Body() dto: AttendancePunchDto) {
    return this.attendanceService.punchOut(actor, dto);
  }
}

@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
