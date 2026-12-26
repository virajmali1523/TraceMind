import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AIBriefingDataSourceMeta,
  AIBriefingScopeType,
  AIBriefingType,
  AuthenticatedUser,
  IntelligenceReportNarrative,
  IntelligenceReportType,
} from '@tracemind/shared-types';
import { SystemRole } from '@tracemind/shared-types';
import { AnalyticsService } from '../analytics/analytics.service';
import {
  resolveAnalyticsDateWindow,
  resolveBriefingPeriodWindow,
  type ResolvedBriefingPeriod,
} from '../analytics/analytics-date.util';
import type { AnalyticsQueryDto } from '../analytics/dto/analytics-query.dto';
import { AIAnomalyService } from './ai-anomaly.service';
import { AIRecommendationService } from './ai-recommendation.service';
import { enforceResponseByteCap } from './ai-tool-sanitizer';

export const REPORT_SNAPSHOT_VERSION = '1.0';

export interface BuiltReportSnapshot {
  snapshotVersion: string;
  cacheKey: string;
  title: string;
  reportType: IntelligenceReportType;
  scopeType: AIBriefingScopeType;
  scopeLabel: string;
  period: {
    startDateKey: string;
    endDateKey: string;
    prevStartDateKey: string | null;
    prevEndDateKey: string | null;
    timezone: string;
    isPartialPeriod: boolean;
    dayCount: number;
  };
  metricDefinitions: Array<{ key: string; label: string; formula: string }>;
  snapshotPayload: Record<string, unknown>;
  dataSources: AIBriefingDataSourceMeta[];
  limitations: string[];
  snapshotBytes: number;
  capturedAt: string;
}

const DEFAULT_SECTIONS_BY_TYPE: Record<IntelligenceReportType, string[]> = {
  EXECUTIVE_PERFORMANCE: [
    'overview',
    'attendance',
    'visits',
    'assignments',
    'workforce',
    'anomalies',
    'recommendations',
  ],
  ATTENDANCE: ['overview', 'attendance', 'workforce', 'anomalies', 'recommendations'],
  VISIT_PERFORMANCE: ['overview', 'visits', 'workforce', 'anomalies', 'recommendations'],
  ASSIGNMENT_PERFORMANCE: ['overview', 'assignments', 'workforce', 'anomalies', 'recommendations'],
  WORKFORCE_OPERATIONS: ['overview', 'workforce', 'attendance', 'visits', 'assignments'],
  CUSTOMER_ENGAGEMENT: ['overview', 'customers', 'visits', 'anomalies', 'recommendations'],
  ANOMALY_REVIEW: ['overview', 'anomalies', 'recommendations'],
  CUSTOM_INTELLIGENCE: [
    'overview',
    'attendance',
    'visits',
    'assignments',
    'workforce',
    'customers',
    'anomalies',
    'recommendations',
  ],
};

