import {
  AIAdminOverviewResponse,
  AIBriefingGenerationMode,
  AIBriefingRecord,
  AIBriefingScheduleRecord,
  AIBriefingScopeType,
  AIBriefingStatus,
  AIBriefingType,
  AIConversationDetail,
  AIConversationSummary,
  AIGenerationResponse,
  AIMessageRecord,
  AIQueryFilterInput,
  AIQueryRequest,
  AIQueryResponse,
  AIStreamEventName,
  AnomalyCategory,
  AnomalyDetectionRunRecord,
  AnomalyOverviewStats,
  AnomalyReviewEventRecord,
  AnomalyRuleConfigurationView,
  AnomalySeverity,
  AnomalyStatus,
  InAppNotificationRecord,
  IntelligenceReportFileRecord,
  IntelligenceReportFormat,
  IntelligenceReportOverviewStats,
  IntelligenceReportRecord,
  IntelligenceReportScheduleRecord,
  IntelligenceReportStatus,
  IntelligenceReportSummaryRecord,
  IntelligenceReportType,
  IntelligenceStatusResponse,
  OperationalAnomalyRecord,
  OperationalRecommendationRecord,
  PaginatedResult,
  RecommendationCategory,
  RecommendationGenerationRunRecord,
  RecommendationGenerationSource,
  RecommendationOverviewStats,
  RecommendationPriority,
  RecommendationReviewEventRecord,
  RecommendationRuleMetadataSummary,
  RecommendationStatus,
} from '@tracemind/shared-types';
import { WEB_ENV } from '@/config/env';
import { ApiClientError, apiRequest, getAccessToken } from '@/lib/api-client';
import { authService } from '@/services/auth.service';

export interface StreamEventPayload {
  event: AIStreamEventName;
  data: Record<string, unknown>;
}

