'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Download,
  FileSpreadsheet,
  FileText,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/features/analytics/charts-theme';
import {
  IntelligenceReportFormat,
  IntelligenceReportRecord,
  IntelligenceReportStatus,
  IntelligenceReportSummaryRecord,
  IntelligenceReportType,
  SystemRole,
} from '@tracemind/shared-types';
import { analyticsService } from '@/services/analytics.service';
import { intelligenceService } from '@/services/intelligence.service';
import { useAuth } from '@/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import {
  IntelligenceWorkspaceSkeleton,
  ListSkeleton,
  ReportPreviewSkeleton,
} from '@/components/ui/skeleton-presets';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';

const REPORT_TYPE_LABELS: Record<IntelligenceReportType, string> = {
  EXECUTIVE_PERFORMANCE: 'Executive Performance',
  ATTENDANCE: 'Attendance Operations',
  VISIT_PERFORMANCE: 'Visit Performance',
  ASSIGNMENT_PERFORMANCE: 'Assignment Delivery',
  WORKFORCE_OPERATIONS: 'Workforce Operations',
  CUSTOMER_ENGAGEMENT: 'Customer Engagement',
  ANOMALY_REVIEW: 'Anomaly Review',
  CUSTOM_INTELLIGENCE: 'Custom Multi-Section',
};

const STATUS_BADGE: Record<
  IntelligenceReportStatus,
  'warning' | 'secondary' | 'success' | 'danger' | 'outline'
> = {
  QUEUED: 'warning',
  GENERATING: 'secondary',
  COMPLETED: 'success',
  FAILED: 'danger',
  CANCELLED: 'outline',
};

const CUSTOM_SECTION_OPTIONS = [
  'overview',
  'attendance',
  'visits',
  'assignments',
  'workforce',
  'customers',
  'anomalies',
  'recommendations',
] as const;

