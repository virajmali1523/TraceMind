import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AssignmentPriority,
  AssignmentStatus,
  AttendanceStatus,
  VisitStatus,
  VisitVerificationStatus,
} from '@prisma/client';
import type { PrismaService } from '@/database/prisma.service';
import { AnomalyDetectionEngineService } from './anomaly-detection-engine.service';
import {
  ANOMALY_RULE_CODES,
  ANOMALY_RULE_DEFINITIONS,
  validateRuleUpdateInput,
} from './anomaly-rule-registry';
import {
  computeIQR,
  computeMAD,
  computeMedian,
  evaluateBaselineDecline,
} from './anomaly-statistics.util';

describe('Anomaly Statistics, Rule Registry & Detection Engine (unit)', () => {
  describe('anomaly-statistics.util', () => {
    it('computes deterministic median, MAD, and IQR for known baseline distributions', () => {
      const values = [82, 85, 86, 88, 90, 91, 94];
      expect(computeMedian(values)).toBe(88);
      const madRes = computeMAD(values);
      expect(madRes.median).toBe(88);
      expect(madRes.mad).toBe(3);

      const iqr = computeIQR(values);
      expect(iqr).not.toBeNull();
      expect(iqr!.q1).toBe(85);
      expect(iqr!.q3).toBe(91);
      expect(iqr!.iqr).toBe(6);
      expect(iqr!.lowerFence).toBe(76);
    });

    it('returns INSUFFICIENT_DATA on cold-start or sparse baselines', () => {
      const coldStart = evaluateBaselineDecline({
        currentValue: 40,
        baselineSeries: [90, 88],
        minimumSampleSize: 3,
        relativeDropPercentThreshold: 25,
      });
      expect(coldStart.status).toBe('INSUFFICIENT_DATA');
      expect(coldStart.severity).toBeNull();
    });

    it('protects against zero/near-zero baselines without false positives', () => {
      const zeroBaseline = evaluateBaselineDecline({
        currentValue: 0,
        baselineSeries: [0, 0, 0, 0],
        minimumSampleSize: 3,
        relativeDropPercentThreshold: 30,
      });
      expect(zeroBaseline.status).toBe('INSUFFICIENT_DATA');
      expect(zeroBaseline.severity).toBeNull();
    });

    it('detects meaningful decline reproducibly against historical baseline', () => {
      const input = {
        currentValue: 45,
        baselineSeries: [88, 90, 89, 91, 87],
        minimumSampleSize: 3,
        relativeDropPercentThreshold: 25,
        minAbsoluteDrop: 10,
      };
      const run1 = evaluateBaselineDecline(input);
      const run2 = evaluateBaselineDecline(input);
      expect(run1).toEqual(run2);
      expect(run1.status).toBe('ANOMALOUS');
      expect(run1.severity).toBe('HIGH');
      expect(run1.baselineMedian).toBe(89);
      expect(run1.relativeDropPercent).toBeCloseTo(49.4, 1);
    });
  });

  describe('anomaly-rule-registry', () => {
    it('defines all 17 documented operational anomaly rules', () => {
      expect(ANOMALY_RULE_DEFINITIONS).toHaveLength(ANOMALY_RULE_CODES.length);
      expect(ANOMALY_RULE_CODES).toContain('REPEATED_LATE_ATTENDANCE');
      expect(ANOMALY_RULE_CODES).toContain('CUSTOMER_ACTIVITY_DECLINE');
      expect(ANOMALY_RULE_CODES).toContain('WORKLOAD_IMBALANCE');
    });

    it('validates rule thresholds strictly and rejects invalid bounds', () => {
      expect(() =>
        validateRuleUpdateInput({
          ruleCode: 'REPEATED_LATE_ATTENDANCE',
          thresholdConfiguration: { minLateCount: 6, highSeverityCount: 4 },
        }),
      ).toThrow(BadRequestException);

      expect(() =>
        validateRuleUpdateInput({
          ruleCode: 'MISSING_PUNCH_OUT',
          observationWindowDays: 100,
        }),
      ).toThrow(BadRequestException);

      const valid = validateRuleUpdateInput({
        ruleCode: 'REPEATED_LATE_ATTENDANCE',
        thresholdConfiguration: { minLateCount: 4, highSeverityCount: 6 },
        observationWindowDays: 21,
        minimumSampleSize: 4,
      });
      expect(valid.thresholdConfiguration?.minLateCount).toBe(4);
      expect(valid.observationWindowDays).toBe(21);
      expect(valid.minimumSampleSize).toBe(4);
    });
  });

  describe('AnomalyDetectionEngineService', () => {
    const ORG_ID = '11111111-1111-4111-8111-111111111111';
    const TEAM_ID = '33333333-3333-4333-8333-333333333331';
    const EMP_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
    const EMP_2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
    const EMP_3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
    const CUST_ESTABLISHED = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
    const CUST_COLDSTART = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
    const now = new Date('2026-12-18T10:00:00.000Z'); // 15:30 IST (before 18+3=21:00 IST grace)

    const buildEngine = (data: {
      attendance?: Array<Record<string, unknown>>;
      visits?: Array<Record<string, unknown>>;
      assignments?: Array<Record<string, unknown>>;
      customers?: Array<{ id: string; name: string }>;
      overrides?: Array<Record<string, unknown>>;
    }) => {
      const mockPrisma = {
        organization: {
          findFirst: jest.fn(async () => ({
            id: ORG_ID,
            name: 'Demo Realty',
            timezone: 'Asia/Kolkata',
            workdayStartHour: 9,
            workdayEndHour: 18,
          })),
        },
        anomalyRuleConfiguration: {
          findMany: jest.fn(async () => data.overrides ?? []),
        },
        user: {
          findMany: jest.fn(async () => [
            {
              id: EMP_1,
              firstName: 'Aarav',
              lastName: 'Patel',
              createdAt: new Date('2026-09-01T00:00:00Z'),
              teamMemberships: [{ team: { id: TEAM_ID, name: 'West Team', deletedAt: null } }],
            },
            {
              id: EMP_2,
              firstName: 'Neha',
              lastName: 'Shah',
              createdAt: new Date('2026-09-01T00:00:00Z'),
              teamMemberships: [{ team: { id: TEAM_ID, name: 'West Team', deletedAt: null } }],
            },
            {
              id: EMP_3,
              firstName: 'Rohan',
              lastName: 'Joshi',
              createdAt: new Date('2026-09-01T00:00:00Z'),
              teamMemberships: [{ team: { id: TEAM_ID, name: 'West Team', deletedAt: null } }],
            },
          ]),
        },
        team: {
          findMany: jest.fn(async () => [
            {
              id: TEAM_ID,
              name: 'West Team',
              members: [{ userId: EMP_1 }, { userId: EMP_2 }, { userId: EMP_3 }],
            },
          ]),
        },
        attendance: { findMany: jest.fn(async () => data.attendance ?? []) },
        visit: { findMany: jest.fn(async () => data.visits ?? []) },
        assignment: { findMany: jest.fn(async () => data.assignments ?? []) },
        customer: {
          findMany: jest.fn(
            async () =>
              data.customers ?? [
                { id: CUST_ESTABLISHED, name: 'Sunrise Tower' },
                { id: CUST_COLDSTART, name: 'Brand New Client' },
              ],
          ),
        },
      } as unknown as PrismaService;

      const mockConfig = {
        get: jest.fn((_k: string, fallback: unknown) => fallback),
      } as unknown as ConfigService;

      return new AnomalyDetectionEngineService(mockPrisma, mockConfig);
    };

    it('detects true-positive operational anomalies while suppressing documented false-positive scenarios', async () => {
      const daysAgo = (d: number) => new Date(now.getTime() - d * 86400_000);
      const dateIso = (d: number) => daysAgo(d).toISOString().slice(0, 10) + 'T00:00:00.000Z';

      const engine = buildEngine({
        overrides: [
          // Disable MISSING_ATTENDANCE_RECORDS for this focused fixture test
          {
            ruleCode: 'MISSING_ATTENDANCE_RECORDS',
            enabled: false,
            observationWindowDays: 14,
            minimumSampleSize: 5,
            thresholdConfiguration: {},
            version: 1,
          },
        ],
        attendance: [
          // EMP_1: 4 LATE entries -> triggers REPEATED_LATE_ATTENDANCE (minLateCount=3)
          {
            id: 'att-1',
            userId: EMP_1,
            attendanceDate: new Date(dateIso(1)),
            status: AttendanceStatus.LATE,
            punchInAt: daysAgo(1),
            punchOutAt: daysAgo(1),
            totalMinutes: 460,
          },
          {
            id: 'att-2',
            userId: EMP_1,
            attendanceDate: new Date(dateIso(2)),
            status: AttendanceStatus.LATE,
            punchInAt: daysAgo(2),
            punchOutAt: daysAgo(2),
            totalMinutes: 470,
          },
          {
            id: 'att-3',
            userId: EMP_1,
            attendanceDate: new Date(dateIso(3)),
            status: AttendanceStatus.LATE,
            punchInAt: daysAgo(3),
            punchOutAt: daysAgo(3),
            totalMinutes: 455,
          },
          {
            id: 'att-4',
            userId: EMP_1,
            attendanceDate: new Date(dateIso(4)),
            status: AttendanceStatus.LATE,
            punchInAt: daysAgo(4),
            punchOutAt: daysAgo(4),
            totalMinutes: 480,
          },
          // EMP_2: 1 active punch-in TODAY (2026-12-18) -> MUST NOT trigger MISSING_PUNCH_OUT during grace
          // + 2 explicit HALF_DAY entries (180 mins each) -> MUST NOT trigger SHORT_RECORDED_WORK_DURATION!
          {
            id: 'att-active-today',
            userId: EMP_2,
            attendanceDate: new Date('2026-12-18T00:00:00.000Z'),
            status: AttendanceStatus.PRESENT,
            punchInAt: new Date('2026-12-18T04:00:00.000Z'),
            punchOutAt: null,
            totalMinutes: null,
          },
          {
            id: 'att-half-1',
            userId: EMP_2,
            attendanceDate: new Date(dateIso(2)),
            status: AttendanceStatus.HALF_DAY,
            punchInAt: daysAgo(2),
            punchOutAt: daysAgo(2),
            totalMinutes: 180,
          },
          {
            id: 'att-half-2',
            userId: EMP_2,
            attendanceDate: new Date(dateIso(3)),
            status: AttendanceStatus.HALF_DAY,
            punchInAt: daysAgo(3),
            punchOutAt: daysAgo(3),
            totalMinutes: 185,
          },
          {
            id: 'att-half-3',
            userId: EMP_2,
            attendanceDate: new Date(dateIso(4)),
            status: AttendanceStatus.HALF_DAY,
            punchInAt: daysAgo(4),
            punchOutAt: daysAgo(4),
            totalMinutes: 190,
          },
        ],
        visits: [
          // EMP_1: 3 REJECTED visits + out of geofence -> triggers REPEATED_REJECTED_VISITS & REPEATED_GEOFENCE_VERIFICATION_FAILURE
          ...([1, 2, 3] as const).map((i) => ({
            id: `v-rej-${i}`,
            agentId: EMP_1,
            customerId: CUST_COLDSTART,
            status: VisitStatus.CHECKED_OUT,
            verificationStatus: VisitVerificationStatus.REJECTED,
            scheduledAt: daysAgo(i),
            checkedInAt: daysAgo(i),
            checkedOutAt: daysAgo(i),
            isWithinGeofence: false,
            createdAt: daysAgo(i),
          })),
          // EMP_2: 3 PENDING verification visits (must NOT trigger rejection!) + 1 open check-in 2 hours ago (within 12h grace)
          ...([1, 2, 3] as const).map((i) => ({
            id: `v-pend-${i}`,
            agentId: EMP_2,
            customerId: CUST_COLDSTART,
            status: VisitStatus.CHECKED_OUT,
            verificationStatus: VisitVerificationStatus.PENDING,
            scheduledAt: daysAgo(i),
            checkedInAt: daysAgo(i),
            checkedOutAt: daysAgo(i),
            isWithinGeofence: true,
            createdAt: daysAgo(i),
          })),
          {
            id: 'v-active-checkin',
            agentId: EMP_2,
            customerId: CUST_COLDSTART,
            status: VisitStatus.CHECKED_IN,
            verificationStatus: VisitVerificationStatus.PENDING,
            scheduledAt: now,
            checkedInAt: new Date(now.getTime() - 2 * 3600_000),
            checkedOutAt: null,
            isWithinGeofence: true,
            createdAt: now,
          },
          // CUST_ESTABLISHED: 6 prior completed visits in days 34..54 ago (prior 30d window), 0 in last 30 days -> triggers CUSTOMER_ACTIVITY_DECLINE
          ...([34, 38, 42, 46, 50, 54] as const).map((d) => ({
            id: `v-cust-hist-${d}`,
            agentId: EMP_3,
            customerId: CUST_ESTABLISHED,
            status: VisitStatus.CHECKED_OUT,
            verificationStatus: VisitVerificationStatus.VERIFIED,
            scheduledAt: daysAgo(d),
            checkedInAt: daysAgo(d),
            checkedOutAt: daysAgo(d),
            isWithinGeofence: true,
            createdAt: daysAgo(d),
          })),
        ],
        assignments: [
          // EMP_1: 1 HIGH priority assignment past due > 24h -> triggers HIGH_PRIORITY_ASSIGNMENT_OVERDUE
          {
            id: 'asn-hp-overdue',
            teamId: TEAM_ID,
            assigneeId: EMP_1,
            customerId: CUST_ESTABLISHED,
            status: AssignmentStatus.IN_PROGRESS,
            priority: AssignmentPriority.HIGH,
            dueAt: new Date(now.getTime() - 36 * 3600_000),
            completedAt: null,
            createdAt: daysAgo(5),
          },
          // Plus open workload imbalance on EMP_1 (6 open vs 0 on EMP_2 & EMP_3 -> ratio > 2, spread >= 3)
          ...([1, 2, 3, 4, 5] as const).map((i) => ({
            id: `asn-open-${i}`,
            teamId: TEAM_ID,
            assigneeId: EMP_1,
            customerId: CUST_ESTABLISHED,
            status: AssignmentStatus.ASSIGNED,
            priority: AssignmentPriority.MEDIUM,
            dueAt: new Date(now.getTime() + 5 * 86400_000),
            completedAt: null,
            createdAt: daysAgo(1),
          })),
          // CANCELLED & COMPLETED past-due assignments -> MUST NOT trigger HIGH_PRIORITY_ASSIGNMENT_OVERDUE
          {
            id: 'asn-cancelled-hp',
            teamId: TEAM_ID,
            assigneeId: EMP_2,
            customerId: CUST_COLDSTART,
            status: AssignmentStatus.CANCELLED,
            priority: AssignmentPriority.URGENT,
            dueAt: daysAgo(4),
            completedAt: null,
            createdAt: daysAgo(6),
          },
          {
            id: 'asn-completed-hp',
            teamId: TEAM_ID,
            assigneeId: EMP_2,
            customerId: CUST_COLDSTART,
            status: AssignmentStatus.COMPLETED,
            priority: AssignmentPriority.HIGH,
            dueAt: daysAgo(3),
            completedAt: daysAgo(4),
            createdAt: daysAgo(7),
          },
        ],
      });

      const summary = await engine.evaluateOrganization({ organizationId: ORG_ID, now });
      const repeatRun = await engine.evaluateOrganization({ organizationId: ORG_ID, now });

      const triggeredCodes = summary.candidates.map((c) => c.ruleCode);

      // Expected true positives
      expect(triggeredCodes).toContain('REPEATED_LATE_ATTENDANCE');
      expect(triggeredCodes).toContain('REPEATED_REJECTED_VISITS');
      expect(triggeredCodes).toContain('REPEATED_GEOFENCE_VERIFICATION_FAILURE');
      expect(triggeredCodes).toContain('HIGH_PRIORITY_ASSIGNMENT_OVERDUE');
      expect(triggeredCodes).toContain('WORKLOAD_IMBALANCE');
      expect(triggeredCodes).toContain('CUSTOMER_ACTIVITY_DECLINE');

      // Expected false-positive suppressions
      expect(triggeredCodes).not.toContain('MISSING_PUNCH_OUT');
      expect(triggeredCodes).not.toContain('SHORT_RECORDED_WORK_DURATION');
      expect(triggeredCodes).not.toContain('INCOMPLETE_VISIT_CHECKOUT');
      expect(summary.candidates.some((c) => c.employeeId === EMP_2)).toBe(false);
      expect(summary.candidates.some((c) => c.customerId === CUST_COLDSTART)).toBe(false);
      expect(
        summary.ruleOutcomes.find((o) => o.ruleCode === 'MISSING_ATTENDANCE_RECORDS')?.status,
      ).toBe('SKIPPED');

      // Deterministic repeatability of fingerprints and candidates
      expect(summary.candidates.map((c) => c.fingerprint)).toEqual(
        repeatRun.candidates.map((c) => c.fingerprint),
      );
    });

    it('individually verifies the remaining 11 anomaly rules and statistical cold-start bounds', async () => {
      const daysAgo = (d: number) => new Date(now.getTime() - d * 86400_000);
      const dateIso = (d: number) => daysAgo(d).toISOString().slice(0, 10) + 'T00:00:00.000Z';

      // Build deterministic 7-day baseline blocks for statistical rules (days 8..35 ago) + degraded current 7 days (0..6 ago)
      const statAttendance: Array<Record<string, unknown>> = [];
      for (const offsetStart of [8, 15, 22, 29]) {
        for (let k = 0; k < 5; k += 1) {
          const day = offsetStart + k;
          statAttendance.push({
            id: `hist-att-${day}`,
            userId: EMP_3,
            attendanceDate: new Date(dateIso(day)),
            status: AttendanceStatus.PRESENT,
            punchInAt: daysAgo(day),
            punchOutAt: daysAgo(day),
            totalMinutes: 480,
          });
        }
      }
      // Current 7 days: 5 ABSENT vs 90-100% baseline -> triggers ATTENDANCE_RATE_DECLINE
      for (let k = 1; k <= 5; k += 1) {
        statAttendance.push({
          id: `curr-abs-${k}`,
          userId: EMP_3,
          attendanceDate: new Date(dateIso(k)),
          status: AttendanceStatus.ABSENT,
          punchInAt: null,
          punchOutAt: null,
          totalMinutes: null,
        });
      }

      const statVisits: Array<Record<string, unknown>> = [];
      for (const offsetStart of [8, 15, 22, 29]) {
        for (let k = 0; k < 12; k += 1) {
          const dt = daysAgo(offsetStart + (k % 6));
          statVisits.push({
            id: `hist-v-${offsetStart}-${k}`,
            agentId: EMP_3,
            customerId: CUST_ESTABLISHED,
            status: VisitStatus.CHECKED_OUT,
            verificationStatus: VisitVerificationStatus.VERIFIED,
            scheduledAt: dt,
            checkedInAt: dt,
            checkedOutAt: dt,
            isWithinGeofence: true,
            createdAt: dt,
          });
        }
      }

      const statAssignments: Array<Record<string, unknown>> = [];
      for (const offsetStart of [8, 15, 22, 29]) {
        for (let k = 0; k < 6; k += 1) {
          const dt = daysAgo(offsetStart + k);
          statAssignments.push({
            id: `hist-asn-${offsetStart}-${k}`,
            teamId: TEAM_ID,
            assigneeId: EMP_3,
            customerId: CUST_ESTABLISHED,
            status: AssignmentStatus.COMPLETED,
            priority: AssignmentPriority.MEDIUM,
            dueAt: dt,
            completedAt: dt,
            createdAt: dt,
          });
        }
      }
      // Assignment marked COMPLETED without completedAt MUST be ignored by ASSIGNMENT_COMPLETION_DECLINE
      statAssignments.push({
        id: 'asn-null-completedAt',
        teamId: TEAM_ID,
        assigneeId: EMP_3,
        customerId: CUST_ESTABLISHED,
        status: AssignmentStatus.COMPLETED,
        priority: AssignmentPriority.MEDIUM,
        dueAt: daysAgo(2),
        completedAt: null,
        createdAt: daysAgo(3),
      });

      const engine = buildEngine({
        attendance: [
          ...statAttendance,
          // EMP_1: 2 missing punch-outs from past days + 3 short PRESENT sessions (< 240 min) -> triggers MISSING_PUNCH_OUT, SHORT_RECORDED_WORK_DURATION & MISSING_ATTENDANCE_RECORDS
          {
            id: 'mpo-1',
            userId: EMP_1,
            attendanceDate: new Date(dateIso(2)),
            status: AttendanceStatus.PRESENT,
            punchInAt: daysAgo(2),
            punchOutAt: null,
            totalMinutes: null,
          },
          {
            id: 'mpo-2',
            userId: EMP_1,
            attendanceDate: new Date(dateIso(3)),
            status: AttendanceStatus.PRESENT,
            punchInAt: daysAgo(3),
            punchOutAt: null,
            totalMinutes: null,
          },
          ...[4, 5, 6].map((d) => ({
            id: `short-${d}`,
            userId: EMP_1,
            attendanceDate: new Date(dateIso(d)),
            status: AttendanceStatus.PRESENT,
            punchInAt: daysAgo(d),
            punchOutAt: daysAgo(d),
            totalMinutes: 120,
          })),
        ],
        visits: [
          ...statVisits,
          // Current window visits on EMP_1: 6 REJECTED (vs 14 VERIFIED over 14d -> 30% rejection >= 25%), 6 MISSED (>= 20%), 1 stale CHECKED_IN > 24h ago
          ...[1, 2, 3, 4, 5, 6].map((i) => ({
            id: `v-rate-rej-${i}`,
            agentId: EMP_1,
            customerId: CUST_ESTABLISHED,
            status: VisitStatus.CHECKED_OUT,
            verificationStatus: VisitVerificationStatus.REJECTED,
            scheduledAt: daysAgo(i),
            checkedInAt: daysAgo(i),
            checkedOutAt: daysAgo(i),
            isWithinGeofence: true,
            createdAt: daysAgo(i),
          })),
          ...[4, 5].map((i) => ({
            id: `v-rate-ok-${i}`,
            agentId: EMP_2,
            customerId: CUST_ESTABLISHED,
            status: VisitStatus.CHECKED_OUT,
            verificationStatus: VisitVerificationStatus.VERIFIED,
            scheduledAt: daysAgo(i),
            checkedInAt: daysAgo(i),
            checkedOutAt: daysAgo(i),
            isWithinGeofence: true,
            createdAt: daysAgo(i),
          })),
          ...[1, 2, 3, 4, 5, 6].map((i) => ({
            id: `v-missed-${i}`,
            agentId: EMP_1,
            customerId: CUST_ESTABLISHED,
            status: VisitStatus.MISSED,
            verificationStatus: VisitVerificationStatus.PENDING,
            scheduledAt: daysAgo(i),
            checkedInAt: null,
            checkedOutAt: null,
            isWithinGeofence: false,
            createdAt: daysAgo(i),
          })),
          {
            id: 'v-stale-checkin',
            agentId: EMP_1,
            customerId: CUST_ESTABLISHED,
            status: VisitStatus.CHECKED_IN,
            verificationStatus: VisitVerificationStatus.PENDING,
            scheduledAt: daysAgo(2),
            checkedInAt: daysAgo(2),
            checkedOutAt: null,
            isWithinGeofence: true,
            createdAt: daysAgo(2),
          },
        ],
        assignments: [
          ...statAssignments,
          // EMP_1: 4 overdue open assignments -> triggers REPEATED_OVERDUE_ASSIGNMENTS + HIGH_OVERDUE_ASSIGNMENT_RATE (>= 25% of team due)
          ...[1, 2, 3, 4].map((i) => ({
            id: `ov-asn-${i}`,
            teamId: TEAM_ID,
            assigneeId: EMP_1,
            customerId: CUST_ESTABLISHED,
            status: AssignmentStatus.ASSIGNED,
            priority: AssignmentPriority.MEDIUM,
            dueAt: daysAgo(i),
            completedAt: null,
            createdAt: daysAgo(i + 2),
          })),
          // Wait: inflate total due assignments minimally? Hist completed is 24, so 10 more overdue makes 14/38 = 36.8% >= 25%!
          ...[5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((i) => ({
            id: `ov-asn-extra-${i}`,
            teamId: TEAM_ID,
            assigneeId: EMP_2,
            customerId: CUST_ESTABLISHED,
            status: AssignmentStatus.ASSIGNED,
            priority: AssignmentPriority.LOW,
            dueAt: daysAgo(1),
            completedAt: null,
            createdAt: daysAgo(3),
          })),
        ],
      });

      const summary = await engine.evaluateOrganization({ organizationId: ORG_ID, now });
      const codes = new Set(summary.candidates.map((c) => c.ruleCode));

      expect(codes).toContain('MISSING_PUNCH_OUT');
      expect(codes).toContain('SHORT_RECORDED_WORK_DURATION');
      expect(codes).toContain('MISSING_ATTENDANCE_RECORDS');
      expect(codes).toContain('ATTENDANCE_RATE_DECLINE');
      expect(codes).toContain('HIGH_VISIT_REJECTION_RATE');
      expect(codes).toContain('HIGH_MISSED_VISIT_RATE');
      expect(codes).toContain('INCOMPLETE_VISIT_CHECKOUT');
      expect(codes).toContain('VISIT_COMPLETION_DECLINE');
      expect(codes).toContain('REPEATED_OVERDUE_ASSIGNMENTS');
      expect(codes).toContain('HIGH_OVERDUE_ASSIGNMENT_RATE');
      expect(codes).toContain('ASSIGNMENT_COMPLETION_DECLINE');

      const missingAtt = summary.candidates.find((c) => c.ruleCode === 'MISSING_ATTENDANCE_RECORDS')!;
      expect(missingAtt.severity).toBe('MEDIUM');
      expect(missingAtt.summary).toContain('distinct from confirmed ABSENT');
      expect(missingAtt.limitations.join(' ')).toContain('approved leave calendars are not modeled');
    });
  });
});
