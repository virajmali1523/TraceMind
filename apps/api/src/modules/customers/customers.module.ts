import {
  Body,
  Controller,
  Delete,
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
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { CustomersService } from './customers.service';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customers.dto';

@ApiTags('Customers')
@ApiBearerAuth()
@Controller({ path: 'customers', version: '1' })
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({ summary: 'List customers in the authenticated organization' })
  findAll(@CurrentUser() actor: AuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.customersService.findAll(actor, query);
  }

  @Get(':id')
  @AllowPlatforms('web', 'mobile')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT)
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  @ApiOperation({ summary: 'Get customer details, coordinates, and recent visits/assignments' })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.customersService.findOne(actor, id);
  }

  @Post()
  @AllowPlatforms('web')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  @ApiOperation({ summary: 'Create a geolocated customer site in the organization' })
  create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateCustomerDto) {
    return this.customersService.create(actor, dto);
  }

  @Patch(':id')
  @AllowPlatforms('web')
  @Roles(SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  @ApiOperation({ summary: 'Update a customer site in the organization' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customersService.update(actor, id, dto);
  }

  @Delete(':id')
  @AllowPlatforms('web')
  @Roles(SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.CUSTOMERS_WRITE)
  @ApiOperation({ summary: 'Archive (soft-delete) a customer site' })
  remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.customersService.remove(actor, id);
  }
}

@Module({
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
