import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AIErrorCode,
  AIGenerationResponse,
  AIInfrastructureState,
  AIQueryFilterInput,
  AIQueryResponse,
  AuthenticatedUser,
  IntelligenceStatusResponse,
  IntelligenceSummaryRequest,
  IntelligenceSummaryResponse,
  SystemRole,
} from '@tracemind/shared-types';
import { AIExecutionContextService } from './ai-execution-context.service';
import { AIToolRegistryService } from './ai-tool-registry.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';
import { IntelligenceQueryDto } from './dto/intelligence-query.dto';
import { IntelligenceClient } from './intelligence.client';

const DEFAULT_CAPABILITIES = [
  'daily_operations_summary',
  'anomaly_detection',
  'natural_language_analytics',
  'route_insights',
  'authorized_tool_analytics',
];

/**
 * Orchestrates TraceMind's server-to-server boundary with the internal Python FastAPI AI service.
 * Core TraceMind workflows remain fully operational when AI is disabled or unavailable.
 */
@Injectable()
export class IntelligenceService {
  constructor(
    private readonly intelligenceClient: IntelligenceClient,
    private readonly executionContextService: AIExecutionContextService,
    private readonly toolRegistry: AIToolRegistryService,
    @Optional() private readonly usageQuota?: AIUsageQuotaService,
  ) {}

  async getStatus(params: {
    organizationId: string | null;
    role: SystemRole;
    requestId: string;
  }): Promise<IntelligenceStatusResponse> {
    const config = this.intelligenceClient.getConfiguration();
    const isSuperAdmin = params.role === SystemRole.SUPER_ADMIN;
    const checkedAt = new Date().toISOString();

    if (!config.enabled) {
      return {
        organizationId: params.organizationId,
        configured: false,
        serviceUrl: config.serviceUrl ? 'configured' : null,
        aiEnabled: false,
        state: 'disabled',
        message: 'AI operations intelligence is currently disabled by platform configuration.',
        capabilities: DEFAULT_CAPABILITIES,
        ...(isSuperAdmin
          ? {
              diagnostics: {
                provider: 'gemini',
                providerConfigured: false,
                model: null,
                serviceVersion: null,
                errorCode: 'AI_DISABLED',
                smokeTestEnabled: false,
                checkedAt,
                latencyMs: 0,
              },
            }
          : {}),
      };
    }

    if (!config.serviceUrl || !config.hasValidUrl || !config.hasInternalToken) {
      return {
        organizationId: params.organizationId,
        configured: false,
        serviceUrl: config.serviceUrl ? 'configured' : null,
        aiEnabled: true,
        state: 'configuration_required',
        message: 'AI infrastructure requires internal service configuration before activation.',
        capabilities: DEFAULT_CAPABILITIES,
        ...(isSuperAdmin
          ? {
              diagnostics: {
                provider: 'gemini',
                providerConfigured: false,
                model: null,
                serviceVersion: null,
                errorCode: 'AI_NOT_CONFIGURED',
                smokeTestEnabled: false,
                checkedAt,
                latencyMs: 0,
              },
            }
          : {}),
      };
    }

    const remote = await this.intelligenceClient.fetchStatus(params.requestId);
    if (!remote.ok || !remote.data) {
      const errorCode: AIErrorCode = remote.errorCode ?? 'AI_SERVICE_UNAVAILABLE';
      const state: AIInfrastructureState =
        errorCode === 'AI_NOT_CONFIGURED'
          ? 'configuration_required'
          : errorCode === 'AI_DISABLED'
            ? 'disabled'
            : 'unavailable';

      const message =
        state === 'configuration_required'
          ? 'AI provider credentials require configuration by a platform administrator.'
          : state === 'disabled'
            ? 'AI operations intelligence is currently disabled.'
            : 'AI service is temporarily unavailable. Core operations remain unaffected.';

      return {
        organizationId: params.organizationId,
        configured: state !== 'configuration_required',
        serviceUrl: 'configured',
        aiEnabled: state !== 'disabled',
        state,
        message,
        capabilities: DEFAULT_CAPABILITIES,
        ...(isSuperAdmin
          ? {
              diagnostics: {
                provider: 'gemini',
                providerConfigured: false,
                model: null,
                serviceVersion: null,
                errorCode,
                smokeTestEnabled: false,
                checkedAt,
                latencyMs: remote.latencyMs,
              },
            }
          : {}),
      };
    }

    const remoteData = remote.data;
    const state: AIInfrastructureState =
      remoteData.status === 'ready'
        ? 'ready'
        : remoteData.status === 'not_configured'
          ? 'configuration_required'
          : 'disabled';

    const message =
      state === 'ready'
        ? 'AI intelligence infrastructure is connected and ready.'
        : state === 'configuration_required'
          ? 'AI service is online, waiting for Gemini provider configuration.'
          : 'AI intelligence service is currently disabled.';

    return {
      organizationId: params.organizationId,
      configured: state === 'ready',
      serviceUrl: 'configured',
      aiEnabled: remoteData.aiEnabled,
      state,
      message,
      capabilities: remoteData.capabilities.length > 0 ? remoteData.capabilities : DEFAULT_CAPABILITIES,
      ...(isSuperAdmin
        ? {
            diagnostics: {
              provider: remoteData.provider,
              providerConfigured: remoteData.providerConfigured,
              model: remoteData.model,
              serviceVersion: remoteData.version,
              errorCode:
                state === 'configuration_required'
                  ? 'AI_NOT_CONFIGURED'
                  : state === 'disabled'
                    ? 'AI_DISABLED'
                    : null,
              smokeTestEnabled: remoteData.smokeTestEnabled,
              checkedAt,
              latencyMs: remote.latencyMs,
            },
          }
        : {}),
    };
  }

