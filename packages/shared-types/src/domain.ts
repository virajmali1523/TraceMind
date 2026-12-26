export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INVITED = 'INVITED',
  SUSPENDED = 'SUSPENDED',
}

export enum AssignmentStatus {
  PENDING = 'PENDING',
  ASSIGNED = 'ASSIGNED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum AssignmentPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum VisitStatus {
  SCHEDULED = 'SCHEDULED',
  CHECKED_IN = 'CHECKED_IN',
  CHECKED_OUT = 'CHECKED_OUT',
  MISSED = 'MISSED',
  CANCELLED = 'CANCELLED',
}

export enum VisitVerificationStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  FLAGGED = 'FLAGGED',
  REJECTED = 'REJECTED',
}

export enum AttendanceStatus {
  PRESENT = 'PRESENT',
  LATE = 'LATE',
  ABSENT = 'ABSENT',
  HALF_DAY = 'HALF_DAY',
}

export enum NotificationChannel {
  IN_APP = 'IN_APP',
  EMAIL = 'EMAIL',
  PUSH = 'PUSH',
}

export const AI_TOOL_NAMES = [
  'get_operational_overview',
  'get_attendance_analytics',
  'get_visit_analytics',
  'get_assignment_analytics',
  'get_workforce_performance',
  'get_customer_analytics',
  'get_platform_analytics',
  'get_available_filters',
  'get_operational_anomalies',
  'get_operational_recommendations',
  'get_intelligence_report_summary',
] as const;

export type AIToolName = (typeof AI_TOOL_NAMES)[number];

export type AIAnalyticsPreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface AIQueryFilterInput {
  preset?: AIAnalyticsPreset;
  startDate?: string;
  endDate?: string;
  organizationId?: string;
  teamId?: string;
  employeeId?: string;
  customerId?: string;
}

export interface AIQueryRequest {
  question: string;
  filters?: AIQueryFilterInput;
}

export interface AIDataSourceMeta {
  tool: AIToolName;
  appliedFilters: AIQueryFilterInput;
  latencyMs: number;
  truncated?: boolean;
}

export interface AIRelevantDateRange {
  startDate: string;
  endDate: string;
  timezone: string;
}

export type AIQueryStatus = 'ok' | 'clarification_needed' | 'refused' | 'error';

export interface AIQueryResponse {
  requestId: string;
  status: AIQueryStatus;
  answer: string;
  dataSources: AIDataSourceMeta[];
  appliedFilters: AIQueryFilterInput;
  relevantDateRange: AIRelevantDateRange | null;
  limitations: string[];
  usage: AITokenUsage | null;
  latencyMs: number;
}

export type AIConversationMessageRole = 'USER' | 'ASSISTANT';

export type AIConversationMessageStatus =
  | 'PENDING'
  | 'STREAMING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export interface AIStructuredKpiItem {
  label: string;
  value: string | number;
  sublabel?: string;
}

export interface AIStructuredChartSeries {
  dataKey: string;
  label: string;
  color?: string;
}

export type AIStructuredBlock =
  | {
      type: 'kpi_summary';
      title: string;
      items: AIStructuredKpiItem[];
    }
  | {
      type: 'comparison_table';
      title: string;
      columns: string[];
      rows: Array<Array<string | number>>;
    }
  | {
      type: 'summary' | 'recommendation';
      title: string;
      items: string[];
    }
  | {
      type: 'chart';
      chartType: 'bar' | 'line';
      title: string;
      xKey: string;
      series: AIStructuredChartSeries[];
      data: Array<Record<string, string | number>>;
    };

