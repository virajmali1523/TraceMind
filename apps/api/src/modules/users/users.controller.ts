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
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import {
  CreateOrganizationUserDto,
  UpdateUserStatusDto,
  UsersQueryDto,
} from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@AllowPlatforms('web')
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary:
      'List users scoped to role (Org Admin sees organization users; Team Leader sees only assigned team employees)',
  })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: UsersQueryDto) {
    return this.usersService.findAll(actor, query);
  }

  @Get(':id')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.USERS_READ)
  @ApiOperation({ summary: 'Get user details scoped to caller organization and team' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.usersService.findOne(actor, id);
  }

  @Post()
  @Roles(SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.USERS_WRITE)
  @ApiOperation({
    summary: 'Create a Team Leader or Field Employee within the authenticated organization',
  })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateOrganizationUserDto,
  ) {
    return this.usersService.create(actor, dto);
  }

  @Patch(':id/status')
  @Roles(SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.USERS_WRITE)
  @ApiOperation({ summary: 'Activate or deactivate a Team Leader or Field Employee' })
  updateStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.usersService.updateStatus(actor, id, dto.isActive);
  }
}