  async runSmokeTest(requestId: string): Promise<AIGenerationResponse> {
    const result = await this.intelligenceClient.runSmokeTest(requestId);
    if (result.ok && result.data) {
      await this.usageQuota?.recordUsage({
        organizationId: null,
        userId: null,
        requestId,
        feature: 'SMOKE_TEST',
        provider: result.data.provider || 'gemini',
        model: result.data.model ?? null,
        status: 'SUCCEEDED',
        inputTokens: result.data.usage?.promptTokens ?? null,
        outputTokens: result.data.usage?.completionTokens ?? null,
        totalTokens: result.data.usage?.totalTokens ?? null,
        latencyMs: result.data.latencyMs,
      });
      return result.data;
    }
    await this.usageQuota?.recordUsage({
      organizationId: null,
      userId: null,
      requestId,
      feature: 'SMOKE_TEST',
      provider: 'gemini',
      status: 'FAILED',
      latencyMs: result.latencyMs,
      errorCode: result.errorCode ?? 'AI_SERVICE_UNAVAILABLE',
    });
    throw this.mapClientFailure(result.errorCode, result.message, result.statusCode);
  }

  async queryOperations(params: {
    actor: AuthenticatedUser;
    dto: IntelligenceQueryDto;
    requestId: string;
  }): Promise<AIQueryResponse> {
    const { actor, dto, requestId } = params;

    if (actor.role === SystemRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Platform owners cannot run operational Ask TraceMind queries across client organizations.',
      );
    }

    if (actor.role === SystemRole.FIELD_AGENT || actor.platform !== 'web') {
      throw new ForbiddenException('Employees do not have access to web AI intelligence.');
    }

    const filters: AIQueryFilterInput = { ...(dto.filters ?? {}) };
    if (filters.organizationId && filters.organizationId !== actor.organizationId) {
      throw new ForbiddenException('Cross-organization AI query access is denied.');
    }

    filters.organizationId = actor.organizationId ?? undefined;

    if (filters.preset === 'custom' && (!filters.startDate || !filters.endDate)) {
      throw new BadRequestException(
        'Both startDate and endDate are required when preset is custom',
      );
    }

