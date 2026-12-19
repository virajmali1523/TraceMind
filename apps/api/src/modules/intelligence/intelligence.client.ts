import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  AI_TOOL_NAMES,
  AIErrorCode,
  AIGenerationResponse,
  AIQueryFilterInput,
  AIQueryResponse,
} from '@tracemind/shared-types';

const aiErrorCodeValues = [
  'AI_DISABLED',
  'AI_NOT_CONFIGURED',
  'AI_SERVICE_UNAVAILABLE',
  'AI_PROVIDER_TIMEOUT',
  'AI_RATE_LIMITED',
  'AI_PROVIDER_AUTH_ERROR',
  'AI_INVALID_RESPONSE',
  'AI_INTERNAL_ERROR',
] as const;

const internalStatusSchema = z.object({
  service: z.string(),
  version: z.string(),
  aiEnabled: z.boolean(),
  status: z.enum(['ready', 'disabled', 'not_configured']),
  provider: z.string(),
  providerConfigured: z.boolean(),
  model: z.string(),
  capabilities: z.array(z.string()),
  smokeTestEnabled: z.boolean(),
});

const tokenUsageSchema = z.object({
  promptTokens: z.number().nullable(),
  completionTokens: z.number().nullable(),
  totalTokens: z.number().nullable(),
});

const internalGenerationSchema = z.object({
  requestId: z.string(),
  status: z.enum(['ok', 'error']),
  provider: z.string(),
  model: z.string(),
  content: z.string().nullable().optional().default(null),
  usage: tokenUsageSchema.nullable().optional().default(null),
  latencyMs: z.number(),
  errorCode: z.enum(aiErrorCodeValues).nullable().optional().default(null),
  retries: z.number().optional().default(0),
});

const internalQueryResponseSchema = z.object({
  requestId: z.string(),
  status: z.enum(['ok', 'clarification_needed', 'refused', 'error']),
  answer: z.string(),
  dataSources: z
    .array(
      z.object({
        tool: z.enum(AI_TOOL_NAMES),
        appliedFilters: z.record(z.string(), z.unknown()).optional().default({}),
        latencyMs: z.number(),
        truncated: z.boolean().optional().default(false),
      }),
    )
    .default([]),
  appliedFilters: z.record(z.string(), z.unknown()).optional().default({}),
  relevantDateRange: z
    .object({
      startDate: z.string(),
      endDate: z.string(),
      timezone: z.string(),
    })
    .nullable()
    .optional()
    .default(null),
  structuredBlocks: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  limitations: z.array(z.string()).default([]),
  usage: tokenUsageSchema.nullable().optional().default(null),
  latencyMs: z.number(),
  provider: z.string().optional(),
  model: z.string().optional(),
});

const internalBriefingResponseSchema = z.object({
  requestId: z.string(),
  status: z.enum(['ok', 'error']),
  narrative: z
    .object({
      executiveSummary: z.string(),
      positiveObservations: z.array(z.string()).default([]),
      attentionRequired: z.array(z.string()).default([]),
      suggestedFollowUps: z.array(z.string()).default([]),
      periodComparisonNotes: z
        .array(
          z.object({
            metricKey: z.string().nullable().optional(),
            label: z.string(),
            summary: z.string(),
          }),
        )
        .optional()
        .default([]),
    })
    .nullable()
    .optional()
    .default(null),
  usage: tokenUsageSchema.nullable().optional().default(null),
  latencyMs: z.number(),
  provider: z.string(),
  model: z.string(),
  errorCode: z.enum(aiErrorCodeValues).nullable().optional().default(null),
});

const internalAnomalyExplainResponseSchema = z.object({
  requestId: z.string(),
  status: z.enum(['ok', 'error']),
  explanation: z
    .object({
      summary: z.string(),
      whyReviewNeeded: z.string(),
      evidenceReferences: z.array(z.string()).default([]),
      dataLimitations: z.array(z.string()).default([]),
      suggestedReviewSteps: z.array(z.string()).default([]),
    })
    .nullable()
    .optional()
    .default(null),
  usage: tokenUsageSchema.nullable().optional().default(null),
  latencyMs: z.number(),
  provider: z.string(),
  model: z.string(),
  errorCode: z.enum(aiErrorCodeValues).nullable().optional().default(null),
});

