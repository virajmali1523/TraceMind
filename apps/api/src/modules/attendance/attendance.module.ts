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
  @RequirePermissions(PERMISSIONS.ATTENDANCE_READ)
  @ApiOperation({
    summary:
      'List attendance records with date range, status, team, and employee filters (role-scoped)',
  })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: AttendanceQueryDto) {
    return this.attendanceService.findAll(actor, query);
  }

  @Get(':id')
  @AllowPlatforms('web', 'mobile')
  @RequirePermissions(PERMISSIONS.ATTENDANCE_READ)
  @ApiOperation({ summary: 'Get attendance record details with coordinates and duration' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.attendanceService.findOne(actor, id);
  }

  @Post('punch-in')
  @AllowPlatforms('mobile')
  @Roles(SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ATTENDANCE_WRITE)
  @ApiOperation({
    summary: 'Mobile-only employee attendance punch-in with GPS coordinates',
  })
  punchIn(@CurrentUser() actor: AuthenticatedUser, @Body() dto: AttendancePunchDto) {
    return this.attendanceService.punchIn(actor, dto);
  }

  @Post('punch-out')
  @AllowPlatforms('mobile')
  @Roles(SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ATTENDANCE_WRITE)
  @ApiOperation({
    summary: 'Mobile-only employee attendance punch-out with GPS coordinates and duration calculation',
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
