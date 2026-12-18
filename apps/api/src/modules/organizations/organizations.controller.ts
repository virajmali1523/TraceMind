import { Body, Controller, Get, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth()
@AllowPlatforms('web')
@Controller({ path: 'organizations', version: '1' })
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get('current')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.ORGANIZATIONS_READ)
  @ApiOperation({ summary: 'Get current organization derived from authenticated session' })
  getCurrent(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getCurrent(user);
  }

  @Patch('current')
  @Roles(SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.ORGANIZATIONS_UPDATE)
  @ApiOperation({ summary: 'Update current organization settings' })
  updateCurrent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizationsService.updateCurrent(user, dto);
  }

  @Get('hierarchy')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.TEAMS_READ)
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiOperation({
    summary:
      'Get role-scoped hierarchy (Organization Admin sees all org teams/employees; Team Leader sees only assigned team)',
  })
  getHierarchy(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId', new ParseUUIDPipe({ optional: true })) organizationId?: string,
  ) {
    return this.organizationsService.getHierarchy(user, organizationId);
  }
}