const internalRecommendationEnhanceResponseSchema = z.object({
  requestId: z.string(),
  status: z.enum(['ok', 'error']),
  enhancement: z
    .object({
      explanation: z.string(),
      whyRelevant: z.string(),
      evidenceReferences: z.array(z.string()).default([]),
      suggestedReviewSteps: z.array(z.string()).default([]),
      limitations: z.array(z.string()).default([]),
    })
    .nullable()
    .optional()
    .default(null),
  usage: tokenUsageSchema.nullable().optional().default(null),
  latencyMs: z.number(),
  provider: z.string(),
  model: z.string(),
  errorCode: z.enum(aiErrorCodeValues).nullable().optional().default(null),
});

const internalReportGenerateResponseSchema = z.object({
  requestId: z.string(),
  status: z.enum(['ok', 'error']),
  narrative: z
    .object({
      executiveSummary: z.string(),
      keyFindings: z.array(z.string()).default([]),
      periodComparisonSummary: z.string().default(''),
      positiveObservations: z.array(z.string()).default([]),
      attentionRequired: z.array(z.string()).default([]),
      recommendationHighlights: z.array(z.string()).default([]),
      dataLimitations: z.array(z.string()).default([]),
      managementReviewSuggestions: z.array(z.string()).default([]),
    })
    .nullable()
    .optional()
    .default(null),
  usage: tokenUsageSchema.nullable().optional().default(null),
  latencyMs: z.number(),
  provider: z.string(),
  model: z.string(),
  errorCode: z.enum(aiErrorCodeValues).nullable().optional().default(null),
});

export type InternalAIStatus = z.infer<typeof internalStatusSchema>;

export interface ConversationTurnPayload {
  role: 'user' | 'model';
  content: string;
  metadataHint?: string;
}

export interface InternalClientResult<T> {
  ok: boolean;
  statusCode: number;
  data?: T;
  errorCode?: AIErrorCode;
  message?: string;
  latencyMs: number;
}

export interface InternalStreamEvent {
  event: string;
  data: Record<string, unknown>;
}

@Injectable()
export class IntelligenceClient {
  private readonly logger = new Logger(IntelligenceClient.name);

  constructor(private readonly configService: ConfigService) {}

  getConfiguration() {
    const enabled = this.configService.get<boolean>('intelligence.enabled', false);
    const serviceUrl = this.configService.get<string>('intelligence.serviceUrl');
    const internalToken = this.configService.get<string>('intelligence.internalToken');
    const timeoutMs = this.configService.get<number>('intelligence.requestTimeoutMs', 30000);

    return {
      enabled,
      serviceUrl,
      hasValidUrl: this.isValidHttpUrl(serviceUrl),
      hasInternalToken: Boolean(internalToken && internalToken.trim().length > 0),
      timeoutMs,
      internalToken,
    };
  }

  async fetchStatus(correlationId: string): Promise<InternalClientResult<InternalAIStatus>> {
    return this.executeRequest<InternalAIStatus>({
      method: 'GET',
      path: '/internal/v1/intelligence/status',
      correlationId,
      schema: internalStatusSchema,
      operation: 'status_check',
    });
  }

  async runSmokeTest(correlationId: string): Promise<InternalClientResult<AIGenerationResponse>> {
    return this.executeRequest<AIGenerationResponse>({
      method: 'POST',
      path: '/internal/v1/intelligence/test',
      correlationId,
      schema: internalGenerationSchema,
      operation: 'smoke_test',
      body: {},
    });
  }

