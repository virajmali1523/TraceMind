import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AnomalyCategory,
  AnomalyDetectionMethod,
  AnomalySeverity,
  AssignmentPriority,
  AssignmentStatus,
  AttendanceStatus,
  SystemRole,
  VisitStatus,
  VisitVerificationStatus,
} from '@prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls } from '@/database/rls.util';
import { formatDateKeyInTimezone, sanitizeTimezone } from '../analytics/analytics-date.util';
import {
  ANOMALY_RULE_DEFINITIONS,
  type AnomalyRuleCode,
  type AnomalyRuleDefinition,
} from './anomaly-rule-registry';
import { computeMedian, evaluateBaselineDecline } from './anomaly-statistics.util';

export interface EffectiveRuleConfig {
  def: AnomalyRuleDefinition;
  enabled: boolean;
  observationWindowDays: number;
  minimumSampleSize: number;
  thresholds: Record<string, number>;
  version: number;
}

export interface DetectedAnomalyCandidate {
  organizationId: string;
  teamId: string | null;
  employeeId: string | null;
  customerId: string | null;
  ruleCode: AnomalyRuleCode;
  ruleVersion: number;
  category: AnomalyCategory;
  severity: AnomalySeverity;
  detectionMethod: AnomalyDetectionMethod;
  title: string;
  summary: string;
  observationStart: Date;
  observationEnd: Date;
  observedMetric: Record<string, unknown>;
  baselineMetric: Record<string, unknown> | null;
  evidence: Record<string, unknown>;
  limitations: string[];
  fingerprint: string;
  evidenceHash: string;
}

export interface EngineEvaluationSummary {
  organizationId: string;
  evaluatedRuleCount: number;
  skippedCount: number;
  insufficientDataCount: number;
  candidates: DetectedAnomalyCandidate[];
  ruleOutcomes: Array<{
    ruleCode: AnomalyRuleCode;
    status: 'EVALUATED' | 'SKIPPED' | 'INSUFFICIENT_DATA';
    detectedCount: number;
    note?: string;
  }>;
}

