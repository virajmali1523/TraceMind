import {
  AIStructuredBlock,
  AIToolName,
  SystemRole,
} from '@tracemind/shared-types';

export type AIToolDetailLevel = 'summary' | 'detailed';

function cleanText(value: unknown, maxLen = 120): string {
  if (typeof value !== 'string') return '';
  let out = '';
  for (let i = 0; i < value.length && out.length < maxLen; i += 1) {
    const code = value.charCodeAt(i);
    out += code < 32 || code === 127 ? ' ' : value[i]!;
  }
  return out.trim();
}

function capArray<T>(
  items: T[],
  limit: number,
): { items: T[]; totalCount: number; truncated: boolean } {
  if (items.length <= limit) {
    return { items, totalCount: items.length, truncated: false };
  }
  return {
    items: items.slice(0, limit),
    totalCount: items.length,
    truncated: true,
  };
}

export function enforceResponseByteCap(
  payload: Record<string, unknown>,
  maxBytes: number,
): { payload: Record<string, unknown>; truncated: boolean } {
  let truncated = Boolean(payload.truncated);
  const candidate: Record<string, unknown> = { ...payload };

  const trimCandidates = [
    'employeeBreakdown',
    'employeeScorecards',
    'customerBreakdown',
    'topCustomers',
    'organizationComparisons',
    'teamLeaderPerformance',
    'teamComparison',
    'comparisons',
    'dailyTrend',
    'trends',
    'organizationGrowth',
  ];

  const byteLength = (obj: unknown) => Buffer.byteLength(JSON.stringify(obj), 'utf8');

  if (byteLength(candidate) <= maxBytes) {
    return { payload: candidate, truncated };
  }

  for (const key of trimCandidates) {
    const val = candidate[key];
    if (!Array.isArray(val) || val.length <= 5) continue;

    while (Array.isArray(candidate[key]) && (candidate[key] as unknown[]).length > 5) {
      const current = candidate[key] as unknown[];
      candidate[key] = current.slice(0, Math.max(5, Math.floor(current.length / 2)));
      truncated = true;
      candidate.truncated = true;
      if (byteLength(candidate) <= maxBytes) {
        return { payload: candidate, truncated };
      }
    }
  }

  for (const key of trimCandidates) {
    if (Array.isArray(candidate[key]) && (candidate[key] as unknown[]).length > 0) {
      candidate[key] = [];
      truncated = true;
      candidate.truncated = true;
      if (byteLength(candidate) <= maxBytes) {
        return { payload: candidate, truncated };
      }
    }
  }

  return { payload: candidate, truncated };
}

