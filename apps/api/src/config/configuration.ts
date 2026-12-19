import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  name: process.env.APP_NAME ?? 'TraceMind',
  port: Number(process.env.API_PORT ?? 4000),
  apiPrefix: process.env.API_PREFIX ?? 'api',
  apiVersion: process.env.API_VERSION ?? 'v1',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
}));

export const authConfig = registerAs('auth', () => ({
  accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
  accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
  refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  cookieDomain: process.env.COOKIE_DOMAIN ?? 'localhost',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  maxFailedAttempts: Number(process.env.AUTH_MAX_FAILED_ATTEMPTS ?? 5),
  lockoutMinutes: Number(process.env.AUTH_LOCKOUT_MINUTES ?? 15),
}));

export const redisConfig = registerAs('redis', () => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD || undefined,
  url: process.env.REDIS_URL || undefined,
}));

export const storageConfig = registerAs('storage', () => ({
  driver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
  localDir: process.env.STORAGE_LOCAL_DIR ?? './uploads',
  s3Endpoint: process.env.S3_ENDPOINT || undefined,
  s3Region: process.env.S3_REGION ?? 'us-east-1',
  s3Bucket: process.env.S3_BUCKET ?? 'tracemind-evidence',
  s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  s3AccessKeyId: process.env.S3_ACCESS_KEY_ID || undefined,
  s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY || undefined,
}));

