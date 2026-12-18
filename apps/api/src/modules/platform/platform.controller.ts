import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import {
  CreatePlatformOrganizationDto,
  PlatformUsersQueryDto,
  UpdateOrganizationStatusDto,
} from './dto/platform.dto';
import { PlatformService } from './platform.service';

@ApiTags('Platform (Super Admin)')
@ApiBearerAuth()
@AllowPlatforms('web')
@Roles(SystemRole.SUPER_ADMIN)
@Controller({ path: 'platform', version: '1' })
export class PlatformController {
  constructor(private readonly platformService: PlatformService) {}

  @Get('organizations')
  @RequirePermissions(PERMISSIONS.PLATFORM_ORGANIZATIONS_READ)
  @ApiOperation({ summary: 'List all client organizations across the platform' })
  listOrganizations(@Query() query: PaginationQueryDto) {
    return this.platformService.listOrganizations(query);
  }

  @Post('organizations')
  @RequirePermissions(PERMISSIONS.PLATFORM_ORGANIZATIONS_WRITE)
  @ApiOperation({ summary: 'Provision a new client organization and Organization Admin' })
  createOrganization(
    @CurrentUser('id') actorId: string,
    @Body() dto: CreatePlatformOrganizationDto,
  ) {
    return this.platformService.createOrganization(actorId, dto);
  }

  @Patch('organizations/:id/status')
  @RequirePermissions(PERMISSIONS.PLATFORM_ORGANIZATIONS_WRITE)
  @ApiOperation({ summary: 'Activate or suspend a client organization' })
  updateOrganizationStatus(
    @CurrentUser('id') actorId: string,
    @Param('id', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: UpdateOrganizationStatusDto,
  ) {
    return this.platformService.updateOrganizationStatus(
      actorId,
      organizationId,
      dto.isActive,
    );
  }

  @Get('users')
  @RequirePermissions(PERMISSIONS.PLATFORM_USERS_READ)
  @ApiOperation({ summary: 'List users across all organizations' })
  listAllUsers(@Query() query: PlatformUsersQueryDto) {
    return this.platformService.listAllUsers(query);
  }

  @Get('analytics')
  @RequirePermissions(PERMISSIONS.PLATFORM_ANALYTICS_READ)
  @ApiOperation({ summary: 'Get platform-wide operational and tenant metrics' })
  getPlatformAnalytics() {
    return this.platformService.getPlatformAnalytics();
  }

  @Get('hierarchy')
  @RequirePermissions(PERMISSIONS.PLATFORM_ORGANIZATIONS_READ)
  @ApiOperation({ summary: 'Get dynamic organization -> team leader -> employee hierarchy tree' })
  getPlatformHierarchy() {
    return this.platformService.getPlatformHierarchy();
  }
}
