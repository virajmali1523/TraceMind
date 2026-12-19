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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AssignmentsService } from './assignments.service';
import {
  AssignmentsQueryDto,
  CreateAssignmentDto,
  UpdateAssignmentDto,
  UpdateAssignmentStatusDto,
} from './dto/assignments.dto';

@ApiTags('Assignments')
@ApiBearerAuth()
@Controller({ path: 'assignments', version: '1' })
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Get()
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ASSIGNMENTS_READ)
  @ApiOperation({ summary: 'List role-scoped field assignments' })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: AssignmentsQueryDto) {
    return this.assignmentsService.findAll(actor, query);
  }

  @Get(':id')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ASSIGNMENTS_READ)
  @ApiOperation({ summary: 'Get assignment details scoped to caller role and team' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.assignmentsService.findOne(actor, id);
  }

  @Post()
  @AllowPlatforms('web')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.ASSIGNMENTS_WRITE)
  @ApiOperation({ summary: 'Create a field assignment for a customer and team/employee' })
  create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateAssignmentDto) {
    return this.assignmentsService.create(actor, dto);
  }

  @Patch(':id')
  @AllowPlatforms('web')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.ASSIGNMENTS_WRITE)
  @ApiOperation({ summary: 'Update assignment details or assignee within permitted scope' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAssignmentDto,
  ) {
    return this.assignmentsService.update(actor, id, dto);
  }

  @Patch(':id/status')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.ASSIGNMENTS_READ)
  @ApiOperation({ summary: 'Update assignment lifecycle status (web managers & mobile assignees)' })
  updateStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAssignmentStatusDto,
  ) {
    return this.assignmentsService.updateStatus(actor, id, dto.status);
  }
}

@Module({
  controllers: [AssignmentsController],
  providers: [AssignmentsService],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
