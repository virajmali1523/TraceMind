'use client';

import * as React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import type {
  OperationalRecommendationRecord,
  RecommendationCategory,
  RecommendationGenerationRunRecord,
  RecommendationRuleMetadataSummary,
} from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ListSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { formatCount } from '@/lib/format';
import {
  RECOMMENDATION_CATEGORY_OPTIONS,
  RECOMMENDATION_STATUS_META,
} from './recommendations-helpers';

export function RecommendationStatusConfirmModal({
  recommendation,
  targetStatus,
  reviewNotes,
  onReviewNotesChange,
  isPending,
  onClose,
  onConfirm,
}: {
  recommendation: OperationalRecommendationRecord | null;
  targetStatus: 'IMPLEMENTED' | 'DISMISSED' | 'OPEN' | null;
  reviewNotes: string;
  onReviewNotesChange: (val: string) => void;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!recommendation || !targetStatus) return null;

  const isReopen = targetStatus === 'OPEN';
  const modalTitle =
    targetStatus === 'IMPLEMENTED'
      ? 'Confirm Recommendation Implemented'
      : targetStatus === 'DISMISSED'
        ? 'Dismiss Recommendation'
        : 'Reopen Recommendation';

  const trimmedNotes = reviewNotes.trim();
  const notesValid = trimmedNotes.length >= 5;

  return (
    <Modal
      open
      onClose={onClose}
      title={modalTitle}
      description={`Confirm status transition from ${RECOMMENDATION_STATUS_META[recommendation.status].label} to ${RECOMMENDATION_STATUS_META[targetStatus].label}. Advisory updates never mutate operational records.`}
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-lg border border-border bg-surface-subtle/50 p-3 space-y-1">
          <p className="font-semibold text-foreground">{recommendation.title}</p>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            <Badge variant={RECOMMENDATION_STATUS_META[recommendation.status].variant} className="text-[10px]">
              {RECOMMENDATION_STATUS_META[recommendation.status].label}
            </Badge>
            <span>→</span>
            <Badge variant={RECOMMENDATION_STATUS_META[targetStatus].variant} className="text-[10px]">
              {RECOMMENDATION_STATUS_META[targetStatus].label}
            </Badge>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirm-recommendation-review-notes">
            Review Notes <span className="text-danger-text">*</span> (min. 5 characters)
          </Label>
          <textarea
            id="confirm-recommendation-review-notes"
            rows={3}
            maxLength={1000}
            value={reviewNotes}
            onChange={(e) => onReviewNotesChange(e.target.value)}
            placeholder={
              isReopen
                ? 'Explain why this recommendation needs further review...'
                : targetStatus === 'IMPLEMENTED'
                  ? 'Document the operational action verified or schedule adjustment completed...'
                  : 'Explain why this advisory recommendation is dismissed...'
            }
            className="w-full rounded-lg border border-border bg-surface p-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          {!notesValid ? (
            <p className="text-[11px] text-muted">
              Enter at least 5 characters ({trimmedNotes.length}/5) to record an immutable review event.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            disabled={isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant={targetStatus === 'IMPLEMENTED' ? 'success' : 'primary'}
            className="min-h-9"
            isLoading={isPending}
            disabled={!notesValid || isPending}
            onClick={onConfirm}
            data-testid="confirm-recommendation-status-btn"
          >
            {isReopen ? <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            Confirm {RECOMMENDATION_STATUS_META[targetStatus].label}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function RecommendationRulesModal({
  open,
  onClose,
  rules,
  isLoading,
  isError,
  onRetry,
}: {
  open: boolean;
  onClose: () => void;
  rules: RecommendationRuleMetadataSummary[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const [search, setSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<RecommendationCategory | 'ALL'>('ALL');

  const filteredRules = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter((r) => {
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.ruleCode.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [rules, search, categoryFilter]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Deterministic Recommendation Rules"
      description="Inspect all 17 versioned recommendation synthesis rules, required evidence, and eligibility criteria."
      panelClassName="sm:max-w-2xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter recommendation rules by name or code"
              placeholder="Filter rules by name or code..."
              className="pl-8"
            />
          </div>
          <Select
            aria-label="Filter recommendation rules by category"
            value={categoryFilter}
            onChange={(val) => setCategoryFilter(val as RecommendationCategory | 'ALL')}
            options={RECOMMENDATION_CATEGORY_OPTIONS}
          />
        </div>

        {isLoading ? (
          <ListSkeleton rows={4} compact label="Loading recommendation rule registry" />
        ) : isError ? (
          <ErrorState
            title="Unable to load recommendation rules"
            description="Could not fetch recommendation rule definitions."
            onRetry={onRetry}
          />
        ) : filteredRules.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted">
            No recommendation rules match the selected filter.
          </p>
        ) : (
          <div className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1 text-xs">
            {filteredRules.map((rule) => (
              <div
                key={rule.ruleCode}
                className="rounded-xl border border-border bg-surface-subtle/30 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">{rule.category}</Badge>
                    <span className="font-mono text-[11px] font-semibold text-foreground">
                      {rule.ruleCode} (v{rule.ruleVersion})
                    </span>
                  </div>
                  <Badge variant="neutral">TTL {rule.defaultTtlDays}d</Badge>
                </div>
                <p className="font-semibold text-foreground">{rule.name}</p>
                <p className="text-muted">{rule.description}</p>
                <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-border/70 bg-surface p-2.5 text-[11px] text-muted sm:grid-cols-2">
                  <div>
                    <span className="font-medium text-foreground">Required Evidence: </span>
                    {rule.requiredEvidence}
                  </div>
                  <div>
                    <span className="font-medium text-foreground">Priority Rule: </span>
                    {rule.priorityCriteria}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function RecommendationRunsModal({
  open,
  onClose,
  runs,
  isLoading,
  isError,
  onRetry,
}: {
  open: boolean;
  onClose: () => void;
  runs: RecommendationGenerationRunRecord[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Recommendation Generation Runs"
      description="Recent scheduled, manual, and post-anomaly evaluation executions across your scope."
      panelClassName="sm:max-w-xl"
    >
      <div className="space-y-3 text-xs">
        {isLoading ? (
          <ListSkeleton rows={4} compact label="Loading recommendation generation runs" />
        ) : isError ? (
          <ErrorState
            title="Unable to load generation runs"
            description="Could not fetch recent evaluation run history."
            onRetry={onRetry}
          />
        ) : runs.length === 0 ? (
          <p className="py-6 text-center text-muted">
            No recommendation generation runs recorded yet.
          </p>
        ) : (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {runs.map((run) => {
              const statusVariant =
                run.status === 'COMPLETED'
                  ? 'success'
                  : run.status === 'FAILED'
                    ? 'danger'
                    : run.status === 'RUNNING'
                      ? 'warning'
                      : 'neutral';
              const failReason =
                run.failureMetadata && typeof run.failureMetadata.reason === 'string'
                  ? run.failureMetadata.reason
                  : run.failureMetadata && typeof run.failureMetadata.message === 'string'
                    ? run.failureMetadata.message
                    : null;

              return (
                <div
                  key={run.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-surface-subtle/30 p-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={statusVariant}>{run.status}</Badge>
                      <Badge variant="outline">{run.triggerType}</Badge>
                      <span className="font-semibold text-foreground">
                        {run.organizationName ?? 'Organization'}
                      </span>
                    </div>
                    <p className="text-[11px] tabular-nums text-muted">
                      Evaluated {formatCount(run.evaluatedCount)} · Generated{' '}
                      {formatCount(run.generatedCount)} · Expired {formatCount(run.expiredCount)} ·
                      Skipped {formatCount(run.skippedCount)}
                    </p>
                    {failReason ? (
                      <p className="text-[11px] text-danger-text">{failReason}</p>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted">
                    {run.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
