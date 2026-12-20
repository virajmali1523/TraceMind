import { Injectable } from '@nestjs/common';
import {
  AIBriefingKpiMetric,
  AIBriefingPeriodComparisonItem,
  AIBriefingStructuredContent,
} from '@tracemind/shared-types';
import { BuiltBriefingSnapshot } from './briefing-snapshot.service';

export interface CandidateBriefingNarrative {
  executiveSummary: string;
  positiveObservations: string[];
  attentionRequired: string[];
  suggestedFollowUps: string[];
  periodComparisonNotes?: Array<{
    metricKey?: string | null;
    label: string;
    summary: string;
  }>;
  limitations?: string[];
}

export interface AccuracyValidationResult {
  valid: boolean;
  reasons: string[];
  content: AIBriefingStructuredContent;
}

const METRIC_PHRASE_MAP: Array<{ keys: string[]; pattern: RegExp }> = [
  { keys: ['attendanceRate'], pattern: /\b(?:field\s+agent\s+)?attendance\s+rate\b/i },
  { keys: ['visitVerificationRate'], pattern: /\b(?:visit\s+)?verification\s+rate\b/i },
  { keys: ['geofenceCompliance'], pattern: /\bgeofence\s+compliance(?:\s+rate)?\b/i },
  { keys: ['assignmentCompletionRate'], pattern: /\bassignment\s+completion(?:\s+rate)?\b/i },
  { keys: ['completedVisits'], pattern: /\bcompleted\s+visits?\b/i },
  { keys: ['overdueAssignments'], pattern: /\boverdue\s+assignments?\b/i },
  { keys: ['activeEmployees'], pattern: /\bactive\s+(?:field\s+)?(?:employees?|agents?|workforce)\b/i },
  { keys: ['totalEmployees'], pattern: /\btotal\s+(?:field\s+)?(?:employees?|agents?)\b/i },
  { keys: ['pendingVerificationVisits'], pattern: /\bpending\s+verifications?\b/i },
];

