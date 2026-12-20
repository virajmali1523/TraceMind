import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { resolveBriefingPeriodWindow } from '../analytics/analytics-date.util';
import { AnalyticsService } from '../analytics/analytics.service';
import { SYSTEM_ROLE_PERMISSIONS } from '../auth/role-defaults';
import { BriefingAccuracyValidator } from './briefing-accuracy.validator';
import { BriefingSnapshotService } from './briefing-snapshot.service';

function makeActor(): AuthenticatedUser {
  return {
    id: 'actor-1',
    organizationId: 'org-1',
    email: 'admin@org.test',
    firstName: 'Org',
    lastName: 'Admin',
    role: SystemRole.ORGANIZATION_ADMIN,
    platform: 'web',
    permissions: SYSTEM_ROLE_PERMISSIONS[SystemRole.ORGANIZATION_ADMIN],
    organization: {
      id: 'org-1',
      name: 'Org One',
      slug: 'org-one',
      industry: 'Real Estate',
      timezone: 'Asia/Kolkata',
      subscriptionTier: 'GROWTH',
    },
  };
}

describe('BriefingSnapshotService & BriefingAccuracyValidator', () => {
  const cfg = {
    get: (_key: string, defaultValue?: unknown) => defaultValue,
  } as ConfigService;

  const mockAnalytics = {
    getExecutiveOverview: jest.fn().mockResolvedValue({
      period: {
        preset: 'custom',
        startDate: '2026-12-17',
        endDate: '2026-12-17',
        prevStartDate: '2026-12-16',
        prevEndDate: '2026-12-16',
        timezone: 'Asia/Kolkata',
        timezoneScope: 'ORGANIZATION',
        dayCount: 1,
      },
      kpis: {
        totalEmployees: { current: 6, previous: null, delta: null, deltaPercent: null, direction: 'na' },
        activeEmployees: { current: 5, previous: null, delta: null, deltaPercent: null, direction: 'na' },
        attendanceRate: { current: 80, previous: 75, delta: 5, deltaPercent: 5, direction: 'up' },
        completedVisits: { current: 4, previous: 0, delta: 4, deltaPercent: null, direction: 'up' },
        visitVerificationRate: { current: 75, previous: null, delta: null, deltaPercent: null, direction: 'na' },
        assignmentCompletionRate: { current: 50, previous: 40, delta: 10, deltaPercent: 10, direction: 'up' },
        pendingAssignments: { current: 2, previous: null, delta: null, deltaPercent: null, direction: 'na' },
        overdueAssignments: { current: 1, previous: null, delta: null, deltaPercent: null, direction: 'na' },
      },
      trends: [],
      verificationDistribution: [],
      comparisons: [],
    }),
    getAttendanceAnalytics: jest.fn().mockResolvedValue({
      metrics: {
        totalRecorded: 5,
        presentRecords: 3,
        absentRecords: 1,
        lateRecords: 1,
        halfDayRecords: 0,
        incompleteRecords: 0,
        attendanceRate: 80,
        punctualityRate: 60,
        avgWorkingMinutes: 465,
      },
      statusDistribution: [],
      semanticsNote: 'Missing attendance records are tracked separately.',
    }),
    getVisitAnalytics: jest.fn().mockResolvedValue({
      metrics: {
        totalVisits: 5,
        completedVisits: 4,
        visitVerificationRate: 75,
        pendingVerification: 1,
      },
      verificationDistribution: [],
    }),
    getAssignmentAnalytics: jest.fn().mockResolvedValue({
      metrics: {
        totalAssignments: 4,
        completedCount: 2,
        overdueCount: 1,
        completionRate: 50,
      },
      priorityDistribution: [],
    }),
    getWorkforcePerformance: jest.fn().mockResolvedValue({
      employeeScorecards: [],
      teamLeaderPerformance: [],
    }),
    getCustomerAnalytics: jest.fn().mockResolvedValue({
      metrics: { totalCustomers: 10, engagedCustomers: 3, totalVisitsInPeriod: 5, totalAssignmentsInPeriod: 4 },
      topCustomers: [],
    }),
    getPlatformAnalytics: jest.fn(),
  } as unknown as AnalyticsService;

  it('builds authoritative snapshot preserving zero-baseline rules and deterministic fallback', async () => {
    const snapshotSvc = new BriefingSnapshotService(mockAnalytics, cfg);
    const period = resolveBriefingPeriodWindow({
      briefingType: 'DAILY',
      timezone: 'Asia/Kolkata',
      timezoneScope: 'ORGANIZATION',
      now: new Date('2026-12-18T08:00:00Z'),
    });

    const snapshot = await snapshotSvc.buildSnapshot({
      actor: makeActor(),
      briefingType: 'DAILY',
      scopeType: 'ORGANIZATION',
      organizationId: 'org-1',
      teamId: null,
      scopeLabel: 'Org One',
      period,
    });

    expect(snapshot.hasOperationalRecords).toBe(true);
    const visitsMetric = snapshot.keyMetrics.find((m) => m.key === 'completedVisits');
    expect(visitsMetric?.value).toBe(4);
    expect(visitsMetric?.previousValue).toBe(0);
    expect(visitsMetric?.deltaPercent).toBeNull();

    const fallback = snapshotSvc.buildDeterministicFallback(snapshot, 'AI disabled');
    expect(fallback.executiveSummary).toContain('System-generated summary');
    expect(fallback.executiveSummary).toContain('80%');
    expect(fallback.keyMetrics).toEqual(snapshot.keyMetrics);
  });

  it('validates grounded narrative and rejects hallucinated numbers or zero-baseline % increases', async () => {
    const snapshotSvc = new BriefingSnapshotService(mockAnalytics, cfg);
    const validator = new BriefingAccuracyValidator();
    const period = resolveBriefingPeriodWindow({
      briefingType: 'DAILY',
      timezone: 'Asia/Kolkata',
      timezoneScope: 'ORGANIZATION',
      now: new Date('2026-12-18T08:00:00Z'),
    });

    const snapshot = await snapshotSvc.buildSnapshot({
      actor: makeActor(),
      briefingType: 'DAILY',
      scopeType: 'ORGANIZATION',
      organizationId: 'org-1',
      teamId: null,
      scopeLabel: 'Org One',
      period,
    });

    const validResult = validator.validateAndBind(snapshot, {
      executiveSummary:
        'Org One recorded an 80% attendance rate with 4 completed visits, 75% verification, and 1 overdue assignment.',
      positiveObservations: ['Attendance rate improved by 5 percentage points compared to 75% prior.'],
      attentionRequired: ['1 assignment is currently overdue.'],
      suggestedFollowUps: ['Review the pending visit verification.'],
    });
    expect(validResult.valid).toBe(true);
    expect(validResult.content.keyMetrics).toEqual(snapshot.keyMetrics);

    const hallucinated = validator.validateAndBind(snapshot, {
      executiveSummary: 'Org One completed 999 visits with 99.4% verification rate yesterday.',
      positiveObservations: [],
      attentionRequired: [],
      suggestedFollowUps: [],
    });
    expect(hallucinated.valid).toBe(false);
    expect(
      hallucinated.reasons.some(
        (r) => r.includes('incompatible') || r.includes('Unsupported numeric value'),
      ),
    ).toBe(true);

    const zeroBaselineClaim = validator.validateAndBind(snapshot, {
      executiveSummary: 'Completed visits increased by 400% from 0 prior visits.',
      positiveObservations: [],
      attentionRequired: [],
      suggestedFollowUps: [],
    });
    expect(zeroBaselineClaim.valid).toBe(false);

    // Cross-metric swapping (claiming attendanceRate = 50% from assignmentCompletionRate, even though 50 exists elsewhere)
    const crossMetricSwap = validator.validateAndBind(snapshot, {
      executiveSummary: 'Attendance rate was 50% during the selected reporting window.',
      positiveObservations: [],
      attentionRequired: [],
      suggestedFollowUps: [],
    });
    expect(crossMetricSwap.valid).toBe(false);

    // Comparison direction contradiction (attendanceRate direction is 'up', prose claims decline)
    const wrongDirection = validator.validateAndBind(snapshot, {
      executiveSummary: 'Attendance rate stood at 80% with 4 completed visits.',
      positiveObservations: [],
      attentionRequired: [],
      suggestedFollowUps: [],
      periodComparisonNotes: [
        {
          metricKey: 'attendanceRate',
          label: 'Attendance Rate',
          summary: 'Attendance rate declined from 75% to 80%.',
        },
      ],
    });
    expect(wrongDirection.valid).toBe(false);

    // Out-of-period reporting date rejected
    const wrongPeriod = validator.validateAndBind(snapshot, {
      executiveSummary: 'Operational summary for 2025-01-01 shows 80% attendance rate.',
      positiveObservations: [],
      attentionRequired: [],
      suggestedFollowUps: [],
    });
    expect(wrongPeriod.valid).toBe(false);
  });

  it('formats zero-denominator rates and missing geofence evaluations without fake 0% values', async () => {
    const zeroOpsAnalytics = {
      ...mockAnalytics,
      getExecutiveOverview: jest.fn().mockResolvedValue({
        period: {
          preset: 'custom',
          startDate: '2026-02-29',
          endDate: '2026-02-29',
          prevStartDate: '2026-02-28',
          prevEndDate: '2026-02-28',
          timezone: 'America/New_York',
          timezoneScope: 'ORGANIZATION',
          dayCount: 1,
        },
        denominators: {
          attendanceRecorded: 0,
          visitTotal: 0,
          visitEligibleForVerification: 0,
          assignmentTotal: 0,
          assignmentEligible: 0,
        },
        kpis: {
          totalEmployees: { current: 3, previous: null, delta: null, deltaPercent: null, direction: 'na' },
          activeEmployees: { current: 3, previous: null, delta: null, deltaPercent: null, direction: 'na' },
          attendanceRate: { current: 0, previous: null, delta: null, deltaPercent: null, direction: 'na' },
          completedVisits: { current: 0, previous: null, delta: null, deltaPercent: null, direction: 'na' },
          visitVerificationRate: { current: 0, previous: null, delta: null, deltaPercent: null, direction: 'na' },
          assignmentCompletionRate: { current: 0, previous: null, delta: null, deltaPercent: null, direction: 'na' },
          pendingAssignments: { current: 0, previous: null, delta: null, deltaPercent: null, direction: 'na' },
          overdueAssignments: { current: 0, previous: null, delta: null, deltaPercent: null, direction: 'na' },
        },
        trends: [],
        verificationDistribution: [],
        comparisons: [],
      }),
      getAttendanceAnalytics: jest.fn().mockResolvedValue({
        metrics: {
          totalRecorded: 0,
          presentRecords: 0,
          absentRecords: 0,
          lateRecords: 0,
          halfDayRecords: 0,
          incompleteRecords: 0,
          attendanceRate: 0,
          punctualityRate: 0,
          avgWorkingMinutes: 0,
        },
        statusDistribution: [],
      }),
      getVisitAnalytics: jest.fn().mockResolvedValue({
        metrics: {
          totalVisits: 0,
          completedVisits: 0,
          visitVerificationRate: 0,
          pendingVerification: 0,
          verificationEligibleDenominator: 0,
          geofenceEvaluatedCount: 0,
          withinGeofenceCount: 0,
          geofenceComplianceRate: 0,
        },
        verificationDistribution: [],
      }),
      getAssignmentAnalytics: jest.fn().mockResolvedValue({
        metrics: {
          totalAssignments: 0,
          completedCount: 0,
          overdueCount: 0,
          completionRate: 0,
        },
        priorityDistribution: [],
      }),
    } as unknown as AnalyticsService;

    const snapshotSvc = new BriefingSnapshotService(zeroOpsAnalytics, cfg);
    const period = resolveBriefingPeriodWindow({
      briefingType: 'DAILY',
      timezone: 'America/New_York',
      timezoneScope: 'ORGANIZATION',
      now: new Date('2024-03-01T10:00:00Z'), // leap-day previous completed day 2024-02-29
    });
    expect(period.startDateKey).toBe('2024-02-29');
    expect(period.endDateKey).toBe('2024-02-29');

    const snapshot = await snapshotSvc.buildSnapshot({
      actor: makeActor(),
      briefingType: 'DAILY',
      scopeType: 'ORGANIZATION',
      organizationId: 'org-1',
      teamId: null,
      scopeLabel: 'Org One',
      period,
    });

    const attRate = snapshot.keyMetrics.find((m) => m.key === 'attendanceRate');
    const verRate = snapshot.keyMetrics.find((m) => m.key === 'visitVerificationRate');
    const asnRate = snapshot.keyMetrics.find((m) => m.key === 'assignmentCompletionRate');
    const geoRate = snapshot.keyMetrics.find((m) => m.key === 'geofenceCompliance');

    expect(attRate?.formattedValue).toBe('—');
    expect(verRate?.formattedValue).toBe('—');
    expect(asnRate?.formattedValue).toBe('—');
    expect(geoRate?.formattedValue).toBe('—');
    expect(geoRate?.scopeNote).toContain('Not evaluated');
  });
});
