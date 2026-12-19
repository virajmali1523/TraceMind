import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().default('TraceMind'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_PREFIX: z.string().default('api'),
  API_VERSION: z.string().default('v1'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  RUNTIME_DATABASE_URL: z.string().optional().default(''),

  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_URL: z.string().optional().default(''),

  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  COOKIE_DOMAIN: z.string().optional().default('localhost'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),

  THROTTLE_TTL_MS: z.coerce.number().int().default(60000),
  THROTTLE_LIMIT: z.coerce.number().int().default(100),
  AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().default(5),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().default(15),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('tracemind-evidence'),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),

  AI_ENABLED: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  AI_SERVICE_URL: z.string().optional().default(''),
  AI_INTERNAL_SERVICE_TOKEN: z.string().optional().default(''),
  AI_EXECUTION_CONTEXT_SECRET: z.string().optional().default(''),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
  AI_MAX_TOOL_CALLS: z.coerce.number().int().min(1).max(15).default(6),
  AI_MAX_ORCHESTRATION_ROUNDS: z.coerce.number().int().min(1).max(10).default(4),
  AI_TOOL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(8000),
  AI_MAX_TOOL_RESPONSE_BYTES: z.coerce.number().int().min(2048).max(65536).default(16384),
  AI_MAX_QUERY_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),
  AI_QUERY_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(120).default(20),
  AI_ORG_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(1000).default(100),
  AI_BRIEFING_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).max(200).default(15),
  AI_BRIEFING_ORG_SCHEDULED_PER_DAY: z.coerce.number().int().min(1).max(500).default(25),
  AI_BRIEFING_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),
  AI_BRIEFING_MAX_SNAPSHOT_BYTES: z.coerce.number().int().min(4096).max(65536).default(24576),
  AI_BRIEFING_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(4096).default(1800),
  AI_BRIEFING_JOB_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(45000),
  AI_BRIEFING_SCHEDULER_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  AI_ANOMALY_SCHEDULER_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  AI_ANOMALY_EVALUATION_INTERVAL_MIN: z.coerce.number().int().min(5).max(1440).default(60),
  AI_ANOMALY_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),
  AI_ANOMALY_MAX_WINDOW_DAYS: z.coerce.number().int().min(7).max(180).default(90),
  AI_ANOMALY_MANUAL_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).max(100).default(12),
  AI_ANOMALY_EXPLAIN_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).max(200).default(30),
  AI_ANOMALY_NOTIFY_MIN_SEVERITY: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  AI_RECOMMENDATION_SCHEDULER_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  AI_RECOMMENDATION_INTERVAL_MIN: z.coerce.number().int().min(10).max(1440).default(120),
  AI_RECOMMENDATION_MANUAL_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).max(100).default(12),
  AI_RECOMMENDATION_ENHANCE_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).max(200).default(30),
  AI_RECOMMENDATION_NOTIFY_MIN_PRIORITY: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('HIGH'),
  AI_RECOMMENDATION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  AI_REPORT_SCHEDULER_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  AI_REPORT_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  AI_REPORT_MANUAL_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).max(100).default(20),
  AI_REPORT_ORG_SCHEDULED_PER_DAY: z.coerce.number().int().min(1).max(100).default(20),
  AI_REPORT_MAX_DATE_RANGE_DAYS: z.coerce.number().int().min(7).max(180).default(90),
  AI_REPORT_MAX_SNAPSHOT_BYTES: z.coerce.number().int().min(4096).max(131072).default(32768),
  AI_REPORT_MAX_EXPORT_ROWS: z.coerce.number().int().min(50).max(10000).default(1000),
  AI_REPORT_MAX_EXPORT_BYTES: z.coerce.number().int().min(65536).max(26214400).default(8388608),
  AI_REPORT_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  AI_DAILY_ORG_TOKEN_LIMIT: z.coerce.number().int().min(0).max(50000000).default(250000),
  AI_MONTHLY_ORG_TOKEN_LIMIT: z.coerce.number().int().min(0).max(500000000).default(3000000),
  AI_CONVERSATION_RETENTION_DAYS: z.coerce.number().int().min(7).max(730).default(180),
  AI_USAGE_RETENTION_DAYS: z.coerce.number().int().min(7).max(730).default(180),
  AI_INPUT_COST_USD_PER_1M: z.coerce.number().min(0).max(1000).default(0),
  AI_OUTPUT_COST_USD_PER_1M: z.coerce.number().min(0).max(1000).default(0),
  AI_CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().int().min(2).max(50).default(5),
  AI_CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().min(5000).max(600000).default(60000),

  // Legacy aliases preserved for backward compatibility
  INTELLIGENCE_SERVICE_URL: z.string().optional().default(''),
  INTELLIGENCE_SERVICE_API_KEY: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
})
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && !data.RUNTIME_DATABASE_URL.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RUNTIME_DATABASE_URL'],
        message: 'RUNTIME_DATABASE_URL is required in production (least-privilege runtime DB role)',
      });
    }
    if (data.STORAGE_DRIVER === 's3' && !data.S3_BUCKET.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_BUCKET'],
        message: 'S3_BUCKET is required when STORAGE_DRIVER=s3',
      });
    }
    if (!data.AI_ENABLED) {
      return;
    }
    const serviceUrl = (data.AI_SERVICE_URL || data.INTELLIGENCE_SERVICE_URL).trim();
    const internalToken = (
      data.AI_INTERNAL_SERVICE_TOKEN || data.INTELLIGENCE_SERVICE_API_KEY
    ).trim();

    if (!serviceUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_SERVICE_URL'],
        message: 'AI_SERVICE_URL is required when AI_ENABLED=true',
      });
    }
    if (internalToken.length < 16) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_INTERNAL_SERVICE_TOKEN'],
        message: 'AI_INTERNAL_SERVICE_TOKEN must be at least 16 characters when AI_ENABLED=true',
      });
    }
    if (data.NODE_ENV === 'production') {
      const execSecret = data.AI_EXECUTION_CONTEXT_SECRET.trim();
      if (execSecret.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AI_EXECUTION_CONTEXT_SECRET'],
          message:
            'AI_EXECUTION_CONTEXT_SECRET (>= 32 chars) must be explicitly configured in production when AI_ENABLED=true',
        });
      }
      if (execSecret && execSecret === internalToken) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AI_EXECUTION_CONTEXT_SECRET'],
          message:
            'AI_EXECUTION_CONTEXT_SECRET must be distinct from AI_INTERNAL_SERVICE_TOKEN in production',
        });
      }
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