  async executeOperationsQuery(params: {
    correlationId: string;
    question: string;
    allowedTools: string[];
    defaultFilters: AIQueryFilterInput;
    roleSummary: string;
    hasOrganizationScope: boolean;
    executionContextToken: string;
    conversationSummary?: string | null;
    history?: ConversationTurnPayload[];
  }): Promise<
    InternalClientResult<
      AIQueryResponse & {
        structuredBlocks?: Array<Record<string, unknown>>;
        provider?: string;
        model?: string;
      }
    >
  > {
    const result = await this.executeRequest<z.infer<typeof internalQueryResponseSchema>>({
      method: 'POST',
      path: '/internal/v1/intelligence/query',
      correlationId: params.correlationId,
      schema: internalQueryResponseSchema,
      operation: 'operations_query',
      body: {
        requestId: params.correlationId,
        question: params.question,
        allowedTools: params.allowedTools,
        defaultFilters: params.defaultFilters,
        roleSummary: params.roleSummary,
        hasOrganizationScope: params.hasOrganizationScope,
        executionContextToken: params.executionContextToken,
        ...(params.conversationSummary ? { conversationSummary: params.conversationSummary } : {}),
        ...(params.history && params.history.length > 0 ? { history: params.history } : {}),
      },
    });

    if (!result.ok || !result.data) {
      return {
        ok: false,
        statusCode: result.statusCode,
        errorCode: result.errorCode,
        message: result.message,
        latencyMs: result.latencyMs,
      };
    }

    const validated = result.data;
    return {
      ok: true,
      statusCode: result.statusCode,
      latencyMs: result.latencyMs,
      data: {
        requestId: validated.requestId,
        status: validated.status,
        answer: validated.answer,
        dataSources: validated.dataSources.map((src) => ({
          tool: src.tool,
          appliedFilters: src.appliedFilters as AIQueryFilterInput,
          latencyMs: src.latencyMs,
          truncated: src.truncated,
        })),
        appliedFilters: validated.appliedFilters as AIQueryFilterInput,
        relevantDateRange: validated.relevantDateRange,
        structuredBlocks: validated.structuredBlocks,
        limitations: validated.limitations,
        usage: validated.usage,
        latencyMs: validated.latencyMs,
        provider: validated.provider,
        model: validated.model,
      },
    };
  }

  async generateBriefing(params: {
    correlationId: string;
    briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
    scopeType: 'PLATFORM' | 'ORGANIZATION' | 'TEAM';
    scopeLabel: string;
    period: {
      startDate: string;
      endDate: string;
      prevStartDate?: string;
      prevEndDate?: string;
      timezone: string;
      isPartialPeriod: boolean;
    };
    metricSnapshot: Record<string, unknown>;
    maxOutputTokens?: number;
  }): Promise<InternalClientResult<z.infer<typeof internalBriefingResponseSchema>>> {
    return this.executeRequest<z.infer<typeof internalBriefingResponseSchema>>({
      method: 'POST',
      path: '/internal/v1/intelligence/briefings/generate',
      correlationId: params.correlationId,
      schema: internalBriefingResponseSchema,
      operation: 'briefing_generate',
      body: {
        requestId: params.correlationId,
        briefingType: params.briefingType,
        scopeType: params.scopeType,
        scopeLabel: params.scopeLabel,
        period: params.period,
        metricSnapshot: params.metricSnapshot,
        maxOutputTokens:
          params.maxOutputTokens ??
          this.configService.get<number>('intelligence.briefingMaxOutputTokens', 1800),
      },
    });
  }

  async explainAnomaly(params: {
    correlationId: string;
    ruleCode: string;
    category: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    detectionMethod: string;
    title: string;
    summary: string;
    scopeLabel: string;
    observationStart: string;
    observationEnd: string;
    observedMetric: Record<string, unknown>;
    baselineMetric: Record<string, unknown> | null;
    evidence: Record<string, unknown>;
    limitations: string[];
    maxOutputTokens?: number;
  }): Promise<InternalClientResult<z.infer<typeof internalAnomalyExplainResponseSchema>>> {
    return this.executeRequest<z.infer<typeof internalAnomalyExplainResponseSchema>>({
      method: 'POST',
      path: '/internal/v1/intelligence/anomalies/explain',
      correlationId: params.correlationId,
      schema: internalAnomalyExplainResponseSchema,
      operation: 'anomaly_explain',
      body: {
        requestId: params.correlationId,
        ruleCode: params.ruleCode,
        category: params.category,
        severity: params.severity,
        detectionMethod: params.detectionMethod,
        title: params.title,
        summary: params.summary,
        scopeLabel: params.scopeLabel,
        observationStart: params.observationStart,
        observationEnd: params.observationEnd,
        observedMetric: params.observedMetric,
        baselineMetric: params.baselineMetric,
        evidence: params.evidence,
        limitations: params.limitations,
        maxOutputTokens: params.maxOutputTokens ?? 800,
      },
    });
  }

