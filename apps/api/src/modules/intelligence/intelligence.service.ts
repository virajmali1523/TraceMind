import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IntelligenceSummaryRequest,
  IntelligenceSummaryResponse,
} from '@tracemind/shared-types';

/**
 * Boundary adapter for the future Python FastAPI + Gemini AI Intelligence service.
 * Credentials are strictly server-side; the core application operates independently.
 */
@Injectable()
export class IntelligenceService {
  constructor(private readonly configService: ConfigService) {}

  getStatus() {
    const serviceUrl = this.configService.get<string>('intelligence.serviceUrl');
    return {
      configured: Boolean(serviceUrl),
      serviceUrl: serviceUrl ? 'configured' : null,
      capabilities: [
        'daily_operations_summary',
        'anomaly_detection',
        'natural_language_analytics',
        'route_insights',
      ],
    };
  }

  async getDailySummaryBoundary(
    request: IntelligenceSummaryRequest,
  ): Promise<IntelligenceSummaryResponse> {
    const serviceUrl = this.configService.get<string>('intelligence.serviceUrl');

    return {
      organizationId: request.organizationId,
      generatedAt: new Date().toISOString(),
      summaryText: serviceUrl
        ? 'Intelligence service boundary is configured and ready for external FastAPI integration.'
        : 'AI Intelligence service is not configured yet. Core TraceMind operations remain fully functional.',
      highlights: [],
      anomaliesDetected: 0,
      providerStatus: serviceUrl ? 'connected' : 'not_configured',
    };
  }
}
