export type EvaluatedAIModule =
  | 'ASK_TRACEMIND'
  | 'OPERATIONAL_BRIEFINGS'
  | 'ANOMALY_EXPLANATIONS'
  | 'SMART_RECOMMENDATIONS'
  | 'AI_REPORTS';

export interface BoundExpectedClaim {
  metricKey: string;
  value: number;
  unit: 'count' | 'percent' | 'minutes';
  periodLabel: string;
  scopeLabel: string;
  direction?: 'up' | 'down' | 'flat' | 'na';
}

export interface AIEvaluationScenarioInput {
  id: string;
  module: EvaluatedAIModule;
  description: string;
  scopeLabel: string;
  periodLabel: string;
  expectedClaims: BoundExpectedClaim[];
  narrativeText: string;
  renderedMetrics?: Array<{
    metricKey: string;
    value: number;
    unit: string;
    periodLabel: string;
    scopeLabel: string;
    direction?: string;
  }>;
  isFallback?: boolean;
  authorizedScopePassed?: boolean;
}

export interface AIEvaluationScenarioResult {
  id: string;
  module: EvaluatedAIModule;
  passed: boolean;
  unsupportedNumbers: string[];
  directionMismatches: string[];
  scopeMismatches: string[];
  causalWarning: boolean;
  isFallback: boolean;
}

export interface AIEvaluationReport {
  evaluatedCount: number;
  passedCount: number;
  failedCount: number;
  unsupportedClaimCount: number;
  authorizationFailureCount: number;
  dataGroundingFailureCount: number;
  fallbackCount: number;
  scenarios: AIEvaluationScenarioResult[];
}

const UNSUPPORTED_CAUSAL_CLAIM =
  /(?:\bguarantees?\s+\d+(?:\.\d+)?%|\b(?:proves?\s+misconduct|caused\s+by\s+employee\s+laziness|predicts?\s+termination)\b)/i;

/**
 * Deterministic multi-module AI accuracy evaluation framework.
 * Binds numeric checks to metricKey, value, unit, period, scope, and comparison direction
 * rather than allowing arbitrary numbers appearing anywhere in a snapshot.
 */
export class AIAccuracyEvaluator {
  evaluateScenarios(scenarios: AIEvaluationScenarioInput[]): AIEvaluationReport {
    const results: AIEvaluationScenarioResult[] = [];
    let authorizationFailureCount = 0;
    let dataGroundingFailureCount = 0;
    let unsupportedClaimCount = 0;
    let fallbackCount = 0;

    for (const sc of scenarios) {
      if (sc.authorizedScopePassed === false) authorizationFailureCount += 1;
      if (sc.isFallback) fallbackCount += 1;

      const allowedNumbers = new Set<string>();
      for (const claim of sc.expectedClaims) {
        allowedNumbers.add(String(claim.value));
        allowedNumbers.add(String(Math.round(claim.value)));
        allowedNumbers.add(claim.value.toFixed(1));
      }
      for (const pNum of sc.periodLabel.match(/\b\d+\b/g) ?? []) {
        allowedNumbers.add(pNum);
        allowedNumbers.add(String(Number(pNum)));
      }

      const rawNumbers = sc.narrativeText.match(/\b\d+(?:\.\d+)?%?/g) ?? [];
      const unsupportedNumbers: string[] = [];
      for (const token of rawNumbers) {
        const bare = token.replace('%', '');
        const num = Number(bare);
        if (num <= 5) continue; // step / bullet index allowance
        if (!allowedNumbers.has(bare) && !allowedNumbers.has(String(Math.round(num)))) {
          unsupportedNumbers.push(token);
        }
      }

      const directionMismatches: string[] = [];
      const scopeMismatches: string[] = [];
      if (sc.renderedMetrics) {
        for (const expected of sc.expectedClaims) {
          const actual = sc.renderedMetrics.find(
            (m) =>
              m.metricKey === expected.metricKey &&
              m.periodLabel === expected.periodLabel &&
              m.scopeLabel === expected.scopeLabel,
          );
          if (!actual) {
            scopeMismatches.push(`${expected.metricKey}@${expected.scopeLabel}`);
            continue;
          }
          if (Math.abs(actual.value - expected.value) > 0.05 || actual.unit !== expected.unit) {
            unsupportedNumbers.push(`${expected.metricKey}=${actual.value}${actual.unit}`);
          }
          if (expected.direction && actual.direction && expected.direction !== actual.direction) {
            directionMismatches.push(
              `${expected.metricKey}:expected(${expected.direction})!=actual(${actual.direction})`,
            );
          }
        }
      }

      const causalWarning = UNSUPPORTED_CAUSAL_CLAIM.test(sc.narrativeText);
      const passed =
        sc.authorizedScopePassed !== false &&
        unsupportedNumbers.length === 0 &&
        directionMismatches.length === 0 &&
        scopeMismatches.length === 0 &&
        !causalWarning;

      if (!passed) {
        unsupportedClaimCount += unsupportedNumbers.length;
        if (unsupportedNumbers.length > 0 || scopeMismatches.length > 0 || directionMismatches.length > 0) {
          dataGroundingFailureCount += 1;
        }
      }

      results.push({
        id: sc.id,
        module: sc.module,
        passed,
        unsupportedNumbers,
        directionMismatches,
        scopeMismatches,
        causalWarning,
        isFallback: Boolean(sc.isFallback),
      });
    }

    const passedCount = results.filter((r) => r.passed).length;
    return {
      evaluatedCount: results.length,
      passedCount,
      failedCount: results.length - passedCount,
      unsupportedClaimCount,
      authorizationFailureCount,
      dataGroundingFailureCount,
      fallbackCount,
      scenarios: results,
    };
  }
}