export interface AIConversationSummary {
  id: string;
  title: string;
  organizationId: string | null;
  roleAtCreation: string;
  activeFilters: AIQueryFilterInput | null;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface AIMessageRecord {
  id: string;
  conversationId: string;
  role: AIConversationMessageRole;
  status: AIConversationMessageStatus;
  content: string;
  requestId?: string | null;
  appliedFilters?: AIQueryFilterInput | null;
  relevantDateRange?: AIRelevantDateRange | null;
  dataSources?: AIDataSourceMeta[] | null;
  structuredBlocks?: AIStructuredBlock[] | null;
  limitations?: string[] | null;
  usage?: AITokenUsage | null;
  latencyMs?: number | null;
  errorCode?: string | null;
  redacted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AIConversationDetail extends AIConversationSummary {
  messages: AIMessageRecord[];
  accessWarning?: string | null;
}

export type AIStreamEventName =
  | 'message.started'
  | 'tool.started'
  | 'tool.completed'
  | 'response.delta'
  | 'response.completed'
  | 'response.failed'
  | 'response.cancelled';

export type AIErrorCode =
  | 'AI_DISABLED'
  | 'AI_NOT_CONFIGURED'
  | 'AI_SERVICE_UNAVAILABLE'
  | 'AI_PROVIDER_TIMEOUT'
  | 'AI_RATE_LIMITED'
  | 'AI_PROVIDER_AUTH_ERROR'
  | 'AI_INVALID_RESPONSE'
  | 'AI_INTERNAL_ERROR';

export type AIInfrastructureState =
  | 'disabled'
  | 'configuration_required'
  | 'unavailable'
  | 'ready';

export interface AITokenUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

export interface AIGenerationResponse {
  requestId: string;
  status: 'ok' | 'error';
  provider: string;
  model: string;
  content: string | null;
  usage: AITokenUsage | null;
  latencyMs: number;
  errorCode: AIErrorCode | null;
  retries?: number;
}

export interface IntelligenceDiagnostics {
  provider: string;
  providerConfigured: boolean;
  model: string | null;
  serviceVersion: string | null;
  errorCode: AIErrorCode | null;
  smokeTestEnabled: boolean;
  checkedAt: string;
  latencyMs: number | null;
}

export interface IntelligenceStatusResponse {
  organizationId: string | null;
  configured: boolean;
  serviceUrl: 'configured' | null;
  aiEnabled: boolean;
  state: AIInfrastructureState;
  message: string;
  capabilities: string[];
  diagnostics?: IntelligenceDiagnostics;
}

/**
 * Typed boundary contract for the future Python FastAPI + Gemini Intelligence service.
 * Kept strictly server-to-server; credentials never leave the backend.
 */
export interface IntelligenceSummaryRequest {
  organizationId: string;
  date: string;
  teamId?: string;
}

export interface IntelligenceSummaryResponse {
  organizationId: string;
  generatedAt: string;
  summaryText: string;
  highlights: string[];
  anomaliesDetected: number;
  providerStatus: 'connected' | 'not_configured';
}

export type AIBriefingType = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
export type AIBriefingGenerationMode = 'SCHEDULED' | 'ON_DEMAND';
export type AIBriefingScopeType = 'PLATFORM' | 'ORGANIZATION' | 'TEAM';
export type AIBriefingStatus = 'QUEUED' | 'GENERATING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface AIBriefingKpiMetric {
  key: string;
  label: string;
  value: number;
  unit: 'count' | 'percent' | 'minutes' | 'hours';
  formattedValue: string;
  previousValue: number | null;
  delta: number | null;
  deltaPercent: number | null;
  comparisonMode: 'relative_percent' | 'percentage_points' | 'none';
  direction: 'up' | 'down' | 'flat' | 'na';
  dataAvailability: 'available' | 'zero_records' | 'missing_baseline';
  numerator?: number | null;
  denominator?: number | null;
  scopeNote?: string | null;
}

export interface AIBriefingPeriodComparisonItem {
  label: string;
  summary: string;
  direction: 'up' | 'down' | 'flat' | 'na';
  metricKey?: string;
}

export interface AIBriefingStructuredContent {
  executiveSummary: string;
  keyMetrics: AIBriefingKpiMetric[];
  periodComparison: AIBriefingPeriodComparisonItem[];
  positiveObservations: string[];
  attentionRequired: string[];
  suggestedFollowUps: string[];
}

export interface AIBriefingDataSourceMeta {
  tool: string;
  serviceMethod: string;
  appliedFilters: AIQueryFilterInput;
}

export interface AIBriefingRecord {
  id: string;
  briefingType: AIBriefingType;
  generationMode: AIBriefingGenerationMode;
  scopeType: AIBriefingScopeType;
  organizationId: string | null;
  organizationName?: string | null;
  teamId: string | null;
  teamName?: string | null;
  requestedByUserId: string | null;
  scheduleId: string | null;
  periodStart: string;
  periodEnd: string;
  periodStartKey: string;
  periodEndKey: string;
  isPartialPeriod: boolean;
  timezone: string;
  title: string;
  executiveSummary: string | null;
  structuredContent: AIBriefingStructuredContent | null;
  metricSnapshot?: Record<string, unknown> | null;
  dataSources: AIBriefingDataSourceMeta[] | null;
  limitations: string[] | null;
  generationStatus: AIBriefingStatus;
  isSystemFallback: boolean;
  jobId?: string | null;
  provider?: string | null;
  model?: string | null;
  tokenUsage?: AITokenUsage | null;
  latencyMs?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  generatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AIBriefingScheduleRecord {
  id: string;
  ownerUserId: string;
  organizationId: string | null;
  organizationName?: string | null;
  teamId: string | null;
  teamName?: string | null;
  scopeType: AIBriefingScopeType;
  briefingType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  timezone: string;
  scheduledLocalTime: string;
  scheduledWeekday: number | null;
  scheduledMonthDay: number | null;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: AIBriefingStatus | null;
  createdAt: string;
  updatedAt: string;
}

export interface InAppNotificationRecord {
  id: string;
  organizationId: string | null;
  userId: string;
  channel: NotificationChannel;
  title: string;
  body: string;
  isRead: boolean;
  readAt: string | null;
  actionUrl: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export type AnomalyCategory =
  | 'ATTENDANCE'
  | 'VISITS'
  | 'ASSIGNMENTS'
  | 'WORKFORCE'
  | 'CUSTOMERS';

export type AnomalySeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export type AnomalyStatus =
  | 'OPEN'
  | 'ACKNOWLEDGED'
  | 'UNDER_REVIEW'
  | 'RESOLVED'
  | 'DISMISSED';

export type AnomalyDetectionMethod =
  | 'DETERMINISTIC_RULE'
  | 'STATISTICAL_BASELINE'
  | 'HYBRID';

export type AnomalyExplanationStatus =
  | 'NOT_REQUESTED'
  | 'COMPLETED'
  | 'SYSTEM_FALLBACK'
  | 'FAILED';

export interface AnomalyAIExplanation {
  summary: string;
  whyReviewNeeded: string;
  evidenceReferences: string[];
  dataLimitations: string[];
  suggestedReviewSteps: string[];
  isSystemFallback: boolean;
  provider: string;
  model: string | null;
  generatedAt: string;
}

export interface AnomalyRuleConfigurationView {
  ruleCode: string;
  category: AnomalyCategory;
  name: string;
  description: string;
  supportedEntities: Array<'ORGANIZATION' | 'TEAM' | 'EMPLOYEE' | 'CUSTOMER'>;
  detectionMethod: AnomalyDetectionMethod;
  enabled: boolean;
  observationWindowDays: number;
  minimumSampleSize: number;
  thresholdConfiguration: Record<string, number>;
  defaultThresholds: Record<string, number>;
  defaultObservationWindowDays: number;
  defaultMinimumSampleSize: number;
  severityCriteria: string;
  version: number;
  isCustomized: boolean;
  updatedAt: string | null;
}

export interface AnomalyRuleMetadataSummary {
  name: string;
  description: string;
  severityCriteria: string;
  requiredData: string;
  supportedEntities: Array<'ORGANIZATION' | 'TEAM' | 'EMPLOYEE' | 'CUSTOMER'>;
}

export interface OperationalAnomalyRecord {
  id: string;
  organizationId: string;
  organizationName?: string | null;
  teamId: string | null;
  teamName?: string | null;
  employeeId: string | null;
  employeeName?: string | null;
  customerId: string | null;
  customerName?: string | null;
  ruleCode: string;
  ruleVersion: number;
  ruleDefinition?: AnomalyRuleMetadataSummary | null;
  category: AnomalyCategory;
  severity: AnomalySeverity;
  status: AnomalyStatus;
  detectionMethod: AnomalyDetectionMethod;
  title: string;
  summary: string;
  observationStart: string;
  observationEnd: string;
  observedMetric: Record<string, unknown>;
  baselineMetric: Record<string, unknown> | null;
  evidence: Record<string, unknown>;
  limitations: string[];
  fingerprint: string;
  occurrenceCount: number;
  firstDetectedAt: string;
  lastDetectedAt: string;
  aiExplanation: AnomalyAIExplanation | null;
  explanationStatus: AnomalyExplanationStatus;
  reviewedByUserId: string | null;
  reviewedByName?: string | null;
  reviewedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnomalyReviewEventRecord {
  id: string;
  anomalyId: string;
  actorUserId: string | null;
  actorName: string | null;
  previousStatus: AnomalyStatus;
  newStatus: AnomalyStatus;
  reviewNotes: string | null;
  createdAt: string;
}

export interface AnomalyDetectionRunRecord {
  id: string;
  organizationId: string | null;
  organizationName?: string | null;
  triggerType: 'SCHEDULED' | 'MANUAL';
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  startedAt: string | null;
  completedAt: string | null;
  evaluatedRuleCount: number;
  detectedCount: number;
  skippedCount: number;
  insufficientDataCount: number;
  failureMetadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AnomalyOverviewStats {
  totalAnomalies: number;
  openCount: number;
  acknowledgedCount: number;
  underReviewCount: number;
  resolvedCount: number;
  dismissedCount: number;
  highSeverityOpenCount: number;
  highSeverityCount?: number;
  timezone?: string;
  periodStart?: string;
  periodEnd?: string;
  byCategory: Array<{ category: AnomalyCategory; count: number }>;
  bySeverity: Array<{ severity: AnomalySeverity; count: number }>;
  byStatus?: Array<{ status: AnomalyStatus; count: number }>;
  recentTrend: Array<{ date: string; count: number; highSeverity: number }>;
}

// ==============================================================================
// SMART RECOMMENDATIONS & AI REPORT GENERATION TYPES
// ==============================================================================

export type RecommendationCategory =
  | 'ATTENDANCE'
  | 'VISITS'
  | 'ASSIGNMENTS'
  | 'CUSTOMERS'
  | 'WORKFORCE';

export type RecommendationPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export type RecommendationStatus =
  | 'OPEN'
  | 'ACKNOWLEDGED'
  | 'IN_PROGRESS'
  | 'IMPLEMENTED'
  | 'DISMISSED'
  | 'EXPIRED';

export type RecommendationExplanationStatus =
  | 'NOT_REQUESTED'
  | 'COMPLETED'
  | 'SYSTEM_FALLBACK'
  | 'FAILED';

export type RecommendationGenerationSource = 'ANOMALY_LINKED' | 'DIRECT_OPERATIONAL';

export interface RecommendationRuleMetadataSummary {
  ruleCode: string;
  ruleVersion: number;
  category: RecommendationCategory;
  name: string;
  description: string;
  requiredEvidence: string;
  eligibilitySummary: string;
  priorityCriteria: string;
  supportedEntities: Array<'ORGANIZATION' | 'TEAM' | 'EMPLOYEE' | 'CUSTOMER'>;
  suggestedActionType: string;
  minimumSampleSize: number;
  defaultTtlDays: number;
  linkedAnomalyRules: string[];
}

export type RecommendationRunTriggerType = 'SCHEDULED' | 'MANUAL' | 'POST_ANOMALY';
export type RecommendationRunStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface RecommendationMetricReference {
  metricKey: string;
  label: string;
  observedValue: number;
  baselineOrThreshold: number | null;
  unit: string;
  scopeLabel: string;
  periodStart: string;
  periodEnd: string;
}

export interface RecommendationAIExplanation {
  explanation: string;
  whyRelevant: string;
  evidenceReferences: string[];
  suggestedReviewSteps: string[];
  limitations: string[];
  isSystemFallback: boolean;
  provider: string;
  model: string | null;
  generatedAt: string;
}

export interface OperationalRecommendationRecord {
  id: string;
  organizationId: string;
  organizationName: string | null;
  teamId: string | null;
  teamName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  customerId: string | null;
  customerName: string | null;
  sourceAnomalyId: string | null;
  sourceAnomalyTitle: string | null;
  sourceAnomalySeverity: AnomalySeverity | null;
  sourceAnomalyStatus?: AnomalyStatus | null;
  sourceAnomalyRuleCode?: string | null;
  source?: RecommendationGenerationSource;
  ruleCode: string;
  ruleVersion: number;
  ruleDefinition?: RecommendationRuleMetadataSummary;
  category: RecommendationCategory;
  priority: RecommendationPriority;
  status: RecommendationStatus;
  title: string;
  summary: string;
  suggestedActionType: string;
  suggestedActions: string[];
  metricReferences: RecommendationMetricReference[];
  evidence: Record<string, unknown>;
  evidenceVersion: number;
  limitations: string[];
  reportingPeriodStart: string;
  reportingPeriodEnd: string;
  aiExplanation: RecommendationAIExplanation | null;
  explanationStatus: RecommendationExplanationStatus;
  fingerprint: string;
  firstGeneratedAt: string;
  lastEvaluatedAt: string;
  expiresAt: string;
  reviewedByUserId: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  implementedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecommendationReviewEventRecord {
  id: string;
  recommendationId: string;
  actorUserId: string | null;
  actorName: string;
  previousStatus: RecommendationStatus;
  newStatus: RecommendationStatus;
  notes: string | null;
  createdAt: string;
}

export interface RecommendationGenerationRunRecord {
  id: string;
  organizationId: string | null;
  organizationName: string | null;
  triggerType: RecommendationRunTriggerType;
  status: RecommendationRunStatus;
  evaluatedCount: number;
  generatedCount: number;
  skippedCount: number;
  expiredCount: number;
  startedAt: string | null;
  completedAt: string | null;
  failureMetadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface RecommendationOverviewStats {
  totalRecommendations: number;
  openCount: number;
  acknowledgedCount: number;
  inProgressCount: number;
  implementedCount: number;
  dismissedCount: number;
  expiredCount: number;
  highPriorityOpenCount: number;
  highPriorityCount?: number;
  timezone?: string;
  periodStart?: string;
  periodEnd?: string;
  byCategory: Array<{ category: RecommendationCategory; count: number }>;
  byPriority: Array<{ priority: RecommendationPriority; count: number }>;
  byStatus?: Array<{ status: RecommendationStatus; count: number }>;
  bySource?: Array<{ source: RecommendationGenerationSource; count: number }>;
  recentTrend?: Array<{ date: string; count: number; highPriority: number }>;
}

export type IntelligenceReportType =
  | 'EXECUTIVE_PERFORMANCE'
  | 'ATTENDANCE'
  | 'VISIT_PERFORMANCE'
  | 'ASSIGNMENT_PERFORMANCE'
  | 'WORKFORCE_OPERATIONS'
  | 'CUSTOMER_ENGAGEMENT'
  | 'ANOMALY_REVIEW'
  | 'CUSTOM_INTELLIGENCE';

export type IntelligenceReportFormat = 'PDF' | 'XLSX' | 'CSV';
export type IntelligenceReportStatus =
  | 'QUEUED'
  | 'GENERATING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export interface IntelligenceReportNarrative {
  executiveSummary: string;
  keyFindings: string[];
  periodComparisonSummary: string;
  positiveObservations: string[];
  attentionRequired: string[];
  recommendationHighlights: string[];
  dataLimitations: string[];
  managementReviewSuggestions: string[];
}

export interface IntelligenceReportFileRecord {
  id: string;
  reportId: string;
  format: IntelligenceReportFormat;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  checksum: string;
  generationStatus: IntelligenceReportStatus;
  errorMessage: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface IntelligenceReportSummaryRecord {
  id: string;
  reportType: IntelligenceReportType;
  generationMode: AIBriefingGenerationMode;
  scopeType: AIBriefingScopeType;
  cadence: AIBriefingType;
  organizationId: string | null;
  organizationName: string | null;
  teamId: string | null;
  teamName: string | null;
  requestedByUserId: string | null;
  requestedByName?: string | null;
  title: string;
  periodStartKey: string;
  periodEndKey: string;
  isPartialPeriod: boolean;
  timezone: string;
  generationStatus: IntelligenceReportStatus;
  isSystemFallback: boolean;
  provider: string | null;
  model: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  generatedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  availableFormats: IntelligenceReportFormat[];
  files: IntelligenceReportFileRecord[];
}

export interface IntelligenceReportRecord {
  id: string;
  reportType: IntelligenceReportType;
  generationMode: AIBriefingGenerationMode;
  scopeType: AIBriefingScopeType;
  cadence: AIBriefingType;
  organizationId: string | null;
  organizationName: string | null;
  teamId: string | null;
  teamName: string | null;
  requestedByUserId: string | null;
  requestedByName?: string | null;
  title: string;
  periodStartKey: string;
  periodEndKey: string;
  isPartialPeriod: boolean;
  timezone: string;
  filters: Record<string, unknown> | null;
  reportSnapshot: Record<string, unknown> | null;
  narrativeContent: IntelligenceReportNarrative | null;
  dataSources: AIBriefingDataSourceMeta[];
  limitations: string[];
  generationStatus: IntelligenceReportStatus;
  isSystemFallback: boolean;
  jobId: string | null;
  provider: string | null;
  model: string | null;
  tokenUsage: {
    promptTokens?: number | null;
    completionTokens?: number | null;
    totalTokens?: number | null;
  } | null;
  latencyMs: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  generatedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  files: IntelligenceReportFileRecord[];
}

export interface IntelligenceReportScheduleRecord {
  id: string;
  ownerUserId: string;
  organizationId: string | null;
  organizationName: string | null;
  teamId: string | null;
  teamName: string | null;
  scopeType: AIBriefingScopeType;
  reportType: IntelligenceReportType;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  formats: IntelligenceReportFormat[];
  timezone: string;
  scheduledLocalTime: string;
  scheduledWeekday: number | null;
  scheduledMonthDay: number | null;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: IntelligenceReportStatus | null;
  createdAt: string;
}

export interface IntelligenceReportOverviewStats {
  totalReports: number;
  completedCount: number;
  queuedCount: number;
  generatingCount: number;
  processingCount: number;
  failedCount: number;
  cancelledCount: number;
  scheduledCount: number;
  onDemandCount: number;
  timezone: string;
  periodStart: string;
  periodEnd: string;
  byType: Array<{ reportType: IntelligenceReportType; count: number }>;
  byStatus: Array<{ status: IntelligenceReportStatus; count: number }>;
  byScope: Array<{ scopeType: AIBriefingScopeType; count: number }>;
  byGenerationMode: Array<{ generationMode: AIBriefingGenerationMode; count: number }>;
  recentTrend: Array<{
    date: string;
    count: number;
    completedCount: number;
    failedCount: number;
  }>;
}

export type AIUsageFeatureType =
  | 'CONVERSATION_STREAM'
  | 'CONVERSATION_SYNC'
  | 'BRIEFING_GENERATION'
  | 'ANOMALY_EXPLANATION'
  | 'RECOMMENDATION_ENHANCEMENT'
  | 'REPORT_NARRATIVE'
  | 'INTELLIGENCE_QUERY'
  | 'SMOKE_TEST';

export type AIUsageStatusType =
  | 'SUCCEEDED'
  | 'FAILED'
  | 'FALLBACK'
  | 'CACHE_REUSED'
  | 'RATE_LIMITED'
  | 'CIRCUIT_OPEN';

export interface AIUsageSummaryTotals {
  totalRequests: number;
  succeededRequests: number;
  failedRequests: number;
  fallbackRequests: number;
  cacheReusedRequests: number;
  rateLimitedRequests: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  avgLatencyMs: number | null;
  estimatedCostUsd: number | null;
  costEstimateConfigured: boolean;
}

export interface AIUsageQuotaLimits {
  queryRateLimitPerMin: number;
  orgRateLimitPerMin: number;
  maxQueryConcurrency: number;
  maxToolCalls: number;
  maxInputChars: number;
  maxOutputTokens: number;
  dailyOrgTokenLimit: number;
  monthlyOrgTokenLimit: number;
  dailyOrgTokensUsed: number;
  monthlyOrgTokensUsed: number;
}

export interface AIUsageFeatureBreakdown {
  feature: AIUsageFeatureType;
  requests: number;
  failed: number;
  fallback: number;
  cacheReused: number;
  totalTokens: number | null;
  avgLatencyMs: number | null;
}

export interface AIUsageOrgBreakdown {
  organizationId: string;
  organizationName: string;
  requests: number;
  failed: number;
  fallback: number;
  totalTokens: number | null;
}

export interface AIUsageUserBreakdown {
  userId: string;
  name: string;
  requests: number;
  totalTokens: number | null;
}

export interface AIQueueHealthSnapshot {
  queueName: string;
  waiting: number;
  active: number;
  failed: number;
  delayed: number;
}

export interface AIAdminOverviewResponse {
  scope: 'PLATFORM' | 'ORGANIZATION';
  organizationId: string | null;
  dateRange: { startDate: string; endDate: string };
  serviceAvailability: {
    aiEnabled: boolean;
    provider: string;
    providerConfigured: boolean;
    model: string | null;
    serviceState: AIInfrastructureState;
  };
  totals: AIUsageSummaryTotals;
  limits: AIUsageQuotaLimits;
  byFeature: AIUsageFeatureBreakdown[];
  byOrganization: AIUsageOrgBreakdown[];
  byUser: AIUsageUserBreakdown[];
  queues: AIQueueHealthSnapshot[];
  limitations: string[];
}