@Injectable()
export class AnomalyDetectionEngineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async getEffectiveRulesForOrganization(
    organizationId: string,
  ): Promise<Map<AnomalyRuleCode, EffectiveRuleConfig>> {
    const overrides = await withPrismaRls(
      this.prisma,
      { organizationId, role: 'SYSTEM_WORKER' },
      (db) => db.anomalyRuleConfiguration.findMany({ where: { organizationId } }),
    );
    const overrideMap = new Map(overrides.map((o) => [o.ruleCode, o]));
    const result = new Map<AnomalyRuleCode, EffectiveRuleConfig>();

    for (const def of ANOMALY_RULE_DEFINITIONS) {
      const ov = overrideMap.get(def.ruleCode);
      const ovThresh =
        ov?.thresholdConfiguration &&
        typeof ov.thresholdConfiguration === 'object' &&
        !Array.isArray(ov.thresholdConfiguration)
          ? (ov.thresholdConfiguration as Record<string, number>)
          : {};
      result.set(def.ruleCode, {
        def,
        enabled: ov ? ov.enabled : def.defaultEnabled,
        observationWindowDays: ov ? ov.observationWindowDays : def.defaultObservationWindowDays,
        minimumSampleSize: ov ? ov.minimumSampleSize : def.defaultMinimumSampleSize,
        thresholds: { ...def.defaultThresholds, ...ovThresh },
        version: ov ? ov.version : 1,
      });
    }
    return result;
  }

  async evaluateOrganization(params: {
    organizationId: string;
    now?: Date;
  }): Promise<EngineEvaluationSummary> {
    const now = params.now ?? new Date();
    const org = await this.prisma.organization.findFirst({
      where: { id: params.organizationId, deletedAt: null, isActive: true },
      select: {
        id: true,
        name: true,
        timezone: true,
        workdayStartHour: true,
        workdayEndHour: true,
      },
    });
    if (!org) {
      return {
        organizationId: params.organizationId,
        evaluatedRuleCount: 0,
        skippedCount: ANOMALY_RULE_DEFINITIONS.length,
        insufficientDataCount: 0,
        candidates: [],
        ruleOutcomes: [],
      };
    }

    const tz = sanitizeTimezone(org.timezone);
    const rules = await this.getEffectiveRulesForOrganization(org.id);
    const maxLookback = this.configService.get<number>('intelligence.anomalyMaxWindowDays', 90);
    const lookbackStart = new Date(now.getTime() - Math.min(90, maxLookback) * 86400_000);

    // Batched organization-scoped reads bounded by lookback window (no N+1 queries)
    const [employees, teams, attendance, visits, assignments, customers] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          status: 'ACTIVE',
          role: { systemRole: SystemRole.FIELD_AGENT },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          createdAt: true,
          teamMemberships: {
            select: { team: { select: { id: true, name: true, deletedAt: true } } },
          },
        },
      }),
      this.prisma.team.findMany({
        where: { organizationId: org.id, deletedAt: null },
        select: {
          id: true,
          name: true,
          members: {
            where: {
              user: { deletedAt: null, status: 'ACTIVE', role: { systemRole: SystemRole.FIELD_AGENT } },
            },
            select: { userId: true },
          },
        },
      }),
      this.prisma.attendance.findMany({
        where: {
          organizationId: org.id,
          attendanceDate: { gte: this.dateOnlyUtc(lookbackStart), lte: this.dateOnlyUtc(now) },
        },
        select: {
          id: true,
          userId: true,
          attendanceDate: true,
          status: true,
          punchInAt: true,
          punchOutAt: true,
          totalMinutes: true,
        },
      }),
      this.prisma.visit.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          createdAt: { gte: lookbackStart, lte: now },
        },
        select: {
          id: true,
          agentId: true,
          customerId: true,
          status: true,
          verificationStatus: true,
          scheduledAt: true,
          checkedInAt: true,
          checkedOutAt: true,
          checkInLat: true,
          checkInLng: true,
          isWithinGeofence: true,
          createdAt: true,
        },
      }),
      this.prisma.assignment.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          OR: [
            { createdAt: { gte: lookbackStart, lte: now } },
            { status: { in: [AssignmentStatus.PENDING, AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS] } },
          ],
        },
        select: {
          id: true,
          teamId: true,
          assigneeId: true,
          customerId: true,
          status: true,
          priority: true,
          dueAt: true,
          completedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.customer.findMany({
        where: { organizationId: org.id, deletedAt: null },
        select: { id: true, name: true },
      }),
    ]);

    const empMap = new Map(
      employees.map((e) => {
        const activeTeam = e.teamMemberships.find((tm) => tm.team.deletedAt === null)?.team ?? null;
        return [
          e.id,
          {
            id: e.id,
            name: `${e.firstName} ${e.lastName}`,
            teamId: activeTeam?.id ?? null,
            teamName: activeTeam?.name ?? 'Unassigned',
            createdAt: e.createdAt,
          },
        ];
      }),
    );
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const custMap = new Map(customers.map((c) => [c.id, c.name]));

    const candidates: DetectedAnomalyCandidate[] = [];
    const ruleOutcomes: EngineEvaluationSummary['ruleOutcomes'] = [];
    let evaluatedRuleCount = 0;
    let skippedCount = 0;
    let insufficientDataCount = 0;

    const recordOutcome = (
      ruleCode: AnomalyRuleCode,
      status: 'EVALUATED' | 'SKIPPED' | 'INSUFFICIENT_DATA',
      ruleCandidates: DetectedAnomalyCandidate[] = [],
      note?: string,
    ) => {
      if (status === 'SKIPPED') skippedCount += 1;
      else {
        evaluatedRuleCount += 1;
        if (status === 'INSUFFICIENT_DATA') insufficientDataCount += 1;
      }
      candidates.push(...ruleCandidates);
      ruleOutcomes.push({ ruleCode, status, detectedCount: ruleCandidates.length, note });
    };

    const todayKey = formatDateKeyInTimezone(now, tz);
    const localHour = this.getLocalHour(now, tz);

    // ---------------------------------------------------------------------
    // 1. REPEATED_LATE_ATTENDANCE
    // ---------------------------------------------------------------------
    const rLate = rules.get('REPEATED_LATE_ATTENDANCE')!;
    if (!rLate.enabled) {
      recordOutcome(rLate.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart, winStartKey } = this.windowBounds(now, rLate.observationWindowDays, tz);
      const found: DetectedAnomalyCandidate[] = [];
      for (const emp of employees) {
        const empAtt = attendance.filter(
          (a) => a.userId === emp.id && a.attendanceDate.toISOString().slice(0, 10) >= winStartKey,
        );
        if (empAtt.length < rLate.minimumSampleSize) continue;
        const lateEntries = empAtt.filter((a) => a.status === AttendanceStatus.LATE);
        const minLate = rLate.thresholds.minLateCount ?? 3;
        const highLate = rLate.thresholds.highSeverityCount ?? 5;
        if (lateEntries.length >= minLate) {
          const meta = empMap.get(emp.id)!;
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: meta.teamId,
              employeeId: emp.id,
              customerId: null,
              rule: rLate,
              severity: lateEntries.length >= highLate ? 'HIGH' : 'MEDIUM',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Repeated late attendance for ${meta.name}`,
              summary: `${meta.name} recorded ${lateEntries.length} late check-in(s) across ${empAtt.length} attendance entries in the last ${rLate.observationWindowDays} days.`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: {
                lateCount: lateEntries.length,
                recordedEntries: empAtt.length,
                unit: 'count',
              },
              baselineMetric: {
                threshold: minLate,
                unit: 'count',
              },
              evidence: {
                sampleSize: empAtt.length,
                attendanceIds: lateEntries.slice(0, 10).map((a) => a.id),
                dates: lateEntries.slice(0, 10).map((a) => a.attendanceDate.toISOString().slice(0, 10)),
              },
              limitations: [],
              entityKey: `employee:${emp.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rLate.def.ruleCode,
        attendance.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 2. MISSING_PUNCH_OUT
    // ---------------------------------------------------------------------
    const rPunchOut = rules.get('MISSING_PUNCH_OUT')!;
    if (!rPunchOut.enabled) {
      recordOutcome(rPunchOut.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart, winStartKey } = this.windowBounds(now, rPunchOut.observationWindowDays, tz);
      const graceHour = org.workdayEndHour + (rPunchOut.thresholds.graceHoursAfterWorkday ?? 3);
      const minIncomplete = rPunchOut.thresholds.minIncompleteCount ?? 2;
      const found: DetectedAnomalyCandidate[] = [];

      for (const emp of employees) {
        const empIncomplete = attendance.filter((a) => {
          if (a.userId !== emp.id || !a.punchInAt || a.punchOutAt) return false;
          const dateKey = a.attendanceDate.toISOString().slice(0, 10);
          if (dateKey < winStartKey) return false;
          // Exclude active working session on current operational day until workdayEnd + grace passes
          if (dateKey >= todayKey && localHour < graceHour) return false;
          return true;
        });

        if (empIncomplete.length >= Math.max(minIncomplete, rPunchOut.minimumSampleSize)) {
          const meta = empMap.get(emp.id)!;
          const sev: AnomalySeverity =
            empIncomplete.length >= 5 ? 'HIGH' : empIncomplete.length >= 3 ? 'MEDIUM' : 'LOW';
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: meta.teamId,
              employeeId: emp.id,
              customerId: null,
              rule: rPunchOut,
              severity: sev,
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Missing punch-out records for ${meta.name}`,
              summary: `${empIncomplete.length} attendance record(s) for ${meta.name} have a punch-in without a punch-out past workday grace (${graceHour}:00 ${tz}).`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { missingPunchOutCount: empIncomplete.length, unit: 'count' },
              baselineMetric: { threshold: minIncomplete, graceHourLocal: graceHour, unit: 'count' },
              evidence: {
                sampleSize: empIncomplete.length,
                attendanceIds: empIncomplete.slice(0, 10).map((a) => a.id),
                dates: empIncomplete.slice(0, 10).map((a) => a.attendanceDate.toISOString().slice(0, 10)),
              },
              limitations: ['Active current-day shifts inside grace hours are excluded from flagging.'],
              entityKey: `employee:${emp.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rPunchOut.def.ruleCode,
        attendance.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 3. SHORT_RECORDED_WORK_DURATION (excludes HALF_DAY)
    // ---------------------------------------------------------------------
    const rShortDur = rules.get('SHORT_RECORDED_WORK_DURATION')!;
    if (!rShortDur.enabled) {
      recordOutcome(rShortDur.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart, winStartKey } = this.windowBounds(now, rShortDur.observationWindowDays, tz);
      const minDur = rShortDur.thresholds.minDurationMinutes ?? 240;
      const minShort = rShortDur.thresholds.minShortCount ?? 2;
      const found: DetectedAnomalyCandidate[] = [];

      for (const emp of employees) {
        const completed = attendance.filter(
          (a) =>
            a.userId === emp.id &&
            a.punchOutAt !== null &&
            a.totalMinutes !== null &&
            a.status !== AttendanceStatus.HALF_DAY &&
            a.attendanceDate.toISOString().slice(0, 10) >= winStartKey,
        );
        if (completed.length < rShortDur.minimumSampleSize) continue;
        const shortRows = completed.filter((a) => (a.totalMinutes ?? 0) < minDur);
        if (shortRows.length >= minShort) {
          const meta = empMap.get(emp.id)!;
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: meta.teamId,
              employeeId: emp.id,
              customerId: null,
              rule: rShortDur,
              severity: shortRows.length >= minShort + 2 ? 'MEDIUM' : 'LOW',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Short recorded attendance durations for ${meta.name}`,
              summary: `${shortRows.length} of ${completed.length} completed non-HALF_DAY sessions for ${meta.name} were recorded under ${minDur} minutes.`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: {
                shortSessionCount: shortRows.length,
                completedNonHalfDayCount: completed.length,
                unit: 'count',
              },
              baselineMetric: { minDurationMinutes: minDur, minShortCount: minShort, unit: 'minutes' },
              evidence: {
                sampleSize: completed.length,
                attendanceIds: shortRows.slice(0, 10).map((a) => a.id),
                durationsMinutes: shortRows.slice(0, 10).map((a) => a.totalMinutes),
              },
              limitations: [
                'Explicit HALF_DAY entries are excluded; approved leave or early field releases are not stored in the current schema.',
              ],
              entityKey: `employee:${emp.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rShortDur.def.ruleCode,
        attendance.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 4. MISSING_ATTENDANCE_RECORDS (explicitly distinguishes from ABSENT)
    // ---------------------------------------------------------------------
    const rMissingAtt = rules.get('MISSING_ATTENDANCE_RECORDS')!;
    if (!rMissingAtt.enabled) {
      recordOutcome(rMissingAtt.def.ruleCode, 'SKIPPED');
    } else {
      // Evaluate yesterday backwards (never today while shift is ongoing)
      const yesterday = new Date(now.getTime() - 86400_000);
      const { winStart, dayKeys } = this.windowBounds(yesterday, rMissingAtt.observationWindowDays, tz);
      const minMissing = rMissingAtt.thresholds.minMissingDays ?? 3;
      const highMissing = rMissingAtt.thresholds.highMissingDays ?? 5;
      const found: DetectedAnomalyCandidate[] = [];

      if (dayKeys.length >= rMissingAtt.minimumSampleSize) {
        for (const emp of employees) {
          const empCreatedKey = formatDateKeyInTimezone(emp.createdAt, tz);
          const eligibleDays = dayKeys.filter((dk) => dk >= empCreatedKey);
          if (eligibleDays.length < rMissingAtt.minimumSampleSize) continue;

          const recordedKeys = new Set(
            attendance
              .filter((a) => a.userId === emp.id)
              .map((a) => a.attendanceDate.toISOString().slice(0, 10)),
          );
          const missingDays = eligibleDays.filter((dk) => !recordedKeys.has(dk));
          if (missingDays.length >= minMissing) {
            const meta = empMap.get(emp.id)!;
            found.push(
              this.makeCandidate({
                organizationId: org.id,
                teamId: meta.teamId,
                employeeId: emp.id,
                customerId: null,
                rule: rMissingAtt,
                severity: missingDays.length >= highMissing ? 'MEDIUM' : 'LOW',
                detectionMethod: 'DETERMINISTIC_RULE',
                title: `Unlogged attendance days observed for ${meta.name}`,
                summary: `${meta.name} has ${missingDays.length} day(s) without recorded attendance entries across ${eligibleDays.length} observed calendar day(s). Missing logs are distinct from confirmed ABSENT.`,
                observationStart: winStart,
                observationEnd: yesterday,
                observedMetric: {
                  missingDaysCount: missingDays.length,
                  observedDaysCount: eligibleDays.length,
                  unit: 'count',
                },
                baselineMetric: { minMissingDays: minMissing, unit: 'count' },
                evidence: { sampleSize: eligibleDays.length, missingDateKeys: missingDays.slice(0, 10) },
                limitations: [
                  'Weekend schedules, public holidays, and approved leave calendars are not modeled in the database; missing logs must not be treated as misconduct without human review.',
                ],
                entityKey: `employee:${emp.id}`,
              }),
            );
          }
        }
      }
      recordOutcome(
        rMissingAtt.def.ruleCode,
        employees.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 5. ATTENDANCE_RATE_DECLINE (Statistical Baseline: Median + MAD + IQR)
    // ---------------------------------------------------------------------
    const rAttDecline = rules.get('ATTENDANCE_RATE_DECLINE')!;
    if (!rAttDecline.enabled) {
      recordOutcome(rAttDecline.def.ruleCode, 'SKIPPED');
    } else {
      const wDays = rAttDecline.observationWindowDays;
      const minWeeks = rAttDecline.thresholds.minBaselineWeeks ?? 3;
      const dropPp = rAttDecline.thresholds.dropPercentagePoints ?? 15;
      const calcRateForWindow = (startKey: string, endKey: string, userSet?: Set<string>) => {
        const rows = attendance.filter((a) => {
          const dk = a.attendanceDate.toISOString().slice(0, 10);
          return dk >= startKey && dk <= endKey && (!userSet || userSet.has(a.userId));
        });
        if (rows.length < rAttDecline.minimumSampleSize) return null;
        const attended = rows.filter(
          (r) =>
            r.status === AttendanceStatus.PRESENT ||
            r.status === AttendanceStatus.LATE ||
            r.status === AttendanceStatus.HALF_DAY,
        ).length;
        return { rate: Math.round((attended / rows.length) * 1000) / 10, sampleSize: rows.length };
      };

      const found: DetectedAnomalyCandidate[] = [];
      let hadInsufficient = true;

      for (const team of teams) {
        const memberSet = new Set(team.members.map((m) => m.userId));
        const currBounds = this.windowBounds(now, wDays, tz);
        const currStats = calcRateForWindow(currBounds.winStartKey, todayKey, memberSet);
        if (!currStats) continue;

        const baselineRates: number[] = [];
        for (let bIdx = 1; bIdx <= minWeeks + 2; bIdx += 1) {
          const bEnd = new Date(currBounds.winStart.getTime() - ((bIdx - 1) * wDays + 1) * 86400_000);
          const bBounds = this.windowBounds(bEnd, wDays, tz);
          const bEndKey = formatDateKeyInTimezone(bEnd, tz);
          const stats = calcRateForWindow(bBounds.winStartKey, bEndKey, memberSet);
          if (stats) baselineRates.push(stats.rate);
        }

        if (baselineRates.length >= minWeeks) {
          hadInsufficient = false;
          const baselineMedian = computeMedian(baselineRates);
          const ppDrop = Math.round((baselineMedian - currStats.rate) * 10) / 10;
          const evalResult = evaluateBaselineDecline({
            currentValue: currStats.rate,
            baselineSeries: baselineRates,
            minimumSampleSize: minWeeks,
            relativeDropPercentThreshold: Math.max(10, (dropPp / Math.max(1, baselineMedian)) * 100),
            minAbsoluteDrop: dropPp,
          });
          if (evalResult.status === 'ANOMALOUS' && evalResult.severity) {
            found.push(
              this.makeCandidate({
                organizationId: org.id,
                teamId: team.id,
                employeeId: null,
                customerId: null,
                rule: rAttDecline,
                severity: evalResult.severity,
                detectionMethod: 'STATISTICAL_BASELINE',
                title: `Attendance rate decline in ${team.name}`,
                summary: `${team.name}'s attendance rate (${currStats.rate}%) dropped by ${ppDrop} percentage points against the historical ${minWeeks}+ window median (${baselineMedian}%).`,
                observationStart: currBounds.winStart,
                observationEnd: now,
                observedMetric: { attendanceRatePercent: currStats.rate, sampleSize: currStats.sampleSize, unit: 'percent' },
                baselineMetric: {
                  medianPercent: evalResult.baselineMedian,
                  mad: evalResult.mad,
                  q1: evalResult.iqr?.q1 ?? null,
                  q3: evalResult.iqr?.q3 ?? null,
                  modifiedZScore: evalResult.modifiedZScore,
                  unit: 'percent',
                },
                evidence: { baselineWindowRates: baselineRates, percentagePointDrop: ppDrop },
                limitations: ['Evaluated against recorded attendance denominators only.'],
                entityKey: `team:${team.id}`,
              }),
            );
          }
        }
      }
      recordOutcome(
        rAttDecline.def.ruleCode,
        hadInsufficient && found.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 6 & 7. REPEATED_REJECTED_VISITS & HIGH_VISIT_REJECTION_RATE
    // ---------------------------------------------------------------------
    const rRejCount = rules.get('REPEATED_REJECTED_VISITS')!;
    if (!rRejCount.enabled) {
      recordOutcome(rRejCount.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rRejCount.observationWindowDays, tz);
      const minRej = rRejCount.thresholds.minRejectedCount ?? 2;
      const highRej = rRejCount.thresholds.highSeverityCount ?? 4;
      const found: DetectedAnomalyCandidate[] = [];

      for (const emp of employees) {
        const empVisits = visits.filter(
          (v) =>
            v.agentId === emp.id &&
            v.createdAt >= winStart &&
            (v.verificationStatus === VisitVerificationStatus.VERIFIED ||
              v.verificationStatus === VisitVerificationStatus.FLAGGED ||
              v.verificationStatus === VisitVerificationStatus.REJECTED),
        );
        if (empVisits.length < rRejCount.minimumSampleSize) continue;
        const rejected = empVisits.filter(
          (v) => v.verificationStatus === VisitVerificationStatus.REJECTED,
        );
        if (rejected.length >= minRej) {
          const meta = empMap.get(emp.id)!;
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: meta.teamId,
              employeeId: emp.id,
              customerId: null,
              rule: rRejCount,
              severity: rejected.length >= highRej ? 'HIGH' : 'MEDIUM',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Repeated rejected visits for ${meta.name}`,
              summary: `${rejected.length} of ${empVisits.length} reviewed visits for ${meta.name} were explicitly marked REJECTED (PENDING reviews excluded).`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { rejectedCount: rejected.length, reviewedVisits: empVisits.length, unit: 'count' },
              baselineMetric: { minRejectedCount: minRej, unit: 'count' },
              evidence: { sampleSize: empVisits.length, visitIds: rejected.slice(0, 10).map((v) => v.id) },
              limitations: ['Visits with PENDING verification status are excluded.'],
              entityKey: `employee:${emp.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rRejCount.def.ruleCode,
        visits.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    const rRejRate = rules.get('HIGH_VISIT_REJECTION_RATE')!;
    if (!rRejRate.enabled) {
      recordOutcome(rRejRate.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rRejRate.observationWindowDays, tz);
      const maxRate = rRejRate.thresholds.maxRejectionRatePercent ?? 25;
      const highRate = rRejRate.thresholds.highSeverityRatePercent ?? 45;
      const found: DetectedAnomalyCandidate[] = [];

      for (const team of teams) {
        const memberSet = new Set(team.members.map((m) => m.userId));
        const reviewed = visits.filter(
          (v) =>
            memberSet.has(v.agentId) &&
            v.createdAt >= winStart &&
            (v.verificationStatus === VisitVerificationStatus.VERIFIED ||
              v.verificationStatus === VisitVerificationStatus.FLAGGED ||
              v.verificationStatus === VisitVerificationStatus.REJECTED),
        );
        if (reviewed.length < rRejRate.minimumSampleSize) continue;
        const rejected = reviewed.filter(
          (v) => v.verificationStatus === VisitVerificationStatus.REJECTED,
        );
        const rate = Math.round((rejected.length / reviewed.length) * 1000) / 10;
        if (rate >= maxRate) {
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: team.id,
              employeeId: null,
              customerId: null,
              rule: rRejRate,
              severity: rate >= highRate ? 'HIGH' : 'MEDIUM',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Elevated visit rejection rate in ${team.name}`,
              summary: `${team.name} recorded a ${rate}% visit rejection rate (${rejected.length}/${reviewed.length} reviewed visits).`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { rejectionRatePercent: rate, rejectedCount: rejected.length, sampleSize: reviewed.length, unit: 'percent' },
              baselineMetric: { maxRejectionRatePercent: maxRate, unit: 'percent' },
              evidence: { sampleSize: reviewed.length, rejectedVisitIds: rejected.slice(0, 10).map((v) => v.id) },
              limitations: ['Denominator includes only explicitly reviewed visits (VERIFIED, FLAGGED, REJECTED).'],
              entityKey: `team:${team.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rRejRate.def.ruleCode,
        visits.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 8. HIGH_MISSED_VISIT_RATE
    // ---------------------------------------------------------------------
    const rMissed = rules.get('HIGH_MISSED_VISIT_RATE')!;
    if (!rMissed.enabled) {
      recordOutcome(rMissed.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rMissed.observationWindowDays, tz);
      const graceMs = (rMissed.thresholds.scheduledGraceHours ?? 4) * 3600_000;
      const maxMissedRate = rMissed.thresholds.maxMissedRatePercent ?? 20;
      const found: DetectedAnomalyCandidate[] = [];

      for (const team of teams) {
        const memberSet = new Set(team.members.map((m) => m.userId));
        const teamVisits = visits.filter(
          (v) =>
            memberSet.has(v.agentId) &&
            v.createdAt >= winStart &&
            v.status !== VisitStatus.CANCELLED,
        );
        const eligible = teamVisits.filter(
          (v) =>
            v.status === VisitStatus.CHECKED_OUT ||
            v.status === VisitStatus.MISSED ||
            (v.status === VisitStatus.SCHEDULED &&
              v.scheduledAt !== null &&
              v.scheduledAt.getTime() + graceMs < now.getTime()),
        );
        if (eligible.length < rMissed.minimumSampleSize) continue;
        const missedRows = eligible.filter(
          (v) => v.status === VisitStatus.MISSED || v.status === VisitStatus.SCHEDULED,
        );
        const rate = Math.round((missedRows.length / eligible.length) * 1000) / 10;
        if (rate >= maxMissedRate) {
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: team.id,
              employeeId: null,
              customerId: null,
              rule: rMissed,
              severity: rate >= maxMissedRate * 1.75 ? 'HIGH' : 'MEDIUM',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `High missed visit rate in ${team.name}`,
              summary: `${missedRows.length} of ${eligible.length} scheduled/completed visits (${rate}%) were missed or overdue past ${rMissed.thresholds.scheduledGraceHours}h grace in ${team.name}.`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { missedRatePercent: rate, missedCount: missedRows.length, sampleSize: eligible.length, unit: 'percent' },
              baselineMetric: { maxMissedRatePercent: maxMissedRate, unit: 'percent' },
              evidence: { sampleSize: eligible.length, missedVisitIds: missedRows.slice(0, 10).map((v) => v.id) },
              limitations: ['CANCELLED visits are excluded from missed-visit calculations.'],
              entityKey: `team:${team.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rMissed.def.ruleCode,
        visits.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 9. REPEATED_GEOFENCE_VERIFICATION_FAILURE (neutral review signal)
    // ---------------------------------------------------------------------
    const rGeo = rules.get('REPEATED_GEOFENCE_VERIFICATION_FAILURE')!;
    if (!rGeo.enabled) {
      recordOutcome(rGeo.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rGeo.observationWindowDays, tz);
      const minOut = rGeo.thresholds.minOutOfGeofenceCount ?? 3;
      const highOut = rGeo.thresholds.highSeverityCount ?? 5;
      const found: DetectedAnomalyCandidate[] = [];

      for (const emp of employees) {
        const checked = visits.filter(
          (v) =>
            v.agentId === emp.id &&
            v.createdAt >= winStart &&
            (v.status === VisitStatus.CHECKED_IN || v.status === VisitStatus.CHECKED_OUT),
        );
        if (checked.length < rGeo.minimumSampleSize) continue;
        // Skip visits without coordinates: missing location must never be interpreted as geofence failure
        const evaluatedChecked = checked.filter(
          (v) => v.checkInLat !== null && v.checkInLng !== null,
        );
        if (evaluatedChecked.length < rGeo.minimumSampleSize) continue;
        const outRows = evaluatedChecked.filter((v) => !v.isWithinGeofence);
        if (outRows.length >= minOut) {
          const meta = empMap.get(emp.id)!;
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: meta.teamId,
              employeeId: emp.id,
              customerId: null,
              rule: rGeo,
              severity: outRows.length >= highOut ? 'HIGH' : 'MEDIUM',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Repeated out-of-geofence visit check-ins for ${meta.name}`,
              summary: `${outRows.length} of ${checked.length} checked-in visits for ${meta.name} evaluated outside customer geofence boundaries.`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { outOfGeofenceCount: outRows.length, totalCheckedVisits: checked.length, unit: 'count' },
              baselineMetric: { minOutOfGeofenceCount: minOut, unit: 'count' },
              evidence: { sampleSize: checked.length, visitIds: outRows.slice(0, 10).map((v) => v.id) },
              limitations: [
                'Out-of-geofence flags may reflect inaccurate customer pin coordinates, large commercial complexes, or GPS drift and do not indicate location fraud.',
              ],
              entityKey: `employee:${emp.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rGeo.def.ruleCode,
        visits.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 10. INCOMPLETE_VISIT_CHECKOUT
    // ---------------------------------------------------------------------
    const rIncVisit = rules.get('INCOMPLETE_VISIT_CHECKOUT')!;
    if (!rIncVisit.enabled) {
      recordOutcome(rIncVisit.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rIncVisit.observationWindowDays, tz);
      const graceMs = (rIncVisit.thresholds.graceHoursOpen ?? 12) * 3600_000;
      const minInc = rIncVisit.thresholds.minIncompleteCount ?? 1;
      const found: DetectedAnomalyCandidate[] = [];

      for (const emp of employees) {
        const staleOpen = visits.filter(
          (v) =>
            v.agentId === emp.id &&
            v.status === VisitStatus.CHECKED_IN &&
            v.checkedOutAt === null &&
            v.checkedInAt !== null &&
            v.checkedInAt >= winStart &&
            now.getTime() - v.checkedInAt.getTime() >= graceMs,
        );
        if (staleOpen.length >= Math.max(minInc, rIncVisit.minimumSampleSize)) {
          const meta = empMap.get(emp.id)!;
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: meta.teamId,
              employeeId: emp.id,
              customerId: null,
              rule: rIncVisit,
              severity: staleOpen.length >= 4 ? 'HIGH' : staleOpen.length >= 2 ? 'MEDIUM' : 'LOW',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Open visits missing check-out for ${meta.name}`,
              summary: `${staleOpen.length} visit(s) for ${meta.name} remained in CHECKED_IN status beyond ${rIncVisit.thresholds.graceHoursOpen}h without a check-out.`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { incompleteVisitCount: staleOpen.length, unit: 'count' },
              baselineMetric: { graceHoursOpen: rIncVisit.thresholds.graceHoursOpen ?? 12, unit: 'count' },
              evidence: { sampleSize: staleOpen.length, visitIds: staleOpen.slice(0, 10).map((v) => v.id) },
              limitations: ['Active check-ins within the open-visit grace period are excluded.'],
              entityKey: `employee:${emp.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rIncVisit.def.ruleCode,
        visits.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 11. VISIT_COMPLETION_DECLINE (Statistical Baseline)
    // ---------------------------------------------------------------------
    const rVisDecline = rules.get('VISIT_COMPLETION_DECLINE')!;
    if (!rVisDecline.enabled) {
      recordOutcome(rVisDecline.def.ruleCode, 'SKIPPED');
    } else {
      const wDays = rVisDecline.observationWindowDays;
      const minPeriods = rVisDecline.thresholds.minBaselinePeriods ?? 3;
      const dropPct = rVisDecline.thresholds.relativeDropPercent ?? 30;
      const found: DetectedAnomalyCandidate[] = [];
      let hadInsufficient = true;

      for (const team of teams) {
        const memberSet = new Set(team.members.map((m) => m.userId));
        const currBounds = this.windowBounds(now, wDays, tz);
        const currCompleted = visits.filter(
          (v) =>
            memberSet.has(v.agentId) &&
            v.status === VisitStatus.CHECKED_OUT &&
            v.createdAt >= currBounds.winStart &&
            v.createdAt <= now,
        ).length;

        const baselineCounts: number[] = [];
        for (let idx = 1; idx <= minPeriods + 2; idx += 1) {
          const endDt = new Date(currBounds.winStart.getTime() - (idx - 1) * wDays * 86400_000);
          const startDt = new Date(endDt.getTime() - wDays * 86400_000);
          const cnt = visits.filter(
            (v) =>
              memberSet.has(v.agentId) &&
              v.status === VisitStatus.CHECKED_OUT &&
              v.createdAt >= startDt &&
              v.createdAt < endDt,
          ).length;
          if (cnt > 0 || baselineCounts.length > 0) {
            baselineCounts.push(cnt);
          }
        }

        if (baselineCounts.length >= minPeriods) {
          hadInsufficient = false;
          const evalRes = evaluateBaselineDecline({
            currentValue: currCompleted,
            baselineSeries: baselineCounts,
            minimumSampleSize: minPeriods,
            relativeDropPercentThreshold: dropPct,
            minAbsoluteDrop: 2,
          });
          if (evalRes.status === 'ANOMALOUS' && evalRes.severity && (evalRes.baselineMedian ?? 0) >= rVisDecline.minimumSampleSize) {
            found.push(
              this.makeCandidate({
                organizationId: org.id,
                teamId: team.id,
                employeeId: null,
                customerId: null,
                rule: rVisDecline,
                severity: evalRes.severity,
                detectionMethod: 'STATISTICAL_BASELINE',
                title: `Completed visit volume decline in ${team.name}`,
                summary: `${team.name} completed ${currCompleted} visit(s) over ${wDays} days vs historical median of ${evalRes.baselineMedian} (-${evalRes.relativeDropPercent}%).`,
                observationStart: currBounds.winStart,
                observationEnd: now,
                observedMetric: { completedVisits: currCompleted, unit: 'count' },
                baselineMetric: {
                  medianVisits: evalRes.baselineMedian,
                  mad: evalRes.mad,
                  relativeDropPercent: evalRes.relativeDropPercent,
                  modifiedZScore: evalRes.modifiedZScore,
                  unit: 'count',
                },
                evidence: { baselineWindowCounts: baselineCounts },
                limitations: [],
                entityKey: `team:${team.id}`,
              }),
            );
          }
        }
      }
      recordOutcome(
        rVisDecline.def.ruleCode,
        hadInsufficient && found.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 12 & 13 & 14. OVERDUE ASSIGNMENTS RULES
    // ---------------------------------------------------------------------
    const openAssignments = assignments.filter(
      (a) =>
        a.status !== AssignmentStatus.COMPLETED &&
        a.status !== AssignmentStatus.CANCELLED,
    );
    const overdueOpen = openAssignments.filter((a) => a.dueAt !== null && a.dueAt < now);

    // 12. REPEATED_OVERDUE_ASSIGNMENTS
    const rOverdueCount = rules.get('REPEATED_OVERDUE_ASSIGNMENTS')!;
    if (!rOverdueCount.enabled) {
      recordOutcome(rOverdueCount.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rOverdueCount.observationWindowDays, tz);
      const minOv = rOverdueCount.thresholds.minOverdueCount ?? 3;
      const highOv = rOverdueCount.thresholds.highSeverityCount ?? 6;
      const found: DetectedAnomalyCandidate[] = [];

      for (const emp of employees) {
        const empOv = overdueOpen.filter((a) => a.assigneeId === emp.id);
        if (empOv.length >= Math.max(minOv, rOverdueCount.minimumSampleSize)) {
          const meta = empMap.get(emp.id)!;
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: meta.teamId,
              employeeId: emp.id,
              customerId: null,
              rule: rOverdueCount,
              severity: empOv.length >= highOv ? 'HIGH' : 'MEDIUM',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Overdue open assignments for ${meta.name}`,
              summary: `${empOv.length} active non-cancelled assignment(s) assigned to ${meta.name} have passed their due date.`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { overdueCount: empOv.length, unit: 'count' },
              baselineMetric: { minOverdueCount: minOv, unit: 'count' },
              evidence: { sampleSize: empOv.length, assignmentIds: empOv.slice(0, 10).map((a) => a.id) },
              limitations: ['Cancelled assignments are excluded.'],
              entityKey: `employee:${emp.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rOverdueCount.def.ruleCode,
        assignments.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // 13. HIGH_OVERDUE_ASSIGNMENT_RATE
    const rOverdueRate = rules.get('HIGH_OVERDUE_ASSIGNMENT_RATE')!;
    if (!rOverdueRate.enabled) {
      recordOutcome(rOverdueRate.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rOverdueRate.observationWindowDays, tz);
      const maxRate = rOverdueRate.thresholds.maxOverdueRatePercent ?? 25;
      const highRate = rOverdueRate.thresholds.highSeverityRatePercent ?? 45;
      const found: DetectedAnomalyCandidate[] = [];

      for (const team of teams) {
        const memberSet = new Set(team.members.map((m) => m.userId));
        const teamDueAssignments = assignments.filter(
          (a) =>
            a.status !== AssignmentStatus.CANCELLED &&
            a.dueAt !== null &&
            (a.teamId === team.id || (a.assigneeId !== null && memberSet.has(a.assigneeId))),
        );
        if (teamDueAssignments.length < rOverdueRate.minimumSampleSize) continue;
        const teamOverdue = teamDueAssignments.filter(
          (a) => a.status !== AssignmentStatus.COMPLETED && a.dueAt !== null && a.dueAt < now,
        );
        const rate = Math.round((teamOverdue.length / teamDueAssignments.length) * 1000) / 10;
        if (rate >= maxRate) {
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: team.id,
              employeeId: null,
              customerId: null,
              rule: rOverdueRate,
              severity: rate >= highRate ? 'HIGH' : 'MEDIUM',
              detectionMethod: 'DETERMINISTIC_RULE',
              title: `Elevated overdue assignment rate in ${team.name}`,
              summary: `${team.name} has ${teamOverdue.length} of ${teamDueAssignments.length} due-dated assignments (${rate}%) currently overdue.`,
              observationStart: winStart,
              observationEnd: now,
              observedMetric: { overdueRatePercent: rate, overdueCount: teamOverdue.length, sampleSize: teamDueAssignments.length, unit: 'percent' },
              baselineMetric: { maxOverdueRatePercent: maxRate, unit: 'percent' },
              evidence: { sampleSize: teamDueAssignments.length, assignmentIds: teamOverdue.slice(0, 10).map((a) => a.id) },
              limitations: ['Excludes assignments without a dueAt deadline or with status CANCELLED.'],
              entityKey: `team:${team.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rOverdueRate.def.ruleCode,
        assignments.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // 14. HIGH_PRIORITY_ASSIGNMENT_OVERDUE
    const rHighPri = rules.get('HIGH_PRIORITY_ASSIGNMENT_OVERDUE')!;
    if (!rHighPri.enabled) {
      recordOutcome(rHighPri.def.ruleCode, 'SKIPPED');
    } else {
      const { winStart } = this.windowBounds(now, rHighPri.observationWindowDays, tz);
      const minHp = rHighPri.thresholds.minOverdueHighPriorityCount ?? 1;
      const found: DetectedAnomalyCandidate[] = [];

      const byTeam = new Map<string, typeof overdueOpen>();
      for (const asn of overdueOpen) {
        if (asn.priority !== AssignmentPriority.HIGH && asn.priority !== AssignmentPriority.URGENT) {
          continue;
        }
        const tId = asn.teamId ?? (asn.assigneeId ? empMap.get(asn.assigneeId)?.teamId ?? null : null);
        const key = tId ?? '__org__';
        const arr = byTeam.get(key) ?? [];
        arr.push(asn);
        byTeam.set(key, arr);
      }

      for (const [key, list] of byTeam.entries()) {
        if (list.length < Math.max(minHp, rHighPri.minimumSampleSize)) continue;
        const hasUrgent = list.some((a) => a.priority === AssignmentPriority.URGENT);
        const teamId = key === '__org__' ? null : key;
        const teamName = teamId ? teamMap.get(teamId)?.name ?? 'Team' : org.name;
        found.push(
          this.makeCandidate({
            organizationId: org.id,
            teamId,
            employeeId: null,
            customerId: null,
            rule: rHighPri,
            severity: hasUrgent || list.length >= 3 ? 'HIGH' : 'MEDIUM',
            detectionMethod: 'DETERMINISTIC_RULE',
            title: `Overdue HIGH/URGENT assignments in ${teamName}`,
            summary: `${list.length} HIGH or URGENT priority assignment(s) in ${teamName} remain open past their deadline.`,
            observationStart: winStart,
            observationEnd: now,
            observedMetric: { overdueHighPriorityCount: list.length, urgentCount: list.filter((a) => a.priority === 'URGENT').length, unit: 'count' },
            baselineMetric: { minThreshold: minHp, unit: 'count' },
            evidence: { sampleSize: list.length, assignmentIds: list.slice(0, 10).map((a) => a.id) },
            limitations: [],
            entityKey: teamId ? `team:${teamId}` : `org:${org.id}`,
          }),
        );
      }
      recordOutcome(
        rHighPri.def.ruleCode,
        assignments.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 15. ASSIGNMENT_COMPLETION_DECLINE (Statistical, uses completedAt ONLY)
    // ---------------------------------------------------------------------
    const rAsnDecline = rules.get('ASSIGNMENT_COMPLETION_DECLINE')!;
    if (!rAsnDecline.enabled) {
      recordOutcome(rAsnDecline.def.ruleCode, 'SKIPPED');
    } else {
      const wDays = rAsnDecline.observationWindowDays;
      const minPeriods = rAsnDecline.thresholds.minBaselinePeriods ?? 3;
      const dropPct = rAsnDecline.thresholds.relativeDropPercent ?? 25;
      const found: DetectedAnomalyCandidate[] = [];
      let hadInsufficient = true;

      for (const team of teams) {
        const memberSet = new Set(team.members.map((m) => m.userId));
        const currBounds = this.windowBounds(now, wDays, tz);
        const currDone = assignments.filter(
          (a) =>
            a.status === AssignmentStatus.COMPLETED &&
            a.completedAt !== null &&
            a.completedAt >= currBounds.winStart &&
            a.completedAt <= now &&
            (a.teamId === team.id || (a.assigneeId !== null && memberSet.has(a.assigneeId))),
        ).length;

        const baselineDone: number[] = [];
        for (let idx = 1; idx <= minPeriods + 2; idx += 1) {
          const endDt = new Date(currBounds.winStart.getTime() - (idx - 1) * wDays * 86400_000);
          const startDt = new Date(endDt.getTime() - wDays * 86400_000);
          const cnt = assignments.filter(
            (a) =>
              a.status === AssignmentStatus.COMPLETED &&
              a.completedAt !== null &&
              a.completedAt >= startDt &&
              a.completedAt < endDt &&
              (a.teamId === team.id || (a.assigneeId !== null && memberSet.has(a.assigneeId))),
          ).length;
          if (cnt > 0 || baselineDone.length > 0) baselineDone.push(cnt);
        }

        if (baselineDone.length >= minPeriods) {
          hadInsufficient = false;
          const evalRes = evaluateBaselineDecline({
            currentValue: currDone,
            baselineSeries: baselineDone,
            minimumSampleSize: minPeriods,
            relativeDropPercentThreshold: dropPct,
            minAbsoluteDrop: 2,
          });
          if (evalRes.status === 'ANOMALOUS' && evalRes.severity && (evalRes.baselineMedian ?? 0) >= rAsnDecline.minimumSampleSize) {
            found.push(
              this.makeCandidate({
                organizationId: org.id,
                teamId: team.id,
                employeeId: null,
                customerId: null,
                rule: rAsnDecline,
                severity: evalRes.severity,
                detectionMethod: 'STATISTICAL_BASELINE',
                title: `Assignment completion decline in ${team.name}`,
                summary: `${team.name} completed ${currDone} assignment(s) via verified completedAt timestamps vs historical median of ${evalRes.baselineMedian} (-${evalRes.relativeDropPercent}%).`,
                observationStart: currBounds.winStart,
                observationEnd: now,
                observedMetric: { completedAssignments: currDone, unit: 'count' },
                baselineMetric: {
                  medianCompleted: evalRes.baselineMedian,
                  mad: evalRes.mad,
                  relativeDropPercent: evalRes.relativeDropPercent,
                  unit: 'count',
                },
                evidence: { baselineWindowCompleted: baselineDone },
                limitations: ['Measured strictly by persisted completedAt timestamps.'],
                entityKey: `team:${team.id}`,
              }),
            );
          }
        }
      }
      recordOutcome(
        rAsnDecline.def.ruleCode,
        hadInsufficient && found.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 16. WORKLOAD_IMBALANCE (within same team only)
    // ---------------------------------------------------------------------
    const rWorkload = rules.get('WORKLOAD_IMBALANCE')!;
    if (!rWorkload.enabled) {
      recordOutcome(rWorkload.def.ruleCode, 'SKIPPED');
    } else {
      const minAgents = rWorkload.thresholds.minTeamAgents ?? 3;
      const maxRatio = rWorkload.thresholds.maxOverMedianRatio ?? 2.0;
      const found: DetectedAnomalyCandidate[] = [];
      let hadEligibleTeam = false;

      for (const team of teams) {
        if (team.members.length < minAgents) continue;
        const counts = team.members.map((m) => ({
          userId: m.userId,
          count: openAssignments.filter((a) => a.assigneeId === m.userId).length,
        }));
        const totalOpen = counts.reduce((acc, c) => acc + c.count, 0);
        if (totalOpen < rWorkload.minimumSampleSize) continue;
        hadEligibleTeam = true;

        const values = counts.map((c) => c.count);
        const med = computeMedian(values);
        const maxEntry = counts.reduce((best, cur) => (cur.count > best.count ? cur : best), counts[0]!);
        const minEntry = counts.reduce((low, cur) => (cur.count < low.count ? cur : low), counts[0]!);

        const effectiveMed = Math.max(1, med);
        const ratio = Math.round((maxEntry.count / effectiveMed) * 100) / 100;

        if (ratio >= maxRatio && maxEntry.count - minEntry.count >= 3) {
          const topName = empMap.get(maxEntry.userId)?.name ?? 'Employee';
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: team.id,
              employeeId: null,
              customerId: null,
              rule: rWorkload,
              severity: ratio >= 3.0 ? 'MEDIUM' : 'LOW',
              detectionMethod: 'STATISTICAL_BASELINE',
              title: `Open assignment imbalance in ${team.name}`,
              summary: `In ${team.name}, active open assignments range from ${minEntry.count} to ${maxEntry.count} (${topName}), representing ${ratio}x the team median (${med}).`,
              observationStart: now,
              observationEnd: now,
              observedMetric: { maxOpenAssignments: maxEntry.count, ratioToTeamMedian: ratio, unit: 'count' },
              baselineMetric: { teamMedianOpenAssignments: med, minOpenAssignments: minEntry.count, teamAgentCount: team.members.length, unit: 'count' },
              evidence: { sampleSize: totalOpen, teamMemberCount: team.members.length },
              limitations: ['Compares active FIELD_AGENT members within the same team only; does not account for task complexity.'],
              entityKey: `team:${team.id}`,
            }),
          );
        }
      }
      recordOutcome(
        rWorkload.def.ruleCode,
        !hadEligibleTeam && found.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    // ---------------------------------------------------------------------
    // 17. CUSTOMER_ACTIVITY_DECLINE (requires prior customer baseline)
    // ---------------------------------------------------------------------
    const rCust = rules.get('CUSTOMER_ACTIVITY_DECLINE')!;
    if (!rCust.enabled) {
      recordOutcome(rCust.def.ruleCode, 'SKIPPED');
    } else {
      const wDays = rCust.observationWindowDays;
      const minBase = Math.max(rCust.minimumSampleSize, rCust.thresholds.minBaselineVisits ?? 4);
      const dropPct = rCust.thresholds.relativeDropPercent ?? 50;
      const currStart = new Date(now.getTime() - wDays * 86400_000);
      const prevStart = new Date(currStart.getTime() - wDays * 86400_000);
      const found: DetectedAnomalyCandidate[] = [];
      let hadBaselineCust = false;

      for (const [custId, custName] of custMap.entries()) {
        const prevCount = visits.filter(
          (v) =>
            v.customerId === custId &&
            v.status !== VisitStatus.CANCELLED &&
            v.createdAt >= prevStart &&
            v.createdAt < currStart,
        ).length;
        if (prevCount < minBase) continue;
        hadBaselineCust = true;

        const currCount = visits.filter(
          (v) =>
            v.customerId === custId &&
            v.status !== VisitStatus.CANCELLED &&
            v.createdAt >= currStart &&
            v.createdAt <= now,
        ).length;

        const relDrop = Math.round(((prevCount - currCount) / prevCount) * 1000) / 10;
        if (relDrop >= dropPct) {
          found.push(
            this.makeCandidate({
              organizationId: org.id,
              teamId: null,
              employeeId: null,
              customerId: custId,
              rule: rCust,
              severity: relDrop >= 75 ? 'MEDIUM' : 'LOW',
              detectionMethod: 'STATISTICAL_BASELINE',
              title: `Visit activity decline at ${custName}`,
              summary: `Recorded visits for ${custName} dropped from ${prevCount} in the prior ${wDays}-day period to ${currCount} (-${relDrop}%).`,
              observationStart: currStart,
              observationEnd: now,
              observedMetric: { currentPeriodVisits: currCount, relativeDropPercent: relDrop, unit: 'count' },
              baselineMetric: { priorPeriodVisits: prevCount, thresholdDropPercent: dropPct, unit: 'count' },
              evidence: { sampleSize: prevCount },
              limitations: ['Evaluated only for customers with >= baseline visits in the prior window; formal customer visit SLA contracts are not configured.'],
              entityKey: `customer:${custId}`,
            }),
          );
        }
      }
      recordOutcome(
        rCust.def.ruleCode,
        !hadBaselineCust && found.length === 0 ? 'INSUFFICIENT_DATA' : 'EVALUATED',
        found,
      );
    }

    return {
      organizationId: org.id,
      evaluatedRuleCount,
      skippedCount,
      insufficientDataCount,
      candidates,
      ruleOutcomes,
    };
  }

  private windowBounds(now: Date, days: number, tz: string) {
    const winStart = new Date(now.getTime() - (days - 1) * 86400_000);
    const winStartKey = formatDateKeyInTimezone(winStart, tz);
    const dayKeys: string[] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      dayKeys.push(formatDateKeyInTimezone(new Date(now.getTime() - i * 86400_000), tz));
    }
    return { winStart, winStartKey, dayKeys };
  }

  private dateOnlyUtc(dt: Date): Date {
    return new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
  }

  private getLocalHour(dt: Date, tz: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(dt);
    return Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  }

  private makeCandidate(params: {
    organizationId: string;
    teamId: string | null;
    employeeId: string | null;
    customerId: string | null;
    rule: EffectiveRuleConfig;
    severity: AnomalySeverity;
    detectionMethod: AnomalyDetectionMethod;
    title: string;
    summary: string;
    observationStart: Date;
    observationEnd: Date;
    observedMetric: Record<string, unknown>;
    baselineMetric: Record<string, unknown> | null;
    evidence: Record<string, unknown>;
    limitations: string[];
    entityKey: string;
  }): DetectedAnomalyCandidate {
    const fingerprint = `${params.organizationId}:${params.rule.def.ruleCode}:${params.entityKey}`;
    const evidenceHash = createHash('sha256')
      .update(
        JSON.stringify({
          ruleVersion: params.rule.version,
          severity: params.severity,
          observedMetric: params.observedMetric,
          baselineMetric: params.baselineMetric,
          evidence: params.evidence,
        }),
      )
      .digest('hex');

    return {
      organizationId: params.organizationId,
      teamId: params.teamId,
      employeeId: params.employeeId,
      customerId: params.customerId,
      ruleCode: params.rule.def.ruleCode,
      ruleVersion: params.rule.version,
      category: params.rule.def.category,
      severity: params.severity,
      detectionMethod: params.detectionMethod,
      title: params.title.slice(0, 200),
      summary: params.summary,
      observationStart: params.observationStart,
      observationEnd: params.observationEnd,
      observedMetric: params.observedMetric,
      baselineMetric: params.baselineMetric,
      evidence: params.evidence,
      limitations: params.limitations,
      fingerprint,
      evidenceHash,
    };
  }
}
