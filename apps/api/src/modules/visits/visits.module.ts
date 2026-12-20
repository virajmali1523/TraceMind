import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { StorageService } from '@/common/storage/storage.service';
import { GeofencingModule } from '@/modules/geofencing/geofencing.module';
import { GpsModule } from '@/modules/gps/gps.module';
import {
  ReviewVisitDto,
  UploadVisitEvidenceDto,
  VisitCheckInDto,
  VisitCheckOutDto,
  VisitsQueryDto,
} from './dto/visits.dto';
import { VisitsService } from './visits.service';

@ApiTags('Visits')
@ApiBearerAuth()
@Controller({ path: 'visits', version: '1' })
export class VisitsController {
  constructor(private readonly visitsService: VisitsService) {}

  @Get()
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.VISITS_READ)
  @ApiOperation({
    summary:
      'List visits with date range, employee, team, customer, and status filters (role-scoped)',
  })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: VisitsQueryDto) {
    return this.visitsService.findAll(actor, query);
  }

  @Get(':id')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.VISITS_READ)
  @ApiOperation({
    summary: 'Get visit details, geofence verification metrics, and evidence metadata',
  })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.visitsService.findOne(actor, id);
  }

  @Post('check-in')
  @AllowPlatforms('mobile')
  @Roles(SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.VISITS_WRITE)
  @ApiOperation({
    summary: 'Mobile-only visit check-in with server-side PostGIS & geofence validation',
  })
  checkIn(@CurrentUser() actor: AuthenticatedUser, @Body() dto: VisitCheckInDto) {
    return this.visitsService.checkIn(actor, dto);
  }

  @Post(':id/check-out')
  @AllowPlatforms('mobile')
  @Roles(SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.VISITS_WRITE)
  @ApiOperation({ summary: 'Mobile-only visit check-out for an active CHECKED_IN visit' })
  checkOut(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: VisitCheckOutDto,
  ) {
    return this.visitsService.checkOut(actor, id, dto);
  }

  @Post(':id/evidences')
  @AllowPlatforms('mobile')
  @Roles(SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.VISITS_WRITE)
  @ApiOperation({ summary: 'Mobile-only visit evidence upload (JPEG, PNG, WebP, PDF)' })
  uploadEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UploadVisitEvidenceDto,
  ) {
    return this.visitsService.uploadEvidence(actor, id, dto);
  }

  @Get(':id/evidences/:evidenceId/file')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.VISITS_READ)
  @ApiProduces('application/octet-stream')
  @ApiOperation({ summary: 'Securely stream visit evidence file within authorized scope' })
  async getEvidenceFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) visitId: string,
    @Param('evidenceId', new ParseUUIDPipe()) evidenceId: string,
    @Res() res: Response,
  ) {
    const file = await this.visitsService.getEvidenceFile(actor, visitId, evidenceId);
    const safeName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.buffer);
  }

  @Patch(':id/review')
  @AllowPlatforms('web')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.VISITS_VERIFY)
  @ApiOperation({ summary: 'Verify, flag, or reject a visit with audit logging' })
  review(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewVisitDto,
  ) {
    return this.visitsService.review(actor, id, dto);
  }
}

@Module({
  imports: [GeofencingModule, GpsModule],
  controllers: [VisitsController],
  providers: [VisitsService, StorageService],
  exports: [VisitsService],
})
export class VisitsModule {}
