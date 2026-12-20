import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AssignmentStatus, AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsService authorization & query scope', () => {
  const orgId = 'org-1';
  const team1Id = 'team-1';
  const team2Id = 'team-2';
  const tl1Id = 'tl-1';
  const tl2Id = 'tl-2';
  const emp1Id = 'emp-1';

  const makeActor = (role: SystemRole, id = 'actor-1'): AuthenticatedUser => ({
    id,
    email: `${role.toLowerCase()}@example.com`,
    firstName: 'Test',
    lastName: 'User',
    role,
    organizationId: role === SystemRole.SUPER_ADMIN ? null : orgId,
    organization: null,
    permissions: [],
    platform: role === SystemRole.FIELD_AGENT ? 'mobile' : 'web',
  });

  const makeDeps = () => {
    const prisma = {
      assignment: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      team: {
        findFirst: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
      customer: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    const scopeService = {
      requireOrganizationId: jest.fn((actor: AuthenticatedUser) => {
        if (!actor.organizationId) {
          throw new ForbiddenException('Missing organization scope');
        }
        return actor.organizationId;
      }),
      getTeamLeaderScope: jest.fn().mockResolvedValue({
        teamIds: [team1Id],
        employeeIds: [emp1Id],
      }),
    };
    const auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    const service = new AssignmentsService(
      prisma as never,
      scopeService as never,
      auditService as never,
    );
    return { service, prisma, scopeService, auditService };
  };

  it('denies SUPER_ADMIN access to findAll and findOne', async () => {
    const { service } = makeDeps();
    const superAdmin = makeActor(SystemRole.SUPER_ADMIN);
    await expect(service.findAll(superAdmin, { page: 1, limit: 20, sortOrder: 'desc' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.findOne(superAdmin, 'asn-1')).rejects.toThrow(ForbiddenException);
  });

  it('intersects TEAM_LEADER scope with teamId, assigneeId, and overdue filters via AND', async () => {
    const { service, prisma } = makeDeps();
    const tl = makeActor(SystemRole.TEAM_LEADER, tl1Id);

    await service.findAll(tl, {
      page: 1,
      limit: 20,
      sortOrder: 'desc',
      teamId: team1Id,
      assigneeId: emp1Id,
      overdue: true,
      search: 'Site',
    });

    const callArg = prisma.assignment.findMany.mock.calls[0][0];
    expect(callArg.where.organizationId).toBe(orgId);
    expect(Array.isArray(callArg.where.AND)).toBe(true);
    expect(callArg.where.AND).toEqual(
      expect.arrayContaining([
        {
          OR: [{ teamId: { in: [team1Id] } }, { assigneeId: { in: [emp1Id] } }],
        },
        { teamId: team1Id },
        { assigneeId: emp1Id },
        {
          dueAt: { lt: expect.any(Date) },
          status: {
            in: [AssignmentStatus.PENDING, AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS],
          },
        },
      ]),
    );
  });

  it('forbids TEAM_LEADER from updating an assignment teamId to another team leader team', async () => {
    const { service, prisma } = makeDeps();
    const tl = makeActor(SystemRole.TEAM_LEADER, tl1Id);
    prisma.assignment.findFirst.mockResolvedValue({
      id: 'asn-1',
      organizationId: orgId,
      teamId: team1Id,
      assigneeId: emp1Id,
      title: 'Existing Task',
    });
    prisma.team.findFirst.mockResolvedValue({
      id: team2Id,
      leaderId: tl2Id,
    });

    await expect(service.update(tl, 'asn-1', { teamId: team2Id })).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.assignment.update).not.toHaveBeenCalled();
  });

  it('prevents FIELD_AGENT from transitioning an already cancelled assignment', async () => {
    const { service, prisma } = makeDeps();
    const agent = makeActor(SystemRole.FIELD_AGENT, emp1Id);
    prisma.assignment.findFirst.mockResolvedValue({
      id: 'asn-1',
      organizationId: orgId,
      teamId: team1Id,
      assigneeId: emp1Id,
      status: AssignmentStatus.CANCELLED,
    });

    await expect(
      service.updateStatus(agent, 'asn-1', AssignmentStatus.IN_PROGRESS),
    ).rejects.toThrow(BadRequestException);
  });
});
