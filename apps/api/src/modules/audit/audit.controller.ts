import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequireAnyPermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { AuditService } from './audit.service';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@AllowPlatforms('web')
@Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN)
@Controller({ path: 'audit', version: '1' })
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequireAnyPermissions(PERMISSIONS.PLATFORM_AUDIT_READ, PERMISSIONS.AUDIT_READ)
  @ApiOperation({ summary: 'List governance audit entries (Super Admin) or organization audit entries (Org Admin)' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    if (user.role === SystemRole.SUPER_ADMIN) {
      return this.auditService.findPlatformGovernanceAudit(query);
    }
    return this.auditService.findByOrganization(user.organizationId ?? undefined, query);
  }
}
