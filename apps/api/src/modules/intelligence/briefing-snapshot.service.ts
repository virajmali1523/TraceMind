import { createHash } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AIBriefingDataSourceMeta,
  AIBriefingKpiMetric,
  AIBriefingPeriodComparisonItem,
  AIBriefingScopeType,
  AIBriefingStructuredContent,
  AIBriefingType,
  AIQueryFilterInput,
  AuthenticatedUser,
  SystemRole,
} from '@tracemind/shared-types';
import { AnalyticsService } from '../analytics/analytics.service';
import { type ResolvedBriefingPeriod } from '../analytics/analytics-date.util';
import { AIAnomalyService } from './ai-anomaly.service';
import { AIRecommendationService } from './ai-recommendation.service';
import { enforceResponseByteCap } from './ai-tool-sanitizer';

export const BRIEFING_SNAPSHOT_VERSION = '1.0';

export interface BuiltBriefingSnapshot {
  snapshotVersion: string;
  cacheKey: string;
  title: string;
  scopeType: AIBriefingScopeType;
  scopeLabel: string;
  organizationId: string | null;
  teamId: string | null;
  period: {
    startDate: string;
    endDate: string;
    prevStartDate: string;
    prevEndDate: string;
    timezone: string;
    timezoneScope: 'ORGANIZATION' | 'PLATFORM_UTC';
    dayCount: number;
    isPartialPeriod: boolean;
  };
  keyMetrics: AIBriefingKpiMetric[];
  periodComparison: AIBriefingPeriodComparisonItem[];
  metricSnapshot: Record<string, unknown>;
  dataSources: AIBriefingDataSourceMeta[];
  limitations: string[];
  snapshotBytes: number;
  hasOperationalRecords: boolean;
  capturedAt: string;
}