  async enhanceRecommendation(params: {
    correlationId: string;
    ruleCode: string;
    ruleVersion: number;
    category: string;
    priority: 'LOW' | 'MEDIUM' | 'HIGH';
    title: string;
    summary: string;
    scopeLabel: string;
    reportingPeriodStart: string;
    reportingPeriodEnd: string;
    metricReferences: Array<Record<string, unknown>>;
    suggestedActions: string[];
    limitations: string[];
    maxOutputTokens?: number;
  }): Promise<InternalClientResult<z.infer<typeof internalRecommendationEnhanceResponseSchema>>> {
    return this.executeRequest<z.infer<typeof internalRecommendationEnhanceResponseSchema>>({
      method: 'POST',
      path: '/internal/v1/intelligence/recommendations/enhance',
      correlationId: params.correlationId,
      schema: internalRecommendationEnhanceResponseSchema,
      operation: 'recommendation_enhance',
      body: {
        requestId: params.correlationId,
        ruleCode: params.ruleCode,
        ruleVersion: params.ruleVersion,
        category: params.category,
        priority: params.priority,
        title: params.title,
        summary: params.summary,
        scopeLabel: params.scopeLabel,
        reportingPeriodStart: params.reportingPeriodStart,
        reportingPeriodEnd: params.reportingPeriodEnd,
        metricReferences: params.metricReferences,
        suggestedActions: params.suggestedActions,
        limitations: params.limitations,
        maxOutputTokens: params.maxOutputTokens ?? 800,
      },
    });
  }

  async generateReportNarrative(params: {
    correlationId: string;
    reportType: string;
    scopeType: string;
    scopeLabel: string;
    period: {
      startDate: string;
      endDate: string;
      prevStartDate: string | null;
      prevEndDate: string | null;
      timezone: string;
      isPartialPeriod: boolean;
    };
    reportSnapshot: Record<string, unknown>;
    maxOutputTokens?: number;
  }): Promise<InternalClientResult<z.infer<typeof internalReportGenerateResponseSchema>>> {
    return this.executeRequest<z.infer<typeof internalReportGenerateResponseSchema>>({
      method: 'POST',
      path: '/internal/v1/intelligence/reports/generate',
      correlationId: params.correlationId,
      schema: internalReportGenerateResponseSchema,
      operation: 'report_generate',
      body: {
        requestId: params.correlationId,
        reportType: params.reportType,
        scopeType: params.scopeType,
        scopeLabel: params.scopeLabel,
        period: params.period,
        reportSnapshot: params.reportSnapshot,
        maxOutputTokens: params.maxOutputTokens ?? 1800,
      },
    });
  }

