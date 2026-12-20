import { ForbiddenException } from '@nestjs/common';
import { SystemRole, type AuthenticatedUser } from '@tracemind/shared-types';
import { PrismaService } from '@/database/prisma.service';
import { CustomersService } from './customers.service';

describe('CustomersService Multi-Team Operational Authorization (Unit)', () => {
  const ORG_ID = '11111111-1111-4111-8111-111111111111';
  const TEAM_1 = '33333333-3333-4333-8333-333333333331';
  const EMP_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const CUST_SHARED = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

  const makeActor = (role: SystemRole, id = 'actor-1'): AuthenticatedUser => ({
    id,
    organizationId: role === SystemRole.SUPER_ADMIN ? null : ORG_ID,
    email: `${role.toLowerCase()}@example.com`,
    firstName: role,
    lastName: 'User',
    role,
    platform: role === SystemRole.FIELD_AGENT ? 'mobile' : 'web',
    permissions: [],
    organization: null,
  });

  function setupService() {
    const findManyCalls: Array<Record<string, unknown>> = [];
    const findFirstCalls: Array<Record<string, unknown>> = [];

    const sharedCustomerMaster = {
      id: CUST_SHARED,
      organizationId: ORG_ID,
      name: 'Shared Harbor Site',
      companyName: 'Harbor Group',
      email: 'site@harbor.example.com',
      phone: '+1 555 0100',
      addressLine1: '10 Harbor Rd',
      city: 'Stamford',
      state: 'CT',
      postalCode: '06901',
      country: 'USA',
      latitude: null,
      longitude: null,
      geofenceRadiusM: 150,
      notes: null,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
      _count: { assignments: 1, visits: 1 },
      visits: [],
      assignments: [],
    };

    const prismaMock = {
      customer: {
        findMany: jest.fn(async (args: Record<string, unknown>) => {
          findManyCalls.push(args);
          return [sharedCustomerMaster];
        }),
        count: jest.fn(async () => 1),
        findFirst: jest.fn(async (args: Record<string, unknown>) => {
          findFirstCalls.push(args);
          return sharedCustomerMaster;
        }),
      },
    } as unknown as PrismaService;

    const scopeServiceMock = {
      requireOrganizationId: jest.fn((u: AuthenticatedUser) => {
        if (!u.organizationId) throw new ForbiddenException('Missing org');
        return u.organizationId;
      }),
      getTeamLeaderScope: jest.fn(async () => ({
        teamIds: [TEAM_1],
        employeeIds: [EMP_1],
      })),
    };

    const service = new CustomersService(
      prismaMock,
      scopeServiceMock as never,
      { record: jest.fn() } as never,
    );

    return { service, findManyCalls, findFirstCalls };
  }

  it('denies SUPER_ADMIN from customer directories and customer details', async () => {
    const { service } = setupService();
    const sa = makeActor(SystemRole.SUPER_ADMIN, 'sa-1');

    await expect(service.findAll(sa, { page: 1, limit: 20, sortOrder: 'desc' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.findOne(sa, CUST_SHARED)).rejects.toThrow(ForbiddenException);
  });

  it('grants ORGANIZATION_ADMIN organization-wide operational counts and nested histories', async () => {
    const { service, findManyCalls, findFirstCalls } = setupService();
    const oa = makeActor(SystemRole.ORGANIZATION_ADMIN, 'oa-1');

    await service.findAll(oa, { page: 1, limit: 20, sortOrder: 'desc' });
    const listSelect = findManyCalls[0]?.select as {
      _count: { select: { assignments: { where: unknown }; visits: { where: unknown } } };
    };
    expect(listSelect._count.select.assignments.where).toEqual({ deletedAt: null });
    expect(listSelect._count.select.visits.where).toEqual({ deletedAt: null });

    await service.findOne(oa, CUST_SHARED);
    const detailSelect = findFirstCalls[0]?.select as {
      assignments: { where: unknown };
      visits: { where: unknown };
    };
    expect(detailSelect.assignments.where).toEqual({ deletedAt: null });
    expect(detailSelect.visits.where).toEqual({ deletedAt: null });
  });

  it('restricts TEAM_LEADER _count and nested detail visits/assignments strictly to authorized team scope while preserving customer master visibility', async () => {
    const { service, findManyCalls, findFirstCalls } = setupService();
    const tl1 = makeActor(SystemRole.TEAM_LEADER, 'tl-1');

    const listRes = await service.findAll(tl1, { page: 1, limit: 20, sortOrder: 'desc' });
    expect(listRes.items[0]?.name).toBe('Shared Harbor Site');

    const listSelect = findManyCalls[0]?.select as {
      _count: { select: { assignments: { where: unknown }; visits: { where: unknown } } };
    };
    expect(listSelect._count.select.assignments.where).toEqual({
      deletedAt: null,
      OR: [{ teamId: { in: [TEAM_1] } }, { assigneeId: { in: [EMP_1] } }],
    });
    expect(listSelect._count.select.visits.where).toEqual({
      deletedAt: null,
      agentId: { in: [EMP_1] },
    });

    const detailRes = await service.findOne(tl1, CUST_SHARED);
    expect(detailRes.name).toBe('Shared Harbor Site');

    const detailSelect = findFirstCalls[0]?.select as {
      assignments: { where: unknown };
      visits: { where: unknown };
    };
    expect(detailSelect.assignments.where).toEqual({
      deletedAt: null,
      OR: [{ teamId: { in: [TEAM_1] } }, { assigneeId: { in: [EMP_1] } }],
    });
    expect(detailSelect.visits.where).toEqual({
      deletedAt: null,
      agentId: { in: [EMP_1] },
    });
  });

  it('restricts FIELD_AGENT mobile customer counts and nested histories strictly to self-owned records', async () => {
    const { service, findManyCalls, findFirstCalls } = setupService();
    const fa = makeActor(SystemRole.FIELD_AGENT, EMP_1);

    await service.findAll(fa, { page: 1, limit: 20, sortOrder: 'desc' });
    const listSelect = findManyCalls[0]?.select as {
      _count: { select: { assignments: { where: unknown }; visits: { where: unknown } } };
    };
    expect(listSelect._count.select.assignments.where).toEqual({
      deletedAt: null,
      assigneeId: EMP_1,
    });
    expect(listSelect._count.select.visits.where).toEqual({
      deletedAt: null,
      agentId: EMP_1,
    });

    await service.findOne(fa, CUST_SHARED);
    const detailSelect = findFirstCalls[0]?.select as {
      assignments: { where: unknown };
      visits: { where: unknown };
    };
    expect(detailSelect.assignments.where).toEqual({ deletedAt: null, assigneeId: EMP_1 });
    expect(detailSelect.visits.where).toEqual({ deletedAt: null, agentId: EMP_1 });
  });
});