export function sanitizeToolOutput(params: {
  tool: AIToolName;
  actorRole: SystemRole;
  raw: Record<string, unknown>;
  maxBytes: number;
  detailLevel?: AIToolDetailLevel;
}): { data: Record<string, unknown>; truncated: boolean } {
  const { tool, actorRole, raw, maxBytes, detailLevel = 'summary' } = params;
  const isSummary = detailLevel === 'summary';
  let projected: Record<string, unknown>;

  switch (tool) {
    case 'get_operational_overview': {
      const trends = Array.isArray(raw.trends) ? raw.trends : [];
      const comparisons = Array.isArray(raw.comparisons) ? raw.comparisons : [];
      const cappedTrends = isSummary ? capArray([], 0) : capArray(trends.slice(-14), 14);
      const cappedComp = capArray(comparisons, isSummary ? 8 : 15);
      projected = {
        period: raw.period,
        attendanceScope: raw.attendanceScope ?? 'FIELD_AGENT',
        denominators: raw.denominators,
        kpis: raw.kpis,
        verificationDistribution: raw.verificationDistribution,
        comparisons: cappedComp.items,
        ...(isSummary
          ? {
              summaryMode: true,
              omittedSections: trends.length > 0 ? ['dailyTrends'] : [],
            }
          : { trends: cappedTrends.items }),
        truncated: cappedTrends.truncated || cappedComp.truncated,
      };
      break;
    }

    case 'get_attendance_analytics': {
      const empRows = (Array.isArray(raw.employeeBreakdown) ? raw.employeeBreakdown : []).map(
        (row: Record<string, unknown>) => ({
          employeeId: row.employeeId,
          name: cleanText(row.name),
          employeeCode: cleanText(row.employeeCode, 32),
          teamName: cleanText(row.teamName),
          recordedDays: row.recordedDays,
          missingDays: row.missingDays,
          presentDays: row.presentDays,
          absentDays: row.absentDays,
          lateDays: row.lateDays,
          halfDays: row.halfDays,
          incompleteRecords: row.incompleteRecords,
          avgWorkingMinutes: row.avgWorkingMinutes,
          attendanceRate: row.attendanceRate,
        }),
      );
      const rawTeams = Array.isArray(raw.teamComparison) ? raw.teamComparison : [];
      const teamComp = capArray(rawTeams, isSummary ? 10 : 20);
      const cappedEmp = isSummary ? capArray([], 0) : capArray(empRows, 25);
      const daily = isSummary
        ? capArray([], 0)
        : capArray((Array.isArray(raw.dailyTrend) ? raw.dailyTrend : []).slice(-14), 14);
      projected = {
        period: raw.period,
        attendanceScope: raw.attendanceScope ?? 'FIELD_AGENT',
        semanticsNote: raw.semanticsNote,
        metrics: raw.metrics,
        statusDistribution: raw.statusDistribution,
        teamComparison: teamComp.items,
        employeeBreakdownCount: empRows.length,
        ...(isSummary
          ? {
              summaryMode: true,
              omittedSections: ['employeeBreakdown', 'dailyTrend'],
            }
          : {
              employeeBreakdown: cappedEmp.items,
              dailyTrend: daily.items,
            }),
        truncated: cappedEmp.truncated || teamComp.truncated || daily.truncated,
      };
      break;
    }

    case 'get_visit_analytics': {
      const empRows = (Array.isArray(raw.employeeBreakdown) ? raw.employeeBreakdown : []).map(
        (row: Record<string, unknown>) => ({
          employeeId: row.employeeId,
          name: cleanText(row.name),
          employeeCode: cleanText(row.employeeCode, 32),
          teamName: cleanText(row.teamName),
          totalVisits: row.totalVisits,
          completedVisits: row.completedVisits,
          verifiedVisits: row.verifiedVisits,
          flaggedVisits: row.flaggedVisits,
          withinGeofence: row.withinGeofence,
        }),
      );
      const rawTeams = Array.isArray(raw.teamComparison) ? raw.teamComparison : [];
      const teamComp = capArray(rawTeams, isSummary ? 10 : 20);
      const cappedEmp = isSummary ? capArray([], 0) : capArray(empRows, 25);
      const daily = isSummary
        ? capArray([], 0)
        : capArray((Array.isArray(raw.dailyTrend) ? raw.dailyTrend : []).slice(-14), 14);
      projected = {
        period: raw.period,
        metrics: raw.metrics,
        statusDistribution: raw.statusDistribution,
        verificationDistribution: raw.verificationDistribution,
        teamComparison: teamComp.items,
        employeeBreakdownCount: empRows.length,
        ...(isSummary
          ? {
              summaryMode: true,
              omittedSections: ['employeeBreakdown', 'dailyTrend'],
            }
          : {
              employeeBreakdown: cappedEmp.items,
              dailyTrend: daily.items,
            }),
        truncated: cappedEmp.truncated || teamComp.truncated || daily.truncated,
      };
      break;
    }

    case 'get_assignment_analytics': {
      const empRows = (Array.isArray(raw.employeeBreakdown) ? raw.employeeBreakdown : []).map(
        (row: Record<string, unknown>) => ({
          employeeId: row.employeeId,
          name: cleanText(row.name),
          employeeCode: cleanText(row.employeeCode, 32),
          teamName: cleanText(row.teamName),
          total: row.total,
          completed: row.completed,
          inProgress: row.inProgress,
          overdue: row.overdue,
        }),
      );
      const rawTeams = Array.isArray(raw.teamComparison) ? raw.teamComparison : [];
      const teamComp = capArray(rawTeams, isSummary ? 10 : 20);
      const cappedEmp = isSummary ? capArray([], 0) : capArray(empRows, 25);
      const daily = isSummary
        ? capArray([], 0)
        : capArray((Array.isArray(raw.dailyTrend) ? raw.dailyTrend : []).slice(-14), 14);
      projected = {
        period: raw.period,
        metrics: raw.metrics,
        statusDistribution: raw.statusDistribution,
        priorityDistribution: raw.priorityDistribution,
        teamComparison: teamComp.items,
        employeeBreakdownCount: empRows.length,
        ...(isSummary
          ? {
              summaryMode: true,
              omittedSections: ['employeeBreakdown', 'dailyTrend'],
            }
          : {
              employeeBreakdown: cappedEmp.items,
              dailyTrend: daily.items,
            }),
        truncated: cappedEmp.truncated || teamComp.truncated || daily.truncated,
      };
      break;
    }

    case 'get_workforce_performance': {
      const scorecards = (
        Array.isArray(raw.employeeScorecards) ? raw.employeeScorecards : []
      ).map((row: Record<string, unknown>) => ({
        employeeId: row.employeeId,
        name: cleanText(row.name),
        employeeCode: cleanText(row.employeeCode, 32),
        status: row.status,
        teamName: cleanText(row.teamName),
        teamLeaderName: cleanText(row.teamLeaderName),
        attendanceRate: row.attendanceRate,
        totalVisits: row.totalVisits,
        completedVisits: row.completedVisits,
        verifiedVisits: row.verifiedVisits,
        verificationRate: row.verificationRate,
        avgVisitMinutes: row.avgVisitMinutes,
        totalAssignments: row.totalAssignments,
        completedAssignments: row.completedAssignments,
        assignmentCompletionRate: row.assignmentCompletionRate,
      }));
      const cappedScorecards = capArray(scorecards, isSummary ? 10 : 25);
      const leaders = capArray(
        Array.isArray(raw.teamLeaderPerformance) ? raw.teamLeaderPerformance : [],
        isSummary ? 10 : 20,
      );
      projected = {
        period: raw.period,
        employeeScorecards: cappedScorecards.items,
        employeeScorecardsTotal: cappedScorecards.totalCount,
        teamLeaderPerformance: leaders.items,
        summaryMode: isSummary,
        truncated: cappedScorecards.truncated || leaders.truncated,
      };
      break;
    }

    case 'get_customer_analytics': {
      let breakdown = (Array.isArray(raw.customerBreakdown) ? raw.customerBreakdown : []).map(
        (row: Record<string, unknown>) => ({
          customerId: row.customerId,
          name: cleanText(row.name),
          city: cleanText(row.city, 64),
          totalVisits: Number(row.totalVisits ?? 0),
          completedVisits: Number(row.completedVisits ?? 0),
          verifiedVisits: Number(row.verifiedVisits ?? 0),
          totalAssignments: Number(row.totalAssignments ?? 0),
          completedAssignments: Number(row.completedAssignments ?? 0),
          lastVisitAt: row.lastVisitAt ?? null,
        }),
      );

      if (actorRole === SystemRole.TEAM_LEADER) {
        breakdown = breakdown.filter(
          (row) => row.totalVisits > 0 || row.totalAssignments > 0,
        );
      }

      const sortedTop = [...breakdown].sort((a, b) => b.totalVisits - a.totalVisits);
      const cappedTop = capArray(sortedTop, isSummary ? 5 : 15);
      projected = {
        period: raw.period,
        metrics: {
          ...(typeof raw.metrics === 'object' && raw.metrics ? raw.metrics : {}),
          ...(actorRole === SystemRole.TEAM_LEADER
            ? { totalCustomers: breakdown.length }
            : {}),
        },
        topCustomers: cappedTop.items,
        totalCustomersInScope: breakdown.length,
        summaryMode: isSummary,
        truncated: cappedTop.truncated,
      };
      break;
    }

    case 'get_platform_analytics': {
      const comps = capArray(
        Array.isArray(raw.organizationComparisons) ? raw.organizationComparisons : [],
        isSummary ? 10 : 25,
      );
      const growth = isSummary
        ? capArray([], 0)
        : capArray(
            (Array.isArray(raw.organizationGrowth) ? raw.organizationGrowth : []).slice(-12),
            12,
          );
      projected = {
        period: raw.period,
        summary: raw.summary,
        ...(isSummary ? { summaryMode: true } : { organizationGrowth: growth.items }),
        organizationComparisons: comps.items,
        organizationComparisonsTotal: comps.totalCount,
        truncated: comps.truncated || growth.truncated,
      };
      break;
    }

    case 'get_available_filters': {
      projected = {
        organizations: raw.organizations ?? [],
        teams: raw.teams ?? [],
        employees: raw.employees ?? [],
        customers: raw.customers ?? [],
        counts: raw.counts ?? {},
        truncated: Boolean(raw.truncated),
      };
      break;
    }

    case 'get_operational_anomalies': {
      const items = (Array.isArray(raw.items) ? raw.items : [])
        .slice(0, isSummary ? 8 : 12)
        .map((row: Record<string, unknown>) => ({
          id: row.id,
          ruleCode: row.ruleCode,
          category: row.category,
          severity: row.severity,
          status: row.status,
          title: cleanText(row.title, 120),
          summary: cleanText(row.summary, 220),
          teamName: row.teamName ? cleanText(row.teamName, 80) : null,
          occurrenceCount: Number(row.occurrenceCount ?? 1),
          lastDetectedAt: row.lastDetectedAt ?? null,
          observedMetric: row.observedMetric ?? {},
          baselineMetric: row.baselineMetric ?? null,
          limitations: Array.isArray(row.limitations) ? row.limitations.slice(0, 2) : [],
        }));
      projected = {
        overview: raw.overview ?? {},
        items,
        total: Number(raw.total ?? items.length),
        summaryMode: isSummary,
        truncated: Number(raw.total ?? items.length) > items.length,
      };
      break;
    }

    case 'get_operational_recommendations': {
      const items = (Array.isArray(raw.items) ? raw.items : [])
        .slice(0, isSummary ? 6 : 12)
        .map((row: Record<string, unknown>) => ({
          id: row.id,
          ruleCode: row.ruleCode,
          category: row.category,
          priority: row.priority,
          status: row.status,
          title: cleanText(row.title, 120),
          summary: cleanText(row.summary, 220),
          teamName: row.teamName ? cleanText(row.teamName, 80) : null,
          sourceAnomalyId: row.sourceAnomalyId ?? null,
          metricReferences: Array.isArray(row.metricReferences)
            ? row.metricReferences.slice(0, 4)
            : [],
          suggestedActions: Array.isArray(row.suggestedActions)
            ? row.suggestedActions.slice(0, 3)
            : [],
          limitations: Array.isArray(row.limitations) ? row.limitations.slice(0, 2) : [],
        }));
      projected = {
        overview: raw.overview ?? {},
        items,
        total: Number(raw.total ?? items.length),
        summaryMode: isSummary,
        truncated: Number(raw.total ?? items.length) > items.length,
      };
      break;
    }

    case 'get_intelligence_report_summary': {
      const items = (Array.isArray(raw.items) ? raw.items : [])
        .slice(0, isSummary ? 3 : 5)
        .map((row: Record<string, unknown>) => ({
          id: row.id,
          reportType: row.reportType,
          scopeType: row.scopeType,
          title: cleanText(row.title, 120),
          periodStartKey: row.periodStartKey,
          periodEndKey: row.periodEndKey,
          timezone: row.timezone,
          generationStatus: row.generationStatus,
          generatedAt: row.generatedAt ?? null,
          executiveSummary: row.executiveSummary ? cleanText(row.executiveSummary, 400) : null,
          keyFindings: Array.isArray(row.keyFindings) ? row.keyFindings.slice(0, 4) : [],
          kpis: row.kpis ?? null,
          limitations: Array.isArray(row.limitations) ? row.limitations.slice(0, 3) : [],
        }));
      projected = {
        items,
        total: Number(raw.total ?? items.length),
        summaryMode: isSummary,
        truncated: Number(raw.total ?? items.length) > items.length,
      };
      break;
    }
  }

  const capped = enforceResponseByteCap(projected, maxBytes);
  return {
    data: capped.payload,
    truncated: capped.truncated,
  };
}