  async *streamOperationsQuery(params: {
    correlationId: string;
    question: string;
    allowedTools: string[];
    defaultFilters: AIQueryFilterInput;
    roleSummary: string;
    hasOrganizationScope: boolean;
    executionContextToken: string;
    conversationSummary?: string | null;
    history?: ConversationTurnPayload[];
    abortSignal?: AbortSignal;
  }): AsyncGenerator<InternalStreamEvent> {
    const config = this.getConfiguration();
    if (!config.enabled) {
      yield {
        event: 'response.failed',
        data: { errorCode: 'AI_DISABLED', message: 'AI infrastructure is disabled.' },
      };
      return;
    }

    if (!config.serviceUrl || !config.hasValidUrl || !config.hasInternalToken || !config.internalToken) {
      yield {
        event: 'response.failed',
        data: {
          errorCode: 'AI_NOT_CONFIGURED',
          message: 'Internal AI service URL or authentication token is not configured.',
        },
      };
      return;
    }

    const baseUrl = config.serviceUrl.replace(/\/+$/, '');
    const targetUrl = `${baseUrl}/internal/v1/intelligence/conversations/stream`;
    const timeoutSignal = AbortSignal.timeout(config.timeoutMs);
    const combinedSignal = params.abortSignal
      ? AbortSignal.any([timeoutSignal, params.abortSignal])
      : timeoutSignal;

    let response: Response;
    try {
      response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          'X-Internal-Service-Token': config.internalToken,
          'X-Request-Id': params.correlationId,
          'X-Correlation-Id': params.correlationId,
        },
        body: JSON.stringify({
          requestId: params.correlationId,
          question: params.question,
          allowedTools: params.allowedTools,
          defaultFilters: params.defaultFilters,
          roleSummary: params.roleSummary,
          hasOrganizationScope: params.hasOrganizationScope,
          executionContextToken: params.executionContextToken,
          ...(params.conversationSummary ? { conversationSummary: params.conversationSummary } : {}),
          ...(params.history && params.history.length > 0 ? { history: params.history } : {}),
        }),
        signal: combinedSignal,
      });
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      if (isAbort) {
        yield { event: 'response.cancelled', data: { partialContent: '' } };
        return;
      }
      yield {
        event: 'response.failed',
        data: {
          errorCode: isTimeout ? 'AI_PROVIDER_TIMEOUT' : 'AI_SERVICE_UNAVAILABLE',
          message: isTimeout
            ? 'AI streaming request timed out.'
            : 'AI internal service is currently unreachable.',
        },
      };
      return;
    }

    if (!response.ok || !response.body) {
      yield {
        event: 'response.failed',
        data: {
          errorCode: this.extractErrorCode(response.status, {}),
          message: `AI streaming failed with HTTP status ${response.status}.`,
        },
      };
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let terminalEmitted = false;
    const terminalEvents = new Set(['response.completed', 'response.failed', 'response.cancelled']);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

        let boundaryIndex = buffer.indexOf('\n\n');
        while (boundaryIndex !== -1) {
          const rawBlock = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);

          const parsedEvent = this.parseSseBlock(rawBlock);
          if (parsedEvent) {
            if (terminalEvents.has(parsedEvent.event)) {
              terminalEmitted = true;
            }
            yield parsedEvent;
          }

          boundaryIndex = buffer.indexOf('\n\n');
        }
      }

      buffer += decoder.decode().replace(/\r\n/g, '\n');
      if (buffer.trim()) {
        const trailingEvent = this.parseSseBlock(buffer);
        if (trailingEvent) {
          if (terminalEvents.has(trailingEvent.event)) {
            terminalEmitted = true;
          }
          yield trailingEvent;
        }
      }

      if (!terminalEmitted) {
        yield {
          event: 'response.failed',
          data: {
            errorCode: 'AI_INVALID_RESPONSE',
            message: 'AI stream closed before emitting a terminal completion event.',
          },
        };
      }
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      if (isAbort) {
        yield { event: 'response.cancelled', data: { partialContent: '' } };
      } else {
        yield {
          event: 'response.failed',
          data: {
            errorCode: isTimeout ? 'AI_PROVIDER_TIMEOUT' : 'AI_SERVICE_UNAVAILABLE',
            message: isTimeout
              ? 'AI stream timed out before completion.'
              : 'Stream interrupted unexpectedly.',
          },
        };
      }
    } finally {
      reader.releaseLock();
    }
  }

  private parseSseBlock(block: string): InternalStreamEvent | null {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.replace(/\r$/, '');
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return null;
    try {
      const parsedData = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
      return { event: eventName, data: parsedData };
    } catch {
      return null;
    }
  }

  private async executeRequest<T>(params: {
    method: 'GET' | 'POST';
    path: string;
    correlationId: string;
    schema: z.ZodType<T>;
    operation: string;
    body?: Record<string, unknown>;
  }): Promise<InternalClientResult<T>> {
    const config = this.getConfiguration();
    const startedAt = Date.now();

    if (!config.enabled) {
      return {
        ok: false,
        statusCode: 503,
        errorCode: 'AI_DISABLED',
        message: 'AI infrastructure is disabled.',
        latencyMs: 0,
      };
    }

    if (!config.serviceUrl || !config.hasValidUrl || !config.hasInternalToken || !config.internalToken) {
      return {
        ok: false,
        statusCode: 503,
        errorCode: 'AI_NOT_CONFIGURED',
        message: 'Internal AI service URL or authentication token is not configured.',
        latencyMs: 0,
      };
    }

    const baseUrl = config.serviceUrl.replace(/\/+$/, '');
    const targetUrl = `${baseUrl}${params.path}`;

    try {
      const response = await fetch(targetUrl, {
        method: params.method,
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Service-Token': config.internalToken,
          'X-Request-Id': params.correlationId,
          'X-Correlation-Id': params.correlationId,
        },
        ...(params.body !== undefined ? { body: JSON.stringify(params.body) } : {}),
        signal: AbortSignal.timeout(config.timeoutMs),
      });

      const latencyMs = Date.now() - startedAt;
      let rawPayload: unknown;
      try {
        rawPayload = await response.json();
      } catch {
        this.logger.warn({
          msg: 'AI internal response was not valid JSON',
          requestId: params.correlationId,
          operation: params.operation,
          statusCode: response.status,
          durationMs: latencyMs,
          errorCode: 'AI_INVALID_RESPONSE',
        });
        return {
          ok: false,
          statusCode: 502,
          errorCode: 'AI_INVALID_RESPONSE',
          message: 'AI service returned a malformed response.',
          latencyMs,
        };
      }

      if (!response.ok) {
        const errorCode = this.extractErrorCode(response.status, rawPayload);
        const message = this.extractErrorMessage(rawPayload, response.status);
        this.logger.warn({
          msg: 'AI internal request returned error response',
          requestId: params.correlationId,
          operation: params.operation,
          statusCode: response.status,
          durationMs: latencyMs,
          errorCode,
        });
        return {
          ok: false,
          statusCode: response.status,
          errorCode,
          message,
          latencyMs,
        };
      }

      const parsed = params.schema.safeParse(rawPayload);
      if (!parsed.success) {
        this.logger.warn({
          msg: 'AI internal response failed schema validation',
          requestId: params.correlationId,
          operation: params.operation,
          durationMs: latencyMs,
          errorCode: 'AI_INVALID_RESPONSE',
        });
        return {
          ok: false,
          statusCode: 502,
          errorCode: 'AI_INVALID_RESPONSE',
          message: 'AI service response failed contract validation.',
          latencyMs,
        };
      }

      this.logger.log({
        msg: 'AI internal request succeeded',
        requestId: params.correlationId,
        operation: params.operation,
        durationMs: latencyMs,
        status: 'ok',
      });

      return {
        ok: true,
        statusCode: response.status,
        data: parsed.data,
        latencyMs,
      };
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      const isTimeout =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');
      const errorCode: AIErrorCode = isTimeout
        ? 'AI_PROVIDER_TIMEOUT'
        : 'AI_SERVICE_UNAVAILABLE';
      const message = isTimeout
        ? 'AI internal service request timed out.'
        : 'AI internal service is currently unreachable.';

      this.logger.warn({
        msg: message,
        requestId: params.correlationId,
        operation: params.operation,
        durationMs: latencyMs,
        errorCode,
      });

      return {
        ok: false,
        statusCode: isTimeout ? 504 : 503,
        errorCode,
        message,
        latencyMs,
      };
    }
  }

  private extractErrorCode(status: number, payload: unknown): AIErrorCode {
    if (payload && typeof payload === 'object' && 'errorCode' in payload) {
      const code = (payload as Record<string, unknown>).errorCode;
      if (typeof code === 'string' && (aiErrorCodeValues as readonly string[]).includes(code)) {
        return code as AIErrorCode;
      }
    }
    if (status === 401 || status === 403) return 'AI_PROVIDER_AUTH_ERROR';
    if (status === 429) return 'AI_RATE_LIMITED';
    if (status === 504) return 'AI_PROVIDER_TIMEOUT';
    if (status === 503) return 'AI_SERVICE_UNAVAILABLE';
    if (status === 502) return 'AI_INVALID_RESPONSE';
    return 'AI_INTERNAL_ERROR';
  }

  private extractErrorMessage(payload: unknown, status: number): string {
    if (payload && typeof payload === 'object' && 'message' in payload) {
      const msg = (payload as Record<string, unknown>).message;
      if (typeof msg === 'string' && msg.trim().length > 0) {
        return msg;
      }
    }
    return `AI internal service returned status ${status}.`;
  }

  private isValidHttpUrl(value: string | undefined): boolean {
    if (!value) return false;
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
}
