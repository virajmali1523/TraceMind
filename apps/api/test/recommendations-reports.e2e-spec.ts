import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AIBriefingGenerationMode,
  AIBriefingScopeType,
  AIBriefingType,
  AnomalySeverity,
  AnomalyStatus,
  AttendanceStatus,
  IntelligenceReportFormat,
  IntelligenceReportStatus,
  IntelligenceReportType,
  Prisma,
  RecommendationCategory,
  RecommendationExplanationStatus,
  RecommendationPriority,
  RecommendationRunStatus,
  RecommendationRunTriggerType,
  RecommendationStatus,
} from '@prisma/client';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { StorageService } from '@/common/storage/storage.service';
import { PrismaService } from '@/database/prisma.service';
import { SYSTEM_ROLE_PERMISSIONS } from '@/modules/auth/role-defaults';
import { AIRecommendationService } from '@/modules/intelligence/ai-recommendation.service';
import { AIReportService } from '@/modules/intelligence/ai-report.service';
import { AIToolRegistryService } from '@/modules/intelligence/ai-tool-registry.service';
import { SystemRole } from '@tracemind/shared-types';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const TEAM_1_ID = '33333333-3333-4333-8333-333333333331';
const TEAM_2_ID = '33333333-3333-4333-8333-333333333332';

const IDS = {
  superAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  orgAdmin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  teamLeader: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  fieldAgent: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  emp1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  recTeam1Id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  recTeam2Id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
  recOrgBId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
  repTeam1Id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  repOrgWideId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
  repOrgBId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
  repFile1Id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  repFileTraversalId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
};