@Injectable()
export class ReportSnapshotService {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly configService: ConfigService,
    @Optional() private readonly anomalyService?: AIAnomalyService,
    @Optional() private readonly recommendationService?: AIRecommendationService,
  ) {}

  resolvePeriod(params: {
    cadence: AIBriefingType;
    startDate?: string;
    endDate?: string;
    timezone: string;
    timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
  }): ResolvedBriefingPeriod {
    const period = resolveBriefingPeriodWindow({
      briefingType: params.cadence,
      startDate: params.startDate,
      endDate: params.endDate,
      timezone: params.timezone,
      timezoneScope: params.timezoneScope,
    });
    const maxDays = this.configService.get<number>('intelligence.reportMaxDateRangeDays', 90);
    if (period.dayCount > maxDays) {
      throw new BadRequestException(
        `Report date range (${period.dayCount} days) exceeds maximum allowed (${maxDays} days).`,
      );
    }
    return period;
  }

  computeCacheKey(params: {
    reportType: IntelligenceReportType;
    cadence: AIBriefingType;
    scopeType: AIBriefingScopeType;
    organizationId: string | null;
    teamId: string | null;
    employeeId?: string | null;
    customerId?: string | null;
    periodStartKey: string;
    periodEndKey: string;
    timezone: string;
    sections?: string[];
  }): string {
    const raw = JSON.stringify({
      v: REPORT_SNAPSHOT_VERSION,
      t: params.reportType,
      c: params.cadence,
      s: params.scopeType,
      o: params.organizationId ?? 'platform',
      tm: params.teamId ?? 'all',
      e: params.employeeId ?? 'all',
      cu: params.customerId ?? 'all',
      ps: params.periodStartKey,
      pe: params.periodEndKey,
      tz: params.timezone,
      sec: [...(params.sections ?? [])].sort(),
    });
    return createHash('sha256').update(raw).digest('hex').slice(0, 48);
  }

  async buildSnapshot(params: {
    actor: AuthenticatedUser;
    reportType: IntelligenceReportType;
    cadence: AIBriefingType;
    scopeType: AIBriefingScopeType;
    scopeLabel: string;
    organizationId: string | null;
    teamId: string | null;
    employeeId?: string | null;
    customerId?: string | null;
    sections?: string[];
    period: ResolvedBriefingPeriod;
  }): Promise<BuiltReportSnapshot> {
    const {
      actor,
      reportType,
      cadence,
      scopeType,
      scopeLabel,
      organizationId,
      teamId,
      employeeId,
      customerId,
      period,
    } = params;

    const chosenSections = new Set(
      params.sections && params.sections.length > 0
        ? params.sections
        : DEFAULT_SECTIONS_BY_TYPE[reportType],
    );

    const queryDto: AnalyticsQueryDto = {
      preset: 'custom',
      startDate: period.startDateKey,
      endDate: period.endDateKey,
      ...(organizationId ? { organizationId } : {}),
      ...(teamId ? { teamId } : {}),
      ...(employeeId ? { employeeId } : {}),
      ...(customerId ? { customerId } : {}),
    };

    const isPlatformScope =
      actor.role === SystemRole.SUPER_ADMIN && scopeType === 'PLATFORM' && !organizationId;
    const maxRows = this.configService.get<number>('intelligence.reportMaxExportRows', 1000);

    const [
      overview,
      attendance,
      visits,
      assignments,
      workforce,
      customers,
      platform,
      anomalyOverview,
      anomaliesList,
      recOverview,
      recsList,
    ] = await Promise.all([
      this.analyticsService.getExecutiveOverview(actor, queryDto),
      chosenSections.has('attendance') || reportType === 'EXECUTIVE_PERFORMANCE'
        ? this.analyticsService.getAttendanceAnalytics(actor, queryDto)
        : Promise.resolve(null),
      chosenSections.has('visits') || reportType === 'EXECUTIVE_PERFORMANCE'
        ? this.analyticsService.getVisitAnalytics(actor, queryDto)
        : Promise.resolve(null),
      chosenSections.has('assignments') || reportType === 'EXECUTIVE_PERFORMANCE'
        ? this.analyticsService.getAssignmentAnalytics(actor, queryDto)
        : Promise.resolve(null),
      chosenSections.has('workforce')
        ? this.analyticsService.getWorkforcePerformance(actor, queryDto)
        : Promise.resolve(null),
      chosenSections.has('customers')
        ? this.analyticsService.getCustomerAnalytics(actor, queryDto)
        : Promise.resolve(null),
      isPlatformScope ? this.analyticsService.getPlatformAnalytics(actor, queryDto) : Promise.resolve(null),
      this.anomalyService && chosenSections.has('anomalies')
        ? this.anomalyService.getOverview(actor, {
            ...(organizationId ? { organizationId } : {}),
            ...(teamId ? { teamId } : {}),
            days: Math.min(90, Math.max(1, period.dayCount)),
          })
        : Promise.resolve(null),
      this.anomalyService && chosenSections.has('anomalies')
        ? this.anomalyService.listAnomalies(actor, {
            page: 1,
            limit: Math.min(100, maxRows),
            ...(organizationId ? { organizationId } : {}),
            ...(teamId ? { teamId } : {}),
            ...(employeeId ? { employeeId } : {}),
            startDate: period.startDateKey,
            endDate: period.endDateKey,
          })
        : Promise.resolve(null),
      this.recommendationService && chosenSections.has('recommendations')
        ? this.recommendationService.getOverview(actor, {
            ...(organizationId ? { organizationId } : {}),
            ...(teamId ? { teamId } : {}),
          })
        : Promise.resolve(null),
      this.recommendationService && chosenSections.has('recommendations')
        ? this.recommendationService.listRecommendations(actor, {
            page: 1,
            limit: Math.min(100, maxRows),
            ...(organizationId ? { organizationId } : {}),
            ...(teamId ? { teamId } : {}),
            ...(employeeId ? { employeeId } : {}),
            startDate: period.startDateKey,
            endDate: period.endDateKey,
          })
        : Promise.resolve(null),
    ]);

    const limitations: string[] = [];
    if (period.isPartialPeriod) {
      limitations.push('Reporting period includes the current ongoing operational day (partial data).');
    }
    if (attendance && attendance.employeeBreakdown.length === 0) {
      limitations.push('No recorded attendance entries matched the selected period and scope.');
    }
    if (visits && visits.metrics.totalVisits === 0) {
      limitations.push('No customer visit records matched the selected period and scope.');
    }

    const metricDefinitions = [
      {
        key: 'attendanceRate',
        label: 'Attendance Rate',
        formula: '(PRESENT + LATE + HALF_DAY) / Total Recorded Attendance Entries * 100',
      },
      {
        key: 'punctualityRate',
        label: 'Punctuality Rate',
        formula: 'PRESENT / (PRESENT + LATE + HALF_DAY) * 100',
      },
      {
        key: 'visitCompletionRate',
        label: 'Visit Completion Rate',
        formula: 'CHECKED_OUT Visits / Non-Cancelled Visits * 100',
      },
      {
        key: 'visitVerificationRate',
        label: 'Visit Verification Rate',
        formula: 'VERIFIED Visits / Reviewed Visits * 100',
      },
      {
        key: 'assignmentCompletionRate',
        label: 'Assignment Completion Rate',
        formula: 'Completed Assignments / Non-Cancelled Assignments * 100',
      },
    ];

    const capturedAt = new Date().toISOString();
    const rawSnapshot: Record<string, unknown> = {
      snapshotVersion: REPORT_SNAPSHOT_VERSION,
      capturedAt,
      reportType,
      cadence,
      scopeType,
      scopeLabel,
      period: {
        startDateKey: period.startDateKey,
        endDateKey: period.endDateKey,
        prevStartDateKey: period.prevStartDateKey,
        prevEndDateKey: period.prevEndDateKey,
        timezone: period.timezone,
        isPartialPeriod: period.isPartialPeriod,
        dayCount: period.dayCount,
      },
      sections: Array.from(chosenSections),
      metricDefinitions,
      kpis: overview.kpis,
      comparisons: overview.comparisons.slice(0, 15),
      ...(attendance
        ? {
            attendance: {
              metrics: attendance.metrics,
              statusDistribution: attendance.statusDistribution,
              teamComparison: attendance.teamComparison.slice(0, 25),
              employeeBreakdown: attendance.employeeBreakdown.slice(0, maxRows),
            },
          }
        : {}),
      ...(visits
        ? {
            visits: {
              metrics: visits.metrics,
              verificationDistribution: visits.verificationDistribution,
              statusDistribution: visits.statusDistribution,
              teamComparison: visits.teamComparison.slice(0, 25),
              employeeBreakdown: visits.employeeBreakdown.slice(0, maxRows),
            },
          }
        : {}),
      ...(assignments
        ? {
            assignments: {
              metrics: assignments.metrics,
              priorityDistribution: assignments.priorityDistribution,
              statusDistribution: assignments.statusDistribution,
              teamComparison: assignments.teamComparison.slice(0, 25),
              employeeBreakdown: assignments.employeeBreakdown.slice(0, maxRows),
            },
          }
        : {}),
      ...(workforce
        ? {
            workforce: {
              teamLeaderPerformance: workforce.teamLeaderPerformance.slice(0, 30),
              employeeScorecards: workforce.employeeScorecards.slice(0, maxRows),
            },
          }
        : {}),
      ...(customers
        ? {
            customers: {
              metrics: customers.metrics,
              topCustomers: customers.topCustomers,
              customerBreakdown: customers.customerBreakdown.slice(0, maxRows),
            },
          }
        : {}),
      ...(platform
        ? {
            platform: {
              summary: platform.summary,
              organizationSummaries: platform.organizationSummaries.slice(0, 50),
            },
          }
        : {}),
      ...(anomalyOverview
        ? {
            anomalies: {
              overview: anomalyOverview,
              items: (anomaliesList?.items ?? []).slice(0, 40).map((a) => ({
                id: a.id,
                ruleCode: a.ruleCode,
                category: a.category,
                severity: a.severity,
                status: a.status,
                title: a.title,
                summary: a.summary,
                occurrenceCount: a.occurrenceCount,
                lastDetectedAt: a.lastDetectedAt,
              })),
            },
          }
        : {}),
      ...(recOverview
        ? {
            recommendations: {
              overview: recOverview,
              items: (recsList?.items ?? []).slice(0, 40).map((r) => ({
                id: r.id,
                ruleCode: r.ruleCode,
                category: r.category,
                priority: r.priority,
                status: r.status,
                title: r.title,
                summary: r.summary,
                suggestedActions: r.suggestedActions,
                sourceAnomalyId: r.sourceAnomalyId,
              })),
            },
          }
        : {}),
    };

    // Trim oversized employee arrays cleanly before persistence cap while keeping authoritative KPI totals
    const maxBytes = this.configService.get<number>('intelligence.reportMaxSnapshotBytes', 32768);
    const bounded = enforceResponseByteCap(rawSnapshot, maxBytes * 4);
    if (bounded.truncated) {
      limitations.push('Detailed table rows were bounded to stay within report storage limits.');
    }

    const dataSources: AIBriefingDataSourceMeta[] = [
      {
        tool: 'get_operational_overview',
        serviceMethod: 'getExecutiveOverview',
        appliedFilters: { startDate: period.startDateKey, endDate: period.endDateKey },
      },
    ];

    const labelMap: Record<IntelligenceReportType, string> = {
      EXECUTIVE_PERFORMANCE: 'Executive Performance Report',
      ATTENDANCE: 'Attendance Operations Report',
      VISIT_PERFORMANCE: 'Customer Visit Performance Report',
      ASSIGNMENT_PERFORMANCE: 'Assignment Delivery Report',
      WORKFORCE_OPERATIONS: 'Workforce Operations Report',
      CUSTOMER_ENGAGEMENT: 'Customer Engagement Report',
      ANOMALY_REVIEW: 'Operational Anomaly Review Report',
      CUSTOM_INTELLIGENCE: 'Custom Intelligence Report',
    };

    const dateSpan =
      period.startDateKey === period.endDateKey
        ? period.startDateKey
        : `${period.startDateKey} to ${period.endDateKey}`;

    return {
      snapshotVersion: REPORT_SNAPSHOT_VERSION,
      cacheKey: this.computeCacheKey({
        reportType,
        cadence,
        scopeType,
        organizationId,
        teamId,
        employeeId,
        customerId,
        periodStartKey: period.startDateKey,
        periodEndKey: period.endDateKey,
        timezone: period.timezone,
        sections: Array.from(chosenSections),
      }),
      title: `${labelMap[reportType]} — ${scopeLabel} (${dateSpan})`.slice(0, 200),
      reportType,
      scopeType,
      scopeLabel,
      period: {
        startDateKey: period.startDateKey,
        endDateKey: period.endDateKey,
        prevStartDateKey: period.prevStartDateKey,
        prevEndDateKey: period.prevEndDateKey,
        timezone: period.timezone,
        isPartialPeriod: period.isPartialPeriod,
        dayCount: period.dayCount,
      },
      metricDefinitions,
      snapshotPayload: bounded.payload,
      dataSources,
      limitations,
      snapshotBytes: Buffer.byteLength(JSON.stringify(bounded.payload), 'utf8'),
      capturedAt,
    };
  }

  /**
   * Prepares a compact narrative-only projection (<= 32KB) for Gemini so prompt costs stay bounded.
   */
  buildCompactNarrativePayload(snapshot: BuiltReportSnapshot): Record<string, unknown> {
    const p = snapshot.snapshotPayload;
    const compact: Record<string, unknown> = {
      reportType: snapshot.reportType,
      scopeType: snapshot.scopeType,
      scopeLabel: snapshot.scopeLabel,
      period: snapshot.period,
      kpis: p.kpis,
      comparisons: Array.isArray(p.comparisons) ? p.comparisons.slice(0, 10) : [],
      limitations: snapshot.limitations,
    };
    if (p.attendance && typeof p.attendance === 'object') {
      const a = p.attendance as Record<string, unknown>;
      compact.attendanceSummary = { metrics: a.metrics, teamComparison: a.teamComparison };
    }
    if (p.visits && typeof p.visits === 'object') {
      const v = p.visits as Record<string, unknown>;
      compact.visitsSummary = { metrics: v.metrics, teamComparison: v.teamComparison };
    }
    if (p.assignments && typeof p.assignments === 'object') {
      const s = p.assignments as Record<string, unknown>;
      compact.assignmentsSummary = { metrics: s.metrics, teamComparison: s.teamComparison };
    }
    if (p.customers && typeof p.customers === 'object') {
      const c = p.customers as Record<string, unknown>;
      compact.customerSummary = { metrics: c.metrics };
    }
    if (p.anomalies && typeof p.anomalies === 'object') {
      compact.anomalies = p.anomalies;
    }
    if (p.recommendations && typeof p.recommendations === 'object') {
      compact.recommendations = p.recommendations;
    }
    return compact;
  }

  buildDeterministicFallbackNarrative(
    snapshot: BuiltReportSnapshot,
    reason: string,
  ): IntelligenceReportNarrative {
    const p = snapshot.snapshotPayload;
    const kpis = (p.kpis ?? {}) as Record<
      string,
      { current?: number; previous?: number | null; deltaPercent?: number | null }
    >;
    const attRate = kpis.attendanceRate?.current ?? 0;
    const completedVisits = kpis.completedVisits?.current ?? 0;
    const verifRate = kpis.visitVerificationRate?.current ?? 0;
    const asnRate = kpis.assignmentCompletionRate?.current ?? 0;
    const overdue = kpis.overdueAssignments?.current ?? 0;

    const anomalies = p.anomalies as { overview?: { openCount?: number; highSeverityOpenCount?: number } } | undefined;
    const recs = p.recommendations as { overview?: { openCount?: number; highPriorityOpenCount?: number } } | undefined;

    return {
      executiveSummary:
        `System-generated report (${reason}) for ${snapshot.scopeLabel} covering ${snapshot.period.startDateKey} to ${snapshot.period.endDateKey} (${snapshot.period.timezone}). ` +
        `Recorded attendance rate is ${attRate}%, completed visits total ${completedVisits} (${verifRate}% verified), and assignment completion is ${asnRate}% with ${overdue} overdue task(s).`,
      keyFindings: [
        `Attendance rate recorded at ${attRate}% across active scope.`,
        `Completed visits: ${completedVisits} with ${verifRate}% verification rate.`,
        `Assignment completion rate: ${asnRate}% (${overdue} currently overdue).`,
      ],
      periodComparisonSummary:
        snapshot.period.prevStartDateKey && snapshot.period.prevEndDateKey
          ? `Compared against previous period ${snapshot.period.prevStartDateKey} to ${snapshot.period.prevEndDateKey}.`
          : 'No prior comparison period selected.',
      positiveObservations: [
        ...(verifRate >= 70 ? [`Visit verification reached ${verifRate}% across reviewed visits.`] : []),
        ...(attRate >= 80 ? [`Attendance rate held at ${attRate}% across recorded sessions.`] : []),
      ],
      attentionRequired: [
        ...(overdue > 0 ? [`${overdue} open assignment(s) remain past due date.`] : []),
        ...(anomalies?.overview?.openCount
          ? [
              `${anomalies.overview.openCount} open anomaly signal(s) (${anomalies.overview.highSeverityOpenCount ?? 0} high severity) await review.`,
            ]
          : []),
      ],
      recommendationHighlights: recs?.overview?.openCount
        ? [
            `${recs.overview.openCount} advisory recommendation(s) open (${recs.overview.highPriorityOpenCount ?? 0} high priority).`,
          ]
        : ['No active recommendations flagged for this reporting scope.'],
      dataLimitations: snapshot.limitations,
      managementReviewSuggestions: [
        'Review flagged anomalies and open recommendations alongside team leaders before adjusting schedules or assignments.',
      ],
    };
  }
}

export { resolveAnalyticsDateWindow };
