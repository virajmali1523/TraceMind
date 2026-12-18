import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { IntelligenceService } from './intelligence.service';

@ApiTags('Intelligence')
@ApiBearerAuth()
@AllowPlatforms('web')
@Controller({ path: 'intelligence', version: '1' })
export class IntelligenceController {
  constructor(private readonly intelligenceService: IntelligenceService) {}

  @Get('status')
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ)
  @ApiOperation({ summary: 'Inspect AI Intelligence service boundary configuration status' })
  getStatus(@CurrentUser('organizationId') organizationId: string | null) {
    return {
      organizationId,
      ...this.intelligenceService.getStatus(),
    };
  }
}