export const intelligenceService = {
  getStatus() {
    return apiRequest<IntelligenceStatusResponse>('/intelligence/status');
  },
  runSmokeTest() {
    return apiRequest<AIGenerationResponse>('/intelligence/smoke-test', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  queryOperations(input: AIQueryRequest) {
    return apiRequest<AIQueryResponse>('/intelligence/query', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  createConversation(input?: { title?: string; filters?: AIQueryFilterInput }) {
    return apiRequest<AIConversationSummary>('/intelligence/conversations', {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    });
  },
  listConversations(params?: { page?: number; limit?: number; search?: string }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 20));
    if (params?.search) sp.set('search', params.search);
    return apiRequest<PaginatedResult<AIConversationSummary>>(
      `/intelligence/conversations?${sp.toString()}`,
    );
  },
  getConversation(id: string) {
    return apiRequest<AIConversationDetail>(`/intelligence/conversations/${id}`);
  },
  updateConversation(id: string, input: { title?: string; filters?: AIQueryFilterInput }) {
    return apiRequest<AIConversationSummary>(`/intelligence/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  deleteConversation(id: string) {
    return apiRequest<{ deleted: true }>(`/intelligence/conversations/${id}`, {
      method: 'DELETE',
    });
  },
  sendMessage(
    conversationId: string,
    input: { content: string; filters?: AIQueryFilterInput; idempotencyKey?: string },
  ) {
    return apiRequest<{
      conversation: AIConversationSummary;
      userMessage: AIMessageRecord;
      assistantMessage: AIMessageRecord;
    }>(`/intelligence/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  regenerateMessage(
    conversationId: string,
    messageId: string,
    input?: { filters?: AIQueryFilterInput },
  ) {
    return apiRequest<{ assistantMessage: AIMessageRecord }>(
      `/intelligence/conversations/${conversationId}/messages/${messageId}/regenerate`,
      {
        method: 'POST',
        body: JSON.stringify(input ?? {}),
      },
    );
  },
  cancelGeneration(conversationId: string) {
    return apiRequest<{ cancelled: true }>(`/intelligence/conversations/${conversationId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  async streamMessage(params: {
    conversationId: string;
    content: string;
    filters?: AIQueryFilterInput;
    idempotencyKey?: string;
    signal?: AbortSignal;
    onEvent: (evt: StreamEventPayload) => void;
  }): Promise<void> {
    const performFetch = async () => {
      const token = getAccessToken();
      return fetch(`${WEB_ENV.apiUrl}/intelligence/conversations/${params.conversationId}/messages/stream`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          content: params.content,
          ...(params.filters ? { filters: params.filters } : {}),
          ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
        }),
        signal: params.signal,
      });
    };

    let response = await performFetch();
    if (response.status === 401) {
      await authService.refreshSession();
      response = await performFetch();
    }

    if (!response.ok || !response.body) {
      let errMsg = `Streaming failed with status ${response.status}`;
      let errCode = `HTTP_${response.status}`;
      try {
        const json = (await response.json()) as {
          error?: { code?: string; message?: string };
        };
        if (json?.error?.message) errMsg = json.error.message;
        if (json?.error?.code) errCode = json.error.code;
      } catch {
        // ignore JSON parse fallback
      }
      throw new ApiClientError(response.status, errCode, errMsg);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

        let idx = buffer.indexOf('\n\n');
        while (idx !== -1) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);

          const lines = block.split('\n');
          let eventName: string | null = null;
          const dataLines: string[] = [];

          for (const rawLine of lines) {
            const line = rawLine.replace(/\r$/, '');
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (eventName && dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
              params.onEvent({
                event: eventName as AIStreamEventName,
                data: parsed,
              });
            } catch {
              // ignore malformed SSE chunk
            }
          }

          idx = buffer.indexOf('\n\n');
        }
      }

      buffer += decoder.decode().replace(/\r\n/g, '\n');
      if (buffer.trim()) {
        const lines = buffer.split('\n');
        let eventName: string | null = null;
        const dataLines: string[] = [];
        for (const rawLine of lines) {
          const line = rawLine.replace(/\r$/, '');
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (eventName && dataLines.length > 0) {
          try {
            params.onEvent({
              event: eventName as AIStreamEventName,
              data: JSON.parse(dataLines.join('\n')) as Record<string, unknown>,
            });
          } catch {
            // ignore trailing parse error
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  },

  // Operational Briefings
  listBriefings(params?: {
    page?: number;
    limit?: number;
    briefingType?: AIBriefingType;
    generationStatus?: AIBriefingStatus;
    scopeType?: AIBriefingScopeType;
    organizationId?: string;
    teamId?: string;
    startDate?: string;
    endDate?: string;
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 20));
    if (params?.briefingType) sp.set('briefingType', params.briefingType);
    if (params?.generationStatus) sp.set('generationStatus', params.generationStatus);
    if (params?.scopeType) sp.set('scopeType', params.scopeType);
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    return apiRequest<PaginatedResult<AIBriefingRecord>>(
      `/intelligence/briefings?${sp.toString()}`,
    );
  },

  getBriefing(id: string) {
    return apiRequest<AIBriefingRecord>(`/intelligence/briefings/${id}`);
  },

  getBriefingStatus(id: string) {
    return apiRequest<{
      id: string;
      generationStatus: AIBriefingStatus;
      isSystemFallback: boolean;
      jobId: string | null;
      errorCode: string | null;
      errorMessage: string | null;
      generatedAt: string | null;
      updatedAt: string;
    }>(`/intelligence/briefings/${id}/status`);
  },

  generateBriefing(input: {
    briefingType: AIBriefingType;
    scopeType?: AIBriefingScopeType;
    organizationId?: string;
    teamId?: string;
    startDate?: string;
    endDate?: string;
    forceRegenerate?: boolean;
  }) {
    return apiRequest<{
      briefing: AIBriefingRecord;
      jobId: string | null;
      reused: boolean;
    }>('/intelligence/briefings/generate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  retryBriefing(id: string) {
    return apiRequest<{ briefing: AIBriefingRecord; jobId: string | null }>(
      `/intelligence/briefings/${id}/retry`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },

  deleteBriefing(id: string) {
    return apiRequest<{ deleted: true }>(`/intelligence/briefings/${id}`, {
      method: 'DELETE',
    });
  },

  discussBriefing(id: string) {
    return apiRequest<{ conversationId: string; title: string; reused: boolean }>(
      `/intelligence/briefings/${id}/discuss`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },

  // Briefing Schedules
  listBriefingSchedules() {
    return apiRequest<AIBriefingScheduleRecord[]>('/intelligence/briefing-schedules');
  },

  createBriefingSchedule(input: {
    briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    scopeType?: AIBriefingScopeType;
    organizationId?: string;
    teamId?: string;
    scheduledLocalTime?: string;
    scheduledWeekday?: number;
    scheduledMonthDay?: number;
    enabled?: boolean;
  }) {
    return apiRequest<AIBriefingScheduleRecord>('/intelligence/briefing-schedules', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateBriefingSchedule(
    id: string,
    input: {
      scheduledLocalTime?: string;
      scheduledWeekday?: number;
      scheduledMonthDay?: number;
      enabled?: boolean;
    },
  ) {
    return apiRequest<AIBriefingScheduleRecord>(`/intelligence/briefing-schedules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteBriefingSchedule(id: string) {
    return apiRequest<{ deleted: true }>(`/intelligence/briefing-schedules/${id}`, {
      method: 'DELETE',
    });
  },

  // Notifications
  listNotifications(params?: {
    page?: number;
    limit?: number;
    status?: 'all' | 'unread' | 'read';
    search?: string;
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 15));
    sp.set('sortOrder', 'desc');
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    if (params?.search?.trim()) sp.set('search', params.search.trim());
    return apiRequest<
      PaginatedResult<InAppNotificationRecord> & { unreadCount?: number }
    >(`/notifications?${sp.toString()}`);
  },

  getUnreadNotificationCount() {
    return apiRequest<{ unreadCount: number }>('/notifications/unread-count');
  },

  markNotificationRead(id: string) {
    return apiRequest<InAppNotificationRecord>(`/notifications/${id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  markAllNotificationsRead() {
    return apiRequest<{ updatedCount: number }>('/notifications/read-all', {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  // Anomaly Detection Engine
  getAnomaliesOverview(params?: {
    organizationId?: string;
    teamId?: string;
    employeeId?: string;
    ruleCode?: string;
    category?: AnomalyCategory;
    severity?: AnomalySeverity;
    status?: AnomalyStatus;
    startDate?: string;
    endDate?: string;
    search?: string;
    days?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.ruleCode) sp.set('ruleCode', params.ruleCode);
    if (params?.category) sp.set('category', params.category);
    if (params?.severity) sp.set('severity', params.severity);
    if (params?.status) sp.set('status', params.status);
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.search) sp.set('search', params.search);
    if (params?.days) sp.set('days', String(params.days));
    const qs = sp.toString();
    return apiRequest<AnomalyOverviewStats>(`/intelligence/anomalies/overview${qs ? `?${qs}` : ''}`);
  },

  listAnomalies(params?: {
    page?: number;
    limit?: number;
    search?: string;
    ruleCode?: string;
    category?: AnomalyCategory;
    severity?: AnomalySeverity;
    status?: AnomalyStatus;
    organizationId?: string;
    teamId?: string;
    employeeId?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: 'lastDetectedAt' | 'severity' | 'occurrenceCount';
    sortOrder?: 'asc' | 'desc';
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 20));
    if (params?.search) sp.set('search', params.search);
    if (params?.ruleCode) sp.set('ruleCode', params.ruleCode);
    if (params?.category) sp.set('category', params.category);
    if (params?.severity) sp.set('severity', params.severity);
    if (params?.status) sp.set('status', params.status);
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.sortBy) sp.set('sortBy', params.sortBy);
    if (params?.sortOrder) sp.set('sortOrder', params.sortOrder);
    return apiRequest<PaginatedResult<OperationalAnomalyRecord>>(
      `/intelligence/anomalies?${sp.toString()}`,
    );
  },

  getAnomaly(id: string) {
    return apiRequest<OperationalAnomalyRecord>(`/intelligence/anomalies/${id}`);
  },

  getAnomalyHistory(id: string) {
    return apiRequest<AnomalyReviewEventRecord[]>(`/intelligence/anomalies/${id}/history`);
  },

  updateAnomalyStatus(
    id: string,
    input: { status: AnomalyStatus; expectedStatus?: AnomalyStatus; reviewNotes?: string },
  ) {
    return apiRequest<OperationalAnomalyRecord>(`/intelligence/anomalies/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  explainAnomaly(id: string, forceRegenerate = false) {
    return apiRequest<OperationalAnomalyRecord>(`/intelligence/anomalies/${id}/explain`, {
      method: 'POST',
      body: JSON.stringify({ forceRegenerate }),
    });
  },

  discussAnomaly(id: string) {
    return apiRequest<{ conversationId: string; title: string; reused: boolean }>(
      `/intelligence/anomalies/${id}/discuss`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },

  triggerAnomalyDetection(organizationId?: string) {
    return apiRequest<{ runs: AnomalyDetectionRunRecord[]; queuedCount: number }>(
      '/intelligence/anomaly-detection/run',
      {
        method: 'POST',
        body: JSON.stringify(organizationId ? { organizationId } : {}),
      },
    );
  },

  listAnomalyRuns(organizationId?: string) {
    const qs = organizationId ? `?organizationId=${organizationId}` : '';
    return apiRequest<AnomalyDetectionRunRecord[]>(`/intelligence/anomaly-detection/runs${qs}`);
  },

  listAnomalyRules(organizationId?: string) {
    const qs = organizationId ? `?organizationId=${organizationId}` : '';
    return apiRequest<AnomalyRuleConfigurationView[]>(`/intelligence/anomaly-rules${qs}`);
  },

  updateAnomalyRule(
    ruleCode: string,
    input: {
      organizationId?: string;
      enabled?: boolean;
      observationWindowDays?: number;
      minimumSampleSize?: number;
      thresholdConfiguration?: Record<string, number>;
      resetToDefaults?: boolean;
    },
  ) {
    return apiRequest<AnomalyRuleConfigurationView>(`/intelligence/anomaly-rules/${ruleCode}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  // Smart Recommendations
  getRecommendationsOverview(params?: {
    organizationId?: string;
    teamId?: string;
    employeeId?: string;
    ruleCode?: string;
    category?: RecommendationCategory;
    priority?: RecommendationPriority;
    status?: RecommendationStatus;
    source?: RecommendationGenerationSource;
    startDate?: string;
    endDate?: string;
    search?: string;
    days?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.ruleCode) sp.set('ruleCode', params.ruleCode);
    if (params?.category) sp.set('category', params.category);
    if (params?.priority) sp.set('priority', params.priority);
    if (params?.status) sp.set('status', params.status);
    if (params?.source) sp.set('source', params.source);
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.search) sp.set('search', params.search);
    if (params?.days) sp.set('days', String(params.days));
    const qs = sp.toString();
    return apiRequest<RecommendationOverviewStats>(
      `/intelligence/recommendations/overview${qs ? `?${qs}` : ''}`,
    );
  },

  listRecommendations(params?: {
    page?: number;
    limit?: number;
    search?: string;
    category?: RecommendationCategory;
    priority?: RecommendationPriority;
    status?: RecommendationStatus;
    source?: RecommendationGenerationSource;
    ruleCode?: string;
    organizationId?: string;
    teamId?: string;
    employeeId?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: 'lastEvaluatedAt' | 'priority' | 'firstGeneratedAt';
    sortOrder?: 'asc' | 'desc';
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 20));
    if (params?.search) sp.set('search', params.search);
    if (params?.category) sp.set('category', params.category);
    if (params?.priority) sp.set('priority', params.priority);
    if (params?.status) sp.set('status', params.status);
    if (params?.source) sp.set('source', params.source);
    if (params?.ruleCode) sp.set('ruleCode', params.ruleCode);
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.sortBy) sp.set('sortBy', params.sortBy);
    if (params?.sortOrder) sp.set('sortOrder', params.sortOrder);
    return apiRequest<PaginatedResult<OperationalRecommendationRecord>>(
      `/intelligence/recommendations?${sp.toString()}`,
    );
  },

  getRecommendation(id: string) {
    return apiRequest<OperationalRecommendationRecord>(`/intelligence/recommendations/${id}`);
  },

  getRecommendationHistory(id: string) {
    return apiRequest<RecommendationReviewEventRecord[]>(
      `/intelligence/recommendations/${id}/history`,
    );
  },

  updateRecommendationStatus(
    id: string,
    input: { status: RecommendationStatus; expectedStatus?: RecommendationStatus; notes?: string },
  ) {
    return apiRequest<OperationalRecommendationRecord>(`/intelligence/recommendations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  enhanceRecommendation(id: string, forceRegenerate = false) {
    return apiRequest<OperationalRecommendationRecord>(`/intelligence/recommendations/${id}/enhance`, {
      method: 'POST',
      body: JSON.stringify({ forceRegenerate }),
    });
  },

  discussRecommendation(id: string) {
    return apiRequest<{ conversationId: string; title: string; reused: boolean }>(
      `/intelligence/recommendations/${id}/discuss`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },

  triggerRecommendationGeneration(organizationId?: string) {
    return apiRequest<{ runs: RecommendationGenerationRunRecord[]; queuedCount: number }>(
      '/intelligence/recommendations/generate',
      {
        method: 'POST',
        body: JSON.stringify(organizationId ? { organizationId } : {}),
      },
    );
  },

  listRecommendationRuns(organizationId?: string) {
    const qs = organizationId ? `?organizationId=${organizationId}` : '';
    return apiRequest<RecommendationGenerationRunRecord[]>(
      `/intelligence/recommendation-runs${qs}`,
    );
  },

  listRecommendationRules() {
    return apiRequest<RecommendationRuleMetadataSummary[]>('/intelligence/recommendation-rules');
  },

  // AI Reports & Exports
  getReportsOverview(params?: {
    reportType?: IntelligenceReportType;
    generationStatus?: IntelligenceReportStatus;
    scopeType?: AIBriefingScopeType;
    generationMode?: AIBriefingGenerationMode;
    organizationId?: string;
    teamId?: string;
    employeeId?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    days?: number;
  }) {
    const sp = new URLSearchParams();
    if (params?.reportType) sp.set('reportType', params.reportType);
    if (params?.generationStatus) sp.set('generationStatus', params.generationStatus);
    if (params?.scopeType) sp.set('scopeType', params.scopeType);
    if (params?.generationMode) sp.set('generationMode', params.generationMode);
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.search) sp.set('search', params.search);
    if (params?.days) sp.set('days', String(params.days));
    const qs = sp.toString();
    return apiRequest<IntelligenceReportOverviewStats>(
      `/intelligence/reports/overview${qs ? `?${qs}` : ''}`,
    );
  },

  listReports(params?: {
    page?: number;
    limit?: number;
    reportType?: IntelligenceReportType;
    generationStatus?: IntelligenceReportStatus;
    scopeType?: AIBriefingScopeType;
    generationMode?: AIBriefingGenerationMode;
    organizationId?: string;
    teamId?: string;
    employeeId?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    sortBy?: 'generatedAt' | 'createdAt' | 'title' | 'reportType';
    sortOrder?: 'asc' | 'desc';
  }) {
    const sp = new URLSearchParams();
    sp.set('page', String(params?.page ?? 1));
    sp.set('limit', String(params?.limit ?? 15));
    if (params?.reportType) sp.set('reportType', params.reportType);
    if (params?.generationStatus) sp.set('generationStatus', params.generationStatus);
    if (params?.scopeType) sp.set('scopeType', params.scopeType);
    if (params?.generationMode) sp.set('generationMode', params.generationMode);
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.teamId) sp.set('teamId', params.teamId);
    if (params?.employeeId) sp.set('employeeId', params.employeeId);
    if (params?.startDate) sp.set('startDate', params.startDate);
    if (params?.endDate) sp.set('endDate', params.endDate);
    if (params?.search) sp.set('search', params.search);
    if (params?.sortBy) sp.set('sortBy', params.sortBy);
    if (params?.sortOrder) sp.set('sortOrder', params.sortOrder);
    return apiRequest<PaginatedResult<IntelligenceReportSummaryRecord>>(
      `/intelligence/reports?${sp.toString()}`,
    );
  },

  generateReport(input: {
    reportType: IntelligenceReportType;
    cadence?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
    scopeType?: AIBriefingScopeType;
    organizationId?: string;
    teamId?: string;
    employeeId?: string;
    customerId?: string;
    startDate?: string;
    endDate?: string;
    sections?: string[];
    formats?: IntelligenceReportFormat[];
    forceRegenerate?: boolean;
  }) {
    return apiRequest<{ report: IntelligenceReportRecord; jobId: string | null; reused: boolean }>(
      '/intelligence/reports/generate',
      { method: 'POST', body: JSON.stringify(input) },
    );
  },

  getReport(id: string) {
    return apiRequest<IntelligenceReportRecord>(`/intelligence/reports/${id}`);
  },

  getReportStatus(id: string) {
    return apiRequest<{
      id: string;
      generationStatus: IntelligenceReportStatus;
      isSystemFallback: boolean;
      errorMessage: string | null;
      files: IntelligenceReportFileRecord[];
    }>(`/intelligence/reports/${id}/status`);
  },

  retryReport(id: string) {
    return apiRequest<{ report: IntelligenceReportRecord; jobId: string | null }>(
      `/intelligence/reports/${id}/retry`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },

  exportReportFormat(id: string, format: IntelligenceReportFormat) {
    return apiRequest<IntelligenceReportFileRecord>(`/intelligence/reports/${id}/export`, {
      method: 'POST',
      body: JSON.stringify({ format }),
    });
  },

  async downloadReportFile(reportId: string, fileId: string, fallbackFileName: string) {
    const performDownload = async () => {
      const token = getAccessToken();
      return fetch(
        `${WEB_ENV.apiUrl}/intelligence/reports/${reportId}/files/${fileId}/download`,
        {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
    };

    let res = await performDownload();
    if (res.status === 401) {
      await authService.refreshSession();
      res = await performDownload();
    }
    if (!res.ok) {
      throw new ApiClientError(res.status, 'REPORT_DOWNLOAD_FAILED', 'Failed to download report file.');
    }
    const disposition = res.headers.get('content-disposition') ?? '';
    const filenameMatch = /filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i.exec(disposition);
    const resolvedFileName = filenameMatch?.[1]
      ? decodeURIComponent(filenameMatch[1])
      : fallbackFileName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = resolvedFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  deleteReport(id: string) {
    return apiRequest<{ deleted: true }>(`/intelligence/reports/${id}`, {
      method: 'DELETE',
    });
  },

  discussReport(id: string) {
    return apiRequest<{ conversationId: string; title: string; reused: boolean }>(
      `/intelligence/reports/${id}/discuss`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },

  listReportSchedules() {
    return apiRequest<IntelligenceReportScheduleRecord[]>('/intelligence/report-schedules');
  },

  createReportSchedule(input: {
    reportType: IntelligenceReportType;
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    scopeType?: AIBriefingScopeType;
    organizationId?: string;
    teamId?: string;
    formats?: IntelligenceReportFormat[];
    scheduledLocalTime?: string;
    scheduledWeekday?: number;
    scheduledMonthDay?: number;
    enabled?: boolean;
  }) {
    return apiRequest<IntelligenceReportScheduleRecord>('/intelligence/report-schedules', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateReportSchedule(
    id: string,
    input: {
      enabled?: boolean;
      formats?: IntelligenceReportFormat[];
      scheduledLocalTime?: string;
      scheduledWeekday?: number;
      scheduledMonthDay?: number;
    },
  ) {
    return apiRequest<IntelligenceReportScheduleRecord>(`/intelligence/report-schedules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteReportSchedule(id: string) {
    return apiRequest<{ deleted: true }>(`/intelligence/report-schedules/${id}`, {
      method: 'DELETE',
    });
  },

  getAdminOverview(params?: { organizationId?: string; days?: number }) {
    const sp = new URLSearchParams();
    if (params?.organizationId) sp.set('organizationId', params.organizationId);
    if (params?.days) sp.set('days', String(params.days));
    const qs = sp.toString();
    return apiRequest<AIAdminOverviewResponse>(`/intelligence/admin/overview${qs ? `?${qs}` : ''}`);
  },
};