export function ReportsWorkspace({
  initialReportId,
  onDiscussConversation,
}: {
  initialReportId?: string | null;
  onDiscussConversation: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const role = user?.role ?? SystemRole.ORGANIZATION_ADMIN;
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;

  // Report generation form
  const [reportType, setReportType] = React.useState<IntelligenceReportType>(
    'EXECUTIVE_PERFORMANCE',
  );
  const [cadence, setCadence] = React.useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'>('WEEKLY');
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [selectedOrgId, setSelectedOrgId] = React.useState('');
  const [selectedTeamId, setSelectedTeamId] = React.useState('');
  const [formats, setFormats] = React.useState<IntelligenceReportFormat[]>(['PDF']);
  const [customSections, setCustomSections] = React.useState<string[]>([
    'overview',
    'attendance',
    'visits',
    'anomalies',
    'recommendations',
  ]);

  const [selectedReportId, setSelectedReportId] = React.useState<string | null>(
    initialReportId ?? null,
  );
  const [showScheduleModal, setShowScheduleModal] = React.useState(false);

  // Schedule form
  const [schedFrequency, setSchedFrequency] = React.useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>(
    'WEEKLY',
  );
  const [schedTime, setSchedTime] = React.useState('08:00');
  const [schedEnabled, setSchedEnabled] = React.useState(false);

  const filtersQuery = useQuery({
    queryKey: ['analytics-filters', selectedOrgId],
    queryFn: () =>
      analyticsService.getFilterOptions({
        preset: 'last_30_days',
        startDate: '',
        endDate: '',
        organizationId: selectedOrgId,
        teamId: '',
        employeeId: '',
        customerId: '',
      }),
  });

  const listQuery = useQuery({
    queryKey: ['intelligence-reports', selectedOrgId, selectedTeamId],
    queryFn: () =>
      intelligenceService.listReports({
        page: 1,
        limit: 20,
        organizationId: selectedOrgId || undefined,
        teamId: selectedTeamId || undefined,
      }),
    refetchInterval: (q) => {
      const items = q.state.data?.items ?? [];
      const hasPending = items.some(
        (r) => r.generationStatus === 'QUEUED' || r.generationStatus === 'GENERATING',
      );
      return hasPending ? 2500 : false;
    },
  });

  const activeId = selectedReportId ?? listQuery.data?.items[0]?.id ?? null;

  const detailQuery = useQuery({
    queryKey: ['intelligence-report-detail', activeId],
    queryFn: () => intelligenceService.getReport(activeId!),
    enabled: Boolean(activeId),
    refetchInterval: (q) => {
      const st = q.state.data?.generationStatus;
      return st === 'QUEUED' || st === 'GENERATING' ? 2000 : false;
    },
  });

  const schedulesQuery = useQuery({
    queryKey: ['intelligence-report-schedules'],
    queryFn: () => intelligenceService.listReportSchedules(),
    enabled: showScheduleModal,
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      intelligenceService.generateReport({
        reportType,
        cadence,
        organizationId: selectedOrgId || undefined,
        teamId: selectedTeamId || undefined,
        ...(cadence === 'CUSTOM' && startDate && endDate ? { startDate, endDate } : {}),
        ...(reportType === 'CUSTOM_INTELLIGENCE' ? { sections: customSections } : {}),
        formats,
      }),
    onSuccess: (res) => {
      setSelectedReportId(res.report.id);
      void queryClient.invalidateQueries({ queryKey: ['intelligence-reports'] });
      notify({
        tone: 'success',
        title: res.reused ? 'Reused verified report' : 'Report generation queued',
        description: res.reused
          ? 'Returned matching cached report without extra AI call.'
          : 'Building authoritative snapshot and rendering export files.',
      });
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Unable to generate report',
        description: err instanceof Error ? err.message : 'Check reporting period and permissions.',
      }),
  });

  const exportFormatMutation = useMutation({
    mutationFn: async ({
      reportId,
      format,
    }: {
      reportId: string;
      format: IntelligenceReportFormat;
    }) => {
      const file = await intelligenceService.exportReportFormat(reportId, format);
      await intelligenceService.downloadReportFile(reportId, file.id, file.fileName);
      return file;
    },
    onSuccess: (file) => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence-report-detail', activeId] });
      notify({
        tone: 'success',
        title: `${file.format} downloaded`,
        description: `${file.fileName} (${Math.round(file.fileSizeBytes / 1024)} KB)`,
      });
    },
    onError: (err) =>
      notify({
        tone: 'error',
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Could not render export file.',
      }),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.retryReport(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence-reports'] });
      void queryClient.invalidateQueries({ queryKey: ['intelligence-report-detail', activeId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.deleteReport(id),
    onSuccess: () => {
      setSelectedReportId(null);
      void queryClient.invalidateQueries({ queryKey: ['intelligence-reports'] });
      notify({ tone: 'success', title: 'Report deleted' });
    },
  });

  const discussMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.discussReport(id),
    onSuccess: (res) => onDiscussConversation(res.conversationId),
  });

  const createScheduleMutation = useMutation({
    mutationFn: () =>
      intelligenceService.createReportSchedule({
        reportType,
        frequency: schedFrequency,
        organizationId: selectedOrgId || undefined,
        teamId: selectedTeamId || undefined,
        formats,
        scheduledLocalTime: schedTime,
        enabled: schedEnabled,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['intelligence-report-schedules'] });
      notify({
        tone: 'success',
        title: 'Report schedule saved',
        description: schedEnabled ? 'Schedule is active.' : 'Saved in disabled state.',
      });
    },
  });

  const toggleScheduleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      intelligenceService.updateReportSchedule(id, { enabled }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['intelligence-report-schedules'] }),
  });

  const toggleFormat = (fmt: IntelligenceReportFormat) => {
    setFormats((prev) =>
      prev.includes(fmt) ? (prev.length > 1 ? prev.filter((f) => f !== fmt) : prev) : [...prev, fmt],
    );
  };

  const toggleSection = (sec: string) => {
    setCustomSections((prev) =>
      prev.includes(sec) ? (prev.length > 1 ? prev.filter((s) => s !== sec) : prev) : [...prev, sec],
    );
  };

  const reports: IntelligenceReportSummaryRecord[] = listQuery.data?.items ?? [];
  const activeReport: IntelligenceReportRecord | undefined = detailQuery.data;
  const orgOptions = filtersQuery.data?.organizations ?? [];
  const teamOptions = filtersQuery.data?.teams ?? [];

  if (listQuery.isLoading && !listQuery.data) {
    return <IntelligenceWorkspaceSkeleton mode="reports" />;
  }
  if (listQuery.isError) {
    return (
      <ErrorState
        description="Unable to load AI Reports."
        onRetry={() => void listQuery.refetch()}
      />
    );
  }

  const kpis = (activeReport?.reportSnapshot?.kpis ?? {}) as Record<
    string,
    { current?: number; deltaPercent?: number | null }
  >;
  const chartData = activeReport
    ? [
        { name: 'Attendance %', value: kpis.attendanceRate?.current ?? 0 },
        { name: 'Verification %', value: kpis.visitVerificationRate?.current ?? 0 },
        { name: 'Tasks Done %', value: kpis.assignmentCompletionRate?.current ?? 0 },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Report Generator Header & Form */}
      <div className="rounded-xl border border-border bg-surface p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <FileText className="h-5 w-5 text-primary" />
              AI Operational Reports & Exports
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Authoritative KPI snapshots paired with grounded narratives and downloadable PDF, Excel (.xlsx), and formula-safe CSV files.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setShowScheduleModal(true)}>
            <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
            Scheduled Reports
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Report Template</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as IntelligenceReportType)}
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              {Object.entries(REPORT_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Period Cadence</label>
            <select
              value={cadence}
              onChange={(e) =>
                setCadence(e.target.value as 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM')
              }
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="DAILY">Previous Completed Day</option>
              <option value="WEEKLY">Last Completed 7 Days</option>
              <option value="MONTHLY">Previous Calendar Month</option>
              <option value="CUSTOM">Custom Date Range</option>
            </select>
          </div>
          {isSuperAdmin && (
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted">Organization</label>
              <select
                value={selectedOrgId}
                onChange={(e) => {
                  setSelectedOrgId(e.target.value);
                  setSelectedTeamId('');
                }}
                className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
              >
                <option value="">Platform-Wide</option>
                {orgOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Team Scope</label>
            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="">All Authorized Teams</option>
              {teamOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Export Formats</label>
            <div className="flex gap-1.5">
              {(['PDF', 'XLSX', 'CSV'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => toggleFormat(fmt)}
                  className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                    formats.includes(fmt)
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-background text-muted hover:text-foreground'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>
        </div>

        {cadence === 'CUSTOM' && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="report-custom-start-date" className="mb-1 block text-[11px] font-medium text-muted">
                Start Date
              </label>
              <input
                id="report-custom-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="report-custom-end-date" className="mb-1 block text-[11px] font-medium text-muted">
                End Date
              </label>
              <input
                id="report-custom-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        )}

        {reportType === 'CUSTOM_INTELLIGENCE' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-muted">Included Sections:</span>
            {CUSTOM_SECTION_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => toggleSection(sec)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize ${
                  customSections.includes(sec)
                    ? 'border-primary bg-primary-tint text-primary'
                    : 'border-border bg-background text-muted'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <Button
            size="sm"
            isLoading={generateMutation.isPending}
            onClick={() => generateMutation.mutate()}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Generate Report
          </Button>
        </div>
      </div>

      {/* Reports Split History + Preview */}
      {reports.length === 0 ? (
        <EmptyState
          title="No reports generated yet"
          description="Select a report template and cadence above to create your first downloadable operational report."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Generation History */}
          <div className="space-y-2.5 lg:col-span-4">
            {reports.map((rep) => {
              const isSelected = activeId === rep.id;
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => setSelectedReportId(rep.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-primary bg-primary-tint/50 shadow-xs'
                      : 'border-border bg-surface hover:border-primary/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={STATUS_BADGE[rep.generationStatus]}>
                      {rep.generationStatus}
                    </Badge>
                    <span className="text-[11px] text-muted">{rep.reportType}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm font-semibold text-foreground">
                    {rep.title}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
                    <span>
                      {rep.periodStartKey} → {rep.periodEndKey}
                    </span>
                    <span>{rep.files.length} file(s)</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Report Preview */}
          <div className="lg:col-span-8">
            {detailQuery.isLoading && !activeReport ? (
              <ReportPreviewSkeleton />
            ) : activeReport ? (
              <div className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={STATUS_BADGE[activeReport.generationStatus]}>
                        {activeReport.generationStatus}
                      </Badge>
                      <Badge variant="outline">
                        {activeReport.isSystemFallback
                          ? 'System-Generated Narrative'
                          : `AI-Assisted (${activeReport.model ?? 'Gemini'})`}
                      </Badge>
                      {activeReport.isPartialPeriod && <Badge variant="warning">Partial Period</Badge>}
                    </div>
                    <h3 className="mt-2 text-base font-bold text-foreground">
                      {activeReport.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted">
                      Scope: {activeReport.teamName ?? activeReport.organizationName ?? 'Platform'}
                      {' · '}Timezone: {activeReport.timezone}
                      {activeReport.generatedAt
                        ? ` · Generated ${activeReport.generatedAt.slice(0, 16).replace('T', ' ')}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {activeReport.generationStatus === 'COMPLETED' && (
                      <>
                        {(['PDF', 'XLSX', 'CSV'] as const).map((fmt) => (
                          <Button
                            key={fmt}
                            size="sm"
                            variant="outline"
                            aria-label={`Download ${fmt} report`}
                            disabled={exportFormatMutation.isPending}
                            onClick={() =>
                              exportFormatMutation.mutate({
                                reportId: activeReport.id,
                                format: fmt,
                              })
                            }
                          >
                            {fmt === 'XLSX' ? (
                              <FileSpreadsheet className="mr-1 h-3.5 w-3.5 text-success" />
                            ) : (
                              <Download className="mr-1 h-3.5 w-3.5 text-primary" />
                            )}
                            {fmt}
                          </Button>
                        ))}
                        <Button
                          size="sm"
                          variant="outline"
                          isLoading={discussMutation.isPending}
                          onClick={() => discussMutation.mutate(activeReport.id)}
                        >
                          <MessageSquare className="mr-1 h-3.5 w-3.5" />
                          Discuss
                        </Button>
                      </>
                    )}
                    {(activeReport.generationStatus === 'FAILED' ||
                      activeReport.generationStatus === 'CANCELLED') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => retryMutation.mutate(activeReport.id)}
                      >
                        <RefreshCw className="mr-1 h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => deleteMutation.mutate(activeReport.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-danger" />
                    </Button>
                  </div>
                </div>

                {activeReport.generationStatus === 'FAILED' && (
                  <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
                    Generation failed: {activeReport.errorMessage ?? activeReport.errorCode ?? 'Unknown error'}
                  </div>
                )}

                {activeReport.generationStatus === 'COMPLETED' && activeReport.narrativeContent && (
                  <>
                    {/* Executive Summary */}
                    <div className="rounded-lg border-l-4 border-primary bg-primary-tint/30 p-3.5 text-sm text-foreground">
                      {activeReport.narrativeContent.executiveSummary}
                    </div>

                    {/* KPI Snapshot Cards */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border border-border bg-background p-3">
                        <p className="text-[11px] text-muted">Attendance Rate</p>
                        <p className="mt-0.5 text-xl font-bold text-foreground">
                          {kpis.attendanceRate?.current ?? 0}%
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-background p-3">
                        <p className="text-[11px] text-muted">Visit Verification Rate</p>
                        <p className="mt-0.5 text-xl font-bold text-foreground">
                          {kpis.visitVerificationRate?.current ?? 0}%
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-background p-3">
                        <p className="text-[11px] text-muted">Assignment Completion</p>
                        <p className="mt-0.5 text-xl font-bold text-foreground">
                          {kpis.assignmentCompletionRate?.current ?? 0}%
                        </p>
                      </div>
                    </div>

                    {/* Chart */}
                    <div className="rounded-lg border border-border bg-background p-3">
                      <p className="mb-2 text-xs font-semibold text-muted">
                        Authoritative Snapshot Rates (%)
                      </p>
                      <div className="h-44 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={chartData}>
                            <CartesianGrid {...CHART_GRID_PROPS} />
                            <XAxis dataKey="name" tick={CHART_AXIS_TICK} />
                            <YAxis domain={[0, 100]} tick={CHART_AXIS_TICK} />
                            <Tooltip contentStyle={TOOLTIP_STYLE} />
                            <Bar dataKey="value" fill={CHART_COLORS.primary} radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Narrative Lists */}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div>
                        <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                          Key Operational Findings
                        </h4>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                          {activeReport.narrativeContent.keyFindings.map((f) => (
                            <li key={f}>{f}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                          Management Review Suggestions
                        </h4>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-foreground">
                          {activeReport.narrativeContent.managementReviewSuggestions.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Generated Files Checksums */}
                    {activeReport.files.length > 0 && (
                      <div className="border-t border-border pt-3 text-xs">
                        <p className="mb-1.5 font-semibold text-muted">Generated Export Artifacts</p>
                        <div className="flex flex-wrap gap-2">
                          {activeReport.files.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() =>
                                void intelligenceService.downloadReportFile(
                                  activeReport.id,
                                  f.id,
                                  f.fileName,
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:border-primary"
                            >
                              <Download className="h-3 w-3 text-primary" />
                              {f.fileName} ({Math.max(1, Math.round(f.fileSizeBytes / 1024))} KB)
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Limitations */}
                    {activeReport.limitations.length > 0 && (
                      <div className="rounded-lg border border-border bg-background p-3 text-[11px] text-muted">
                        <strong>Limitations:</strong> {activeReport.limitations.join(' ')}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Schedules Modal */}
      <Modal
        open={showScheduleModal}
        onClose={() => setShowScheduleModal(false)}
        title="Scheduled AI Reports"
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-2.5 rounded-lg border border-border bg-background p-3">
            <p className="font-semibold text-foreground">Create Recurring Report Schedule</p>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Report schedule frequency"
                value={schedFrequency}
                onChange={(e) => setSchedFrequency(e.target.value as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                className="rounded-lg border border-border bg-surface px-2 py-1.5 text-xs"
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
              <input
                type="time"
                aria-label="Report schedule local time"
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
                className="rounded-lg border border-border bg-surface px-2 py-1.5 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={schedEnabled}
                onChange={(e) => setSchedEnabled(e.target.checked)}
              />
              Enable immediately (scheduled jobs default to disabled until enabled)
            </label>
            <Button
              size="sm"
              isLoading={createScheduleMutation.isPending}
              onClick={() => createScheduleMutation.mutate()}
            >
              Save Schedule
            </Button>
          </div>

          <div className="space-y-2">
            {schedulesQuery.isLoading ? (
              <ListSkeleton rows={2} compact label="Loading report schedules" />
            ) : (schedulesQuery.data ?? []).map((sc) => (
              <div
                key={sc.id}
                className="flex items-center justify-between rounded-lg border border-border bg-background p-2.5"
              >
                <div>
                  <p className="font-semibold text-foreground">
                    {sc.reportType} · {sc.frequency} ({sc.scheduledLocalTime})
                  </p>
                  <p className="text-[11px] text-muted">
                    {sc.formats.join(', ')} · {sc.timezone}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={sc.enabled ? 'outline' : 'primary'}
                  onClick={() =>
                    toggleScheduleMutation.mutate({ id: sc.id, enabled: !sc.enabled })
                  }
                >
                  {sc.enabled ? 'Disable' : 'Enable'}
                </Button>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
