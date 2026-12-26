'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  CalendarClock,
  ChevronDown,
  Clock,
  ExternalLink,
  History,
  Info,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AnomalyReviewEventRecord,
  AnomalySeverity,
  AnomalyStatus,
  OperationalAnomalyRecord,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { ListSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { formatCount } from '@/lib/format';
import {
  ANOMALY_STATUS_META,
  buildActualVsExpectedRows,
  buildAnomalyEntityLabel,
  buildAnomalyModuleLink,
  CATEGORY_LABELS,
  DETECTION_METHOD_LABELS,
  formatMetricRecord,
  formatSupportingEvidence,
  SEVERITY_META,
} from './anomalies-helpers';

export function SeverityBadge({ severity }: { severity: AnomalySeverity }) {
  const meta = SEVERITY_META[severity];
  const Icon =
    severity === 'HIGH' ? AlertOctagon : severity === 'MEDIUM' ? AlertTriangle : Info;
  return (
    <Badge variant={meta.variant} className="inline-flex items-center gap-1">
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.shortLabel}</span>
    </Badge>
  );
}

export function AnomalyDetailView({
  anomaly,
  history,
  historyLoading,
  historyError,
  onRetryHistory,
  reviewNotes,
  onReviewNotesChange,
  onImmediateStatusUpdate,
  onRequestConfirmStatus,
  isUpdatingStatus,
  onExplain,
  isExplaining,
  onDiscuss,
  isDiscussing,
}: {
  anomaly: OperationalAnomalyRecord;
  history: AnomalyReviewEventRecord[];
  historyLoading: boolean;
  historyError: boolean;
  onRetryHistory: () => void;
  reviewNotes: string;
  onReviewNotesChange: (v: string) => void;
  onImmediateStatusUpdate: (s: 'ACKNOWLEDGED' | 'UNDER_REVIEW') => void;
  onRequestConfirmStatus: (s: 'RESOLVED' | 'DISMISSED' | 'OPEN') => void;
  isUpdatingStatus: boolean;
  onExplain: (force: boolean) => void;
  isExplaining: boolean;
  onDiscuss: () => void;
  isDiscussing: boolean;
}) {
  const [rawEvidenceOpen, setRawEvidenceOpen] = React.useState(false);

  const moduleLink = buildAnomalyModuleLink(anomaly);
  const entityLabel = buildAnomalyEntityLabel(anomaly);
  const comparisonRows = React.useMemo(() => buildActualVsExpectedRows(anomaly), [anomaly]);
  const observedItems = React.useMemo(
    () => formatMetricRecord(anomaly.observedMetric),
    [anomaly.observedMetric],
  );
  const baselineItems = React.useMemo(
    () => formatMetricRecord(anomaly.baselineMetric),
    [anomaly.baselineMetric],
  );
  const evidenceView = React.useMemo(() => formatSupportingEvidence(anomaly), [anomaly]);

  const statusMeta = ANOMALY_STATUS_META[anomaly.status];
  const categoryLabel = CATEGORY_LABELS[anomaly.category]?.full ?? anomaly.category;
  const methodLabel = DETECTION_METHOD_LABELS[anomaly.detectionMethod] ?? anomaly.detectionMethod;
  const isClosed = anomaly.status === 'RESOLVED' || anomaly.status === 'DISMISSED';

  return (
    <article className="space-y-5">
      {/* Header & Action Toolbar */}
      <header className="flex flex-col gap-4 border-b border-border pb-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <SeverityBadge severity={anomaly.severity} />
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            <Badge variant="outline">{categoryLabel}</Badge>
            <Badge variant="neutral">{methodLabel}</Badge>
            <Badge variant="outline" className="font-mono text-[10px]">
              {anomaly.ruleCode} (v{anomaly.ruleVersion})
            </Badge>
          </div>

          <h2 className="text-lg font-semibold tracking-tight text-foreground break-words">
            {anomaly.title}
          </h2>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{entityLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Window: {anomaly.observationStart.slice(0, 10)} to{' '}
                {anomaly.observationEnd.slice(0, 10)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Last detected: {new Date(anomaly.lastDetectedAt).toLocaleString()} · Occurrences:{' '}
                {formatCount(anomaly.occurrenceCount)}
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href={moduleLink}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Inspect Records
          </Link>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            isLoading={isDiscussing}
            onClick={onDiscuss}
            data-testid="discuss-anomaly-btn"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Discuss with AI
          </Button>
          <Button
            type="button"
            size="sm"
            className="min-h-9"
            isLoading={isExplaining}
            onClick={() => onExplain(anomaly.explanationStatus !== 'NOT_REQUESTED')}
            data-testid="explain-anomaly-btn"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {anomaly.aiExplanation ? 'Refresh Explanation' : 'Generate AI Explanation'}
          </Button>
        </div>
      </header>

      {/* Deterministic Rule & Observed Findings */}
      <Card className="bg-surface-subtle/40">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Observed Findings & Rule Context (Deterministic)
            </CardTitle>
            <span className="text-[11px] tabular-nums text-muted">
              First detected {new Date(anomaly.firstDetectedAt).toLocaleString()}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <p className="text-sm leading-relaxed text-foreground">{anomaly.summary}</p>
          {anomaly.ruleDefinition ? (
            <div className="rounded-lg border border-border bg-surface p-3 space-y-1">
              <p className="font-semibold text-foreground">{anomaly.ruleDefinition.name}</p>
              <p className="text-muted">{anomaly.ruleDefinition.description}</p>
              <p className="text-[11px] text-muted">
                <strong className="text-foreground">Severity criteria:</strong>{' '}
                {anomaly.ruleDefinition.severityCriteria}
              </p>
            </div>
          ) : null}
          {anomaly.reviewedAt || anomaly.resolvedAt ? (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
              {anomaly.reviewedAt ? (
                <span>
                  Last reviewed {new Date(anomaly.reviewedAt).toLocaleString()}
                  {anomaly.reviewedByName ? ` by ${anomaly.reviewedByName}` : ''}
                </span>
              ) : null}
              {anomaly.resolvedAt ? (
                <span>Closed {new Date(anomaly.resolvedAt).toLocaleString()}</span>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Observed vs Expected Comparison */}
      {comparisonRows.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Observed vs Expected / Threshold
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div
              tabIndex={0}
              role="region"
              aria-label="Scrollable anomaly metric comparison table"
              className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase tracking-wide text-muted">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Operational Metric
                    </th>
                    <th scope="col" className="py-2 px-3 font-medium">
                      Observed Value
                    </th>
                    <th scope="col" className="py-2 pl-3 font-medium">
                      Expected / Baseline
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {comparisonRows.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 pr-3 font-medium text-foreground">{row.label}</td>
                      <td className="py-2 px-3 font-semibold tabular-nums text-danger-text">
                        {row.observed}
                      </td>
                      <td className="py-2 pl-3 tabular-nums text-muted">{row.expected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Formatted Observed & Baseline Detail Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Observed Metrics
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {observedItems.length > 0 ? (
              <dl className="space-y-1.5 text-xs">
                {observedItems.map((item) => (
                  <div key={item.key} className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">{item.label}</dt>
                    <dd
                      className={`font-semibold tabular-nums ${
                        item.isUnavailable ? 'text-muted' : 'text-foreground'
                      }`}
                    >
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-xs text-muted">No structured observed metrics recorded.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Baseline / Rule Thresholds
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {baselineItems.length > 0 ? (
              <dl className="space-y-1.5 text-xs">
                {baselineItems.map((item) => (
                  <div key={item.key} className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">{item.label}</dt>
                    <dd
                      className={`font-semibold tabular-nums ${
                        item.isUnavailable ? 'text-muted' : 'text-foreground'
                      }`}
                    >
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-xs text-muted">
                Threshold-based deterministic evaluation (no historical baseline series required).
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Supporting Evidence & Data Limitations */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Supporting Evidence
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-xs">
            {evidenceView.items.length > 0 ? (
              <dl className="space-y-1.5">
                {evidenceView.items.map((item) => (
                  <div key={item.label} className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">{item.label}</dt>
                    <dd className="text-right font-medium tabular-nums text-foreground">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}

            {evidenceView.datePills.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-muted">Flagged Dates</p>
                <div className="flex flex-wrap gap-1.5">
                  {evidenceView.datePills.slice(0, 10).map((dk) => (
                    <Badge key={dk} variant="neutral" className="font-mono text-[10px]">
                      {dk}
                    </Badge>
                  ))}
                  {evidenceView.datePills.length > 10 ? (
                    <Badge variant="outline" className="text-[10px]">
                      +{evidenceView.datePills.length - 10} more
                    </Badge>
                  ) : null}
                </div>
              </div>
            ) : null}

            {evidenceView.linkedRecordCount !== null && evidenceView.linkedRecordLabel ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle/50 px-2.5 py-2">
                <span className="text-muted">{evidenceView.linkedRecordLabel}</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {formatCount(evidenceView.linkedRecordCount)}
                </span>
              </div>
            ) : null}

            {evidenceView.items.length === 0 &&
            evidenceView.datePills.length === 0 &&
            evidenceView.linkedRecordCount === null ? (
              <p className="text-muted">No supplemental evidence payload attached.</p>
            ) : null}

            {Object.keys(anomaly.evidence ?? {}).length > 0 ? (
              <div>
                <button
                  type="button"
                  onClick={() => setRawEvidenceOpen((v) => !v)}
                  aria-expanded={rawEvidenceOpen}
                  className="inline-flex min-h-8 items-center gap-1 text-[11px] font-medium text-muted hover:text-foreground"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${rawEvidenceOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  {rawEvidenceOpen ? 'Hide raw evidence metadata' : 'View raw evidence metadata'}
                </button>
                {rawEvidenceOpen ? (
                  <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-surface-subtle p-2.5 font-mono text-[11px] text-foreground">
                    {JSON.stringify(anomaly.evidence, null, 2)}
                  </pre>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              Data Limitations & Responsible Use
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-xs">
            <ul className="list-disc space-y-1.5 pl-4 text-muted">
              {anomaly.limitations.length > 0 ? (
                anomaly.limitations.map((lim, i) => <li key={i}>{lim}</li>)
              ) : (
                <li>
                  Observations support management review and do not imply fault, misconduct, or
                  automated disciplinary action.
                </li>
              )}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* AI / System Interpretation (Clearly Separated from Observed Facts) */}
      <Card
        className={
          anomaly.aiExplanation
            ? 'border-primary/25 bg-primary-tint/20'
            : 'border-border bg-surface-subtle/30'
        }
      >
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-primary">
              {anomaly.aiExplanation?.isSystemFallback
                ? 'System-Generated Interpretation'
                : 'AI-Generated Interpretation'}
            </CardTitle>
            {anomaly.aiExplanation ? (
              <Badge variant={anomaly.aiExplanation.isSystemFallback ? 'warning' : 'success'}>
                {anomaly.aiExplanation.isSystemFallback
                  ? 'System-Generated Fallback'
                  : `AI Synthesized (${anomaly.aiExplanation.model ?? 'Gemini'})`}
              </Badge>
            ) : (
              <Badge variant="neutral">Not Requested</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 pt-0 text-xs">
          {anomaly.aiExplanation ? (
            <>
              <p className="text-sm leading-relaxed text-foreground">
                {anomaly.aiExplanation.summary}
              </p>
              <p className="text-muted">
                <strong className="text-foreground">Why review is needed:</strong>{' '}
                {anomaly.aiExplanation.whyReviewNeeded}
              </p>
              {anomaly.aiExplanation.suggestedReviewSteps.length > 0 ? (
                <div>
                  <p className="font-semibold text-foreground">Suggested Review Steps:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">
                    {anomaly.aiExplanation.suggestedReviewSteps.map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="text-[11px] text-muted">
                Generated {new Date(anomaly.aiExplanation.generatedAt).toLocaleString()}
              </p>
            </>
          ) : (
            <p className="text-muted">
              Deterministic operational facts and metrics above are complete and authoritative even
              when AI explanations are disabled. Click{' '}
              <strong className="text-foreground">Generate AI Explanation</strong> to synthesize
              narrative guidance grounded in this record.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Human Review Workflow */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
            Human Review Workflow
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-0 text-xs">
          <div className="space-y-1.5">
            <Label htmlFor="anomaly-review-notes">
              Review Context / Resolution Notes
            </Label>
            <textarea
              id="anomaly-review-notes"
              rows={2}
              maxLength={1000}
              value={reviewNotes}
              onChange={(e) => onReviewNotesChange(e.target.value)}
              placeholder="Optional for Acknowledge / Start Review; required (min 5 chars) when resolving, dismissing, or reopening..."
              className="w-full rounded-lg border border-border bg-surface-subtle p-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {anomaly.status === 'OPEN' ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9"
                isLoading={isUpdatingStatus}
                disabled={isUpdatingStatus}
                onClick={() => onImmediateStatusUpdate('ACKNOWLEDGED')}
              >
                Acknowledge
              </Button>
            ) : null}

            {anomaly.status === 'OPEN' || anomaly.status === 'ACKNOWLEDGED' ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-9"
                isLoading={isUpdatingStatus}
                disabled={isUpdatingStatus}
                onClick={() => onImmediateStatusUpdate('UNDER_REVIEW')}
              >
                Start Review
              </Button>
            ) : null}

            {!isClosed ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="success"
                  className="min-h-9"
                  disabled={isUpdatingStatus}
                  onClick={() => onRequestConfirmStatus('RESOLVED')}
                >
                  Resolve
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-9"
                  disabled={isUpdatingStatus}
                  onClick={() => onRequestConfirmStatus('DISMISSED')}
                >
                  Dismiss
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9"
                disabled={isUpdatingStatus}
                onClick={() => onRequestConfirmStatus('OPEN')}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reopen
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Review Audit Timeline */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Review Audit History
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 text-xs">
          {historyLoading ? (
            <ListSkeleton rows={2} compact label="Loading review history" />
          ) : historyError ? (
            <ErrorState description="Unable to load anomaly review history." onRetry={onRetryHistory} />
          ) : history.length === 0 ? (
            <p className="text-muted">No review transitions recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {history.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-start justify-between gap-2 border-b border-border/50 pb-2 last:border-b-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p>
                      <span className="font-semibold text-foreground">
                        {ev.actorName ?? 'System'}
                      </span>{' '}
                      <span className="text-muted">
                        moved {ANOMALY_STATUS_META[ev.previousStatus as AnomalyStatus]?.label ?? ev.previousStatus}{' '}
                        → {ANOMALY_STATUS_META[ev.newStatus as AnomalyStatus]?.label ?? ev.newStatus}
                      </span>
                    </p>
                    {ev.reviewNotes ? (
                      <p className="text-muted">“{ev.reviewNotes}”</p>
                    ) : null}
                  </div>
                  <span className="text-[11px] tabular-nums text-muted">
                    {new Date(ev.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </article>
  );
}