@Injectable()
export class BriefingAccuracyValidator {
  /**
   * Validates AI-generated briefing text against the deterministic analytics snapshot.
   * Binds numbers strictly to metric identifiers, units, reporting dates, scope, and
   * comparison direction—rejecting mismatched numbers or unsupported claims.
   */
  validateAndBind(
    snapshot: BuiltBriefingSnapshot,
    candidate: CandidateBriefingNarrative,
  ): AccuracyValidationResult {
    const reasons: string[] = [];
    const allowedNumbers = this.collectAllowedNumbers(snapshot);
    const metricByKey = new Map<string, AIBriefingKpiMetric>(
      snapshot.keyMetrics.map((m) => [m.key, m]),
    );
    const allowedDates = new Set<string>([
      snapshot.period.startDate,
      snapshot.period.endDate,
      snapshot.period.prevStartDate,
      snapshot.period.prevEndDate,
    ]);

    if (!candidate.executiveSummary || candidate.executiveSummary.trim().length < 20) {
      reasons.push('Executive summary is missing or too short.');
    }

    const textsToCheck = [
      candidate.executiveSummary,
      ...(candidate.positiveObservations ?? []),
      ...(candidate.attentionRequired ?? []),
      ...(candidate.suggestedFollowUps ?? []),
      ...(candidate.periodComparisonNotes?.map((n) => n.summary) ?? []),
    ];

    for (const block of textsToCheck) {
      if (!block || typeof block !== 'string') continue;

      // 1. Validate reporting period dates
      const explicitDates = block.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
      for (const dt of explicitDates) {
        if (!allowedDates.has(dt)) {
          reasons.push(`Unsupported reporting date '${dt}' outside period bounds.`);
          break;
        }
      }
      if (reasons.length > 0) break;

      // 2. Validate scope boundary claims (e.g. non-platform scope claiming platform-wide)
      if (
        snapshot.scopeType !== 'PLATFORM' &&
        /\b(?:platform-wide|all\s+organizations|across\s+all\s+clients)\b/i.test(block)
      ) {
        reasons.push(`Scope mismatch: '${snapshot.scopeType}' briefing references platform-wide scope.`);
        break;
      }

      // 3. Reject misleading relative percentage claims when previous baseline is 0 or null
      const zeroBaselinePctClaim =
        /(?:0\s*(?:prior|previous).*?[+-]?\d+(?:\.\d+)?%|\bincrease[d]?\s+by\s+\d+(?:\.\d+)?%\s+from\s+0\b)/i;
      if (zeroBaselinePctClaim.test(block)) {
        reasons.push('Narrative claims a percentage change from a zero baseline.');
        break;
      }

      // 4. Context-bind named metrics within sentences to exact metric value, unit, and direction
      const sentences = block.split(/(?<=[.!?])\s+|\n+/);
      for (const sentence of sentences) {
        const sentenceError = this.validateSentenceMetricBinding(
          sentence,
          metricByKey,
          snapshot,
        );
        if (sentenceError) {
          reasons.push(sentenceError);
          break;
        }
      }
      if (reasons.length > 0) break;

      // 5. Fallback numeric sweep ensuring no ungrounded numerical figures exist anywhere
      const extractedNumbers = this.extractSignificantNumbers(block, snapshot);
      for (const num of extractedNumbers) {
        if (!this.matchesAllowedNumber(num, allowedNumbers)) {
          reasons.push(`Unsupported numeric value '${num}' found in narrative.`);
          break;
        }
      }
      if (reasons.length > 0) break;
    }

    // 6. Strict metricKey binding for periodComparisonNotes
    if (reasons.length === 0 && Array.isArray(candidate.periodComparisonNotes)) {
      for (const note of candidate.periodComparisonNotes) {
        const metric = note.metricKey
          ? metricByKey.get(note.metricKey)
          : snapshot.keyMetrics.find(
              (m) => m.label.toLowerCase() === note.label.trim().toLowerCase(),
            );
        if (!metric) continue;

        const dirError = this.checkDirectionConsistency(note.summary, metric);
        if (dirError) {
          reasons.push(`${metric.key}: ${dirError}`);
          break;
        }

        const metricNums = this.extractAllowedValuesForMetric(metric);
        const noteNums = this.extractSignificantNumbers(note.summary, snapshot);
        for (const num of noteNums) {
          if (!this.matchesAllowedNumber(num, metricNums)) {
            reasons.push(
              `Metric '${metric.key}' comparison note cites '${num}' which does not belong to its baseline/current values.`,
            );
            break;
          }
        }
        if (reasons.length > 0) break;
      }
    }

    if (reasons.length > 0) {
      return {
        valid: false,
        reasons,
        content: {
          executiveSummary: '',
          keyMetrics: snapshot.keyMetrics,
          periodComparison: snapshot.periodComparison,
          positiveObservations: [],
          attentionRequired: [],
          suggestedFollowUps: [],
        },
      };
    }

    const mergedComparisons: AIBriefingPeriodComparisonItem[] = snapshot.periodComparison.map(
      (base) => {
        const override = candidate.periodComparisonNotes?.find(
          (n) =>
            (n.metricKey && n.metricKey === base.metricKey) ||
            n.label.toLowerCase() === base.label.toLowerCase(),
        );
        return override
          ? {
              ...base,
              summary: override.summary.trim() || base.summary,
            }
          : base;
      },
    );

    return {
      valid: true,
      reasons: [],
      content: {
        executiveSummary: candidate.executiveSummary.trim(),
        keyMetrics: snapshot.keyMetrics,
        periodComparison: mergedComparisons,
        positiveObservations: this.sanitizeList(candidate.positiveObservations),
        attentionRequired: this.sanitizeList(candidate.attentionRequired),
        suggestedFollowUps: this.sanitizeList(candidate.suggestedFollowUps),
      },
    };
  }

  private validateSentenceMetricBinding(
    sentence: string,
    metricByKey: Map<string, AIBriefingKpiMetric>,
    snapshot: BuiltBriefingSnapshot,
  ): string | null {
    const matchedMetrics: AIBriefingKpiMetric[] = [];
    for (const def of METRIC_PHRASE_MAP) {
      if (def.pattern.test(sentence)) {
        for (const k of def.keys) {
          const m = metricByKey.get(k);
          if (m) matchedMetrics.push(m);
        }
      }
    }

    if (matchedMetrics.length === 0) return null;

    if (matchedMetrics.length === 1) {
      const m = matchedMetrics[0]!;
      const dirErr = this.checkDirectionConsistency(sentence, m);
      if (dirErr) return `${m.key}: ${dirErr}`;

      // Check percentage claim attached to a count-only metric without relative comparison
      if (m.unit === 'count' && m.comparisonMode === 'none') {
        if (/\b\d+(?:\.\d+)?\s*%/.test(sentence)) {
          return `Count metric '${m.key}' cannot be expressed as a percentage without a comparison baseline.`;
        }
      }

      // Check that explicit numeric values immediately paired with the metric belong to it
      const nums = this.extractSignificantNumbers(sentence, snapshot);
      if (nums.length > 0) {
        const metricAllowed = this.extractAllowedValuesForMetric(m);
        // Allow count-sentence numbers when total/context denominator (e.g. "1 of 2 employees") is also present
        if (m.key === 'activeEmployees') {
          const tot = metricByKey.get('totalEmployees');
          if (tot) metricAllowed.add(tot.value);
        }
        const incompatible = nums.filter((n) => !this.matchesAllowedNumber(n, metricAllowed));
        if (incompatible.length > 0) {
          return `Sentence referencing '${m.key}' cites numbers [${incompatible.join(', ')}] incompatible with metric value ${m.formattedValue}.`;
        }
      }
    }

    return null;
  }

