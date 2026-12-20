import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  AuthenticatedUser,
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@tracemind/shared-types';
import { localBoundaryToUtc } from '@/modules/analytics/analytics-date.util';
import { VisitsService } from './visits.service';

describe('VisitsService', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const tlId = '22222222-2222-4222-8222-222222222222';
  const empInTeamId = '33333333-3333-4333-8333-333333333333';
  const otherEmpId = '44444444-4444-4444-8444-444444444444';
  const visitId = '55555555-5555-4555-8555-555555555555';
  const evidenceId = '66666666-6666-4666-8666-666666666666';

  const makeActor = (overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser => ({
    id: tlId,
    organizationId: orgId,
    role: SystemRole.TEAM_LEADER,
    email: 'tl@example.com',
    firstName: 'Team',
    lastName: 'Lead',
    platform: 'web',
    organization: {
      id: orgId,
      name: 'Apex Realty',
      slug: 'apex-realty',
      industry: 'Real Estate',
      timezone: 'Asia/Kolkata',
      subscriptionTier: 'ENTERPRISE',
    },
    permissions: ['visits:read', 'visits:verify'],
    ...overrides,
  });

  function createService() {
    const prisma = {
      organization: {
        findFirst: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }),
      },
      teamMember: {
        findMany: jest.fn().mockResolvedValue([{ userId: empInTeamId }]),
      },
      visit: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      visitEvidence: {
        findFirst: jest.fn(),
      },
      auditLog: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      activityEvent: {
        create: jest.fn().mockResolvedValue({ id: 'act-1' }),
      },
      notification: {
        create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
        cb(prisma as unknown),
      ),
    };

    const scopeService = {
      requireOrganizationId: jest.fn((actor: AuthenticatedUser) => {
        if (!actor.organizationId) {
          throw new ForbiddenException('Organization required');
        }
        return actor.organizationId;
      }),
      getTeamLeaderScope: jest.fn().mockResolvedValue({
        teamIds: ['team-1'],
        employeeIds: [empInTeamId],
      }),
    };

    const geofencingService = { evaluateGeofence: jest.fn() };
    const storageService = { readLocalObject: jest.fn(), putObject: jest.fn() };
    const auditService = { record: jest.fn().mockResolvedValue(undefined) };
    const operationsGateway = { emitToOrganization: jest.fn() };

    const service = new VisitsService(
      prisma as never,
      scopeService as never,
      geofencingService as never,
      storageService as never,
      auditService as never,
      operationsGateway as never,
    );

    return { service, prisma, storageService, auditService, operationsGateway };
  }

  it('rejects SUPER_ADMIN across read and mutation entrypoints', async () => {
    const { service } = createService();
    const superAdmin = makeActor({
      role: SystemRole.SUPER_ADMIN,
      organizationId: null,
    });

    await expect(
      service.findAll(superAdmin, { page: 1, limit: 20, sortOrder: 'desc' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.findOne(superAdmin, visitId)).rejects.toThrow(ForbiddenException);
    await expect(
      service.review(superAdmin, visitId, { verificationStatus: VisitVerificationStatus.VERIFIED }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('applies organization timezone boundaries and rejects startDate > endDate', async () => {
    const { service, prisma } = createService();
    const oa = makeActor({ role: SystemRole.ORGANIZATION_ADMIN });

    await expect(
      service.findAll(oa, {
        page: 1,
        limit: 20,
        sortOrder: 'desc',
        startDate: '2026-12-20',
        endDate: '2026-12-10',
      }),
    ).rejects.toThrow(BadRequestException);

    await service.findAll(oa, {
      page: 1,
      limit: 20,
      sortOrder: 'asc',
      sortBy: 'checkedInAt',
      startDate: '2026-12-19',
      endDate: '2026-12-19',
      incompleteOnly: true,
      geofenceStatus: 'NOT_EVALUATED',
    });

    const callArg = prisma.visit.findMany.mock.calls[0]?.[0] as {
      orderBy: Record<string, string>;
      where: {
        createdAt: { gte: Date; lte: Date };
        AND: unknown[];
      };
    };

    expect(callArg.orderBy).toEqual({ checkedInAt: 'asc' });
    // 2026-12-19 00:00:00 IST (+05:30) == 2026-12-18T18:30:00.000Z
    expect(callArg.where.createdAt.gte.toISOString()).toBe('2026-12-18T18:30:00.000Z');
    // Uses shared analytics-date boundary for end of day in org timezone
    expect(callArg.where.createdAt.lte.toISOString()).toBe(
      localBoundaryToUtc('2026-12-19', 'Asia/Kolkata', true).toISOString(),
    );
    expect(callArg.where.AND).toEqual([
      { status: VisitStatus.CHECKED_IN, checkedInAt: { not: null }, checkedOutAt: null },
      { distanceFromSiteM: null },
    ]);
  });

  it('enforces team scope and prevents cross-team review', async () => {
    const { service, prisma } = createService();
    const tl = makeActor({ role: SystemRole.TEAM_LEADER });

    prisma.visit.findFirst.mockResolvedValue({
      id: visitId,
      organizationId: orgId,
      agentId: otherEmpId,
      status: VisitStatus.CHECKED_OUT,
      verificationStatus: VisitVerificationStatus.PENDING,
      customer: { id: 'c1', name: 'Apex Site' },
    });

    await expect(
      service.review(tl, visitId, { verificationStatus: VisitVerificationStatus.VERIFIED }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('detects optimistic concurrency conflicts and prevents duplicate notifications', async () => {
    const { service, prisma, operationsGateway } = createService();
    const oa = makeActor({ role: SystemRole.ORGANIZATION_ADMIN });

    prisma.visit.findFirst.mockResolvedValue({
      id: visitId,
      organizationId: orgId,
      agentId: empInTeamId,
      status: VisitStatus.CHECKED_OUT,
      verificationStatus: VisitVerificationStatus.VERIFIED,
      reviewNotes: 'Approved on inspection',
      customer: { id: 'c1', name: 'Apex Site' },
    });

    // Stale expectedVerificationStatus -> 409
    await expect(
      service.review(oa, visitId, {
        verificationStatus: VisitVerificationStatus.FLAGGED,
        reviewNotes: 'Escalating issue',
        expectedVerificationStatus: VisitVerificationStatus.PENDING,
      }),
    ).rejects.toThrow(ConflictException);

    // Identical state + notes -> 409
    await expect(
      service.review(oa, visitId, {
        verificationStatus: VisitVerificationStatus.VERIFIED,
        reviewNotes: 'Approved on inspection',
      }),
    ).rejects.toThrow(ConflictException);

    // Atomic updateMany returning count=0 -> 409 and no notification/audit
    prisma.visit.findFirst.mockResolvedValueOnce({
      id: visitId,
      organizationId: orgId,
      agentId: empInTeamId,
      status: VisitStatus.CHECKED_OUT,
      verificationStatus: VisitVerificationStatus.PENDING,
      reviewNotes: null,
      customer: { id: 'c1', name: 'Apex Site' },
    });
    prisma.visit.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.review(oa, visitId, {
        verificationStatus: VisitVerificationStatus.VERIFIED,
        expectedVerificationStatus: VisitVerificationStatus.PENDING,
      }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(operationsGateway.emitToOrganization).not.toHaveBeenCalled();
  });

  it('rejects cross-visit evidence ID substitution with NotFoundException', async () => {
    const { service, prisma, storageService } = createService();
    const oa = makeActor({ role: SystemRole.ORGANIZATION_ADMIN });

    prisma.visit.findFirst.mockResolvedValue({
      id: visitId,
      organizationId: orgId,
      agentId: empInTeamId,
      customer: { id: 'c1', name: 'Apex Site' },
      evidences: [],
    });
    prisma.visitEvidence.findFirst.mockResolvedValue(null);

    await expect(service.getEvidenceFile(oa, visitId, evidenceId)).rejects.toThrow(
      NotFoundException,
    );
    expect(storageService.readLocalObject).not.toHaveBeenCalled();
  });
});