export function buildStructuredBlocksFromToolResult(
  tool: AIToolName,
  sanitizedData: Record<string, unknown>,
): AIStructuredBlock[] {
  const blocks: AIStructuredBlock[] = [];

  if (tool === 'get_attendance_analytics' && typeof sanitizedData.metrics === 'object' && sanitizedData.metrics) {
    const m = sanitizedData.metrics as Record<string, unknown>;
    const recorded = Number(m.totalRecorded ?? 0);
    const presentPlusLate = Number(m.presentRecords ?? 0) + Number(m.lateRecords ?? 0);
    blocks.push({
      type: 'kpi_summary',
      title: 'Field Agent Attendance Metrics',
      items: [
        {
          label: 'Attendance Rate',
          value: recorded > 0 ? `${m.attendanceRate ?? 0}%` : '—',
          sublabel: recorded > 0 ? `${recorded} recorded (Field Agents)` : '0 recorded',
        },
        {
          label: 'Punctuality Rate',
          value: presentPlusLate > 0 ? `${m.punctualityRate ?? 0}%` : '—',
          sublabel: presentPlusLate > 0 ? `${presentPlusLate} Present + Late` : 'No timing records',
        },
        { label: 'Present / Late', value: `${m.presentRecords ?? 0} / ${m.lateRecords ?? 0}` },
        { label: 'Incomplete Records', value: Number(m.incompleteRecords ?? 0) },
      ],
    });
  } else if (tool === 'get_visit_analytics' && typeof sanitizedData.metrics === 'object' && sanitizedData.metrics) {
    const m = sanitizedData.metrics as Record<string, unknown>;
    const totalVisits = Number(m.totalVisits ?? 0);
    const activeDenom =
      m.activeOutcomeDenominator !== undefined
        ? Number(m.activeOutcomeDenominator ?? 0)
        : Math.max(0, totalVisits - Number(m.cancelledVisits ?? 0));
    const verifDenom =
      m.verificationEligibleDenominator !== undefined
        ? Number(m.verificationEligibleDenominator ?? 0)
        : Number(m.checkedInVisits ?? 0) + Number(m.completedVisits ?? 0);
    const geoEvalCount = Number(m.geofenceEvaluatedCount ?? 0);
    blocks.push({
      type: 'kpi_summary',
      title: 'Visit Metrics',
      items: [
        { label: 'Total Visits', value: totalVisits },
        { label: 'Completion Rate', value: activeDenom > 0 ? `${m.visitCompletionRate ?? 0}%` : '—' },
        { label: 'Verification Rate', value: verifDenom > 0 ? `${m.visitVerificationRate ?? 0}%` : '—' },
        {
          label: 'Geofence Compliance',
          value: geoEvalCount > 0 ? `${m.geofenceComplianceRate ?? 0}%` : 'Not evaluated',
          sublabel: geoEvalCount > 0 ? `${geoEvalCount} evaluated` : 'Missing coordinates',
        },
      ],
    });
  } else if (tool === 'get_assignment_analytics' && typeof sanitizedData.metrics === 'object' && sanitizedData.metrics) {
    const m = sanitizedData.metrics as Record<string, unknown>;
    const totalAsn = Number(m.totalAssignments ?? 0);
    const nonCancelled = Math.max(0, totalAsn - Number(m.cancelledCount ?? 0));
    blocks.push({
      type: 'kpi_summary',
      title: 'Assignment Metrics',
      items: [
        { label: 'Total Assignments', value: totalAsn },
        { label: 'Completed', value: Number(m.completedCount ?? 0) },
        { label: 'Overdue', value: Number(m.overdueCount ?? 0) },
        { label: 'Completion Rate', value: nonCancelled > 0 ? `${m.completionRate ?? 0}%` : '—' },
      ],
    });
  } else if (tool === 'get_platform_analytics' && typeof sanitizedData.summary === 'object' && sanitizedData.summary) {
    const s = sanitizedData.summary as Record<string, unknown>;
    blocks.push({
      type: 'kpi_summary',
      title: 'Platform Summary',
      items: [
        { label: 'Organizations', value: Number(s.totalOrganizations ?? 0) },
        { label: 'Active Orgs', value: Number(s.activeOrganizations ?? 0) },
        { label: 'Team Leaders', value: Number(s.totalTeamLeaders ?? 0) },
        { label: 'Field Employees', value: Number(s.totalEmployees ?? 0) },
      ],
    });
    const comps = Array.isArray(sanitizedData.organizationComparisons)
      ? (sanitizedData.organizationComparisons as Array<Record<string, unknown>>).slice(0, 5)
      : [];
    if (comps.length > 0) {
      blocks.push({
        type: 'comparison_table',
        title: 'Organization Comparison',
        columns: ['Organization', 'Employees', 'Attendance %', 'Visits', 'Completion %'],
        rows: comps.map((c) => [
          cleanText(c.name ?? c.organizationName ?? 'Org', 40),
          Number(c.totalEmployees ?? c.employeeCount ?? 0),
          `${c.attendanceRate ?? 0}%`,
          Number(c.totalVisits ?? c.completedVisits ?? 0),
          `${c.assignmentCompletionRate ?? 0}%`,
        ]),
      });
    }
  } else if (tool === 'get_operational_overview' && typeof sanitizedData.kpis === 'object' && sanitizedData.kpis) {
    const kpis = sanitizedData.kpis as Record<string, { current?: number | null }>;
    const denoms = (sanitizedData.denominators ?? {}) as Record<string, number | undefined>;
    const attUnavailable = denoms.attendanceRecorded === 0 || kpis.attendanceRate?.current === null;
    blocks.push({
      type: 'kpi_summary',
      title: 'Executive Overview KPIs',
      items: [
        { label: 'Total Field Agents', value: Number(kpis.totalEmployees?.current ?? 0) },
        {
          label: 'Attendance Rate',
          value: attUnavailable ? '—' : `${kpis.attendanceRate?.current ?? 0}%`,
          sublabel:
            denoms.attendanceRecorded !== undefined
              ? `${denoms.attendanceRecorded} Field Agent records`
              : 'Field Agents only',
        },
        { label: 'Completed Visits', value: Number(kpis.completedVisits?.current ?? 0) },
        { label: 'Open Assignments', value: Number(kpis.pendingAssignments?.current ?? 0) },
      ],
    });
  }

  return blocks;
}
