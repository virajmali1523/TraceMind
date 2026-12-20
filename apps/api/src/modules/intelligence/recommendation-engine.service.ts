import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AnomalyStatus,
  AssignmentStatus,
  RecommendationCategory,
  RecommendationPriority,
  VisitStatus,
} from '@prisma/client';
import type { RecommendationMetricReference } from '@tracemind/shared-types';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls } from '@/database/rls.util';
import {
  mapAnomalySeverityToPriority,
  RECOMMENDATION_RULE_DEFINITIONS,
  type RecommendationRuleCode,
  type RecommendationRuleDefinition,
} from './recommendation-rule-registry';

export interface RecommendationCandidate {
  organizationId: string;
  teamId: string | null;
  employeeId: string | null;
  customerId: string | null;
  sourceAnomalyId: string | null;
  ruleCode: RecommendationRuleCode;
  ruleVersion: number;
  category: RecommendationCategory;
  priority: RecommendationPriority;
  title: string;
  summary: string;
  suggestedActionType: string;
  suggestedActions: string[];
  metricReferences: RecommendationMetricReference[];
  evidence: Record<string, unknown>;
  limitations: string[];
  reportingPeriodStart: Date;
  reportingPeriodEnd: Date;
  fingerprint: string;
  evidenceHash: string;
  expiresAt: Date;
}

export interface RecommendationEvaluationSummary {
  organizationId: string;
  evaluatedRuleCount: number;
  skippedCount: number;
  activeFingerprintSet: Set<string>;
  candidates: RecommendationCandidate[];
}

const ANOMALY_TO_REC_RULE: Record<string, RecommendationRuleCode> = {
  REPEATED_LATE_ATTENDANCE: 'REVIEW_REPEATED_LATE_ATTENDANCE',
  MISSING_PUNCH_OUT: 'REVIEW_INCOMPLETE_ATTENDANCE',
  MISSING_ATTENDANCE_RECORDS: 'REVIEW_ATTENDANCE_RECORD_GAPS',
  ATTENDANCE_RATE_DECLINE: 'REVIEW_ATTENDANCE_TRENDS',
  REPEATED_REJECTED_VISITS: 'REVIEW_REPEATED_VISIT_REJECTIONS',
  HIGH_MISSED_VISIT_RATE: 'REVIEW_MISSED_VISITS',
  HIGH_VISIT_REJECTION_RATE: 'REVIEW_VISIT_VERIFICATION_ISSUES',
  REPEATED_GEOFENCE_VERIFICATION_FAILURE: 'REVIEW_VISIT_VERIFICATION_ISSUES',
  INCOMPLETE_VISIT_CHECKOUT: 'REVIEW_INCOMPLETE_VISITS',
  VISIT_COMPLETION_DECLINE: 'REVIEW_VISIT_COMPLETION_DECLINE',
  REPEATED_OVERDUE_ASSIGNMENTS: 'REVIEW_OVERDUE_ASSIGNMENTS',
  HIGH_OVERDUE_ASSIGNMENT_RATE: 'REVIEW_OVERDUE_ASSIGNMENTS',
  HIGH_PRIORITY_ASSIGNMENT_OVERDUE: 'REVIEW_HIGH_PRIORITY_OVERDUE_ASSIGNMENTS',
  ASSIGNMENT_COMPLETION_DECLINE: 'REVIEW_ASSIGNMENT_COMPLETION_DECLINE',
  WORKLOAD_IMBALANCE: 'REVIEW_ASSIGNMENT_WORKLOAD_DISTRIBUTION',
  CUSTOMER_ACTIVITY_DECLINE: 'REVIEW_CUSTOMER_ENGAGEMENT_DECLINE',
};

const HYGIENE_ANOMALY_RULES = new Set([
  'MISSING_PUNCH_OUT',
  'INCOMPLETE_VISIT_CHECKOUT',
  'MISSING_ATTENDANCE_RECORDS',
]);