describe('Smart Recommendations & AI Reports (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let recService: AIRecommendationService;
  let reportService: AIReportService;
  let toolRegistry: AIToolRegistryService;
  let configService: ConfigService;
  const originalFetch = global.fetch;

  const buildRole = (systemRole: SystemRole) => ({
    id: `role-${systemRole}`,
    name: systemRole,
    systemRole,
    permissions: SYSTEM_ROLE_PERMISSIONS[systemRole].map((code) => ({
      permission: { code },
    })),
  });

  const orgA = {
    id: ORG_A_ID,
    name: 'Org A Realty',
    slug: 'org-a',
    industry: 'Real Estate',
    timezone: 'Asia/Kolkata',
    workdayStartHour: 9,
    workdayEndHour: 18,
    subscriptionTier: 'TRIAL',
    isActive: true,
    deletedAt: null,
  };

  let tlAssignedTeams = [TEAM_1_ID];
  const users = [
    {
      id: IDS.superAdmin,
      organizationId: null,
      email: 'viraj@gmail.com',
      firstName: 'Viraj',
      lastName: 'Mali',
      employeeCode: 'SA-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.SUPER_ADMIN),
      organization: null,
      teamMemberships: [],
    },
    {
      id: IDS.orgAdmin,
      organizationId: ORG_A_ID,
      email: 'demo.org@gmail.com',
      firstName: 'Org',
      lastName: 'Admin',
      employeeCode: 'ORG-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.ORGANIZATION_ADMIN),
      organization: orgA,
      teamMemberships: [],
    },
    {
      id: IDS.teamLeader,
      organizationId: ORG_A_ID,
      email: 'demo.tl1@gmail.com',
      firstName: 'Team',
      lastName: 'Leader',
      employeeCode: 'TL-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.TEAM_LEADER),
      organization: orgA,
      teamMemberships: [],
    },
    {
      id: IDS.fieldAgent,
      organizationId: ORG_A_ID,
      email: 'demo.emp1@gmail.com',
      firstName: 'Field',
      lastName: 'Agent',
      employeeCode: 'EMP-0',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgA,
      teamMemberships: [],
    },
    {
      id: IDS.emp1,
      organizationId: ORG_A_ID,
      email: 'emp1@demo.org',
      firstName: 'Emp',
      lastName: 'One',
      employeeCode: 'EMP-1',
      status: 'ACTIVE',
      deletedAt: null,
      role: buildRole(SystemRole.FIELD_AGENT),
      organization: orgA,
      teamMemberships: [{ teamId: TEAM_1_ID }],
    },
  ];

  const recStore: Array<Record<string, unknown>> = [
    {
      id: IDS.recTeam1Id,
      organizationId: ORG_A_ID,
      teamId: TEAM_1_ID,
      employeeId: IDS.emp1,
      customerId: null,
      sourceAnomalyId: null,
      ruleCode: 'REVIEW_REPEATED_LATE_ATTENDANCE',
      ruleVersion: 1,
      category: RecommendationCategory.ATTENDANCE,
      priority: RecommendationPriority.HIGH,
      status: RecommendationStatus.OPEN,
      title: 'Review repeated late check-ins for Emp One',
      summary: '5 late attendance records occurred over 14 days (threshold: 3).',
      suggestedActions: ['Review territory distance vs start time.'],
      evidence: {
        metricReferences: [
          {
            metricKey: 'lateCount',
            label: 'Late Count',
            observedValue: 5,
            baselineOrThreshold: 3,
            unit: 'count',
            scopeLabel: 'Emp One',
            periodStart: '2026-12-04',
            periodEnd: '2026-12-18',
          },
        ],
      },
      evidenceVersion: 1,
      evidenceHash: 'hash-rec-1',
      limitations: ['Leave calendars unavailable.'],
      reportingPeriodStart: new Date('2026-12-04T00:00:00Z'),
      reportingPeriodEnd: new Date('2026-12-18T10:00:00Z'),
      fingerprint: `${ORG_A_ID}:REVIEW_REPEATED_LATE_ATTENDANCE:employee:${IDS.emp1}`,
      occurrenceCount: 1,
      firstGeneratedAt: new Date('2026-12-18T08:00:00Z'),
      lastEvaluatedAt: new Date('2026-12-18T08:00:00Z'),
      expiresAt: new Date('2027-01-01T00:00:00Z'),
      reviewedByUserId: null,
      reviewedAt: null,
      implementedAt: null,
      dismissedAt: null,
      aiExplanation: null,
      explanationStatus: RecommendationExplanationStatus.NOT_REQUESTED,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
    {
      id: IDS.recTeam2Id,
      organizationId: ORG_A_ID,
      teamId: TEAM_2_ID,
      employeeId: null,
      customerId: null,
      sourceAnomalyId: null,
      ruleCode: 'REVIEW_MISSED_VISITS',
      ruleVersion: 1,
      category: RecommendationCategory.VISITS,
      priority: RecommendationPriority.MEDIUM,
      status: RecommendationStatus.OPEN,
      title: 'Review missed visits in Beta Team',
      summary: 'Beta Team missed 35% of scheduled visits.',
      suggestedActions: ['Review scheduling coverage.'],
      evidence: {
        metricReferences: [
          {
            metricKey: 'missedRatePercent',
            label: 'Missed Rate',
            observedValue: 35,
            baselineOrThreshold: 20,
            unit: 'percent',
            scopeLabel: 'Beta Team',
            periodStart: '2026-12-04',
            periodEnd: '2026-12-18',
          },
        ],
      },
      evidenceVersion: 1,
      evidenceHash: 'hash-rec-2',
      limitations: [],
      reportingPeriodStart: new Date('2026-12-04T00:00:00Z'),
      reportingPeriodEnd: new Date('2026-12-18T10:00:00Z'),
      fingerprint: `${ORG_A_ID}:REVIEW_MISSED_VISITS:team:${TEAM_2_ID}`,
      occurrenceCount: 1,
      firstGeneratedAt: new Date('2026-12-18T08:00:00Z'),
      lastEvaluatedAt: new Date('2026-12-18T08:00:00Z'),
      expiresAt: new Date('2027-01-01T00:00:00Z'),
      reviewedByUserId: null,
      reviewedAt: null,
      implementedAt: null,
      dismissedAt: null,
      aiExplanation: null,
      explanationStatus: RecommendationExplanationStatus.NOT_REQUESTED,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
    {
      id: IDS.recOrgBId,
      organizationId: ORG_B_ID,
      teamId: null,
      employeeId: null,
      customerId: null,
      sourceAnomalyId: null,
      ruleCode: 'REVIEW_OVERDUE_ASSIGNMENTS',
      ruleVersion: 1,
      category: RecommendationCategory.ASSIGNMENTS,
      priority: RecommendationPriority.HIGH,
      status: RecommendationStatus.OPEN,
      title: 'Org B Overdue Assignments',
      summary: 'Org B overdue rate exceeded 40%.',
      suggestedActions: ['Review backlog.'],
      evidence: { metricReferences: [] },
      evidenceVersion: 1,
      evidenceHash: 'hash-rec-orgb',
      limitations: [],
      reportingPeriodStart: new Date('2026-12-04T00:00:00Z'),
      reportingPeriodEnd: new Date('2026-12-18T10:00:00Z'),
      fingerprint: `${ORG_B_ID}:REVIEW_OVERDUE_ASSIGNMENTS:org:${ORG_B_ID}`,
      occurrenceCount: 1,
      firstGeneratedAt: new Date('2026-12-18T08:00:00Z'),
      lastEvaluatedAt: new Date('2026-12-18T08:00:00Z'),
      expiresAt: new Date('2027-01-01T00:00:00Z'),
      reviewedByUserId: null,
      reviewedAt: null,
      implementedAt: null,
      dismissedAt: null,
      aiExplanation: null,
      explanationStatus: RecommendationExplanationStatus.NOT_REQUESTED,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
  ];

  const reportFileStore: Array<Record<string, unknown>> = [
    {
      id: IDS.repFile1Id,
      reportId: IDS.repTeam1Id,
      format: IntelligenceReportFormat.CSV,
      fileName: 'team1-report.csv',
      mimeType: 'text/csv',
      storageKey: `reports/${ORG_A_ID}/team1-report.csv`,
      checksum: 'abc',
      fileSizeBytes: 120,
      generationStatus: IntelligenceReportStatus.COMPLETED,
      expiresAt: new Date('2027-02-01T00:00:00Z'),
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
    {
      id: IDS.repFileTraversalId,
      reportId: IDS.repTeam1Id,
      format: IntelligenceReportFormat.PDF,
      fileName: 'bad.pdf',
      mimeType: 'application/pdf',
      storageKey: `../../etc/passwd`,
      checksum: 'bad',
      fileSizeBytes: 50,
      generationStatus: IntelligenceReportStatus.COMPLETED,
      expiresAt: new Date('2027-02-01T00:00:00Z'),
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
  ];

  const reportStore: Array<Record<string, unknown>> = [
    {
      id: IDS.repTeam1Id,
      reportType: IntelligenceReportType.ATTENDANCE,
      generationMode: AIBriefingGenerationMode.ON_DEMAND,
      scopeType: AIBriefingScopeType.TEAM,
      cadence: AIBriefingType.WEEKLY,
      organizationId: ORG_A_ID,
      teamId: TEAM_1_ID,
      requestedByUserId: IDS.teamLeader,
      scheduleId: null,
      title: 'Team 1 Attendance Report (2026-12-10 to 2026-12-17)',
      periodStart: new Date('2026-12-10T00:00:00Z'),
      periodEnd: new Date('2026-12-17T23:59:59Z'),
      periodStartKey: '2026-12-10',
      periodEndKey: '2026-12-17',
      isPartialPeriod: false,
      timezone: 'Asia/Kolkata',
      filters: {},
      cacheKey: 'cache-rep-team1-fixed',
      snapshotVersion: '1.0',
      reportSnapshot: {
        kpis: {
          totalEmployees: { current: 5, previous: 5, delta: 0, deltaPercent: 0, direction: 'flat' },
          attendanceRate: { current: 88.0, previous: 85.0, delta: 3.0, deltaPercent: 3.5, direction: 'up' },
        },
        metricDefinitions: [
          { key: 'attendanceRate', label: 'Attendance Rate', formula: 'present+late / recorded' },
        ],
        attendance: {
          metrics: { attendanceRate: 88.0, punctualityRate: 80.0 },
          employeeBreakdown: [
            {
              employeeCode: 'EMP-1',
              name: '=CMD_TEST',
              teamName: 'Alpha Team',
              recordedDays: 5,
              presentDays: 4,
              lateDays: 1,
              halfDays: 0,
              absentDays: 0,
              avgWorkingMinutes: 480,
              attendanceRate: 88.0,
            },
          ],
        },
      },
      narrativeContent: {
        executiveSummary: 'Team 1 attendance averaged 88.0% over the 7-day window.',
        keyFindings: ['Attendance rate stood at 88.0%.'],
        periodComparisonSummary: 'Baseline attendance was 85.0%.',
        positiveObservations: ['Zero incomplete punch-out records.'],
        attentionRequired: ['One repeated late check-in warning remains open.'],
        recommendationHighlights: ['Review territory travel times for Emp One.'],
        dataLimitations: ['Leave calendars unavailable.'],
        managementReviewSuggestions: ['Confirm morning routing schedules.'],
      },
      dataSources: [{ key: 'attendance', label: 'Attendance Logs', recordCount: 5 }],
      limitations: ['Leave calendars unavailable.'],
      generationStatus: IntelligenceReportStatus.COMPLETED,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      promptTokens: 300,
      completionTokens: 120,
      totalTokens: 420,
      latencyMs: 520,
      isSystemFallback: false,
      jobId: 'report-1',
      failureMetadata: null,
      generatedAt: new Date('2026-12-18T08:00:00Z'),
      expiresAt: new Date('2027-02-01T00:00:00Z'),
      deletedAt: null,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
    {
      id: IDS.repOrgWideId,
      reportType: IntelligenceReportType.EXECUTIVE_PERFORMANCE,
      generationMode: AIBriefingGenerationMode.ON_DEMAND,
      scopeType: AIBriefingScopeType.ORGANIZATION,
      cadence: AIBriefingType.WEEKLY,
      organizationId: ORG_A_ID,
      teamId: null,
      requestedByUserId: IDS.orgAdmin,
      scheduleId: null,
      title: 'Org A Executive Report',
      periodStart: new Date('2026-12-10T00:00:00Z'),
      periodEnd: new Date('2026-12-17T23:59:59Z'),
      periodStartKey: '2026-12-10',
      periodEndKey: '2026-12-17',
      isPartialPeriod: false,
      timezone: 'Asia/Kolkata',
      filters: {},
      cacheKey: 'cache-rep-orgwide',
      snapshotVersion: '1.0',
      reportSnapshot: { kpis: { attendanceRate: { current: 86 } } },
      narrativeContent: {
        executiveSummary: 'Org A report summary.',
        keyFindings: [],
        periodComparisonSummary: '',
        positiveObservations: [],
        attentionRequired: [],
        recommendationHighlights: [],
        dataLimitations: [],
        managementReviewSuggestions: [],
      },
      dataSources: [],
      limitations: [],
      generationStatus: IntelligenceReportStatus.COMPLETED,
      provider: null,
      model: null,
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      latencyMs: null,
      isSystemFallback: true,
      jobId: null,
      failureMetadata: null,
      generatedAt: new Date('2026-12-18T08:00:00Z'),
      expiresAt: new Date('2027-02-01T00:00:00Z'),
      deletedAt: null,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
    {
      id: IDS.repOrgBId,
      reportType: IntelligenceReportType.EXECUTIVE_PERFORMANCE,
      generationMode: AIBriefingGenerationMode.ON_DEMAND,
      scopeType: AIBriefingScopeType.ORGANIZATION,
      cadence: AIBriefingType.WEEKLY,
      organizationId: ORG_B_ID,
      teamId: null,
      requestedByUserId: IDS.superAdmin,
      scheduleId: null,
      title: 'Org B Report',
      periodStart: new Date('2026-12-10T00:00:00Z'),
      periodEnd: new Date('2026-12-17T23:59:59Z'),
      periodStartKey: '2026-12-10',
      periodEndKey: '2026-12-17',
      isPartialPeriod: false,
      timezone: 'Asia/Kolkata',
      filters: {},
      cacheKey: 'cache-rep-orgb',
      snapshotVersion: '1.0',
      reportSnapshot: { kpis: {} },
      narrativeContent: null,
      dataSources: [],
      limitations: [],
      generationStatus: IntelligenceReportStatus.COMPLETED,
      provider: null,
      model: null,
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      latencyMs: null,
      isSystemFallback: true,
      jobId: null,
      failureMetadata: null,
      generatedAt: new Date('2026-12-18T08:00:00Z'),
      expiresAt: new Date('2027-02-01T00:00:00Z'),
      deletedAt: null,
      createdAt: new Date('2026-12-18T08:00:00Z'),
      updatedAt: new Date('2026-12-18T08:00:00Z'),
    },
  ];

  const reviewEventStore: Array<Record<string, unknown>> = [];
  const runStore: Array<Record<string, unknown>> = [];
  const scheduleStore: Array<Record<string, unknown>> = [];
  const convStore: Array<Record<string, unknown>> = [];
  const notificationStore: Array<Record<string, unknown>> = [];
  const storedObjects = new Map<string, Buffer>();
  storedObjects.set(`reports/${ORG_A_ID}/team1-report.csv`, Buffer.from('"Metric","Value"\n"Attendance","88.0"\n'));

  const hydrateRec = (row: Record<string, unknown>) => ({
    ...row,
    organization: row.organizationId === ORG_A_ID ? { name: 'Org A Realty' } : { name: 'Org B Realty' },
    team:
      row.teamId === TEAM_1_ID
        ? { name: 'Alpha Team' }
        : row.teamId === TEAM_2_ID
          ? { name: 'Beta Team' }
          : null,
    employee: row.employeeId === IDS.emp1 ? { firstName: 'Emp', lastName: 'One' } : null,
    customer: null,
    sourceAnomaly: null,
    reviewedByUser: row.reviewedByUserId ? { firstName: 'Org', lastName: 'Admin' } : null,
  });

  const hydrateReport = (row: Record<string, unknown>) => ({
    ...row,
    organization:
      row.organizationId === ORG_A_ID
        ? { name: 'Org A Realty' }
        : row.organizationId === ORG_B_ID
          ? { name: 'Org B Realty' }
          : null,
    team: row.teamId === TEAM_1_ID ? { name: 'Alpha Team' } : null,
    files: reportFileStore.filter((f) => f.reportId === row.id),
  });

  const filterRecs = (where: Record<string, unknown> | undefined) => {
    const matchClause = (row: Record<string, unknown>, clause: Record<string, unknown>): boolean => {
      if (clause.id && row.id !== clause.id) return false;
      if (clause.organizationId && row.organizationId !== clause.organizationId) return false;
      if (clause.teamId && typeof clause.teamId === 'string' && row.teamId !== clause.teamId) return false;
      if (
        clause.teamId &&
        typeof clause.teamId === 'object' &&
        Array.isArray((clause.teamId as { in?: string[] }).in) &&
        !(clause.teamId as { in: string[] }).in.includes(String(row.teamId ?? ''))
      ) {
        return false;
      }
      if (clause.employeeId && typeof clause.employeeId === 'string' && row.employeeId !== clause.employeeId) {
        return false;
      }
      if (
        clause.employeeId &&
        typeof clause.employeeId === 'object' &&
        Array.isArray((clause.employeeId as { in?: string[] }).in) &&
        !(clause.employeeId as { in: string[] }).in.includes(String(row.employeeId ?? ''))
      ) {
        return false;
      }
      if (clause.ruleCode && row.ruleCode !== clause.ruleCode) return false;
      if (clause.category && row.category !== clause.category) return false;
      if (clause.priority && row.priority !== clause.priority) return false;
      if (clause.status && typeof clause.status === 'string' && row.status !== clause.status) return false;
      if (clause.sourceAnomalyId !== undefined) {
        if (clause.sourceAnomalyId === null && row.sourceAnomalyId !== null) return false;
        if (
          typeof clause.sourceAnomalyId === 'object' &&
          clause.sourceAnomalyId !== null &&
          (clause.sourceAnomalyId as { not?: null }).not === null &&
          row.sourceAnomalyId === null
        ) {
          return false;
        }
      }
      if (clause.lastEvaluatedAt && typeof clause.lastEvaluatedAt === 'object') {
        const range = clause.lastEvaluatedAt as { gte?: Date; lte?: Date };
        const t = new Date(row.lastEvaluatedAt as Date).getTime();
        if (range.gte && t < range.gte.getTime()) return false;
        if (range.lte && t > range.lte.getTime()) return false;
      }
      if (Array.isArray(clause.OR)) {
        const matched = clause.OR.some((sub: Record<string, unknown>) => {
          if (sub.teamId || sub.employeeId) return matchClause(row, sub);
          if (sub.title && typeof sub.title === 'object') {
            const needle = String((sub.title as { contains?: string }).contains ?? '').toLowerCase();
            return (
              String(row.title ?? '').toLowerCase().includes(needle) ||
              String(row.summary ?? '').toLowerCase().includes(needle) ||
              String(row.ruleCode ?? '').toLowerCase().includes(needle)
            );
          }
          return false;
        });
        if (!matched) return false;
      }
      if (Array.isArray(clause.AND)) {
        return clause.AND.every((sub: Record<string, unknown>) => matchClause(row, sub));
      }
      return true;
    };
    return recStore.filter((row) => (!where ? true : matchClause(row, where)));
  };

  const signToken = (user: (typeof users)[number]) =>
    jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role.systemRole,
      organizationId: user.organizationId,
      platform: 'web',
    });

  beforeAll(async () => {
    const mockPrisma: Record<string, unknown> = {
      organization: {
        findFirst: jest.fn(async ({ where }: { where?: { id?: string } }) =>
          where?.id === ORG_A_ID ? orgA : null,
        ),
        findMany: jest.fn(async () => [orgA]),
      },
      team: {
        findMany: jest.fn(async ({ where }: { where?: { leaderId?: string } }) => {
          if (where?.leaderId) {
            return tlAssignedTeams.includes(TEAM_1_ID)
              ? [
                  {
                    id: TEAM_1_ID,
                    organizationId: ORG_A_ID,
                    name: 'Alpha Team',
                    leaderId: IDS.teamLeader,
                    members: [{ userId: IDS.emp1 }],
                    leader: null,
                  },
                ]
              : [];
          }
          return [
            {
              id: TEAM_1_ID,
              organizationId: ORG_A_ID,
              name: 'Alpha Team',
              leaderId: IDS.teamLeader,
              members: [{ userId: IDS.emp1 }],
              leader: null,
            },
          ];
        }),
        findFirst: jest.fn(async ({ where }: { where?: { id?: string; leaderId?: string } }) => {
          if (where?.leaderId && !tlAssignedTeams.includes(where.id ?? '')) return null;
          if (where?.id === TEAM_1_ID) {
            return { id: TEAM_1_ID, name: 'Alpha Team', leaderId: IDS.teamLeader };
          }
          return null;
        }),
      },
      teamMember: {
        findMany: jest.fn(async ({ where }: { where?: { teamId?: { in?: string[] }; userId?: string } }) => {
          if (where?.userId) {
            return where.userId === IDS.emp1 ? [{ teamId: TEAM_1_ID, userId: IDS.emp1 }] : [];
          }
          return (where?.teamId?.in ?? []).includes(TEAM_1_ID) ? [{ userId: IDS.emp1 }] : [];
        }),
      },
      user: {
        findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId?: string } }) => {
          const found = users.find((u) => u.id === where.id) ?? null;
          if (!found) return null;
          if (where.organizationId && found.organizationId !== where.organizationId) return null;
          return found;
        }),
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
          users.find((u) => u.id === where.id) ?? null,
        ),
        findMany: jest.fn(async ({ where }: { where?: { role?: { systemRole?: string } } }) =>
          where?.role?.systemRole === SystemRole.ORGANIZATION_ADMIN
            ? [{ id: IDS.orgAdmin }]
            : [users[4]],
        ),
      },
      attendance: {
        findMany: jest.fn(async () => [
          {
            id: 'att-1',
            organizationId: ORG_A_ID,
            userId: IDS.emp1,
            attendanceDate: new Date('2026-12-17T00:00:00Z'),
            status: AttendanceStatus.LATE,
            punchInAt: new Date('2026-12-17T04:00:00Z'),
            punchOutAt: new Date('2026-12-17T12:00:00Z'),
            totalMinutes: 480,
          },
        ]),
      },
      visit: { findMany: jest.fn(async () => []) },
      assignment: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      customer: { findMany: jest.fn(async () => []) },
      activityEvent: { findMany: jest.fn(async () => []) },
      auditLog: { create: jest.fn(async () => ({ id: randomUUID() })) },
      notification: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (data.dedupeKey && notificationStore.some((n) => n.dedupeKey === data.dedupeKey)) {
            throw new Prisma.PrismaClientKnownRequestError('Duplicate dedupeKey', {
              code: 'P2002',
              clientVersion: '6.19.3',
            });
          }
          const row = { id: randomUUID(), ...data, isRead: false, createdAt: new Date() };
          notificationStore.push(row);
          return row;
        }),
      },
      aIConversation: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: randomUUID(),
            ...data,
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          convStore.push(row);
          return row;
        }),
        findFirst: jest.fn(async ({ where }: { where: { title?: string; ownerUserId?: string } }) =>
          convStore.find((c) => c.ownerUserId === where.ownerUserId && c.title === where.title) ?? null,
        ),
      },
      operationalAnomaly: {
        findMany: jest.fn(async () => [
          {
            id: 'anom-1',
            organizationId: ORG_A_ID,
            teamId: TEAM_1_ID,
            employeeId: IDS.emp1,
            customerId: null,
            ruleCode: 'REPEATED_LATE_ATTENDANCE',
            category: 'ATTENDANCE',
            severity: AnomalySeverity.HIGH,
            status: AnomalyStatus.OPEN,
            title: 'Repeated late attendance',
            summary: '5 late entries detected.',
            observationStart: new Date('2026-12-04T00:00:00Z'),
            observationEnd: new Date('2026-12-18T10:00:00Z'),
            observedMetric: { lateCount: 5, unit: 'count' },
            baselineMetric: { threshold: 3, unit: 'count' },
            evidence: { sampleSize: 5 },
            limitations: [],
            occurrenceCount: 1,
            team: { name: 'Alpha Team' },
            employee: { firstName: 'Emp', lastName: 'One' },
            customer: null,
          },
        ]),
        count: jest.fn(async () => 1),
      },
      operationalRecommendation: {
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          const row = recStore.find((r) => {
            if (where.id && r.id !== where.id) return false;
            if (where.fingerprint && r.fingerprint !== where.fingerprint) return false;
            return true;
          });
          return row ? hydrateRec(row) : null;
        }),
        findFirstOrThrow: jest.fn(async ({ where }: { where: { id: string } }) => {
          const row = recStore.find((r) => r.id === where.id);
          if (!row) throw new Error('NotFound');
          return hydrateRec(row);
        }),
        findMany: jest.fn(async ({ where }: { where?: Record<string, unknown> }) =>
          filterRecs(where).map(hydrateRec),
        ),
        count: jest.fn(async ({ where }: { where?: Record<string, unknown> }) => filterRecs(where).length),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: randomUUID(),
            ...data,
            aiExplanation: null,
            explanationStatus: RecommendationExplanationStatus.NOT_REQUESTED,
            reviewedByUserId: null,
            reviewedAt: null,
            implementedAt: null,
            dismissedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          recStore.push(row);
          return hydrateRec(row);
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = recStore.findIndex((r) => r.id === where.id);
          recStore[idx] = { ...recStore[idx], ...data, updatedAt: new Date() };
          return hydrateRec(recStore[idx]);
        }),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string; status?: RecommendationStatus };
            data: Record<string, unknown>;
          }) => {
            const idx = recStore.findIndex(
              (r) => r.id === where.id && (!where.status || r.status === where.status),
            );
            if (idx < 0) return { count: 0 };
            recStore[idx] = { ...recStore[idx], ...data, updatedAt: new Date() };
            return { count: 1 };
          },
        ),
      },
      recommendationReviewEvent: {
        findMany: jest.fn(async ({ where }: { where: { recommendationId: string } }) =>
          reviewEventStore
            .filter((e) => e.recommendationId === where.recommendationId)
            .map((e) => ({ ...e, actorUser: { firstName: 'Org', lastName: 'Admin' } })),
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, createdAt: new Date() };
          reviewEventStore.push(row);
          return row;
        }),
      },
      recommendationGenerationRun: {
        findMany: jest.fn(async () =>
          runStore.map((r) => ({ ...r, organization: { name: 'Org A Realty' } })),
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, createdAt: new Date() };
          runStore.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = runStore.findIndex((r) => r.id === where.id);
          runStore[idx] = { ...runStore[idx], ...data };
          return { ...runStore[idx], organization: { name: 'Org A Realty' } };
        }),
      },
      intelligenceReport: {
        findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          const row = reportStore.find((r) => {
            if (where.id && r.id !== where.id) return false;
            if (where.cacheKey && r.cacheKey !== where.cacheKey) return false;
            if (where.deletedAt === null && r.deletedAt !== null) return false;
            return true;
          });
          return row ? hydrateReport(row) : null;
        }),
        findMany: jest.fn(async ({ where }: { where?: Record<string, unknown> }) =>
          reportStore
            .filter((r) => {
              if (r.deletedAt !== null) return false;
              if (where?.organizationId && r.organizationId !== where.organizationId) return false;
              if (where?.scopeType) {
                if (typeof where.scopeType === 'string' && r.scopeType !== where.scopeType) return false;
                if (
                  typeof where.scopeType === 'object' &&
                  Array.isArray((where.scopeType as { in?: string[] }).in) &&
                  !(where.scopeType as { in: string[] }).in.includes(String(r.scopeType ?? ''))
                ) {
                  return false;
                }
              }
              if (where?.teamId && typeof where.teamId === 'string' && r.teamId !== where.teamId) {
                return false;
              }
              if (Array.isArray(where?.OR)) {
                const ok = where.OR.some((clause: Record<string, unknown>) => {
                  if (clause.teamId && typeof clause.teamId === 'object') {
                    return ((clause.teamId as { in?: string[] }).in ?? []).includes(String(r.teamId ?? ''));
                  }
                  if (Array.isArray(clause.AND)) {
                    return r.teamId === null && r.requestedByUserId === IDS.teamLeader;
                  }
                  return false;
                });
                if (!ok) return false;
              }
              return true;
            })
            .map(hydrateReport),
        ),
        count: jest.fn(async () => reportStore.filter((r) => r.deletedAt === null).length),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: randomUUID(),
            ...data,
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          reportStore.push(row);
          return hydrateReport(row);
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = reportStore.findIndex((r) => r.id === where.id);
          reportStore[idx] = { ...reportStore[idx], ...data, updatedAt: new Date() };
          return hydrateReport(reportStore[idx]);
        }),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id?: string; generationStatus?: { in?: string[] }; deletedAt?: null };
            data: Record<string, unknown>;
          }) => {
            let count = 0;
            reportStore.forEach((r, idx) => {
              if (where.id && r.id !== where.id) return;
              if (where.deletedAt === null && r.deletedAt !== null) return;
              if (
                where.generationStatus?.in &&
                !where.generationStatus.in.includes(String(r.generationStatus))
              ) {
                return;
              }
              reportStore[idx] = { ...r, ...data, updatedAt: new Date() };
              count += 1;
            });
            return { count };
          },
        ),
      },
      intelligenceReportFile: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
          reportFileStore.push(row);
          return row;
        }),
        upsert: jest.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { reportId_format: { reportId: string; format: string } };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            const idx = reportFileStore.findIndex(
              (f) =>
                f.reportId === where.reportId_format.reportId &&
                f.format === where.reportId_format.format,
            );
            if (idx >= 0) {
              reportFileStore[idx] = { ...reportFileStore[idx], ...update, updatedAt: new Date() };
              return reportFileStore[idx];
            }
            const row = { id: randomUUID(), ...create, createdAt: new Date(), updatedAt: new Date() };
            reportFileStore.push(row);
            return row;
          },
        ),
        findMany: jest.fn(async () => []),
        deleteMany: jest.fn(async () => ({ count: 0 })),
      },
      intelligenceReportSchedule: {
        findMany: jest.fn(async ({ where }: { where?: { ownerUserId?: string } }) =>
          scheduleStore
            .filter((s) => !s.deletedAt && (!where?.ownerUserId || s.ownerUserId === where.ownerUserId))
            .map((s) => ({ ...s, organization: { name: 'Org A Realty' }, team: null })),
        ),
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
          scheduleStore.find((s) => s.id === where.id && !s.deletedAt) ?? null,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: randomUUID(), ...data, deletedAt: null, createdAt: new Date(), updatedAt: new Date() };
          scheduleStore.push(row);
          return { ...row, organization: { name: 'Org A Realty' }, team: null };
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const idx = scheduleStore.findIndex((s) => s.id === where.id);
          scheduleStore[idx] = { ...scheduleStore[idx], ...data, updatedAt: new Date() };
          return { ...scheduleStore[idx], organization: { name: 'Org A Realty' }, team: null };
        }),
      },
      $executeRawUnsafe: jest.fn(async () => 0),
    };
    mockPrisma.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma);

    const storageMock = {
      putReportObject: jest.fn(
        async (params: {
          scopePrefix: string;
          fileName: string;
          mimeType: string;
          buffer: Buffer;
        }) => {
          const fileKey = `reports/${params.scopePrefix}/${randomUUID()}-${params.fileName}`;
          storedObjects.set(fileKey, params.buffer);
          return {
            fileKey,
            fileName: params.fileName,
            mimeType: params.mimeType,
            fileSizeBytes: params.buffer.byteLength,
            checksum: 'sha256-mock',
          };
        },
      ),
      readReportObject: jest.fn(async (key: string, expectedScopePrefix: string) => {
        if (key.includes('..') || !key.startsWith(`reports/${expectedScopePrefix}/`)) {
          throw new Error('Unauthorized report storage key traversal blocked');
        }
        const buf = storedObjects.get(key);
        if (!buf) throw new Error('Missing object');
        return buf;
      }),
      deleteReportObject: jest.fn(async (key: string) => {
        storedObjects.delete(key);
      }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(StorageService)
      .useValue(storageMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();

    jwtService = moduleFixture.get(JwtService);
    recService = moduleFixture.get(AIRecommendationService);
    reportService = moduleFixture.get(AIReportService);
    toolRegistry = moduleFixture.get(AIToolRegistryService);
    configService = moduleFixture.get(ConfigService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    tlAssignedTeams = [TEAM_1_ID];
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('denies FIELD_AGENT, enforces org/team boundaries on recommendations, and blocks historical access when TL assignment changes', async () => {
    const fieldToken = signToken(users[3]!);
    const tlToken = signToken(users[2]!);
    const orgAdminToken = signToken(users[1]!);

    // Field agent denied on web intelligence
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/recommendations')
      .set('Authorization', `Bearer ${fieldToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports')
      .set('Authorization', `Bearer ${fieldToken}`)
      .expect(403);

    // Team Leader sees only Team 1 recommendations, never Team 2 or Org B
    const tlList = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/recommendations')
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(200);
    const tlIds = tlList.body.data.items.map((r: { id: string }) => r.id);
    expect(tlIds).toContain(IDS.recTeam1Id);
    expect(tlIds).not.toContain(IDS.recTeam2Id);
    expect(tlIds).not.toContain(IDS.recOrgBId);

    // Cross-team & cross-org access rejected with 403
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/recommendations/${IDS.recTeam2Id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/recommendations/${IDS.recOrgBId}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(403);

    // Team Leader denied manual org-wide recommendation generation trigger
    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/recommendations/generate')
      .set('Authorization', `Bearer ${tlToken}`)
      .send({})
      .expect(403);

    // If TL loses assignment to TEAM_1_ID, historical recommendation & report access is denied immediately
    tlAssignedTeams = [];
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/reports/${IDS.repTeam1Id}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);
  });

  it('enforces recommendation review lifecycle rules, required notes, invalid transitions, and audit history', async () => {
    const orgAdminToken = signToken(users[1]!);

    // DISMISSED without >=5-char notes rejected with 400
    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ status: 'DISMISSED', notes: 'no' })
      .expect(400);

    // OPEN -> ACKNOWLEDGED -> IMPLEMENTED (with >=5-char note) -> OPEN reopen
    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ status: 'ACKNOWLEDGED' })
      .expect(200);

    const implRes = await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ status: 'IMPLEMENTED', notes: 'Adjusted first customer stop schedule.' })
      .expect(200);
    expect(implRes.body.data.status).toBe('IMPLEMENTED');

    // Invalid transition IMPLEMENTED -> IN_PROGRESS rejected with 400
    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ status: 'IN_PROGRESS' })
      .expect(400);

    const hist = await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/history`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(hist.body.data.length).toBeGreaterThanOrEqual(2);

    // Phase 2C.3.15: Optimistic concurrency (409 on stale expectedStatus)
    await request(app!.getHttpServer())
      .patch(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/status`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({
        status: 'OPEN',
        expectedStatus: 'ACKNOWLEDGED',
        notes: 'Attempting stale reopen.',
      })
      .expect(409);

    // Phase 2C.3.15: SUPER_ADMIN blocked, inverted dates return 400, lightweight list vs full detail
    const saToken = signToken(users[0]!);
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/recommendations/overview')
      .set('Authorization', `Bearer ${saToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/recommendations?startDate=2026-12-20&endDate=2026-12-10')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(400);

    const oaList = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/recommendations?priority=HIGH')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(oaList.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(oaList.body.data.items[0].evidence).toEqual({});

    const oaDetail = await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(oaDetail.body.data.ruleDefinition?.ruleCode).toBe('REVIEW_REPEATED_LATE_ATTENDANCE');
    expect(oaDetail.body.data.metricReferences.length).toBeGreaterThan(0);

    const ovFiltered = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/recommendations/overview?source=DIRECT_OPERATIONAL')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(ovFiltered.body.data.byStatus).toBeDefined();
    expect(ovFiltered.body.data.bySource).toBeDefined();
    expect(ovFiltered.body.data.recentTrend.length).toBeGreaterThanOrEqual(1);

    const rulesRes = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/recommendation-rules')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(rulesRes.body.data).toHaveLength(17);
  });

  it('rejects unsafe Gemini recommendation narratives (e.g. termination/salary or unbound numbers) via SYSTEM_FALLBACK and supports Discuss handoff', async () => {
    const orgAdminToken = signToken(users[1]!);
    jest.spyOn(configService, 'get').mockImplementation(((key: string, def?: unknown) => {
      if (key === 'intelligence.enabled') return true;
      return def;
    }) as never);

    // Mock FastAPI returning prohibited HR termination language & fabricated ROI
    global.fetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          requestId: 'req-rec-1',
          status: 'ok',
          enhancement: {
            explanation: 'Recommend salary deduction and terminate Emp One immediately to save 999 dollars.',
            whyRelevant: 'Late count was 5.',
            evidenceReferences: [],
            suggestedReviewSteps: ['Issue compensation cut'],
            limitations: [],
          },
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          latencyMs: 95,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as typeof fetch;

    const enh = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/enhance`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ forceRegenerate: true })
      .expect(200);

    expect(enh.body.data.explanationStatus).toBe('SYSTEM_FALLBACK');
    expect(enh.body.data.aiExplanation.isSystemFallback).toBe(true);
    expect(enh.body.data.aiExplanation.explanation).not.toMatch(/terminate|salary/i);

    const discuss = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/recommendations/${IDS.recTeam1Id}/discuss`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(discuss.body.data.conversationId).toBeTruthy();
  });

  it('enforces report authorization, format export without extra AI calls, download path-traversal block, and default-disabled schedules', async () => {
    const tlToken = signToken(users[2]!);
    const orgAdminToken = signToken(users[1]!);

    // Report list returns slim summary DTO (omits large reportSnapshot & narrativeContent), while detail preserves them
    const listSummaryRes = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    const firstSummary = listSummaryRes.body.data.items[0];
    expect(firstSummary).toBeDefined();
    expect(firstSummary.reportSnapshot).toBeUndefined();
    expect(firstSummary.narrativeContent).toBeUndefined();
    expect(firstSummary.dataSources).toBeUndefined();
    expect(Array.isArray(firstSummary.availableFormats)).toBe(true);

    const orgDetailRes = await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/reports/${IDS.repOrgWideId}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(orgDetailRes.body.data.reportSnapshot).toBeDefined();

    // TL denied Org-wide or Org B reports
    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/reports/${IDS.repOrgWideId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/reports/${IDS.repOrgBId}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(403);

    // Export additional XLSX format from already completed report WITHOUT calling Gemini again
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as typeof fetch;

    const exportRes = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/reports/${IDS.repTeam1Id}/export`)
      .set('Authorization', `Bearer ${tlToken}`)
      .send({ format: 'XLSX' })
      .expect(200);
    expect(exportRes.body.data.format).toBe('XLSX');
    expect(exportRes.body.data.fileSizeBytes).toBeGreaterThan(500);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Authorized file download works, traversal file rejected cleanly
    const dlRes = await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/reports/${IDS.repTeam1Id}/files/${IDS.repFile1Id}/download`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(200);
    expect(dlRes.text).toContain('"Attendance"');

    await request(app!.getHttpServer())
      .get(
        `/api/v1/intelligence/reports/${IDS.repTeam1Id}/files/${IDS.repFileTraversalId}/download`,
      )
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(500);

    // Report schedule defaults to enabled: false when omitted
    const schedRes = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/report-schedules')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({
        reportType: 'ATTENDANCE',
        frequency: 'WEEKLY',
        formats: ['PDF', 'XLSX'],
      })
      .expect(201);
    expect(schedRes.body.data.enabled).toBe(false);

    // Executed recommendation job saves deduplicated records without throwing
    const genTriggerRes = await request(app!.getHttpServer())
      .post('/api/v1/intelligence/recommendations/generate')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({ organizationId: ORG_A_ID })
      .expect(202);
    const run = await recService.executeGenerationRunJob({
      runId: genTriggerRes.body.data.runs[0].id,
      organizationId: ORG_A_ID,
      triggerType: RecommendationRunTriggerType.MANUAL,
      requestedByUserId: IDS.orgAdmin,
    });
    expect(run.status).toBe(RecommendationRunStatus.COMPLETED);
    expect(run.generatedCount).toBeGreaterThanOrEqual(1);
    expect(reportService).toBeDefined();
  });

  it('executes get_operational_recommendations and get_intelligence_report_summary AI tools strictly within authorized scope', async () => {
    const tlActor = {
      id: IDS.teamLeader,
      email: 'demo.tl1@gmail.com',
      firstName: 'Team',
      lastName: 'Leader',
      organizationId: ORG_A_ID,
      role: SystemRole.TEAM_LEADER,
      platform: 'web' as const,
      organization: {
        id: ORG_A_ID,
        name: 'Org A Realty',
        slug: 'org-a',
        industry: 'Real Estate',
        timezone: 'Asia/Kolkata',
        subscriptionTier: 'TRIAL',
      },
      permissions: SYSTEM_ROLE_PERMISSIONS[SystemRole.TEAM_LEADER],
    };

    const recToolOut = await toolRegistry.executeTool({
      actor: tlActor,
      toolName: 'get_operational_recommendations',
      rawArguments: { preset: 'last_30_days' },
      requestId: 'req-tool-rec-1',
    });
    const recJson = JSON.stringify(recToolOut);
    expect(recJson).toContain('Emp One');
    expect(recJson).not.toContain('Beta Team');
    expect(recJson).not.toContain('Org B');

    const repToolOut = await toolRegistry.executeTool({
      actor: tlActor,
      toolName: 'get_intelligence_report_summary',
      rawArguments: { preset: 'last_30_days' },
      requestId: 'req-tool-rep-1',
    });
    const repJson = JSON.stringify(repToolOut);
    expect(repJson).toContain('Team 1 Attendance Report');
    expect(repJson).not.toContain('Org A Executive Report');
    expect(repJson).not.toContain('Org B Report');
  });

  it('Phase 2C.3.16: serves role-scoped /reports/overview KPIs, rejects invalid dates & forged filters, and enforces retry/delete ownership', async () => {
    tlAssignedTeams = [TEAM_1_ID];
    const superToken = signToken(users[0]!);
    const orgAdminToken = signToken(users[1]!);
    const tlToken = signToken(users[2]!);
    const fieldToken = signToken(users[3]!);

    // Unauthenticated, SUPER_ADMIN, and FIELD_AGENT rejected cleanly
    await request(app!.getHttpServer()).get('/api/v1/intelligence/reports/overview').expect(401);
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports/overview')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(403);
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports/overview')
      .set('Authorization', `Bearer ${fieldToken}`)
      .expect(403);

    // OA sees Org A reports (Team 1 + Org-wide), excludes Org B
    const oaOv = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports/overview?days=30')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);
    expect(oaOv.body.data.totalReports).toBeGreaterThanOrEqual(2);
    expect(oaOv.body.data.completedCount).toBeGreaterThanOrEqual(2);

    // TL sees only Team 1 report in overview
    const tlOv = await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports/overview?days=30')
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(200);
    expect(tlOv.body.data.totalReports).toBe(1);

    // Inverted date filter and unauthorized TL scopeType rejected cleanly
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports?startDate=2026-12-20&endDate=2026-12-01')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(400);
    await request(app!.getHttpServer())
      .get('/api/v1/intelligence/reports?scopeType=ORGANIZATION')
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    // Forged cross-org employeeId in POST /reports/generate rejected cleanly
    await request(app!.getHttpServer())
      .post('/api/v1/intelligence/reports/generate')
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .send({
        reportType: 'ATTENDANCE',
        cadence: 'WEEKLY',
        employeeId: randomUUID(),
      })
      .expect(403);

    // Retrying a COMPLETED report fails with 400
    await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/reports/${IDS.repTeam1Id}/retry`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(400);

    // Create a temporary FAILED report owned by Org Admin: TL denied delete (403), OA retry transitions to QUEUED (202), OA delete works (200)
    const tmpFailId = randomUUID();
    reportStore.push({
      id: tmpFailId,
      reportType: IntelligenceReportType.ATTENDANCE,
      generationMode: AIBriefingGenerationMode.ON_DEMAND,
      scopeType: AIBriefingScopeType.TEAM,
      cadence: AIBriefingType.WEEKLY,
      organizationId: ORG_A_ID,
      teamId: TEAM_1_ID,
      requestedByUserId: IDS.orgAdmin,
      title: 'Temp Failed Report',
      periodStartKey: '2026-12-10',
      periodEndKey: '2026-12-17',
      isPartialPeriod: false,
      timezone: 'Asia/Kolkata',
      filters: null,
      reportSnapshot: null,
      narrativeContent: null,
      dataSources: [],
      limitations: [],
      generationStatus: IntelligenceReportStatus.FAILED,
      isSystemFallback: true,
      jobId: null,
      provider: null,
      model: null,
      tokenUsage: null,
      latencyMs: null,
      errorCode: 'TEST_ERR',
      errorMessage: 'Transient error',
      generatedAt: null,
      expiresAt: null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await request(app!.getHttpServer())
      .delete(`/api/v1/intelligence/reports/${tmpFailId}`)
      .set('Authorization', `Bearer ${tlToken}`)
      .expect(403);

    const retryRes = await request(app!.getHttpServer())
      .post(`/api/v1/intelligence/reports/${tmpFailId}/retry`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(202);
    expect(retryRes.body.data.report.generationStatus).toBe('QUEUED');

    await request(app!.getHttpServer())
      .delete(`/api/v1/intelligence/reports/${tmpFailId}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .get(`/api/v1/intelligence/reports/${tmpFailId}`)
      .set('Authorization', `Bearer ${orgAdminToken}`)
      .expect(404);
  });
});