  private checkDirectionConsistency(text: string, metric: AIBriefingKpiMetric): string | null {
    const hasUpWord = /\b(?:increased|rose|grew|improved|higher)\b/i.test(text);
    const hasDownWord = /\b(?:decreased|declined|dropped|fell|lower)\b/i.test(text);

    if (metric.direction === 'up' && hasDownWord && !hasUpWord) {
      return `Comparison direction mismatch: metric trend is 'up', but text claims decline.`;
    }
    if (metric.direction === 'down' && hasUpWord && !hasDownWord) {
      return `Comparison direction mismatch: metric trend is 'down', but text claims increase.`;
    }
    return null;
  }

  private extractAllowedValuesForMetric(metric: AIBriefingKpiMetric): Set<number> {
    const set = new Set<number>([Math.abs(metric.value)]);
    if (metric.previousValue !== null) set.add(Math.abs(metric.previousValue));
    if (metric.delta !== null) set.add(Math.abs(metric.delta));
    if (metric.deltaPercent !== null) set.add(Math.abs(metric.deltaPercent));
    for (let i = 0; i <= 5; i += 1) set.add(i);
    return set;
  }

  private collectAllowedNumbers(snapshot: BuiltBriefingSnapshot): Set<number> {
    const nums = new Set<number>();

    const visit = (val: unknown) => {
      if (typeof val === 'number' && Number.isFinite(val)) {
        nums.add(Math.abs(val));
        nums.add(Math.round(Math.abs(val) * 10) / 10);
        nums.add(Math.round(Math.abs(val)));
        return;
      }
      if (typeof val === 'string') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
          for (const part of val.split('-')) {
            const parsed = Number(part);
            if (Number.isFinite(parsed)) nums.add(parsed);
          }
        }
        return;
      }
      if (Array.isArray(val)) {
        for (const item of val) visit(item);
        return;
      }
      if (val && typeof val === 'object') {
        for (const entry of Object.values(val as Record<string, unknown>)) {
          visit(entry);
        }
      }
    };

    visit(snapshot.metricSnapshot);
    visit(snapshot.keyMetrics);
    for (let i = 0; i <= 5; i += 1) nums.add(i);
    nums.add(100);
    return nums;
  }

  private extractSignificantNumbers(text: string, snapshot: BuiltBriefingSnapshot): number[] {
    let cleaned = text
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
      .replace(/\b\d{1,2}:\d{2}\b/g, ' ');

    for (const dateKey of [
      snapshot.period.startDate,
      snapshot.period.endDate,
      snapshot.period.prevStartDate,
      snapshot.period.prevEndDate,
    ]) {
      for (const part of dateKey.split('-')) {
        const n = Number(part);
        if (n > 0) {
          cleaned = cleaned.replace(new RegExp(`\\b0?${n}\\b`, 'g'), ' ');
        }
      }
    }

    const matches = cleaned.match(/(?:^|[^\w.])([+-]?\d+(?:\.\d+)?)/g) ?? [];
    const results: number[] = [];
    for (const raw of matches) {
      const m = raw.match(/([+-]?\d+(?:\.\d+)?)$/);
      if (!m?.[1]) continue;
      const num = Math.abs(Number(m[1]));
      if (Number.isFinite(num)) {
        results.push(num);
      }
    }
    return results;
  }

  private matchesAllowedNumber(value: number, allowed: Set<number>): boolean {
    if (allowed.has(value)) return true;
    for (const candidate of allowed) {
      if (Math.abs(candidate - value) <= 0.15) {
        return true;
      }
    }
    return false;
  }

  private sanitizeList(items?: string[]): string[] {
    if (!Array.isArray(items)) return [];
    return items
      .filter((s): s is string => typeof s === 'string')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, 6);
  }
}
