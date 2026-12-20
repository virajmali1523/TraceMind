import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customers.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(actor: AuthenticatedUser, query: PaginationQueryDto) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access client organization customer directories');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const { assignmentsWhere, visitsWhere } = await this.resolveOperationalRelationFilters(actor);
    const skip = (query.page - 1) * query.limit;
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { companyName: { contains: query.search, mode: 'insensitive' as const } },
              { city: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: query.sortOrder },
        select: {
          id: true,
          organizationId: true,
          name: true,
          companyName: true,
          email: true,
          phone: true,
          addressLine1: true,
          city: true,
          state: true,
          postalCode: true,
          country: true,
          latitude: true,
          longitude: true,
          geofenceRadiusM: true,
          notes: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              assignments: { where: assignmentsWhere },
              visits: { where: visitsWhere },
            },
          },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException('Platform owners cannot access client organization customer details');
    }
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const { assignmentsWhere, visitsWhere } = await this.resolveOperationalRelationFilters(actor);

    const customer = await this.prisma.customer.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: {
        id: true,
        organizationId: true,
        name: true,
        companyName: true,
        email: true,
        phone: true,
        addressLine1: true,
        city: true,
        state: true,
        postalCode: true,
        country: true,
        latitude: true,
        longitude: true,
        geofenceRadiusM: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            assignments: { where: assignmentsWhere },
            visits: { where: visitsWhere },
          },
        },
        visits: {
          where: visitsWhere,
          take: 10,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            verificationStatus: true,
            checkedInAt: true,
            checkedOutAt: true,
            isWithinGeofence: true,
            agent: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        assignments: {
          where: assignmentsWhere,
          take: 10,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            status: true,
            priority: true,
            dueAt: true,
            assignee: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found in current organization');
    }

    return customer;
  }

  async create(actor: AuthenticatedUser, dto: CreateCustomerDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    this.validateCoordinatePair(dto.latitude, dto.longitude);

    const customer = await this.prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          organizationId,
          name: dto.name.trim(),
          companyName: dto.companyName?.trim() ?? null,
          email: dto.email?.trim().toLowerCase() ?? null,
          phone: dto.phone?.trim() ?? null,
          addressLine1: dto.addressLine1?.trim() ?? null,
          city: dto.city?.trim() ?? null,
          state: dto.state?.trim() ?? null,
          postalCode: dto.postalCode?.trim() ?? null,
          country: dto.country?.trim() ?? null,
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          geofenceRadiusM: dto.geofenceRadiusM ?? 150,
          notes: dto.notes?.trim() ?? null,
        },
        select: {
          id: true,
          organizationId: true,
          name: true,
          companyName: true,
          email: true,
          phone: true,
          addressLine1: true,
          city: true,
          state: true,
          postalCode: true,
          country: true,
          latitude: true,
          longitude: true,
          geofenceRadiusM: true,
          notes: true,
          createdAt: true,
        },
      });

      if (dto.latitude !== undefined && dto.longitude !== undefined) {
        await tx.$executeRaw`
          UPDATE customers
          SET location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
          WHERE id = ${created.id}::uuid AND organization_id = ${organizationId}::uuid
        `;
      }

      await tx.activityEvent.create({
        data: {
          organizationId,
          actorId: actor.id,
          eventType: 'customer.created',
          entityType: 'Customer',
          entityId: created.id,
          summary: `Added customer site ${created.name}`,
        },
      });

      return created;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'customer.created',
      resourceType: 'Customer',
      resourceId: customer.id,
      afterState: { name: customer.name, city: customer.city },
    });

    return customer;
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateCustomerDto) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    this.validateCoordinatePair(dto.latitude, dto.longitude);

    const existing = await this.prisma.customer.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found in current organization');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.customer.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.companyName !== undefined ? { companyName: dto.companyName.trim() || null } : {}),
          ...(dto.email !== undefined ? { email: dto.email.trim().toLowerCase() || null } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          ...(dto.addressLine1 !== undefined ? { addressLine1: dto.addressLine1.trim() || null } : {}),
          ...(dto.city !== undefined ? { city: dto.city.trim() || null } : {}),
          ...(dto.state !== undefined ? { state: dto.state.trim() || null } : {}),
          ...(dto.postalCode !== undefined ? { postalCode: dto.postalCode.trim() || null } : {}),
          ...(dto.country !== undefined ? { country: dto.country.trim() || null } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(dto.geofenceRadiusM !== undefined ? { geofenceRadiusM: dto.geofenceRadiusM } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
        },
        select: {
          id: true,
          organizationId: true,
          name: true,
          companyName: true,
          email: true,
          phone: true,
          addressLine1: true,
          city: true,
          state: true,
          postalCode: true,
          country: true,
          latitude: true,
          longitude: true,
          geofenceRadiusM: true,
          notes: true,
          updatedAt: true,
        },
      });

      if (dto.latitude !== undefined && dto.longitude !== undefined) {
        await tx.$executeRaw`
          UPDATE customers
          SET location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
          WHERE id = ${id}::uuid AND organization_id = ${organizationId}::uuid
        `;
      }

      return record;
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'customer.updated',
      resourceType: 'Customer',
      resourceId: id,
      beforeState: { name: existing.name, geofenceRadiusM: existing.geofenceRadiusM },
      afterState: { name: updated.name, geofenceRadiusM: updated.geofenceRadiusM },
    });

    return updated;
  }

  async remove(actor: AuthenticatedUser, id: string) {
    const organizationId = this.scopeService.requireOrganizationId(actor);
    const existing = await this.prisma.customer.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found in current organization');
    }

    await this.prisma.customer.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    await this.auditService.record({
      organizationId,
      actorId: actor.id,
      action: 'customer.archived',
      resourceType: 'Customer',
      resourceId: id,
      beforeState: { name: existing.name },
    });

    return { archived: true, id };
  }

  private validateCoordinatePair(lat?: number, lng?: number): void {
    const hasLat = lat !== undefined;
    const hasLng = lng !== undefined;
    if (hasLat !== hasLng) {
      throw new BadRequestException('Both latitude and longitude must be provided together');
    }
  }

  private async resolveOperationalRelationFilters(actor: AuthenticatedUser): Promise<{
    assignmentsWhere: Prisma.AssignmentWhereInput;
    visitsWhere: Prisma.VisitWhereInput;
  }> {
    if (actor.role === SystemRole.ORGANIZATION_ADMIN) {
      return {
        assignmentsWhere: { deletedAt: null },
        visitsWhere: { deletedAt: null },
      };
    }

    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      const teamClauses: Prisma.AssignmentWhereInput[] = [];
      if (scope.teamIds.length > 0) {
        teamClauses.push({ teamId: { in: scope.teamIds } });
      }
      if (scope.employeeIds.length > 0) {
        teamClauses.push({ assigneeId: { in: scope.employeeIds } });
      }

      return {
        assignmentsWhere:
          teamClauses.length > 0 ? { deletedAt: null, OR: teamClauses } : { deletedAt: null, id: { in: [] } },
        visitsWhere: {
          deletedAt: null,
          agentId: { in: scope.employeeIds },
        },
      };
    }

    // FIELD_AGENT mobile policy: shared org customer master data + strictly self-scoped tasks/visits
    return {
      assignmentsWhere: { deletedAt: null, assigneeId: actor.id },
      visitsWhere: { deletedAt: null, agentId: actor.id },
    };
  }
}