@Injectable()
export class BriefingSnapshotService {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly configService: ConfigService,
    @Optional() private readonly anomalyService?: AIAnomalyService,
    @Optional() private readonly recommendationService?: AIRecommendationService,
  ) {}

  computeCacheKey(params: {
    briefingType: AIBriefingType;
    scopeType: AIBriefingScopeType;
    organizationId: string | null;
    teamId: string | null;
    periodStartKey: string;
    periodEndKey: string;
    timezone: string;
    scopeQualifier?: string;
  }): string {
    const raw = [
      BRIEFING_SNAPSHOT_VERSION,
      params.briefingType,
      params.scopeType,
      params.organizationId ?? 'platform',
      params.teamId ?? params.scopeQualifier ?? 'all',
      params.periodStartKey,
      params.periodEndKey,
      params.timezone,
    ].join(':');
    return createHash('sha256').update(raw).digest('hex').slice(0, 48);
  }

  async buildSnapshot(params: {
    actor: AuthenticatedUser;
    briefingType: AIBriefingType;
    scopeType: AIBriefingScopeType;
    organizationId: string | null;
    teamId: string | null;
    scopeLabel: string;
    period: ResolvedBriefingPeriod;
  }): Promise<BuiltBriefingSnapshot> {
    const { actor, briefingType, scopeType, organizationId, teamId, scopeLabel, period } = params;
    const baseFilter: AIQueryFilterInput = {
      preset: 'custom',
      startDate: period.startDateKey,
      endDate: period.endDateKey,
      ...(organizationId ? { organizationId } : {}),
      ...(teamId ? { teamId } : {}),
    };

    const queryDto = {
      preset: 'custom' as const,
      startDate: period.startDateKey,
      endDate: period.endDateKey,
      ...(organizationId ? { organizationId } : {}),
      ...(teamId ? { teamId } : {}),
    };

    const isPlatformScope =
      actor.role === SystemRole.SUPER_ADMIN && scopeType === 'PLATFORM' && !organizationId;

    const [
      overview,
      attendance,
      visits,
      assignments,
      workforce,
      customers,
      platform,
      anomalyOverview,
      periodAnomalies,
      recOverview,
      recentRecs,
    ] = await Promise.all([
      this.analyticsService.getExecutiveOverview(actor, queryDto),
      this.analyticsService.getAttendanceAnalytics(actor, queryDto),
      this.analyticsService.getVisitAnalytics(actor, queryDto),
      this.analyticsService.getAssignmentAnalytics(actor, queryDto),
      this.analyticsService.getWorkforcePerformance(actor, queryDto),
      this.analyticsService.getCustomerAnalytics(actor, queryDto),
      isPlatformScope ? this.analyticsService.getPlatformAnalytics(actor, queryDto) : Promise.resolve(null),
      this.anomalyService
        ? this.anomalyService
            .getOverview(actor, {
              ...(organizationId ? { organizationId } : {}),
              ...(teamId ? { teamId } : {}),
              days: Math.min(90, Math.max(1, period.dayCount)),
            })
            .catch(() => null)
        : Promise.resolve(null),
      this.anomalyService
        ? this.anomalyService
            .listAnomalies(actor, {
              page: 1,
              limit: 8,
              ...(organizationId ? { organizationId } : {}),
              ...(teamId ? { teamId } : {}),
              startDate: period.startDateKey,
              endDate: period.endDateKey,
            })
            .catch(() => null)
        : Promise.resolve(null),
      this.recommendationService
        ? this.recommendationService
            .getOverview(actor, {
              ...(organizationId ? { organizationId } : {}),
              ...(teamId ? { teamId } : {}),
            })
            .catch(() => null)
        : Promise.resolve(null),
      this.recommendationService
        ? this.recommendationService
            .listRecommendations(actor, {
              page: 1,
              limit: 8,
              ...(organizationId ? { organizationId } : {}),
              ...(teamId ? { teamId } : {}),
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const dataSources: AIBriefingDataSourceMeta[] = [
      { tool: 'get_operational_overview', serviceMethod: 'getExecutiveOverview', appliedFilters: baseFilter },
      { tool: 'get_attendance_analytics', serviceMethod: 'getAttendanceAnalytics', appliedFilters: baseFilter },
      { tool: 'get_visit_analytics', serviceMethod: 'getVisitAnalytics', appliedFilters: baseFilter },
      { tool: 'get_assignment_analytics', serviceMethod: 'getAssignmentAnalytics', appliedFilters: baseFilter },
      { tool: 'get_workforce_performance', serviceMethod: 'getWorkforcePerformance', appliedFilters: baseFilter },
      { tool: 'get_customer_analytics', serviceMethod: 'getCustomerAnalytics', appliedFilters: baseFilter },
      ...(platform
        ? [{ tool: 'get_platform_analytics', serviceMethod: 'getPlatformAnalytics', appliedFilters: baseFilter }]
        : []),
    ];

    const keyMetrics = this.extractAuthoritativeMetrics({
      overview,
      attendance,
      visits,
      assignments,
      customers,
      platform,
    });

    const periodComparison = this.buildPeriodComparisons(overview);

    const hasAttendance = attendance.metrics.totalRecorded > 0;
    const hasVisits = visits.metrics.totalVisits > 0;
    const hasAssignments = assignments.metrics.totalAssignments > 0;
    const hasOperationalRecords = hasAttendance || hasVisits || hasAssignments;

    const limitations: string[] = [];
    if (period.isPartialPeriod) {
      limitations.push(
        `Reporting period ${period.startDateKey} to ${period.endDateKey} includes the current operational day (${period.timezone}) and represents partial period data.`,
      );
    }
    if (!hasOperationalRecords) {
      limitations.push(
        'No attendance, visit, or assignment records were recorded during the selected reporting period.',
      );
    } else {
      if (!hasAttendance) limitations.push('No attendance records exist for this reporting window.');
      if (!hasVisits) limitations.push('No customer visit records exist for this reporting window.');
      if (!hasAssignments) limitations.push('No field assignments were scheduled or completed in this reporting window.');
    }
    if (attendance.semanticsNote) {
      limitations.push(attendance.semanticsNote);
    }

    const sanitizedWorkforce = workforce.employeeScorecards.slice(0, 12).map((e) => ({
      employeeId: e.employeeId,
      name: e.name,
      teamName: e.teamName,
      attendanceRate: e.attendanceRate,
      completedVisits: e.completedVisits,
      verificationRate: e.verificationRate,
      assignmentCompletionRate: e.assignmentCompletionRate,
    }));

    const sanitizedTeams = workforce.teamLeaderPerformance.slice(0, 10).map((t) => ({
      teamName: t.name,
      teamLeaderName: t.leaderName,
      activeEmployees: t.employeesCount,
      attendanceRate: t.attendanceRate,
      completedVisits: t.completedVisits,
      verificationRate: t.visitVerificationRate,
      assignmentCompletionRate: t.assignmentCompletionRate,
    }));

    const sanitizedCustomers = customers.topCustomers.slice(0, 10).map((c) => ({
      name: c.name,
      city: c.city,
      totalVisits: c.totalVisits,
      completedVisits: c.completedVisits,
      verifiedVisits: c.verifiedVisits,
      completedAssignments: c.completedAssignments,
    }));

    const rawSnapshot: Record<string, unknown> = {
      snapshotVersion: BRIEFING_SNAPSHOT_VERSION,
      briefingType,
      scopeType,
      scopeLabel,
      period: {
        startDate: period.startDateKey,
        endDate: period.endDateKey,
        prevStartDate: period.prevStartDateKey,
        prevEndDate: period.prevEndDateKey,
        timezone: period.timezone,
        timezoneScope: period.timezoneScope,
        dayCount: period.dayCount,
        isPartialPeriod: period.isPartialPeriod,
      },
      hasOperationalRecords,
      kpis: overview.kpis,
      attendance: {
        metrics: attendance.metrics,
        statusDistribution: attendance.statusDistribution,
      },
      visits: {
        metrics: visits.metrics,
        verificationDistribution: visits.verificationDistribution,
      },
      assignments: {
        metrics: assignments.metrics,
        priorityDistribution: assignments.priorityDistribution,
      },
      customers: {
        metrics: customers.metrics,
        topCustomers: sanitizedCustomers,
      },
      workforce: {
        teamSummaryCount: workforce.teamLeaderPerformance.length,
        employeeSummaryCount: workforce.employeeScorecards.length,
        teamLeaderPerformance: sanitizedTeams,
        ...(scopeType === 'TEAM' ? { employeeScorecards: sanitizedWorkforce } : {}),
      },
      ...(anomalyOverview && anomalyOverview.totalAnomalies > 0
        ? {
            anomalies: {
              totalAnomalies: anomalyOverview.totalAnomalies,
              openCount: anomalyOverview.openCount,
              highSeverityOpenCount: anomalyOverview.highSeverityOpenCount,
              resolvedCount: anomalyOverview.resolvedCount,
              byCategory: anomalyOverview.byCategory,
              recentItems: (periodAnomalies?.items ?? []).slice(0, 5).map((a) => ({
                ruleCode: a.ruleCode,
                category: a.category,
                severity: a.severity,
                status: a.status,
                title: a.title,
              })),
            },
          }
        : {}),
      ...(recOverview && recOverview.totalRecommendations > 0
        ? {
            recommendations: {
              totalRecommendations: recOverview.totalRecommendations,
              openCount: recOverview.openCount,
              highPriorityOpenCount: recOverview.highPriorityOpenCount,
              implementedCount: recOverview.implementedCount,
              recentItems: (recentRecs?.items ?? []).slice(0, 5).map((r) => ({
                ruleCode: r.ruleCode,
                category: r.category,
                priority: r.priority,
                status: r.status,
                title: r.title,
                sourceAnomalyId: r.sourceAnomalyId,
              })),
            },
          }
        : {}),
      ...(platform
        ? {
            platform: {
              summary: platform.summary,
              organizationGrowth: platform.organizationGrowth.slice(-6),
              organizationSummaries: platform.organizationSummaries.slice(0, 12),
            },
          }
        : {
            comparisons: overview.comparisons.slice(0, 10),
            trends: (overview.trends ?? []).slice(-31),
          }),
    };

    const maxBytes = this.configService.get<number>('intelligence.briefingMaxSnapshotBytes', 24576);
    const bounded = enforceResponseByteCap(rawSnapshot, maxBytes);
    if (bounded.truncated) {
      limitations.push('Snapshot breakdown lists were trimmed to stay within AI context budget limits.');
    }

    const title = this.formatTitle(briefingType, scopeLabel, period);
    const cacheKey = this.computeCacheKey({
      briefingType,
      scopeType,
      organizationId,
      teamId,
      periodStartKey: period.startDateKey,
      periodEndKey: period.endDateKey,
      timezone: period.timezone,
    });

    return {
      snapshotVersion: BRIEFING_SNAPSHOT_VERSION,
      cacheKey,
      title,
      scopeType,
      scopeLabel,
      organizationId,
      teamId,
      period: {
        startDate: period.startDateKey,
        endDate: period.endDateKey,
        prevStartDate: period.prevStartDateKey,
        prevEndDate: period.prevEndDateKey,
        timezone: period.timezone,
        timezoneScope: period.timezoneScope,
        dayCount: period.dayCount,
        isPartialPeriod: period.isPartialPeriod,
      },
      keyMetrics,
      periodComparison,
      metricSnapshot: bounded.payload,
      dataSources,
      limitations,
      snapshotBytes: Buffer.byteLength(JSON.stringify(bounded.payload), 'utf8'),
      hasOperationalRecords,
      capturedAt: new Date().toISOString(),
    };
  }

  buildDeterministicFallback(
    snapshot: BuiltBriefingSnapshot,
    fallbackReason?: string,
  ): AIBriefingStructuredContent {
    const partialNote = snapshot.period.isPartialPeriod
      ? ' (Partial reporting period including today)'
      : '';
    const metricsMap = new Map(snapshot.keyMetrics.map((m) => [m.key, m]));
    const activeEmp = metricsMap.get('activeEmployees')?.value ?? 0;
    const totalEmp = metricsMap.get('totalEmployees')?.value ?? 0;
    const attRate = metricsMap.get('attendanceRate')?.value ?? 0;
    const compVisits = metricsMap.get('completedVisits')?.value ?? 0;
    const verRate = metricsMap.get('visitVerificationRate')?.value ?? 0;
    const asnRate = metricsMap.get('assignmentCompletionRate')?.value ?? 0;
    const overdue = metricsMap.get('overdueAssignments')?.value ?? 0;

    const attTotal = metricsMap.get('attendanceTotalRecorded')?.value ?? 0;
    const verEligible =
      metricsMap.get('visitVerificationRate')?.denominator ??
      ((metricsMap.get('completedVisits')?.value ?? 0) > 0 ? 1 : 0);
    const asnMetric = metricsMap.get('assignmentCompletionRate');
    const asnUnavailable = asnMetric?.dataAvailability === 'zero_records';

    let executiveSummary: string;
    if (!snapshot.hasOperationalRecords) {
      executiveSummary =
        `System-generated summary for ${snapshot.scopeLabel} (${snapshot.period.startDate} to ` +
        `${snapshot.period.endDate}, ${snapshot.period.timezone}${partialNote}): ` +
        `${activeEmp} of ${totalEmp} field employees are active in scope, with zero attendance, ` +
        `visit, or assignment activity recorded during this period.`;
    } else {
      const attText =
        attTotal > 0 ? `${attRate}%` : 'unavailable (zero recorded entries)';
      const verText =
        verEligible > 0 ? `${verRate}%` : 'unavailable (zero eligible visits)';
      const asnText = !asnUnavailable
        ? `${asnRate}%`
        : 'unavailable (zero non-cancelled assignments)';
      executiveSummary =
        `System-generated summary for ${snapshot.scopeLabel} (${snapshot.period.startDate} to ` +
        `${snapshot.period.endDate}, ${snapshot.period.timezone}${partialNote}): ` +
        `Recorded Field Agent attendance rate was ${attText}, completed visits totaled ${compVisits} ` +
        `(verification rate ${verText}), assignment completion stood at ${asnText}, ` +
        `and ${overdue} assignments are currently overdue.`;
    }
    if (fallbackReason) {
      executiveSummary += ` Narrative synthesis used the deterministic engine (${fallbackReason}).`;
    }

    const positiveObservations: string[] = [];
    const attentionRequired: string[] = [];
    const suggestedFollowUps: string[] = [];

    if (snapshot.hasOperationalRecords) {
      if (attRate >= 85) {
        positiveObservations.push(`Attendance rate reached ${attRate}% across recorded entries.`);
      } else if ((metricsMap.get('attendanceTotalRecorded')?.value ?? 0) > 0) {
        attentionRequired.push(`Attendance rate across recorded entries was ${attRate}%.`);
      }

      if (verRate >= 80) {
        positiveObservations.push(`Visit verification rate stood at ${verRate}%.`);
      } else if (compVisits > 0) {
        attentionRequired.push(`Visit verification rate is ${verRate}%; review pending or flagged visits.`);
      }

      if (overdue > 0) {
        attentionRequired.push(`${overdue} open assignment(s) are currently past due date.`);
        suggestedFollowUps.push('Review overdue assignments with the responsible team leads.');
      }
      if ((metricsMap.get('pendingVerificationVisits')?.value ?? 0) > 0) {
        const pendingVer = metricsMap.get('pendingVerificationVisits')?.value ?? 0;
        attentionRequired.push(`${pendingVer} visit(s) are awaiting verification review.`);
        suggestedFollowUps.push('Inspect pending visit verifications in the Visits module.');
      }
      if ((metricsMap.get('lateAttendance')?.value ?? 0) > 0) {
        const lateCount = metricsMap.get('lateAttendance')?.value ?? 0;
        attentionRequired.push(`${lateCount} late attendance check-in(s) were recorded.`);
      }
    } else {
      attentionRequired.push('Insufficient operational records found for the selected reporting period.');
      suggestedFollowUps.push(
        'Confirm field teams recorded attendance, customer visits, or assignments during this timeframe.',
      );
    }

    if (positiveObservations.length === 0) {
      positiveObservations.push(
        `${activeEmp} of ${totalEmp} field employees are active within this authorized scope.`,
      );
    }
    if (suggestedFollowUps.length === 0) {
      suggestedFollowUps.push('Monitor upcoming daily execution trends via Operational Analytics.');
    }

    return {
      executiveSummary,
      keyMetrics: snapshot.keyMetrics,
      periodComparison: snapshot.periodComparison,
      positiveObservations,
      attentionRequired,
      suggestedFollowUps,
    };
  }

  private extractAuthoritativeMetrics(sources: {
    overview: Awaited<ReturnType<AnalyticsService['getExecutiveOverview']>>;
    attendance: Awaited<ReturnType<AnalyticsService['getAttendanceAnalytics']>>;
    visits: Awaited<ReturnType<AnalyticsService['getVisitAnalytics']>>;
    assignments: Awaited<ReturnType<AnalyticsService['getAssignmentAnalytics']>>;
    customers: Awaited<ReturnType<AnalyticsService['getCustomerAnalytics']>>;
    platform: Awaited<ReturnType<AnalyticsService['getPlatformAnalytics']>> | null;
  }): AIBriefingKpiMetric[] {
    const { overview, attendance, visits, assignments, customers, platform } = sources;
    const metrics: AIBriefingKpiMetric[] = [];

    if (platform) {
      metrics.push(
        {
          key: 'totalOrganizations',
          label: 'Total Organizations',
          value: platform.summary.totalOrganizations,
          unit: 'count',
          formattedValue: String(platform.summary.totalOrganizations),
          previousValue: null,
          delta: null,
          deltaPercent: null,
          comparisonMode: 'none',
          direction: 'na',
          dataAvailability: platform.summary.totalOrganizations > 0 ? 'available' : 'zero_records',
        },
        {
          key: 'activeOrganizations',
          label: 'Active Organizations',
          value: platform.summary.activeOrganizations,
          unit: 'count',
          formattedValue: String(platform.summary.activeOrganizations),
          previousValue: null,
          delta: null,
          deltaPercent: null,
          comparisonMode: 'none',
          direction: 'na',
          dataAvailability: platform.summary.activeOrganizations > 0 ? 'available' : 'zero_records',
        },
      );
    }

    const attPresentEquivalent =
      attendance.metrics.presentRecords +
      attendance.metrics.lateRecords +
      attendance.metrics.halfDayRecords;
    const visitEligibleDenominator =
      visits.metrics.verificationEligibleDenominator ??
      (overview.denominators?.visitEligibleForVerification ??
        (visits.metrics.completedVisits > 0 ? visits.metrics.completedVisits : 0));
    const assignmentEligibleDenominator =
      overview.denominators?.assignmentEligible ?? assignments.metrics.totalAssignments;
    const geofenceEvaluatedCount = visits.metrics.geofenceEvaluatedCount ?? 0;
    const withinGeofenceCount = visits.metrics.withinGeofenceCount ?? 0;
    const geofenceComplianceRate = visits.metrics.geofenceComplianceRate ?? 0;

    metrics.push(
      {
        key: 'activeEmployees',
        label: 'Active Field Workforce',
        value: overview.kpis.activeEmployees.current,
        unit: 'count',
        formattedValue: `${overview.kpis.activeEmployees.current} / ${overview.kpis.totalEmployees.current}`,
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: overview.kpis.totalEmployees.current > 0 ? 'available' : 'zero_records',
        numerator: overview.kpis.activeEmployees.current,
        denominator: overview.kpis.totalEmployees.current,
        scopeNote: 'Field Agents only',
      },
      {
        key: 'totalEmployees',
        label: 'Total Field Employees',
        value: overview.kpis.totalEmployees.current,
        unit: 'count',
        formattedValue: String(overview.kpis.totalEmployees.current),
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: overview.kpis.totalEmployees.current > 0 ? 'available' : 'zero_records',
        scopeNote: 'Field Agents only',
      },
      {
        key: 'attendanceRate',
        label: 'Attendance Rate',
        value: attendance.metrics.attendanceRate,
        unit: 'percent',
        formattedValue:
          attendance.metrics.totalRecorded > 0 ? `${attendance.metrics.attendanceRate}%` : '—',
        previousValue: overview.kpis.attendanceRate.previous,
        delta: overview.kpis.attendanceRate.delta,
        deltaPercent: overview.kpis.attendanceRate.deltaPercent,
        comparisonMode: overview.kpis.attendanceRate.previous === null ? 'none' : 'percentage_points',
        direction: overview.kpis.attendanceRate.direction,
        dataAvailability:
          attendance.metrics.totalRecorded > 0
            ? overview.kpis.attendanceRate.previous === null
              ? 'missing_baseline'
              : 'available'
            : 'zero_records',
        numerator: attPresentEquivalent,
        denominator: attendance.metrics.totalRecorded,
        scopeNote: 'Field Agents only',
      },
      {
        key: 'attendanceTotalRecorded',
        label: 'Recorded Attendance Entries',
        value: attendance.metrics.totalRecorded,
        unit: 'count',
        formattedValue: String(attendance.metrics.totalRecorded),
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: attendance.metrics.totalRecorded > 0 ? 'available' : 'zero_records',
        scopeNote: 'Field Agents only',
      },
      {
        key: 'lateAttendance',
        label: 'Late Attendance Count',
        value: attendance.metrics.lateRecords,
        unit: 'count',
        formattedValue: String(attendance.metrics.lateRecords),
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: attendance.metrics.totalRecorded > 0 ? 'available' : 'zero_records',
        scopeNote: 'Field Agents only',
      },
      {
        key: 'completedVisits',
        label: 'Completed Visits',
        value: visits.metrics.completedVisits,
        unit: 'count',
        formattedValue: String(visits.metrics.completedVisits),
        previousValue: overview.kpis.completedVisits.previous,
        delta: overview.kpis.completedVisits.delta,
        deltaPercent: overview.kpis.completedVisits.deltaPercent,
        comparisonMode:
          overview.kpis.completedVisits.previous === null ? 'none' : 'relative_percent',
        direction: overview.kpis.completedVisits.direction,
        dataAvailability: visits.metrics.totalVisits > 0 ? 'available' : 'zero_records',
        denominator: visits.metrics.totalVisits,
        scopeNote: 'Checked-out customer visits',
      },
      {
        key: 'visitVerificationRate',
        label: 'Visit Verification Rate',
        value: visits.metrics.visitVerificationRate,
        unit: 'percent',
        formattedValue:
          visitEligibleDenominator > 0 ? `${visits.metrics.visitVerificationRate}%` : '—',
        previousValue: overview.kpis.visitVerificationRate.previous,
        delta: overview.kpis.visitVerificationRate.delta,
        deltaPercent: overview.kpis.visitVerificationRate.deltaPercent,
        comparisonMode:
          overview.kpis.visitVerificationRate.previous === null ? 'none' : 'percentage_points',
        direction: overview.kpis.visitVerificationRate.direction,
        dataAvailability:
          visitEligibleDenominator > 0
            ? overview.kpis.visitVerificationRate.previous === null
              ? 'missing_baseline'
              : 'available'
            : 'zero_records',
        numerator: visits.metrics.verifiedVisits ?? null,
        denominator: visitEligibleDenominator,
        scopeNote: 'Checked-in & completed visits',
      },
      {
        key: 'pendingVerificationVisits',
        label: 'Visits Pending Verification',
        value: visits.metrics.pendingVerification,
        unit: 'count',
        formattedValue: String(visits.metrics.pendingVerification),
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: visits.metrics.totalVisits > 0 ? 'available' : 'zero_records',
      },
      {
        key: 'geofenceCompliance',
        label: 'Geofence Compliance Rate',
        value: geofenceEvaluatedCount > 0 ? geofenceComplianceRate : 0,
        unit: 'percent',
        formattedValue: geofenceEvaluatedCount > 0 ? `${geofenceComplianceRate}%` : '—',
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: geofenceEvaluatedCount > 0 ? 'available' : 'zero_records',
        numerator: withinGeofenceCount,
        denominator: geofenceEvaluatedCount,
        scopeNote:
          geofenceEvaluatedCount > 0
            ? `${geofenceEvaluatedCount} coordinate-evaluated visits`
            : 'Not evaluated (missing coordinates)',
      },
      {
        key: 'assignmentCompletionRate',
        label: 'Assignment Completion Rate',
        value: assignments.metrics.completionRate,
        unit: 'percent',
        formattedValue:
          assignmentEligibleDenominator > 0 ? `${assignments.metrics.completionRate}%` : '—',
        previousValue: overview.kpis.assignmentCompletionRate.previous,
        delta: overview.kpis.assignmentCompletionRate.delta,
        deltaPercent: overview.kpis.assignmentCompletionRate.deltaPercent,
        comparisonMode:
          overview.kpis.assignmentCompletionRate.previous === null ? 'none' : 'percentage_points',
        direction: overview.kpis.assignmentCompletionRate.direction,
        dataAvailability:
          assignmentEligibleDenominator > 0
            ? overview.kpis.assignmentCompletionRate.previous === null
              ? 'missing_baseline'
              : 'available'
            : 'zero_records',
        numerator: assignments.metrics.completedCount,
        denominator: assignmentEligibleDenominator,
        scopeNote: 'Non-cancelled assignments',
      },
      {
        key: 'overdueAssignments',
        label: 'Overdue Assignments',
        value: overview.kpis.overdueAssignments.current,
        unit: 'count',
        formattedValue: String(overview.kpis.overdueAssignments.current),
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: assignments.metrics.totalAssignments > 0 ? 'available' : 'zero_records',
      },
      {
        key: 'engagedCustomers',
        label: 'Engaged Customers',
        value: customers.metrics.engagedCustomers,
        unit: 'count',
        formattedValue: `${customers.metrics.engagedCustomers} / ${customers.metrics.totalCustomers}`,
        previousValue: null,
        delta: null,
        deltaPercent: null,
        comparisonMode: 'none',
        direction: 'na',
        dataAvailability: customers.metrics.totalCustomers > 0 ? 'available' : 'zero_records',
      },
    );

    return metrics;
  }

  private buildPeriodComparisons(
    overview: Awaited<ReturnType<AnalyticsService['getExecutiveOverview']>>,
  ): AIBriefingPeriodComparisonItem[] {
    const items: AIBriefingPeriodComparisonItem[] = [];

    const att = overview.kpis.attendanceRate;
    items.push({
      label: 'Attendance Rate',
      metricKey: 'attendanceRate',
      direction: att.direction,
      summary:
        att.previous === null
          ? `Current ${att.current}% (no prior-period baseline records)`
          : `Current ${att.current}% vs ${att.previous}% prior (${att.delta !== null && att.delta >= 0 ? '+' : ''}${att.delta} pp)`,
    });

    const visits = overview.kpis.completedVisits;
    items.push({
      label: 'Completed Visits',
      metricKey: 'completedVisits',
      direction: visits.direction,
      summary:
        visits.previous === null || visits.previous === 0
          ? `Current ${visits.current} vs ${visits.previous ?? 0} prior (relative % omitted for zero baseline)`
          : `Current ${visits.current} vs ${visits.previous} prior (${visits.deltaPercent !== null && visits.deltaPercent >= 0 ? '+' : ''}${visits.deltaPercent}%)`,
    });

    const ver = overview.kpis.visitVerificationRate;
    items.push({
      label: 'Visit Verification Rate',
      metricKey: 'visitVerificationRate',
      direction: ver.direction,
      summary:
        ver.previous === null
          ? `Current ${ver.current}% (no prior-period eligible visits)`
          : `Current ${ver.current}% vs ${ver.previous}% prior (${ver.delta !== null && ver.delta >= 0 ? '+' : ''}${ver.delta} pp)`,
    });

    const asn = overview.kpis.assignmentCompletionRate;
    items.push({
      label: 'Assignment Completion Rate',
      metricKey: 'assignmentCompletionRate',
      direction: asn.direction,
      summary:
        asn.previous === null
          ? `Current ${asn.current}% (no prior-period assignments)`
          : `Current ${asn.current}% vs ${asn.previous}% prior (${asn.delta !== null && asn.delta >= 0 ? '+' : ''}${asn.delta} pp)`,
    });

    return items;
  }

  private formatTitle(
    briefingType: AIBriefingType,
    scopeLabel: string,
    period: ResolvedBriefingPeriod,
  ): string {
    const labelMap: Record<AIBriefingType, string> = {
      DAILY: 'Daily Operational Briefing',
      WEEKLY: 'Weekly Operational Briefing',
      MONTHLY: 'Monthly Operational Briefing',
      CUSTOM: 'Custom Operational Briefing',
    };
    const datePart =
      period.startDateKey === period.endDateKey
        ? period.startDateKey
        : `${period.startDateKey} to ${period.endDateKey}`;
    return `${labelMap[briefingType]} — ${scopeLabel} (${datePart})`;
  }
}
