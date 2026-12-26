'use client';

import * as React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import type {
  AnomalyCategory,
  AnomalyDetectionRunRecord,
  AnomalyRuleConfigurationView,
  OperationalAnomalyRecord,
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
  ANOMALY_CATEGORY_OPTIONS,
  ANOMALY_STATUS_META,
} from './anomalies-helpers';

export function AnomalyStatusConfirmModal({
  anomaly,
  targetStatus,
  reviewNotes,
  onReviewNotesChange,
  isPending,
  onClose,
  onConfirm,
}: {
  anomaly: OperationalAnomalyRecord | null;
  targetStatus: 'RESOLVED' | 'DISMISSED' | 'OPEN' | null;
  reviewNotes: string;
  onReviewNotesChange: (val: string) => void;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!anomaly || !targetStatus) return null;

  const isReopen = targetStatus === 'OPEN';
  const actionLabel =
    targetStatus === 'RESOLVED'
      ? 'Resolve Anomaly'
      : targetStatus === 'DISMISSED'
        ? 'Dismiss Anomaly'
        : 'Reopen Anomaly';

  const trimmedNotes = reviewNotes.trim();
  const notesValid = trimmedNotes.length >= 5;

  return (
    <Modal
      open
      onClose={onClose}
      title={actionLabel}
      description={`Confirm lifecycle transition from ${ANOMALY_STATUS_META[anomaly.status].label} to ${ANOMALY_STATUS_META[targetStatus].label}.`}
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-lg border border-border bg-surface-subtle/50 p-3 space-y-1">
          <p className="font-semibold text-foreground">{anomaly.title}</p>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            <Badge variant={ANOMALY_STATUS_META[anomaly.status].variant} className="text-[10px]">
              {ANOMALY_STATUS_META[anomaly.status].label}
            </Badge>
            <span>→</span>
            <Badge variant={ANOMALY_STATUS_META[targetStatus].variant} className="text-[10px]">
              {ANOMALY_STATUS_META[targetStatus].label}
            </Badge>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirm-anomaly-review-notes">
            Review Notes <span className="text-danger-text">*</span> (min. 5 characters)
          </Label>
          <textarea
            id="confirm-anomaly-review-notes"
            rows={3}
            maxLength={1000}
            value={reviewNotes}
            onChange={(e) => onReviewNotesChange(e.target.value)}
            placeholder={
              isReopen
                ? 'Explain why this anomaly needs further review...'
                : targetStatus === 'RESOLVED'
                  ? 'Summarize the operational follow-up or verification completed...'
                  : 'Explain why this observation is dismissed as an operational exception...'
            }
            className="w-full rounded-lg border border-border bg-surface p-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          {!notesValid ? (
            <p className="text-[11px] text-muted">
              Enter at least 5 characters ({trimmedNotes.length}/5) to record an immutable audit entry.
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
            variant={targetStatus === 'RESOLVED' ? 'success' : 'primary'}
            className="min-h-9"
            isLoading={isPending}
            disabled={!notesValid || isPending}
            onClick={onConfirm}
            data-testid="confirm-anomaly-status-btn"
          >
            {isReopen ? <RotateCcw className="h-3.5 w-3.5" /> : null}
            Confirm {ANOMALY_STATUS_META[targetStatus].label}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function AnomalyRulesModal({
  open,
  onClose,
  canEdit,
  rules,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  isSaving,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  canEdit: boolean;
  rules: AnomalyRuleConfigurationView[];
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
  isSaving: boolean;
  onSave: (payload: {
    ruleCode: string;
    enabled?: boolean;
    observationWindowDays?: number;
    minimumSampleSize?: number;
    thresholdConfiguration?: Record<string, number>;
    resetToDefaults?: boolean;
  }) => void;
}) {
  const [ruleSearch, setRuleSearch] = React.useState('');
  const [ruleCategory, setRuleCategory] = React.useState<AnomalyCategory | 'ALL'>('ALL');

  const filteredRules = React.useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    return rules.filter((rule) => {
      if (ruleCategory !== 'ALL' && rule.category !== ruleCategory) return false;
      if (!q) return true;
      return (
        rule.name.toLowerCase().includes(q) ||
        rule.ruleCode.toLowerCase().includes(q) ||
        rule.description.toLowerCase().includes(q)
      );
    });
  }, [rules, ruleCategory, ruleSearch]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Anomaly Rule Registry & Thresholds"
      description={
        canEdit
          ? 'Adjust thresholds safely; updates increment rule version for compliance auditability.'
          : 'Read-only view of active anomaly rules and statistical sample-size safeguards.'
      }
      panelClassName="max-w-3xl"
    >
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
            <Input
              value={ruleSearch}
              onChange={(e) => setRuleSearch(e.target.value)}
              aria-label="Search detection rules"
              placeholder="Search rule name or code..."
              className="h-9 pl-8 text-xs"
            />
          </div>
          <Select
            aria-label="Filter detection rules by category"
            value={ruleCategory}
            onChange={(val) => setRuleCategory(val as AnomalyCategory | 'ALL')}
            options={ANOMALY_CATEGORY_OPTIONS}
          />
        </div>

        <div className="max-h-[62vh] space-y-3 overflow-y-auto pr-1">
          {isLoading ? (
            <ListSkeleton rows={4} label="Loading anomaly rules" />
          ) : isError ? (
            <ErrorState
              description={errorMessage ?? 'Unable to load anomaly rules.'}
              onRetry={onRetry}
            />
          ) : filteredRules.length === 0 ? (
            <p className="py-6 text-center text-muted">No anomaly rules match the selected filter.</p>
          ) : (
            filteredRules.map((rule) => (
              <RuleConfigCard
                key={`${rule.ruleCode}-${rule.version}-${rule.updatedAt ?? 'default'}`}
                rule={rule}
                canEdit={canEdit}
                isSaving={isSaving}
                onSave={onSave}
              />
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}

function RuleConfigCard({
  rule,
  canEdit,
  isSaving,
  onSave,
}: {
  rule: AnomalyRuleConfigurationView;
  canEdit: boolean;
  isSaving: boolean;
  onSave: (payload: {
    ruleCode: string;
    enabled?: boolean;
    observationWindowDays?: number;
    minimumSampleSize?: number;
    thresholdConfiguration?: Record<string, number>;
    resetToDefaults?: boolean;
  }) => void;
}) {
  const [enabled, setEnabled] = React.useState(rule.enabled);
  const [windowDays, setWindowDays] = React.useState(rule.observationWindowDays);
  const [minSample, setMinSample] = React.useState(rule.minimumSampleSize);
  const [thresholds, setThresholds] = React.useState<Record<string, number>>(
    rule.thresholdConfiguration,
  );

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="text-[10px]">
              {rule.category}
            </Badge>
            <span className="font-semibold text-foreground">{rule.name}</span>
            <span className="font-mono text-[10px] text-muted">v{rule.version}</span>
            {rule.isCustomized ? (
              <Badge variant="info" className="text-[10px]">
                Customized
              </Badge>
            ) : null}
          </div>
          <p className="text-[11px] text-muted">{rule.description}</p>
        </div>

        {canEdit ? (
          <label className="flex min-h-9 items-center gap-1.5 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            Enabled
          </label>
        ) : (
          <Badge variant={rule.enabled ? 'success' : 'danger'}>
            {rule.enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        )}
      </div>

      <p className="text-[11px] text-muted">
        <strong className="text-foreground">Severity criteria:</strong> {rule.severityCriteria}
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div>
          <Label htmlFor={`rule-${rule.ruleCode}-window`} className="text-[10px]">
            Window (Days)
          </Label>
          <Input
            id={`rule-${rule.ruleCode}-window`}
            type="number"
            disabled={!canEdit}
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            className="h-9 text-xs"
          />
        </div>
        <div>
          <Label htmlFor={`rule-${rule.ruleCode}-sample`} className="text-[10px]">
            Min Sample
          </Label>
          <Input
            id={`rule-${rule.ruleCode}-sample`}
            type="number"
            disabled={!canEdit}
            value={minSample}
            onChange={(e) => setMinSample(Number(e.target.value))}
            className="h-9 text-xs"
          />
        </div>
        {Object.entries(thresholds).map(([k, val]) => (
          <div key={k}>
            <Label htmlFor={`rule-${rule.ruleCode}-${k}`} className="truncate text-[10px]">
              {k}
            </Label>
            <Input
              id={`rule-${rule.ruleCode}-${k}`}
              type="number"
              disabled={!canEdit}
              value={val}
              onChange={(e) =>
                setThresholds((prev) => ({ ...prev, [k]: Number(e.target.value) }))
              }
              className="h-9 text-xs"
            />
          </div>
        ))}
      </div>

      {canEdit ? (
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-9"
            disabled={isSaving}
            onClick={() => onSave({ ruleCode: rule.ruleCode, resetToDefaults: true })}
          >
            Reset Defaults
          </Button>
          <Button
            type="button"
            size="sm"
            className="min-h-9"
            isLoading={isSaving}
            onClick={() =>
              onSave({
                ruleCode: rule.ruleCode,
                enabled,
                observationWindowDays: windowDays,
                minimumSampleSize: minSample,
                thresholdConfiguration: thresholds,
              })
            }
          >
            Save Rule
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function AnomalyRunsModal({
  open,
  onClose,
  runs,
  isLoading,
  isError,
  errorMessage,
  onRetry,
}: {
  open: boolean;
  onClose: () => void;
  runs: AnomalyDetectionRunRecord[];
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Detection Evaluation Runs"
      description="Scheduled and manual operational evaluation execution history."
      panelClassName="max-w-2xl"
    >
      <div className="max-h-[65vh] space-y-2.5 overflow-y-auto text-xs">
        {isLoading ? (
          <ListSkeleton rows={4} label="Loading detection runs" />
        ) : isError ? (
          <ErrorState
            description={errorMessage ?? 'Unable to load detection runs.'}
            onRetry={onRetry}
          />
        ) : runs.length === 0 ? (
          <p className="py-6 text-center text-muted">No anomaly evaluation runs recorded yet.</p>
        ) : (
          runs.map((run) => {
            const failureMsg =
              run.failureMetadata && typeof run.failureMetadata.message === 'string'
                ? run.failureMetadata.message
                : null;
            return (
              <div
                key={run.id}
                className="rounded-lg border border-border bg-surface p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px]">
                      {run.triggerType}
                    </Badge>
                    <Badge
                      variant={
                        run.status === 'COMPLETED'
                          ? 'success'
                          : run.status === 'FAILED'
                            ? 'danger'
                            : 'warning'
                      }
                      className="text-[10px]"
                    >
                      {run.status}
                    </Badge>
                    {run.organizationName ? (
                      <span className="font-semibold text-foreground">{run.organizationName}</span>
                    ) : null}
                  </div>
                  <span className="text-[11px] tabular-nums text-muted">
                    {new Date(run.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-[11px] tabular-nums text-muted">
                  Evaluated {formatCount(run.evaluatedRuleCount)} · Detected{' '}
                  {formatCount(run.detectedCount)} · Insufficient Data{' '}
                  {formatCount(run.insufficientDataCount)} · Skipped {formatCount(run.skippedCount)}
                </p>
                {failureMsg ? (
                  <p className="text-[11px] text-danger-text">{failureMsg}</p>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}
