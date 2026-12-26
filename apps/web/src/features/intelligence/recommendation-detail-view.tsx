'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  History,
  Info,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  OperationalRecommendationRecord,
  RecommendationPriority,
  RecommendationReviewEventRecord,
  RecommendationStatus,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { ListSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import {
  buildOutcomeEvaluationSummary,
  buildRecommendationEntityLabel,
  buildRecommendationModuleLink,
  formatRecMetricValue,
  formatRecommendationEvidence,
  getRecommendationSource,
  getRecommendationSourceLabel,
  humanizeActionType,
  PRIORITY_META,
  RECOMMENDATION_CATEGORY_LABELS,
  RECOMMENDATION_STATUS_META,
} from './recommendations-helpers';

export function PriorityBadge({ priority }: { priority: RecommendationPriority }) {
  const meta = PRIORITY_META[priority];
  const Icon =
    priority === 'HIGH' ? AlertOctagon : priority === 'MEDIUM' ? AlertTriangle : Info;
  return (
    <Badge variant={meta.variant} className="inline-flex items-center gap-1">
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.shortLabel}</span>
    </Badge>
  );
}

export function RecStatusBadge({ status }: { status: RecommendationStatus }) {
  const meta = RECOMMENDATION_STATUS_META[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function RecommendationDetailView({
  recommendation,
  history,
  historyLoading,
  historyError,
  onRetryHistory,
  reviewNotes,
  onReviewNotesChange,
  onImmediateStatusUpdate,
  onRequestConfirmStatus,
  isUpdatingStatus,
  onEnhance,
  isEnhancing,
  onDiscuss,
  isDiscussing,
}: {
  recommendation: OperationalRecommendationRecord;
  history: RecommendationReviewEventRecord[];
  historyLoading: boolean;
  historyError: boolean;
  onRetryHistory: () => void;
  reviewNotes: string;
  onReviewNotesChange: (val: string) => void;
  onImmediateStatusUpdate: (next: 'ACKNOWLEDGED' | 'IN_PROGRESS') => void;
  onRequestConfirmStatus: (next: 'IMPLEMENTED' | 'DISMISSED' | 'OPEN') => void;
  isUpdatingStatus: boolean;
  onEnhance: (force: boolean) => void;
  isEnhancing: boolean;
  onDiscuss: () => void;
  isDiscussing: boolean;
}) {
  const [rawEvidenceOpen, setRawEvidenceOpen] = React.useState(false);

  const entityLabel = buildRecommendationEntityLabel(recommendation);
  const moduleLink = buildRecommendationModuleLink(recommendation);
  const source = getRecommendationSource(recommendation);
  const sourceLabel = getRecommendationSourceLabel(source);
  const categoryLabel =
    RECOMMENDATION_CATEGORY_LABELS[recommendation.category]?.full ?? recommendation.category;
  const actionTypeLabel = humanizeActionType(recommendation.suggestedActionType);

  const evidenceView = React.useMemo(
    () => formatRecommendationEvidence(recommendation),
    [recommendation],
  );
  const outcomeSummary = React.useMemo(
    () => buildOutcomeEvaluationSummary(recommendation),
    [recommendation],
  );

  const isClosed =
    recommendation.status === 'IMPLEMENTED' ||
    recommendation.status === 'DISMISSED' ||
    recommendation.status === 'EXPIRED';

  return (
    <article className="space-y-5">
      {/* Header & Action Toolbar */}
      <header className="flex flex-col gap-4 border-b border-border pb-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <PriorityBadge priority={recommendation.priority} />
            <RecStatusBadge status={recommendation.status} />
            <Badge variant="outline">{categoryLabel}</Badge>
            <Badge variant="neutral">{sourceLabel}</Badge>
            <Badge variant="outline" className="font-mono text-[10px]">
              {recommendation.ruleCode} (v{recommendation.ruleVersion})
            </Badge>
          </div>
          <h3 className="text-lg font-semibold leading-snug text-foreground">
            {recommendation.title}
          </h3>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{entityLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Period: {recommendation.reportingPeriodStart.slice(0, 10)} to{' '}
                {recommendation.reportingPeriodEnd.slice(0, 10)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Evaluated {recommendation.lastEvaluatedAt.slice(0, 16).replace('T', ' ')} · Evidence v
                {recommendation.evidenceVersion} · Expires {recommendation.expiresAt.slice(0, 10)}
              </span>
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            href={moduleLink}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
          >
            Inspect Records
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            isLoading={isDiscussing}
            disabled={isDiscussing}
            onClick={onDiscuss}
            data-testid="discuss-recommendation-btn"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Discuss with AI
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="min-h-9"
            isLoading={isEnhancing}
            disabled={isEnhancing}
            onClick={() => onEnhance(recommendation.explanationStatus === 'COMPLETED')}
            data-testid="explain-recommendation-btn"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {recommendation.aiExplanation ? 'Refresh AI Explanation' : 'AI Explain'}
          </Button>
        </div>
      </header>

      {/* Why Recommendation Was Generated & Rule Context */}
      <Card className="border-border bg-surface-subtle/35 shadow-none">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Why This Recommendation Was Generated (Deterministic)
            </CardTitle>
            <span className="text-[11px] tabular-nums text-muted">
              First generated {recommendation.firstGeneratedAt.slice(0, 16).replace('T', ' ')}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-foreground">
          <p>{recommendation.summary}</p>
          {recommendation.ruleDefinition ? (
            <div className="rounded-lg border border-border bg-surface p-3 text-xs text-muted space-y-1">
              <p className="font-semibold text-foreground">{recommendation.ruleDefinition.name}</p>
              <p>{recommendation.ruleDefinition.description}</p>
              <p className="text-[11px]">
                <span className="font-medium text-foreground">Eligibility: </span>
                {recommendation.ruleDefinition.eligibilitySummary} ·{' '}
                <span className="font-medium text-foreground">Priority criteria: </span>
                {recommendation.ruleDefinition.priorityCriteria}
              </p>
            </div>
          ) : null}
          {recommendation.reviewedByName && recommendation.reviewedAt ? (
            <p className="text-xs text-muted">
              Last reviewed {recommendation.reviewedAt.slice(0, 16).replace('T', ' ')} by{' '}
              {recommendation.reviewedByName}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Related Anomaly Navigation (Authoritative Linked Signal) */}
      {recommendation.sourceAnomalyId ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 text-xs"
          data-testid="linked-anomaly-card"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-foreground">Related Operational Anomaly</span>
                {recommendation.sourceAnomalySeverity ? (
                  <Badge variant="outline" className="text-[10px]">
                    {recommendation.sourceAnomalySeverity}
                  </Badge>
                ) : null}
                {recommendation.sourceAnomalyStatus ? (
                  <Badge variant="neutral" className="text-[10px]">
                    {recommendation.sourceAnomalyStatus}
                  </Badge>
                ) : null}
              </div>
              <p className="text-muted">
                {recommendation.sourceAnomalyTitle ?? recommendation.sourceAnomalyId}
              </p>
            </div>
          </div>
          <Link
            href={`/intelligence?tab=anomalies&anomalyId=${recommendation.sourceAnomalyId}`}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface-subtle/50 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-surface-subtle"
            data-testid="inspect-related-anomaly-link"
          >
            Inspect Anomaly
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {/* Observed vs Expected / Threshold Quantitative Evidence Table */}
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
            Observed vs Expected / Threshold
          </CardTitle>
        </CardHeader>
        <CardContent>
          {recommendation.metricReferences.length > 0 ? (
            <div
              tabIndex={0}
              role="region"
              aria-label="Scrollable recommendation evidence table"
              className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th scope="col" className="py-2 pr-4">
                      Operational Metric
                    </th>
                    <th scope="col" className="py-2 pr-4">
                      Observed Value
                    </th>
                    <th scope="col" className="py-2 pr-4">
                      Expected / Baseline
                    </th>
                    <th scope="col" className="py-2">
                      Observation Window
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {recommendation.metricReferences.map((ref) => {
                    const obs = formatRecMetricValue(ref.observedValue, ref.unit);
                    const base = formatRecMetricValue(ref.baselineOrThreshold, ref.unit);
                    return (
                      <tr key={`${ref.metricKey}-${ref.scopeLabel}`}>
                        <td className="py-2 pr-4 font-medium text-foreground">
                          <div>{ref.label}</div>
                          <div className="text-[11px] font-normal text-muted">{ref.scopeLabel}</div>
                        </td>
                        <td
                          className={`py-2 pr-4 font-semibold tabular-nums ${
                            obs.isUnavailable ? 'text-muted' : 'text-primary'
                          }`}
                        >
                          {obs.value}
                        </td>
                        <td className="py-2 pr-4 tabular-nums text-muted">{base.value}</td>
                        <td className="py-2 tabular-nums text-muted">
                          {ref.periodStart} to {ref.periodEnd}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted">
              No numeric threshold comparison was emitted for this advisory rule.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Supporting Evidence + Data Limitations */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Supporting Operational Evidence
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="space-y-1.5">
              {evidenceView.items.map((item) => (
                <div
                  key={item.label}
                  className="flex items-start justify-between gap-3 rounded-lg bg-surface-subtle/50 px-3 py-2"
                >
                  <span className="font-medium text-muted">{item.label}</span>
                  <span className="text-right font-semibold tabular-nums text-foreground">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
            {evidenceView.hasRawMetadata ? (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setRawEvidenceOpen((prev) => !prev)}
                  aria-expanded={rawEvidenceOpen}
                  className="inline-flex min-h-8 items-center gap-1.5 text-[11px] font-medium text-muted hover:text-foreground"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      rawEvidenceOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                  {rawEvidenceOpen ? 'Hide raw evidence metadata' : 'View raw evidence metadata'}
                </button>
                {rawEvidenceOpen ? (
                  <pre className="mt-2 max-h-56 overflow-auto rounded-lg border border-border bg-surface-subtle/40 p-2.5 font-mono text-[11px] text-foreground">
                    {JSON.stringify(recommendation.evidence, null, 2)}
                  </pre>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Data Limitations & Advisory Scope
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted">
            {recommendation.limitations.length > 0 ? (
              <ul className="space-y-1.5">
                {recommendation.limitations.map((lim) => (
                  <li key={lim} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text" aria-hidden="true" />
                    <span>{lim}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                Advisory is generated deterministically from recorded operational events and does
                not execute workforce, attendance, or customer changes autonomously.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recommended Action Steps */}
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
              Recommended Corrective Action
            </CardTitle>
            <Badge variant="outline">{actionTypeLabel}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {recommendation.suggestedActions.length > 0 ? (
            <ul className="space-y-2 text-xs text-foreground">
              {recommendation.suggestedActions.map((step) => (
                <li key={step} className="flex items-start gap-2">
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">
              No preset procedural steps were attached by the generation rule.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Honest Implementation & Outcome Evaluation Framing (Section 8) */}
      <Card className="border-border bg-surface-subtle/25 shadow-none">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              Implementation & Outcome Evaluation Status
            </CardTitle>
            <Badge variant="neutral">Baseline & Review Record Only</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <p className="text-[11px] font-medium text-muted">Original Trigger Baseline</p>
              <p className="mt-0.5 font-medium text-foreground">{outcomeSummary.baselineSummary}</p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <p className="text-[11px] font-medium text-muted">Implementation Timestamp</p>
              <p className="mt-0.5 font-medium tabular-nums text-foreground">
                {outcomeSummary.implementedLabel}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <p className="text-[11px] font-medium text-muted">Evaluation Status</p>
              <p className="mt-0.5 font-medium text-foreground">
                {outcomeSummary.evaluationStatusLabel}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <p className="text-[11px] font-medium text-muted">Latest Observation Window</p>
              <p className="mt-0.5 font-medium tabular-nums text-foreground">
                {outcomeSummary.lastEvaluatedLabel}
              </p>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">{outcomeSummary.limitationNote}</p>
        </CardContent>
      </Card>

      {/* AI-Generated Interpretation */}
      <Card
        className={
          recommendation.aiExplanation
            ? 'border-primary/25 bg-primary-tint/20 shadow-none'
            : 'border-border shadow-none'
        }
      >
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-primary">
              AI-Generated Advisory Interpretation
            </CardTitle>
            {recommendation.aiExplanation ? (
              <Badge
                variant={recommendation.aiExplanation.isSystemFallback ? 'neutral' : 'success'}
              >
                {recommendation.aiExplanation.isSystemFallback
                  ? 'System-Validated Deterministic Fallback'
                  : `AI Synthesized (${recommendation.aiExplanation.model ?? 'Gemini'})`}
              </Badge>
            ) : (
              <Badge variant="outline">Not Requested</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-xs leading-relaxed text-foreground">
          {recommendation.aiExplanation ? (
            <>
              <p>{recommendation.aiExplanation.explanation}</p>
              <p className="text-muted">
                <span className="font-semibold text-foreground">Why review matters: </span>
                {recommendation.aiExplanation.whyRelevant}
              </p>
              {recommendation.aiExplanation.suggestedReviewSteps.length > 0 ? (
                <div>
                  <p className="font-semibold text-foreground">AI-Highlighted Review Checks:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">
                    {recommendation.aiExplanation.suggestedReviewSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="text-[11px] tabular-nums text-muted">
                Generated {recommendation.aiExplanation.generatedAt.slice(0, 16).replace('T', ' ')}
              </p>
            </>
          ) : (
            <p className="text-muted">
              Deterministic operational metrics, rule context, and suggested management actions
              above are authoritative even when AI explanations are disabled. Click{' '}
              <strong className="text-foreground">AI Explain</strong> to synthesize grounded narrative
              guidance.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Human Review Workflow */}
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted">
            Management Review & Lifecycle Decision
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="recommendation-review-notes">Review Context / Implementation Notes</Label>
            <textarea
              id="recommendation-review-notes"
              rows={2}
              maxLength={1000}
              value={reviewNotes}
              onChange={(e) => onReviewNotesChange(e.target.value)}
              placeholder="Optional for Acknowledge / Start Review; required (min 5 chars) when confirming Implemented, Dismissed, or Reopen..."
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {recommendation.status === 'OPEN' ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9"
                disabled={isUpdatingStatus}
                onClick={() => onImmediateStatusUpdate('ACKNOWLEDGED')}
              >
                Acknowledge
              </Button>
            ) : null}
            {recommendation.status === 'OPEN' || recommendation.status === 'ACKNOWLEDGED' ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-9"
                disabled={isUpdatingStatus}
                onClick={() => onImmediateStatusUpdate('IN_PROGRESS')}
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
                  onClick={() => onRequestConfirmStatus('IMPLEMENTED')}
                >
                  Confirm Implemented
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

      {/* Lifecycle Audit History */}
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Lifecycle Audit History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <ListSkeleton rows={2} compact label="Loading recommendation review history" />
          ) : historyError ? (
            <ErrorState
              title="Unable to load review history"
              description="Could not fetch recommendation audit events."
              onRetry={onRetryHistory}
            />
          ) : history.length === 0 ? (
            <p className="text-xs text-muted">No review status transitions recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {history.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border/70 bg-surface-subtle/40 px-3 py-2"
                >
                  <div className="space-y-0.5">
                    <p className="font-medium text-foreground">
                      {ev.actorName} moved{' '}
                      <span className="font-semibold">
                        {RECOMMENDATION_STATUS_META[ev.previousStatus]?.label ?? ev.previousStatus}
                      </span>{' '}
                      →{' '}
                      <span className="font-semibold">
                        {RECOMMENDATION_STATUS_META[ev.newStatus]?.label ?? ev.newStatus}
                      </span>
                    </p>
                    {ev.notes ? <p className="text-muted">&ldquo;{ev.notes}&rdquo;</p> : null}
                  </div>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted">
                    {ev.createdAt.slice(0, 16).replace('T', ' ')}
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
