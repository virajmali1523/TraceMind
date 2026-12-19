-- Phase 2B.3.7: Production Readiness Hardening
-- 1) Adds AIUsageRecord telemetry table with PostgreSQL FORCE ROW LEVEL SECURITY
-- 2) Adds missing composite/recovery indexes verified during repository audit

CREATE TYPE "AIUsageFeature" AS ENUM (
  'CONVERSATION_STREAM',
  'CONVERSATION_SYNC',
  'BRIEFING_GENERATION',
  'ANOMALY_EXPLANATION',
  'RECOMMENDATION_ENHANCEMENT',
  'REPORT_NARRATIVE',
  'INTELLIGENCE_QUERY',
  'SMOKE_TEST'
);

CREATE TYPE "AIUsageStatus" AS ENUM (
  'SUCCEEDED',
  'FAILED',
  'FALLBACK',
  'CACHE_REUSED',
  'RATE_LIMITED',
  'CIRCUIT_OPEN'
);

CREATE TABLE "ai_usage_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID,
  "user_id" UUID,
  "request_id" VARCHAR(128) NOT NULL,
  "feature" "AIUsageFeature" NOT NULL,
  "provider" VARCHAR(40) NOT NULL,
  "model" VARCHAR(100),
  "status" "AIUsageStatus" NOT NULL,
  "input_tokens" INTEGER,
  "output_tokens" INTEGER,
  "total_tokens" INTEGER,
  "estimated_cost_usd" DOUBLE PRECISION,
  "latency_ms" INTEGER NOT NULL DEFAULT 0,
  "retry_count" INTEGER NOT NULL DEFAULT 0,
  "cache_reused" BOOLEAN NOT NULL DEFAULT false,
  "is_fallback" BOOLEAN NOT NULL DEFAULT false,
  "error_code" VARCHAR(64),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ai_usage_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_usage_records_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ai_usage_records_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ai_usage_records_organization_id_created_at_idx"
  ON "ai_usage_records"("organization_id", "created_at");
CREATE INDEX IF NOT EXISTS "ai_usage_records_user_id_created_at_idx"
  ON "ai_usage_records"("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "ai_usage_records_feature_created_at_idx"
  ON "ai_usage_records"("feature", "created_at");
CREATE INDEX IF NOT EXISTS "ai_usage_records_status_created_at_idx"
  ON "ai_usage_records"("status", "created_at");
CREATE INDEX IF NOT EXISTS "ai_usage_records_created_at_idx"
  ON "ai_usage_records"("created_at");

-- Audited operational & recovery indexes
CREATE INDEX IF NOT EXISTS "assignments_organization_id_team_id_status_idx"
  ON "assignments"("organization_id", "team_id", "status");
CREATE INDEX IF NOT EXISTS "assignments_organization_id_deleted_at_created_at_idx"
  ON "assignments"("organization_id", "deleted_at", "created_at");
CREATE INDEX IF NOT EXISTS "visits_organization_id_deleted_at_created_at_idx"
  ON "visits"("organization_id", "deleted_at", "created_at");
CREATE INDEX IF NOT EXISTS "visits_organization_id_customer_id_idx"
  ON "visits"("organization_id", "customer_id");
CREATE INDEX IF NOT EXISTS "audit_logs_created_at_idx"
  ON "audit_logs"("created_at");
CREATE INDEX IF NOT EXISTS "ai_messages_status_updated_at_idx"
  ON "ai_messages"("status", "updated_at");
CREATE INDEX IF NOT EXISTS "ai_briefings_generation_status_created_at_idx"
  ON "ai_briefings"("generation_status", "created_at");
CREATE INDEX IF NOT EXISTS "intelligence_reports_generation_status_deleted_at_created_at_idx"
  ON "intelligence_reports"("generation_status", "deleted_at", "created_at");

-- Grant runtime role permissions and enforce PostgreSQL RLS on ai_usage_records
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tracemind_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_usage_records" TO "tracemind_app";
  END IF;
END $$;

ALTER TABLE "ai_usage_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_usage_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_usage_records_tenant_isolation ON "ai_usage_records";
CREATE POLICY ai_usage_records_tenant_isolation ON "ai_usage_records"
  USING (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER', 'SYSTEM_WORKER')
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER', 'SYSTEM_WORKER')
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  );
