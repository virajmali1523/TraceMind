'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Bot,
  Building2,
  CalendarRange,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Info,
  Lightbulb,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import type {
  IntelligenceReportFormat,
  IntelligenceReportRecord,
  IntelligenceReportStatus,
  SystemRole,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCount } from '@/lib/format';
import { ReportSnapshotRatesChart } from './report-charts';
import {
  canActorDeleteReport,
  formatMetricCount,
  formatMetricRate,
  formatReportFileSize,
  getReportProvenanceInfo,
  getReportScopeLabel,
  parseReportSnapshot,
  REPORT_FORMATS,
  REPORT_STATUS_META,
  REPORT_TEMPLATE_CATALOG,
} from './reports-helpers';

export function ReportStatusBadge({ status }: { status: IntelligenceReportStatus }) {
  const meta = REPORT_STATUS_META[status];
  const Icon =
    status === 'COMPLETED'
      ? CheckCircle2
      : status === 'GENERATING'
        ? Loader2
        : status === 'QUEUED'
          ? Clock
          : status === 'FAILED'
            ? AlertCircle
            : Ban;

  return (
    <Badge variant={meta.variant} className="inline-flex items-center gap-1">
      <Icon
        className={`h-3 w-3 shrink-0 ${status === 'GENERATING' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{status}</span>
    </Badge>
  );
}

export function ReportDetailView({
  report,
  actorId,
  actorRole,
  activeFormatAction,
  isRetrying,
  isDeleting,
  isDiscussing,
  onDownloadOrExport,
  onRetry,
  onRequestDelete,
  onDiscuss,
}: {
  report: IntelligenceReportRecord;
  actorId?: string;
  actorRole: SystemRole;
  activeFormatAction: IntelligenceReportFormat | null;
  isRetrying: boolean;
  isDeleting: boolean;
  isDiscussing: boolean;
  onDownloadOrExport: (format: IntelligenceReportFormat) => void;
  onRetry: () => void;
  onRequestDelete: () => void;
  onDiscuss: () => void;
}) {
  const provenance = getReportProvenanceInfo(report);
  const scopeLabel = getReportScopeLabel(report);
  const templateMeta = REPORT_TEMPLATE_CATALOG[report.reportType];
  const canDelete = canActorDeleteReport(report, actorId, actorRole);
  const canRetry =
    report.generationStatus === 'FAILED' || report.generationStatus === 'CANCELLED';
  const isProcessing =
    report.generationStatus === 'QUEUED' || report.generationStatus === 'GENERATING';
  const isCompleted = report.generationStatus === 'COMPLETED';

  const parsed = React.useMemo(
    () => parseReportSnapshot(report.reportSnapshot),
    [report.reportSnapshot],
  );
  const narrative = report.narrativeContent;
  const completedFiles = React.useMemo(
    () => report.files.filter((f) => f.generationStatus === 'COMPLETED'),
    [report.files],
  );
  const allLimitations = React.useMemo(
    () =>
      Array.from(
        new Set([
          ...(report.limitations ?? []),
          ...(narrative?.dataLimitations ?? []),
        ]),
      ),
    [report.limitations, narrative?.dataLimitations],
  );

  return (
    <div className="min-w-0 max-w-full space-y-5">
      {/* Header & Metadata */}
      <div className="flex flex-col gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <ReportStatusBadge status={report.generationStatus} />
              <Badge
                variant={provenance.isAiGenerated ? 'default' : 'neutral'}
                className="inline-flex items-center gap-1"
              >
                {provenance.isAiGenerated ? (
                  <Bot className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Cpu className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{provenance.label}</span>
              </Badge>
              <Badge variant="outline">{templateMeta?.label ?? report.reportType}</Badge>
              <Badge variant="neutral">
                {report.generationMode === 'SCHEDULED' ? 'Scheduled' : 'On-Demand'}
              </Badge>
              {report.isPartialPeriod ? <Badge variant="warning">Partial Period</Badge> : null}
            </div>

            <h3 className="text-base font-semibold text-foreground sm:text-lg">
              {report.title}
            </h3>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{scopeLabel}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarRange className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {report.periodStartKey} to {report.periodEndKey} ({report.timezone})
                </span>
              </span>
              {report.requestedByName ? (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Requested by {report.requestedByName}</span>
                </span>
              ) : null}
              {report.generatedAt ? (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Generated {report.generatedAt.slice(0, 19).replace('T', ' ')} UTC</span>
                </span>
              ) : null}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {isCompleted
              ? REPORT_FORMATS.map((fmt) => {
                  const readyFile = completedFiles.find((f) => f.format === fmt);
                  const isBusy = activeFormatAction === fmt;
                  return (
                    <Button
                      key={fmt}
                      type="button"
                      size="sm"
                      variant={readyFile ? 'outline' : 'secondary'}
                      className="min-h-9"
                      isLoading={isBusy}
                      disabled={activeFormatAction !== null}
                      onClick={() => onDownloadOrExport(fmt)}
                      aria-label={`Download ${fmt} report`}
                      data-testid={`report-format-${fmt.toLowerCase()}-btn`}
                    >
                      {fmt === 'XLSX' ? (
                        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : readyFile ? (
                        <FileCheck2 className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                      ) : (
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{fmt}</span>
                    </Button>
                  );
                })
              : null}

            {canRetry ? (
              <Button
                type="button"
                size="sm"
                variant="primary"
                className="min-h-9"
                isLoading={isRetrying}
                disabled={isRetrying}
                onClick={onRetry}
                data-testid="retry-report-btn"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Report
              </Button>
            ) : null}

            {isCompleted ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9"
                isLoading={isDiscussing}
                disabled={isDiscussing}
                onClick={onDiscuss}
                data-testid="discuss-report-btn"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Discuss with AI
              </Button>
            ) : null}

            {canDelete ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9 border-danger/40 text-danger-text hover:bg-danger-soft/40"
                disabled={isDeleting}
                onClick={onRequestDelete}
                aria-label="Delete report"
                data-testid="delete-report-btn"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Delete</span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Processing / Failed State Notices */}
      {isProcessing ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/35 bg-warning-soft/25 p-4 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-warning-text" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                Report {report.generationStatus === 'QUEUED' ? 'queued for background generation' : 'snapshot & artifact rendering in progress'}
              </p>
              <p className="text-muted">
                Status refreshes automatically until completed or failed.
                {report.jobId ? ` Job reference: ${report.jobId}` : ''}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {report.generationStatus === 'FAILED' || report.generationStatus === 'CANCELLED' ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/35 bg-danger-soft/25 p-4 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger-text" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold text-danger-text">
                Report generation {report.generationStatus.toLowerCase()}
                {report.errorCode ? ` (${report.errorCode})` : ''}
              </p>
              <p className="text-muted">
                {report.errorMessage ||
                  'No completed artifacts were published for this run. You can retry generation safely.'}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="min-h-9"
            isLoading={isRetrying}
            disabled={isRetrying}
            onClick={onRetry}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Now
          </Button>
        </div>
      ) : null}

      {/* Provenance & Executive Summary */}
      {isCompleted && narrative ? (
        <div className="space-y-2 rounded-xl border border-primary/20 bg-primary-tint/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Executive Summary
            </span>
            <span className="text-[11px] text-muted">
              {provenance.isAiGenerated
                ? 'Narrative grounded on frozen snapshot via AI'
                : 'Deterministic fallback summary (no paid AI narrative generated)'}
            </span>
          </div>
          <p className="text-sm leading-relaxed text-foreground">{narrative.executiveSummary}</p>
          {narrative.periodComparisonSummary ? (
            <p className="text-xs italic text-muted">{narrative.periodComparisonSummary}</p>
          ) : null}
        </div>
      ) : null}

      {/* Authoritative Operational Snapshot KPIs */}
      {isCompleted && Object.keys(parsed.kpis).length > 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Key Operational Metrics (Frozen Snapshot)
            </h4>
            <span className="text-[11px] text-muted">
              Missing or zero-denominator rates remain hidden or marked Unavailable
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-border bg-surface-subtle/35 p-3">
              <p className="text-[11px] font-medium text-muted">Total Employees</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {formatMetricCount(parsed.kpis.totalEmployees?.current)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle/35 p-3">
              <p className="text-[11px] font-medium text-muted">Attendance Rate</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {formatMetricRate(parsed.kpis.attendanceRate?.current)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle/35 p-3">
              <p className="text-[11px] font-medium text-muted">Completed Visits</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {formatMetricCount(parsed.kpis.completedVisits?.current)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle/35 p-3">
              <p className="text-[11px] font-medium text-muted">Visit Verification Rate</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {formatMetricRate(parsed.kpis.visitVerificationRate?.current)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle/35 p-3">
              <p className="text-[11px] font-medium text-muted">Assignment Completion</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {formatMetricRate(parsed.kpis.assignmentCompletionRate?.current)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface-subtle/35 p-3">
              <p className="text-[11px] font-medium text-muted">Overdue Assignments</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                {formatMetricCount(parsed.kpis.overdueAssignments?.current)}
              </p>
            </div>
          </div>

          <ReportSnapshotRatesChart kpis={parsed.kpis} />
        </div>
      ) : null}

      {/* Findings & Review Suggestions */}
      {isCompleted && narrative ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {narrative.keyFindings.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface-subtle/25 p-3.5">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                Operational Findings
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                {narrative.keyFindings.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {narrative.positiveObservations.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface-subtle/25 p-3.5">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                Positive Observations
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                {narrative.positiveObservations.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {narrative.attentionRequired.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface-subtle/25 p-3.5">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                Areas Requiring Attention
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                {narrative.attentionRequired.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {narrative.managementReviewSuggestions.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface-subtle/25 p-3.5">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                Management Review Suggestions
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                {narrative.managementReviewSuggestions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Snapshot Domain Tables */}
      {isCompleted && parsed.attendanceRows.length > 0 ? (
        <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-surface p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Attendance Breakdown
            </h4>
            <span className="text-[11px] text-muted">
              Showing {formatCount(Math.min(10, parsed.attendanceRows.length))} of{' '}
              {formatCount(parsed.attendanceRows.length)}
            </span>
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label="Scrollable attendance breakdown table"
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Employee</th>
                  <th className="py-2 pr-3 font-semibold">Team</th>
                  <th className="py-2 pr-3 text-right font-semibold">Present</th>
                  <th className="py-2 pr-3 text-right font-semibold">Late</th>
                  <th className="py-2 pr-3 text-right font-semibold">Absent</th>
                  <th className="py-2 text-right font-semibold">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {parsed.attendanceRows.slice(0, 10).map((row, idx) => (
                  <tr key={row.employeeId ?? idx}>
                    <td className="py-2 pr-3 font-medium text-foreground">{row.name}</td>
                    <td className="py-2 pr-3 text-muted">{row.teamName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.presentDays}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.lateDays}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.absentDays}</td>
                    <td className="py-2 text-right font-medium tabular-nums">
                      {formatMetricRate(row.attendanceRate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {isCompleted && parsed.visitRows.length > 0 ? (
        <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-surface p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Visit Execution Breakdown
            </h4>
            <span className="text-[11px] text-muted">
              Showing {formatCount(Math.min(10, parsed.visitRows.length))} of{' '}
              {formatCount(parsed.visitRows.length)}
            </span>
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label="Scrollable visit execution breakdown table"
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Employee</th>
                  <th className="py-2 pr-3 font-semibold">Team</th>
                  <th className="py-2 pr-3 text-right font-semibold">Total</th>
                  <th className="py-2 pr-3 text-right font-semibold">Completed</th>
                  <th className="py-2 pr-3 text-right font-semibold">Verified</th>
                  <th className="py-2 text-right font-semibold">Flagged</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {parsed.visitRows.slice(0, 10).map((row, idx) => (
                  <tr key={row.employeeId ?? idx}>
                    <td className="py-2 pr-3 font-medium text-foreground">{row.name}</td>
                    <td className="py-2 pr-3 text-muted">{row.teamName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.totalVisits}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.completedVisits}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.verifiedVisits}</td>
                    <td className="py-2 text-right tabular-nums">{row.flaggedVisits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {isCompleted && parsed.customerRows.length > 0 ? (
        <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-surface p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Customer Engagement Breakdown
            </h4>
            <span className="text-[11px] text-muted">
              Showing {formatCount(Math.min(10, parsed.customerRows.length))} of{' '}
              {formatCount(parsed.customerRows.length)}
            </span>
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label="Scrollable customer engagement breakdown table"
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">Customer</th>
                  <th className="py-2 pr-3 font-semibold">City</th>
                  <th className="py-2 pr-3 text-right font-semibold">Visits</th>
                  <th className="py-2 pr-3 text-right font-semibold">Verified</th>
                  <th className="py-2 text-right font-semibold">Assignments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {parsed.customerRows.slice(0, 10).map((row, idx) => (
                  <tr key={row.customerId ?? idx}>
                    <td className="py-2 pr-3 font-medium text-foreground">{row.name}</td>
                    <td className="py-2 pr-3 text-muted">{row.city ?? '—'}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.totalVisits}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.verifiedVisits}</td>
                    <td className="py-2 text-right tabular-nums">{row.totalAssignments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Related Anomalies & Recommendations */}
      {isCompleted && (parsed.anomalies.length > 0 || parsed.recommendations.length > 0) ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {parsed.anomalies.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  <ShieldAlert className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Related Anomalies ({formatCount(parsed.anomalies.length)})
                </h4>
                <Link
                  href="/intelligence?tab=anomalies"
                  className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Open Workspace</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              <div className="space-y-2">
                {parsed.anomalies.slice(0, 5).map((item) => (
                  <Link
                    key={item.id}
                    href={`/intelligence?tab=anomalies&anomalyId=${item.id}`}
                    className="block rounded-lg border border-border/80 bg-surface-subtle/25 p-2.5 text-xs transition-colors hover:border-primary/40 hover:bg-surface-subtle/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={
                          item.severity === 'HIGH'
                            ? 'danger'
                            : item.severity === 'MEDIUM'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {item.severity}
                      </Badge>
                      <span className="text-[11px] text-muted">
                        {item.status} · {item.occurrenceCount}×
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-foreground line-clamp-1">{item.title}</p>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          {parsed.recommendations.length > 0 ? (
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  <Lightbulb className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Related Recommendations ({formatCount(parsed.recommendations.length)})
                </h4>
                <Link
                  href="/intelligence?tab=recommendations"
                  className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded py-1 text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Open Workspace</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              <div className="space-y-2">
                {parsed.recommendations.slice(0, 5).map((item) => (
                  <Link
                    key={item.id}
                    href={`/intelligence?tab=recommendations&recommendationId=${item.id}`}
                    className="block rounded-lg border border-border/80 bg-surface-subtle/25 p-2.5 text-xs transition-colors hover:border-primary/40 hover:bg-surface-subtle/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={
                          item.priority === 'HIGH'
                            ? 'danger'
                            : item.priority === 'MEDIUM'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {item.priority}
                      </Badge>
                      <span className="text-[11px] text-muted">{item.status}</span>
                    </div>
                    <p className="mt-1 font-medium text-foreground line-clamp-1">{item.title}</p>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Stored Export Artifacts */}
      {completedFiles.length > 0 ? (
        <div className="min-w-0 max-w-full rounded-xl border border-border bg-surface p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Generated Export Artifacts ({formatCount(completedFiles.length)})
            </p>
            <span className="text-[11px] text-muted">SHA-256 verified before streaming</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {completedFiles.map((file) => (
              <Button
                key={file.id}
                type="button"
                size="sm"
                variant="outline"
                className="h-auto min-h-9 max-w-full font-mono text-[11px]"
                isLoading={activeFormatAction === file.format}
                disabled={activeFormatAction !== null}
                onClick={() => onDownloadOrExport(file.format)}
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="max-w-[235px] truncate sm:max-w-none">
                  {file.fileName} ({formatReportFileSize(file.fileSizeBytes)})
                </span>
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Data Sources & Limitations */}
      <div className="rounded-xl border border-border bg-surface-subtle/20 p-3.5 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wide text-muted">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Data Sources & Limitations</span>
        </div>
        <p className="text-muted">
          <strong className="text-foreground">Template coverage:</strong>{' '}
          {templateMeta?.dataSourcesNote ?? 'Authorized Operational Data'}
          {report.dataSources && report.dataSources.length > 0
            ? ` · Sources: ${report.dataSources.map((s) => s.serviceMethod).join(', ')}`
            : ''}
        </p>
        {allLimitations.length > 0 ? (
          <ul className="list-disc space-y-1 pl-4 text-muted">
            {allLimitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">
            Snapshot frozen at generation time; historical reports retain point-in-time values.
          </p>
        )}
      </div>
    </div>
  );
}