@Injectable()
export class RecommendationEngineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async evaluateOrganization(params: {
    organizationId: string;
    now?: Date;
  }): Promise<RecommendationEvaluationSummary> {
    const now = params.now ?? new Date();
    const org = await this.prisma.organization.findFirst({
      where: { id: params.organizationId, deletedAt: null, isActive: true },
      select: { id: true, name: true, timezone: true },
    });
    if (!org) {
      return {
        organizationId: params.organizationId,
        evaluatedRuleCount: 0,
        skippedCount: RECOMMENDATION_RULE_DEFINITIONS.length,
        activeFingerprintSet: new Set<string>(),
        candidates: [],
      };
    }

    const ttlDaysDefault = this.configService.get<number>('intelligence.recommendationTtlDays', 14);
    const lookback14d = new Date(now.getTime() - 14 * 86400_000);

    const [activeAnomalies, missedVisits14d, overdueCustAssignments] = await Promise.all([
      withPrismaRls(
        this.prisma,
        { organizationId: org.id, role: 'SYSTEM_WORKER' },
        (db) =>
          db.operationalAnomaly.findMany({
            where: {
              organizationId: org.id,
              status: {
                in: [AnomalyStatus.OPEN, AnomalyStatus.ACKNOWLEDGED, AnomalyStatus.UNDER_REVIEW],
              },
            },
            include: {
              team: { select: { name: true } },
              employee: { select: { firstName: true, lastName: true } },
              customer: { select: { name: true } },
            },
            orderBy: [{ severity: 'desc' }, { lastDetectedAt: 'desc' }],
            take: 150,
          }),
      ),
      this.prisma.visit.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          createdAt: { gte: lookback14d, lte: now },
          OR: [
            { status: VisitStatus.MISSED },
            {
              status: VisitStatus.SCHEDULED,
              scheduledAt: { lt: new Date(now.getTime() - 4 * 3600_000) },
            },
          ],
        },
        select: {
          id: true,
          customerId: true,
          customer: { select: { name: true } },
        },
      }),
      this.prisma.assignment.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          status: {
            in: [AssignmentStatus.PENDING, AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS],
          },
          dueAt: { lt: now },
        },
        select: {
          id: true,
          customerId: true,
          teamId: true,
          customer: { select: { name: true } },
        },
      }),
    ]);

    const ruleMap = new Map<RecommendationRuleCode, RecommendationRuleDefinition>(
      RECOMMENDATION_RULE_DEFINITIONS.map((r) => [r.ruleCode, r]),
    );
    const byFingerprint = new Map<string, RecommendationCandidate>();

    const registerCandidate = (cand: RecommendationCandidate) => {
      const prev = byFingerprint.get(cand.fingerprint);
      if (!prev) {
        byFingerprint.set(cand.fingerprint, cand);
        return;
      }
      const rank: Record<RecommendationPriority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };
      if (rank[cand.priority] > rank[prev.priority]) {
        byFingerprint.set(cand.fingerprint, cand);
      }
    };

    // -----------------------------------------------------------------------
    // 1..14: Persisted Anomaly-Backed Recommendations (reuse existing findings)
    // -----------------------------------------------------------------------
    for (const anom of activeAnomalies) {
      const recCode = ANOMALY_TO_REC_RULE[anom.ruleCode];
      if (!recCode) continue;
      const ruleDef = ruleMap.get(recCode);
      if (!ruleDef) continue;

      const scopeLabel =
        anom.employee
          ? `${anom.employee.firstName} ${anom.employee.lastName}`
          : anom.customer?.name ?? anom.team?.name ?? org.name;

      const metricRefs = this.buildBoundMetricReferences({
        observedMetric: (anom.observedMetric as Record<string, unknown>) ?? {},
        baselineMetric: (anom.baselineMetric as Record<string, unknown> | null) ?? null,
        scopeLabel,
        periodStart: anom.observationStart,
        periodEnd: anom.observationEnd,
      });
      if (metricRefs.length === 0) continue;

      const entityKey = anom.employeeId
        ? `employee:${anom.employeeId}`
        : anom.customerId
          ? `customer:${anom.customerId}`
          : anom.teamId
            ? `team:${anom.teamId}`
            : `org:${org.id}`;

      const priority =
        recCode === 'REVIEW_ATTENDANCE_RECORD_GAPS' && anom.severity === 'HIGH'
          ? 'MEDIUM'
          : mapAnomalySeverityToPriority(anom.severity, anom.occurrenceCount);

      const ttlDays = Math.min(ttlDaysDefault, ruleDef.defaultTtlDays);
      const expiresAt = new Date(now.getTime() + ttlDays * 86400_000);

      const evidencePayload: Record<string, unknown> = {
        suggestedActionType: ruleDef.suggestedActionType,
        sourceAnomalyId: anom.id,
        sourceAnomalyRuleCode: anom.ruleCode,
        sourceAnomalySeverity: anom.severity,
        occurrenceCount: anom.occurrenceCount,
        metricReferences: metricRefs,
        sourceEvidence: anom.evidence,
      };

      const limitations = Array.isArray(anom.limitations)
        ? (anom.limitations as unknown[]).map(String)
        : [];
      if (recCode === 'REVIEW_ATTENDANCE_RECORD_GAPS' && limitations.length === 0) {
        limitations.push(
          'Leave calendars and public holidays are not stored in the schema; unlogged days are not confirmed misconduct.',
        );
      }

      registerCandidate(
        this.makeCandidate({
          organizationId: org.id,
          teamId: anom.teamId,
          employeeId: anom.employeeId,
          customerId: anom.customerId,
          sourceAnomalyId: anom.id,
          ruleDef,
          priority,
          title: `${ruleDef.name}: ${scopeLabel}`.slice(0, 200),
          summary: `${anom.summary} Suggested review focus: ${ruleDef.description}`,
          suggestedActions: ruleDef.defaultSuggestedActions,
          metricReferences: metricRefs,
          evidence: evidencePayload,
          limitations,
          reportingPeriodStart: anom.observationStart,
          reportingPeriodEnd: anom.observationEnd,
          entityKey,
          expiresAt,
        }),
      );
    }

    // -----------------------------------------------------------------------
    // 15. REVIEW_MISSED_CUSTOMER_ENGAGEMENTS
    // -----------------------------------------------------------------------
    const rMissedCust = ruleMap.get('REVIEW_MISSED_CUSTOMER_ENGAGEMENTS')!;
    const custEngagementCounts = new Map<
      string,
      { name: string; missedVisits: number; overdueTasks: number; visitIds: string[]; taskIds: string[] }
    >();
    for (const v of missedVisits14d) {
      const entry = custEngagementCounts.get(v.customerId) ?? {
        name: v.customer?.name ?? 'Customer',
        missedVisits: 0,
        overdueTasks: 0,
        visitIds: [],
        taskIds: [],
      };
      entry.missedVisits += 1;
      if (entry.visitIds.length < 8) entry.visitIds.push(v.id);
      custEngagementCounts.set(v.customerId, entry);
    }
    for (const a of overdueCustAssignments) {
      const entry = custEngagementCounts.get(a.customerId) ?? {
        name: a.customer?.name ?? 'Customer',
        missedVisits: 0,
        overdueTasks: 0,
        visitIds: [],
        taskIds: [],
      };
      entry.overdueTasks += 1;
      if (entry.taskIds.length < 8) entry.taskIds.push(a.id);
      custEngagementCounts.set(a.customerId, entry);
    }

    for (const [custId, stats] of custEngagementCounts.entries()) {
      const totalIssues = stats.missedVisits + stats.overdueTasks;
      if (totalIssues < rMissedCust.minimumSampleSize) continue;

      const metricRefs: RecommendationMetricReference[] = [
        ...(stats.missedVisits > 0
          ? [
              {
                metricKey: 'missedScheduledVisits',
                label: 'Missed/Overdue Scheduled Visits',
                observedValue: stats.missedVisits,
                baselineOrThreshold: rMissedCust.minimumSampleSize,
                unit: 'count',
                scopeLabel: stats.name,
                periodStart: lookback14d.toISOString().slice(0, 10),
                periodEnd: now.toISOString().slice(0, 10),
              },
            ]
          : []),
        ...(stats.overdueTasks > 0
          ? [
              {
                metricKey: 'overdueCustomerAssignments',
                label: 'Overdue Customer Assignments',
                observedValue: stats.overdueTasks,
                baselineOrThreshold: rMissedCust.minimumSampleSize,
                unit: 'count',
                scopeLabel: stats.name,
                periodStart: lookback14d.toISOString().slice(0, 10),
                periodEnd: now.toISOString().slice(0, 10),
              },
            ]
          : []),
      ];

      const priority: RecommendationPriority = totalIssues >= 4 ? 'HIGH' : 'MEDIUM';
      const expiresAt = new Date(
        now.getTime() + Math.min(ttlDaysDefault, rMissedCust.defaultTtlDays) * 86400_000,
      );

      registerCandidate(
        this.makeCandidate({
          organizationId: org.id,
          teamId: null,
          employeeId: null,
          customerId: custId,
          sourceAnomalyId: null,
          ruleDef: rMissedCust,
          priority,
          title: `Review missed customer engagements for ${stats.name}`.slice(0, 200),
          summary: `${stats.name} recorded ${stats.missedVisits} missed/overdue scheduled visit(s) and ${stats.overdueTasks} overdue assignment(s) across the active 14-day review window.`,
          suggestedActions: rMissedCust.defaultSuggestedActions,
          metricReferences: metricRefs,
          evidence: {
            suggestedActionType: rMissedCust.suggestedActionType,
            sampleSize: totalIssues,
            missedVisitIds: stats.visitIds,
            overdueAssignmentIds: stats.taskIds,
            metricReferences: metricRefs,
          },
          limitations: ['Evaluated strictly from explicitly scheduled visits and due-dated assignments; customer SLA cadence contracts are not stored.'],
          reportingPeriodStart: lookback14d,
          reportingPeriodEnd: now,
          entityKey: `customer:${custId}`,
          expiresAt,
        }),
      );
    }

    // -----------------------------------------------------------------------
    // 16. REVIEW_TEAM_OPERATIONAL_TRENDS (Cross-category synthesis per team)
    // -----------------------------------------------------------------------
    const rTeamTrends = ruleMap.get('REVIEW_TEAM_OPERATIONAL_TRENDS')!;
    const anomaliesByTeam = new Map<
      string,
      { teamName: string; categories: Set<string>; anomalyIds: string[]; hasHigh: boolean }
    >();
    for (const anom of activeAnomalies) {
      if (!anom.teamId) continue;
      const entry = anomaliesByTeam.get(anom.teamId) ?? {
        teamName: anom.team?.name ?? 'Team',
        categories: new Set<string>(),
        anomalyIds: [],
        hasHigh: false,
      };
      entry.categories.add(anom.category);
      entry.anomalyIds.push(anom.id);
      if (anom.severity === 'HIGH') entry.hasHigh = true;
      anomaliesByTeam.set(anom.teamId, entry);
    }

    for (const [teamId, info] of anomaliesByTeam.entries()) {
      if (info.categories.size < 2 || info.anomalyIds.length < rTeamTrends.minimumSampleSize) {
        continue;
      }
      const metricRefs: RecommendationMetricReference[] = [
        {
          metricKey: 'distinctAnomalyCategories',
          label: 'Active Operational Categories Flagged',
          observedValue: info.categories.size,
          baselineOrThreshold: 2,
          unit: 'categories',
          scopeLabel: info.teamName,
          periodStart: lookback14d.toISOString().slice(0, 10),
          periodEnd: now.toISOString().slice(0, 10),
        },
        {
          metricKey: 'activeTeamAnomalies',
          label: 'Active Open Team Anomalies',
          observedValue: info.anomalyIds.length,
          baselineOrThreshold: rTeamTrends.minimumSampleSize,
          unit: 'count',
          scopeLabel: info.teamName,
          periodStart: lookback14d.toISOString().slice(0, 10),
          periodEnd: now.toISOString().slice(0, 10),
        },
      ];
      const priority: RecommendationPriority =
        info.hasHigh || info.categories.size >= 3 ? 'HIGH' : 'MEDIUM';
      const expiresAt = new Date(
        now.getTime() + Math.min(ttlDaysDefault, rTeamTrends.defaultTtlDays) * 86400_000,
      );

      registerCandidate(
        this.makeCandidate({
          organizationId: org.id,
          teamId,
          employeeId: null,
          customerId: null,
          sourceAnomalyId: info.anomalyIds[0] ?? null,
          ruleDef: rTeamTrends,
          priority,
          title: `Review compound operational signals in ${info.teamName}`.slice(0, 200),
          summary: `${info.teamName} currently shows ${info.anomalyIds.length} active anomaly signals spanning ${info.categories.size} categories (${Array.from(info.categories).join(', ')}).`,
          suggestedActions: rTeamTrends.defaultSuggestedActions,
          metricReferences: metricRefs,
          evidence: {
            suggestedActionType: rTeamTrends.suggestedActionType,
            categories: Array.from(info.categories),
            anomalyIds: info.anomalyIds.slice(0, 10),
            metricReferences: metricRefs,
          },
          limitations: ['Synthesizes currently open anomalies only; does not assign team performance scores.'],
          reportingPeriodStart: lookback14d,
          reportingPeriodEnd: now,
          entityKey: `team:${teamId}`,
          expiresAt,
        }),
      );
    }

    // -----------------------------------------------------------------------
    // 17. REVIEW_OPERATIONAL_DATA_QUALITY (Org-level logging completeness)
    // -----------------------------------------------------------------------
    const rDataQuality = ruleMap.get('REVIEW_OPERATIONAL_DATA_QUALITY')!;
    const hygieneAnomalies = activeAnomalies.filter((a) => HYGIENE_ANOMALY_RULES.has(a.ruleCode));
    if (hygieneAnomalies.length >= rDataQuality.minimumSampleSize) {
      const metricRefs: RecommendationMetricReference[] = [
        {
          metricKey: 'openLoggingHygieneAnomalies',
          label: 'Open Attendance/Visit Logging Hygiene Anomalies',
          observedValue: hygieneAnomalies.length,
          baselineOrThreshold: rDataQuality.minimumSampleSize,
          unit: 'count',
          scopeLabel: org.name,
          periodStart: lookback14d.toISOString().slice(0, 10),
          periodEnd: now.toISOString().slice(0, 10),
        },
      ];
      const priority: RecommendationPriority = hygieneAnomalies.length >= 5 ? 'HIGH' : 'MEDIUM';
      const expiresAt = new Date(
        now.getTime() + Math.min(ttlDaysDefault, rDataQuality.defaultTtlDays) * 86400_000,
      );

      registerCandidate(
        this.makeCandidate({
          organizationId: org.id,
          teamId: null,
          employeeId: null,
          customerId: null,
          sourceAnomalyId: hygieneAnomalies[0]?.id ?? null,
          ruleDef: rDataQuality,
          priority,
          title: `Review attendance & visit logging completeness in ${org.name}`.slice(0, 200),
          summary: `${hygieneAnomalies.length} active logging completeness anomalies (missing punch-outs, open check-outs, or unlogged days) may reduce reporting completeness across ${org.name}.`,
          suggestedActions: rDataQuality.defaultSuggestedActions,
          metricReferences: metricRefs,
          evidence: {
            suggestedActionType: rDataQuality.suggestedActionType,
            hygieneAnomalyIds: hygieneAnomalies.slice(0, 10).map((a) => a.id),
            ruleBreakdown: Array.from(new Set(hygieneAnomalies.map((a) => a.ruleCode))),
            metricReferences: metricRefs,
          },
          limitations: ['Reflects operational record completeness only; missing records do not imply employee misconduct.'],
          reportingPeriodStart: lookback14d,
          reportingPeriodEnd: now,
          entityKey: `org:${org.id}`,
          expiresAt,
        }),
      );
    }

    const candidates = Array.from(byFingerprint.values());
    return {
      organizationId: org.id,
      evaluatedRuleCount: RECOMMENDATION_RULE_DEFINITIONS.length,
      skippedCount: 0,
      activeFingerprintSet: new Set(candidates.map((c) => c.fingerprint)),
      candidates,
    };
  }

  private buildBoundMetricReferences(params: {
    observedMetric: Record<string, unknown>;
    baselineMetric: Record<string, unknown> | null;
    scopeLabel: string;
    periodStart: Date;
    periodEnd: Date;
  }): RecommendationMetricReference[] {
    const unit =
      typeof params.observedMetric.unit === 'string' ? params.observedMetric.unit : 'count';
    const startKey = params.periodStart.toISOString().slice(0, 10);
    const endKey = params.periodEnd.toISOString().slice(0, 10);
    const refs: RecommendationMetricReference[] = [];

    let baselineNum: number | null = null;
    if (params.baselineMetric) {
      for (const [k, v] of Object.entries(params.baselineMetric)) {
        if (k !== 'unit' && typeof v === 'number' && Number.isFinite(v)) {
          baselineNum = v;
          break;
        }
      }
    }

    for (const [k, v] of Object.entries(params.observedMetric)) {
      if (k === 'unit' || typeof v !== 'number' || !Number.isFinite(v)) continue;
      const label = k
        .replace(/([A-Z])/g, ' $1')
        .replace(/^./, (c) => c.toUpperCase())
        .trim();
      refs.push({
        metricKey: k,
        label,
        observedValue: v,
        baselineOrThreshold: baselineNum,
        unit,
        scopeLabel: params.scopeLabel,
        periodStart: startKey,
        periodEnd: endKey,
      });
      if (refs.length >= 4) break;
    }

    return refs;
  }

  private makeCandidate(params: {
    organizationId: string;
    teamId: string | null;
    employeeId: string | null;
    customerId: string | null;
    sourceAnomalyId: string | null;
    ruleDef: RecommendationRuleDefinition;
    priority: RecommendationPriority;
    title: string;
    summary: string;
    suggestedActions: string[];
    metricReferences: RecommendationMetricReference[];
    evidence: Record<string, unknown>;
    limitations: string[];
    reportingPeriodStart: Date;
    reportingPeriodEnd: Date;
    entityKey: string;
    expiresAt: Date;
  }): RecommendationCandidate {
    const fingerprint = `${params.organizationId}:${params.ruleDef.ruleCode}:${params.entityKey}`;
    // Exclude rolling calendar window bounds (periodStart/periodEnd) so midnight UTC rollovers
    // do not spuriously invalidate evidence hashes when underlying operational metrics are unchanged.
    const stableMetricRefs = params.metricReferences.map((ref) => ({
      metricKey: ref.metricKey,
      observedValue: ref.observedValue,
      baselineOrThreshold: ref.baselineOrThreshold,
      unit: ref.unit,
      scopeLabel: ref.scopeLabel,
    }));
    const evidenceHash = createHash('sha256')
      .update(
        JSON.stringify({
          ruleVersion: params.ruleDef.ruleVersion,
          priority: params.priority,
          metricReferences: stableMetricRefs,
          sourceAnomalyId: params.sourceAnomalyId,
        }),
      )
      .digest('hex');

    return {
      organizationId: params.organizationId,
      teamId: params.teamId,
      employeeId: params.employeeId,
      customerId: params.customerId,
      sourceAnomalyId: params.sourceAnomalyId,
      ruleCode: params.ruleDef.ruleCode,
      ruleVersion: params.ruleDef.ruleVersion,
      category: params.ruleDef.category as RecommendationCategory,
      priority: params.priority,
      title: params.title,
      summary: params.summary,
      suggestedActionType: params.ruleDef.suggestedActionType,
      suggestedActions: params.suggestedActions,
      metricReferences: params.metricReferences,
      evidence: params.evidence,
      limitations: params.limitations,
      reportingPeriodStart: params.reportingPeriodStart,
      reportingPeriodEnd: params.reportingPeriodEnd,
      fingerprint,
      evidenceHash,
      expiresAt: params.expiresAt,
    };
  }
}