    const allowedTools = this.toolRegistry.getAllowedToolNamesForUser(actor);
    if (allowedTools.length === 0) {
      throw new ForbiddenException('Your role does not have permission to invoke AI analytics tools.');
    }

    const releaseQuota = await this.executionContextService.acquireQueryQuota(
      actor.id,
      actor.organizationId,
    );

    try {
      await this.usageQuota?.enforceTokenQuota(actor.organizationId);
      const { token } = this.executionContextService.createContextToken({
        requestId,
        userId: actor.id,
        organizationId: actor.organizationId,
        role: actor.role,
        allowedTools,
      });

      const result = await this.intelligenceClient.executeOperationsQuery({
        correlationId: requestId,
        question: dto.question.trim(),
        allowedTools,
        defaultFilters: filters,
        roleSummary: actor.role,
        hasOrganizationScope: actor.organizationId !== null,
        executionContextToken: token,
      });

      if (result.ok && result.data) {
        await this.usageQuota?.recordUsage({
          organizationId: actor.organizationId,
          userId: actor.id,
          requestId,
          feature: 'INTELLIGENCE_QUERY',
          provider: result.data.provider || 'gemini',
          model: result.data.model ?? null,
          status: 'SUCCEEDED',
          inputTokens: result.data.usage?.promptTokens ?? null,
          outputTokens: result.data.usage?.completionTokens ?? null,
          totalTokens: result.data.usage?.totalTokens ?? null,
          latencyMs: result.data.latencyMs,
        });
        return result.data;
      }

      await this.usageQuota?.recordUsage({
        organizationId: actor.organizationId,
        userId: actor.id,
        requestId,
        feature: 'INTELLIGENCE_QUERY',
        provider: 'gemini',
        status: result.errorCode === 'AI_RATE_LIMITED' ? 'RATE_LIMITED' : 'FAILED',
        latencyMs: result.latencyMs,
        errorCode: result.errorCode ?? 'AI_SERVICE_UNAVAILABLE',
      });
      throw this.mapClientFailure(result.errorCode, result.message, result.statusCode);
    } finally {
      await releaseQuota();
    }
  }

  async getDailySummaryBoundary(
    request: IntelligenceSummaryRequest,
  ): Promise<IntelligenceSummaryResponse> {
    const config = this.intelligenceClient.getConfiguration();
    const isConfigured = config.enabled && Boolean(config.serviceUrl);

    return {
      organizationId: request.organizationId,
      generatedAt: new Date().toISOString(),
      summaryText: isConfigured
        ? 'Intelligence service boundary is configured and ready for future operational summaries.'
        : 'AI Intelligence service is not configured yet. Core TraceMind operations remain fully functional.',
      highlights: [],
      anomaliesDetected: 0,
      providerStatus: isConfigured ? 'connected' : 'not_configured',
    };
  }

  private mapClientFailure(
    errorCode?: AIErrorCode,
    rawMessage?: string,
    statusCode?: number,
  ): HttpException {
    const code = errorCode ?? 'AI_SERVICE_UNAVAILABLE';
    const message = rawMessage ?? 'AI intelligence service request failed.';

    switch (code) {
      case 'AI_PROVIDER_TIMEOUT':
        return new GatewayTimeoutException({ code, message });
      case 'AI_RATE_LIMITED':
        return new HttpException({ code, message }, HttpStatus.TOO_MANY_REQUESTS);
      case 'AI_PROVIDER_AUTH_ERROR':
      case 'AI_INVALID_RESPONSE':
        return new BadGatewayException({ code, message });
      case 'AI_DISABLED':
      case 'AI_NOT_CONFIGURED':
      case 'AI_SERVICE_UNAVAILABLE':
        return new ServiceUnavailableException({ code, message });
      default:
        return new HttpException({ code, message }, statusCode || HttpStatus.BAD_GATEWAY);
    }
  }
}
