import { Injectable } from '@nestjs/common';

interface MetricBucket {
  requests: number;
  failures: number;
  fallbacks: number;
  cacheReused: number;
  rateLimited: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencySumMs: number;
  latencyCount: number;
}

@Injectable()
export class AIMetricsService {
  private readonly byFeature = new Map<string, MetricBucket>();
  private reportGenCount = 0;
  private reportGenDurationSumMs = 0;
  private storageCleanupFailures = 0;

  recordAiEvent(params: {
    feature: string;
    status: string;
    inputTokens?: number | null;
    outputTokens?: number | null;
    totalTokens?: number | null;
    latencyMs?: number;
  }): void {
    const bucket = this.byFeature.get(params.feature) ?? {
      requests: 0,
      failures: 0,
      fallbacks: 0,
      cacheReused: 0,
      rateLimited: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      latencySumMs: 0,
      latencyCount: 0,
    };

    bucket.requests += 1;
    if (params.status === 'FAILED' || params.status === 'CIRCUIT_OPEN') bucket.failures += 1;
    if (params.status === 'FALLBACK') bucket.fallbacks += 1;
    if (params.status === 'CACHE_REUSED') bucket.cacheReused += 1;
    if (params.status === 'RATE_LIMITED') bucket.rateLimited += 1;
    if (typeof params.inputTokens === 'number' && Number.isFinite(params.inputTokens)) {
      bucket.inputTokens += params.inputTokens;
    }
    if (typeof params.outputTokens === 'number' && Number.isFinite(params.outputTokens)) {
      bucket.outputTokens += params.outputTokens;
    }
    if (typeof params.totalTokens === 'number' && Number.isFinite(params.totalTokens)) {
      bucket.totalTokens += params.totalTokens;
    }
    if (typeof params.latencyMs === 'number' && Number.isFinite(params.latencyMs)) {
      bucket.latencySumMs += Math.max(0, params.latencyMs);
      bucket.latencyCount += 1;
    }
    this.byFeature.set(params.feature, bucket);
  }

  recordReportGenerationDuration(durationMs: number): void {
    this.reportGenCount += 1;
    this.reportGenDurationSumMs += Math.max(0, durationMs);
  }

  recordStorageCleanupFailure(): void {
    this.storageCleanupFailures += 1;
  }

  renderPrometheusMetrics(extraQueues: Array<{ name: string; waiting: number; failed: number }> = []): string {
    const lines: string[] = [
      '# HELP tracemind_ai_requests_total Total AI operations recorded by feature',
      '# TYPE tracemind_ai_requests_total counter',
      '# HELP tracemind_ai_errors_total Total failed AI operations by feature',
      '# TYPE tracemind_ai_errors_total counter',
      '# HELP tracemind_ai_fallbacks_total Total deterministic fallback uses by feature',
      '# TYPE tracemind_ai_fallbacks_total counter',
      '# HELP tracemind_ai_tokens_total Provider-reported tokens consumed by feature',
      '# TYPE tracemind_ai_tokens_total counter',
      '# HELP tracemind_ai_latency_ms_avg Average recorded latency in milliseconds by feature',
      '# TYPE tracemind_ai_latency_ms_avg gauge',
    ];

    for (const [feature, b] of this.byFeature.entries()) {
      lines.push(`tracemind_ai_requests_total{feature="${feature}"} ${b.requests}`);
      lines.push(`tracemind_ai_errors_total{feature="${feature}"} ${b.failures}`);
      lines.push(`tracemind_ai_fallbacks_total{feature="${feature}"} ${b.fallbacks}`);
      lines.push(`tracemind_ai_tokens_total{feature="${feature}"} ${b.totalTokens}`);
      const avg = b.latencyCount > 0 ? Math.round(b.latencySumMs / b.latencyCount) : 0;
      lines.push(`tracemind_ai_latency_ms_avg{feature="${feature}"} ${avg}`);
    }

    const avgRepMs =
      this.reportGenCount > 0 ? Math.round(this.reportGenDurationSumMs / this.reportGenCount) : 0;
    lines.push('# HELP tracemind_reports_generated_total Total generated intelligence reports');
    lines.push('# TYPE tracemind_reports_generated_total counter');
    lines.push(`tracemind_reports_generated_total ${this.reportGenCount}`);
    lines.push(`tracemind_reports_duration_ms_avg ${avgRepMs}`);
    lines.push(`tracemind_storage_cleanup_failures_total ${this.storageCleanupFailures}`);

    for (const q of extraQueues) {
      lines.push(`tracemind_queue_waiting{queue="${q.name}"} ${q.waiting}`);
      lines.push(`tracemind_queue_failed{queue="${q.name}"} ${q.failed}`);
    }

    return `${lines.join('\n')}\n`;
  }
}