export const intelligenceConfig = registerAs('intelligence', () => ({
  enabled: process.env.AI_ENABLED === 'true',
  serviceUrl:
    process.env.AI_SERVICE_URL?.trim() ||
    process.env.INTELLIGENCE_SERVICE_URL?.trim() ||
    undefined,
  internalToken:
    process.env.AI_INTERNAL_SERVICE_TOKEN?.trim() ||
    process.env.INTELLIGENCE_SERVICE_API_KEY?.trim() ||
    undefined,
  executionContextSecret:
    process.env.AI_EXECUTION_CONTEXT_SECRET?.trim() ||
    process.env.AI_INTERNAL_SERVICE_TOKEN?.trim() ||
    process.env.INTELLIGENCE_SERVICE_API_KEY?.trim() ||
    undefined,
  requestTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS ?? 30000),
  maxToolCalls: Number(process.env.AI_MAX_TOOL_CALLS ?? 6),
  maxOrchestrationRounds: Number(process.env.AI_MAX_ORCHESTRATION_ROUNDS ?? 4),
  toolTimeoutMs: Number(process.env.AI_TOOL_TIMEOUT_MS ?? 8000),
  maxToolResponseBytes: Number(process.env.AI_MAX_TOOL_RESPONSE_BYTES ?? 16384),
  maxQueryConcurrency: Number(process.env.AI_MAX_QUERY_CONCURRENCY ?? 2),
  queryRateLimitPerMin: Number(process.env.AI_QUERY_RATE_LIMIT_PER_MIN ?? 20),
  orgRateLimitPerMin: Number(process.env.AI_ORG_RATE_LIMIT_PER_MIN ?? 100),
  briefingRateLimitPerHour: Number(process.env.AI_BRIEFING_RATE_LIMIT_PER_HOUR ?? 15),
  briefingOrgScheduledPerDay: Number(process.env.AI_BRIEFING_ORG_SCHEDULED_PER_DAY ?? 25),
  briefingMaxConcurrency: Number(process.env.AI_BRIEFING_MAX_CONCURRENCY ?? 3),
  briefingMaxSnapshotBytes: Number(process.env.AI_BRIEFING_MAX_SNAPSHOT_BYTES ?? 24576),
  briefingMaxOutputTokens: Number(process.env.AI_BRIEFING_MAX_OUTPUT_TOKENS ?? 1800),
  briefingJobTimeoutMs: Number(process.env.AI_BRIEFING_JOB_TIMEOUT_MS ?? 45000),
  briefingSchedulerEnabled: process.env.AI_BRIEFING_SCHEDULER_ENABLED !== 'false',
  anomalySchedulerEnabled: process.env.AI_ANOMALY_SCHEDULER_ENABLED !== 'false',
  anomalyEvaluationIntervalMinutes: Number(process.env.AI_ANOMALY_EVALUATION_INTERVAL_MIN ?? 60),
  anomalyMaxConcurrency: Number(process.env.AI_ANOMALY_MAX_CONCURRENCY ?? 3),
  anomalyMaxWindowDays: Number(process.env.AI_ANOMALY_MAX_WINDOW_DAYS ?? 90),
  anomalyManualRateLimitPerHour: Number(process.env.AI_ANOMALY_MANUAL_RATE_LIMIT_PER_HOUR ?? 12),
  anomalyExplainRateLimitPerHour: Number(process.env.AI_ANOMALY_EXPLAIN_RATE_LIMIT_PER_HOUR ?? 30),
  anomalyNotifyMinSeverity: (process.env.AI_ANOMALY_NOTIFY_MIN_SEVERITY ?? 'MEDIUM') as
    | 'LOW'
    | 'MEDIUM'
    | 'HIGH',
  recommendationSchedulerEnabled: process.env.AI_RECOMMENDATION_SCHEDULER_ENABLED !== 'false',
  recommendationIntervalMinutes: Number(process.env.AI_RECOMMENDATION_INTERVAL_MIN ?? 120),
  recommendationManualRateLimitPerHour: Number(
    process.env.AI_RECOMMENDATION_MANUAL_RATE_LIMIT_PER_HOUR ?? 12,
  ),
  recommendationEnhanceRateLimitPerHour: Number(
    process.env.AI_RECOMMENDATION_ENHANCE_RATE_LIMIT_PER_HOUR ?? 30,
  ),
  recommendationNotifyMinPriority: (process.env.AI_RECOMMENDATION_NOTIFY_MIN_PRIORITY ?? 'HIGH') as
    | 'LOW'
    | 'MEDIUM'
    | 'HIGH',
  recommendationTtlDays: Number(process.env.AI_RECOMMENDATION_TTL_DAYS ?? 14),
  reportSchedulerEnabled: process.env.AI_REPORT_SCHEDULER_ENABLED !== 'false',
  reportMaxConcurrency: Number(process.env.AI_REPORT_MAX_CONCURRENCY ?? 2),
  reportManualRateLimitPerHour: Number(process.env.AI_REPORT_MANUAL_RATE_LIMIT_PER_HOUR ?? 20),
  reportOrgScheduledPerDay: Number(process.env.AI_REPORT_ORG_SCHEDULED_PER_DAY ?? 20),
  reportMaxDateRangeDays: Number(process.env.AI_REPORT_MAX_DATE_RANGE_DAYS ?? 90),
  reportMaxSnapshotBytes: Number(process.env.AI_REPORT_MAX_SNAPSHOT_BYTES ?? 32768),
  reportMaxExportRows: Number(process.env.AI_REPORT_MAX_EXPORT_ROWS ?? 1000),
  reportMaxExportBytes: Number(process.env.AI_REPORT_MAX_EXPORT_BYTES ?? 8388608),
  reportRetentionDays: Number(process.env.AI_REPORT_RETENTION_DAYS ?? 30),
  dailyOrgTokenLimit: Number(process.env.AI_DAILY_ORG_TOKEN_LIMIT ?? 250000),
  monthlyOrgTokenLimit: Number(process.env.AI_MONTHLY_ORG_TOKEN_LIMIT ?? 3000000),
  conversationRetentionDays: Number(process.env.AI_CONVERSATION_RETENTION_DAYS ?? 180),
  usageRetentionDays: Number(process.env.AI_USAGE_RETENTION_DAYS ?? 180),
  inputCostUsdPer1m: Number(process.env.AI_INPUT_COST_USD_PER_1M ?? 0),
  outputCostUsdPer1m: Number(process.env.AI_OUTPUT_COST_USD_PER_1M ?? 0),
  circuitBreakerThreshold: Number(process.env.AI_CIRCUIT_BREAKER_THRESHOLD ?? 5),
  circuitBreakerCooldownMs: Number(process.env.AI_CIRCUIT_BREAKER_COOLDOWN_MS ?? 60000),
}));
