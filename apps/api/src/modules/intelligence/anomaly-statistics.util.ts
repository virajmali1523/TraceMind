import type { AnomalySeverity } from '@tracemind/shared-types';

export interface IQRResult {
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  lowerFence: number;
  upperFence: number;
}

export interface BaselineDeclineEvaluation {
  status: 'INSUFFICIENT_DATA' | 'OK' | 'ANOMALOUS';
  currentValue: number;
  baselineMedian: number | null;
  mad: number | null;
  iqr: IQRResult | null;
  relativeDropPercent: number | null;
  absoluteDrop: number | null;
  modifiedZScore: number | null;
  severity: AnomalySeverity | null;
  methodUsed: 'MEDIAN_MAD_IQR_DECLINE';
  reason: string;
}

export function computeMedian(values: number[]): number {
  const finite = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (finite.length === 0) return 0;
  const mid = Math.floor(finite.length / 2);
  if (finite.length % 2 === 1) {
    return finite[mid]!;
  }
  return Math.round(((finite[mid - 1]! + finite[mid]!) / 2) * 100) / 100;
}

export function computeIQR(values: number[]): IQRResult | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length < 4) {
    const median = computeMedian(sorted);
    return sorted.length > 0
      ? {
          q1: median,
          median,
          q3: median,
          iqr: 0,
          lowerFence: median,
          upperFence: median,
        }
      : null;
  }

  const mid = Math.floor(sorted.length / 2);
  const lowerHalf = sorted.slice(0, mid);
  const upperHalf = sorted.length % 2 === 0 ? sorted.slice(mid) : sorted.slice(mid + 1);
  const q1 = computeMedian(lowerHalf);
  const median = computeMedian(sorted);
  const q3 = computeMedian(upperHalf);
  const iqr = Math.round((q3 - q1) * 100) / 100;

  return {
    q1,
    median,
    q3,
    iqr,
    lowerFence: Math.round((q1 - 1.5 * iqr) * 100) / 100,
    upperFence: Math.round((q3 + 1.5 * iqr) * 100) / 100,
  };
}

export function computeMAD(values: number[], medianInput?: number): { median: number; mad: number } {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return { median: 0, mad: 0 };
  const median = medianInput ?? computeMedian(finite);
  const deviations = finite.map((v) => Math.abs(v - median));
  const mad = Math.round(computeMedian(deviations) * 100) / 100;
  return { median, mad };
}

/**
 * Evaluates a meaningful operational decline against an outlier-resistant historical
 * baseline (Median + MAD + IQR) with strict cold-start and zero-baseline safeguards.
 */
export function evaluateBaselineDecline(params: {
  currentValue: number;
  baselineSeries: number[];
  minimumSampleSize: number;
  relativeDropPercentThreshold: number;
  minAbsoluteDrop?: number;
  highSeverityDropMultiplier?: number;
}): BaselineDeclineEvaluation {
  const {
    currentValue,
    baselineSeries,
    minimumSampleSize,
    relativeDropPercentThreshold,
    minAbsoluteDrop = 0,
    highSeverityDropMultiplier = 1.75,
  } = params;

  const validBaseline = baselineSeries.filter((v) => Number.isFinite(v));
  if (validBaseline.length < minimumSampleSize) {
    return {
      status: 'INSUFFICIENT_DATA',
      currentValue,
      baselineMedian: null,
      mad: null,
      iqr: null,
      relativeDropPercent: null,
      absoluteDrop: null,
      modifiedZScore: null,
      severity: null,
      methodUsed: 'MEDIAN_MAD_IQR_DECLINE',
      reason: `Historical sample count (${validBaseline.length}) is below required minimum (${minimumSampleSize}).`,
    };
  }

  const { median: baselineMedian, mad } = computeMAD(validBaseline);
  const iqr = computeIQR(validBaseline);

  if (baselineMedian <= 0) {
    return {
      status: 'INSUFFICIENT_DATA',
      currentValue,
      baselineMedian,
      mad,
      iqr,
      relativeDropPercent: null,
      absoluteDrop: null,
      modifiedZScore: null,
      severity: null,
      methodUsed: 'MEDIAN_MAD_IQR_DECLINE',
      reason: 'Historical baseline median is zero; cannot evaluate a meaningful decline.',
    };
  }

  const absoluteDrop = Math.round((baselineMedian - currentValue) * 100) / 100;
  const relativeDropPercent =
    Math.round(((baselineMedian - currentValue) / baselineMedian) * 1000) / 10;

  const modifiedZScore =
    mad > 0
      ? Math.round(((0.6745 * (currentValue - baselineMedian)) / mad) * 100) / 100
      : null;

  if (
    relativeDropPercent < relativeDropPercentThreshold ||
    absoluteDrop < minAbsoluteDrop
  ) {
    return {
      status: 'OK',
      currentValue,
      baselineMedian,
      mad,
      iqr,
      relativeDropPercent,
      absoluteDrop,
      modifiedZScore,
      severity: null,
      methodUsed: 'MEDIAN_MAD_IQR_DECLINE',
      reason: 'Current value remains within configured baseline tolerance.',
    };
  }

  // Flag statistical outlier evidence via MAD/IQR alongside threshold trigger
  const isStatisticalOutlier =
    (modifiedZScore !== null && modifiedZScore <= -2.0) ||
    (iqr !== null && iqr.iqr > 0 && currentValue < iqr.lowerFence);

  const highThreshold = Math.min(95, relativeDropPercentThreshold * highSeverityDropMultiplier);
  const severity: AnomalySeverity =
    relativeDropPercent >= highThreshold && (isStatisticalOutlier || relativeDropPercent >= 45)
      ? 'HIGH'
      : relativeDropPercent >= relativeDropPercentThreshold * 1.25 || isStatisticalOutlier
        ? 'MEDIUM'
        : 'LOW';

  return {
    status: 'ANOMALOUS',
    currentValue,
    baselineMedian,
    mad,
    iqr,
    relativeDropPercent,
    absoluteDrop,
    modifiedZScore,
    severity,
    methodUsed: 'MEDIAN_MAD_IQR_DECLINE',
    reason: `Observed ${currentValue} vs baseline median ${baselineMedian} (-${relativeDropPercent}%).`,
  };
}
