-- Phase 2B.3.6: Smart Recommendations, AI Reports, & Briefing Scheduler RLS Fix

CREATE TYPE "RecommendationCategory" AS ENUM ('ATTENDANCE', 'VISITS', 'ASSIGNMENTS', 'CUSTOMERS', 'WORKFORCE');
CREATE TYPE "RecommendationPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "RecommendationStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'IMPLEMENTED', 'DISMISSED', 'EXPIRED');
CREATE TYPE "RecommendationExplanationStatus" AS ENUM ('NOT_REQUESTED', 'COMPLETED', 'SYSTEM_FALLBACK', 'FAILED');
CREATE TYPE "RecommendationRunTriggerType" AS ENUM ('SCHEDULED', 'MANUAL', 'POST_ANOMALY');
CREATE TYPE "RecommendationRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');

CREATE TYPE "IntelligenceReportType" AS ENUM (
  'EXECUTIVE_PERFORMANCE',
  'ATTENDANCE',
  'VISIT_PERFORMANCE',
  'ASSIGNMENT_PERFORMANCE',
  'WORKFORCE_OPERATIONS',
  'CUSTOMER_ENGAGEMENT',
  'ANOMALY_REVIEW',
  'CUSTOM_INTELLIGENCE'
);
CREATE TYPE "IntelligenceReportFormat" AS ENUM ('PDF', 'XLSX', 'CSV');
CREATE TYPE "IntelligenceReportStatus" AS ENUM ('QUEUED', 'GENERATING', 'COMPLETED', 'FAILED', 'CANCELLED');

CREATE TABLE "operational_recommendations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "team_id" UUID,
  "employee_id" UUID,
  "customer_id" UUID,
  "source_anomaly_id" UUID,
  "rule_code" VARCHAR(80) NOT NULL,
  "rule_version" INTEGER NOT NULL DEFAULT 1,
  "category" "RecommendationCategory" NOT NULL,
  "priority" "RecommendationPriority" NOT NULL,
  "status" "RecommendationStatus" NOT NULL DEFAULT 'OPEN',
  "title" VARCHAR(200) NOT NULL,
  "summary" TEXT NOT NULL,
  "suggested_actions" JSONB NOT NULL,
  "evidence" JSONB NOT NULL,
  "evidence_version" INTEGER NOT NULL DEFAULT 1,
  "evidence_hash" VARCHAR(64),
  "limitations" JSONB,
  "reporting_period_start" TIMESTAMP(3) NOT NULL,
  "reporting_period_end" TIMESTAMP(3) NOT NULL,
  "ai_explanation" JSONB,
  "explanation_status" "RecommendationExplanationStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
  "fingerprint" VARCHAR(200) NOT NULL,
  "first_generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_evaluated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMP(3),
  "implemented_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "operational_recommendations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "operational_recommendations_fingerprint_key" UNIQUE ("fingerprint"),
  CONSTRAINT "operational_recommendations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "operational_recommendations_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "operational_recommendations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "operational_recommendations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "operational_recommendations_source_anomaly_id_fkey" FOREIGN KEY ("source_anomaly_id") REFERENCES "operational_anomalies"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "operational_recommendations_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "operational_recommendations_org_status_pri_eval_idx" ON "operational_recommendations"("organization_id", "status", "priority", "last_evaluated_at");
CREATE INDEX "operational_recommendations_org_cat_status_idx" ON "operational_recommendations"("organization_id", "category", "status");
CREATE INDEX "operational_recommendations_org_team_status_idx" ON "operational_recommendations"("organization_id", "team_id", "status");
CREATE INDEX "operational_recommendations_source_anomaly_idx" ON "operational_recommendations"("source_anomaly_id");
CREATE INDEX "operational_recommendations_expires_status_idx" ON "operational_recommendations"("expires_at", "status");

CREATE TABLE "recommendation_review_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "recommendation_id" UUID NOT NULL,
  "actor_user_id" UUID,
  "previous_status" "RecommendationStatus" NOT NULL,
  "new_status" "RecommendationStatus" NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recommendation_review_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recommendation_review_events_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "operational_recommendations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recommendation_review_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "recommendation_review_events_rec_created_idx" ON "recommendation_review_events"("recommendation_id", "created_at");

CREATE TABLE "recommendation_generation_runs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID,
  "trigger_type" "RecommendationRunTriggerType" NOT NULL,
  "status" "RecommendationRunStatus" NOT NULL DEFAULT 'QUEUED',
  "evaluated_count" INTEGER NOT NULL DEFAULT 0,
  "generated_count" INTEGER NOT NULL DEFAULT 0,
  "skipped_count" INTEGER NOT NULL DEFAULT 0,
  "expired_count" INTEGER NOT NULL DEFAULT 0,
  "started_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "failure_metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "recommendation_generation_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recommendation_generation_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "recommendation_generation_runs_org_created_idx" ON "recommendation_generation_runs"("organization_id", "created_at");
CREATE INDEX "recommendation_generation_runs_status_created_idx" ON "recommendation_generation_runs"("status", "created_at");

CREATE TABLE "intelligence_report_schedules" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_user_id" UUID NOT NULL,
  "organization_id" UUID,
  "team_id" UUID,
  "scope_type" "AIBriefingScopeType" NOT NULL,
  "report_type" "IntelligenceReportType" NOT NULL,
  "frequency" "AIBriefingType" NOT NULL,
  "formats" JSONB NOT NULL DEFAULT '["PDF"]',
  "timezone" VARCHAR(80) NOT NULL,
  "scheduled_local_time" VARCHAR(10) NOT NULL DEFAULT '08:00',
  "scheduled_weekday" INTEGER,
  "scheduled_month_day" INTEGER,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "next_run_at" TIMESTAMP(3),
  "last_run_at" TIMESTAMP(3),
  "last_status" "IntelligenceReportStatus",
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "intelligence_report_schedules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "intelligence_report_schedules_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "intelligence_report_schedules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "intelligence_report_schedules_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "intelligence_report_schedules_due_idx" ON "intelligence_report_schedules"("enabled", "next_run_at", "deleted_at");
CREATE INDEX "intelligence_report_schedules_owner_idx" ON "intelligence_report_schedules"("owner_user_id", "deleted_at");
CREATE INDEX "intelligence_report_schedules_org_idx" ON "intelligence_report_schedules"("organization_id", "deleted_at");

CREATE TABLE "intelligence_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "report_type" "IntelligenceReportType" NOT NULL,
  "generation_mode" "AIBriefingGenerationMode" NOT NULL,
  "scope_type" "AIBriefingScopeType" NOT NULL,
  "cadence" "AIBriefingType" NOT NULL DEFAULT 'CUSTOM',
  "organization_id" UUID,
  "team_id" UUID,
  "requested_by_user_id" UUID,
  "schedule_id" UUID,
  "title" VARCHAR(200) NOT NULL,
  "period_start" TIMESTAMP(3) NOT NULL,
  "period_end" TIMESTAMP(3) NOT NULL,
  "period_start_key" VARCHAR(16) NOT NULL,
  "period_end_key" VARCHAR(16) NOT NULL,
  "is_partial_period" BOOLEAN NOT NULL DEFAULT false,
  "timezone" VARCHAR(80) NOT NULL,
  "filters" JSONB,
  "cache_key" VARCHAR(255) NOT NULL,
  "schedule_period_key" VARCHAR(160),
  "report_snapshot" JSONB,
  "narrative_content" JSONB,
  "data_sources" JSONB,
  "limitations" JSONB,
  "generation_status" "IntelligenceReportStatus" NOT NULL DEFAULT 'QUEUED',
  "is_system_fallback" BOOLEAN NOT NULL DEFAULT false,
  "job_id" VARCHAR(128),
  "provider" VARCHAR(40),
  "model" VARCHAR(80),
  "token_usage" JSONB,
  "latency_ms" INTEGER,
  "error_code" VARCHAR(64),
  "error_message" TEXT,
  "generated_at" TIMESTAMP(3),
  "expires_at" TIMESTAMP(3),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "intelligence_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "intelligence_reports_schedule_period_key_key" UNIQUE ("schedule_period_key"),
  CONSTRAINT "intelligence_reports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "intelligence_reports_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "intelligence_reports_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "intelligence_reports_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "intelligence_report_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "intelligence_reports_org_type_idx" ON "intelligence_reports"("organization_id", "report_type", "deleted_at", "created_at");
CREATE INDEX "intelligence_reports_req_idx" ON "intelligence_reports"("requested_by_user_id", "deleted_at", "created_at");
CREATE INDEX "intelligence_reports_team_idx" ON "intelligence_reports"("team_id", "deleted_at", "created_at");
CREATE INDEX "intelligence_reports_cache_idx" ON "intelligence_reports"("cache_key", "generation_status", "deleted_at");
CREATE INDEX "intelligence_reports_expires_idx" ON "intelligence_reports"("expires_at", "deleted_at");

CREATE TABLE "intelligence_report_files" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "report_id" UUID NOT NULL,
  "format" "IntelligenceReportFormat" NOT NULL,
  "storage_key" VARCHAR(320) NOT NULL,
  "file_name" VARCHAR(180) NOT NULL,
  "mime_type" VARCHAR(120) NOT NULL,
  "file_size_bytes" INTEGER NOT NULL DEFAULT 0,
  "checksum" VARCHAR(64) NOT NULL,
  "generation_status" "IntelligenceReportStatus" NOT NULL DEFAULT 'QUEUED',
  "error_message" TEXT,
  "expires_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "intelligence_report_files_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "intelligence_report_files_report_id_format_key" UNIQUE ("report_id", "format"),
  CONSTRAINT "intelligence_report_files_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "intelligence_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "intelligence_report_files_expires_idx" ON "intelligence_report_files"("expires_at");

-- Grants to least-privilege tracemind_app runtime role
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tracemind_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "operational_recommendations",
      "recommendation_review_events",
      "recommendation_generation_runs",
      "intelligence_report_schedules",
      "intelligence_reports",
      "intelligence_report_files"
    TO tracemind_app;
  END IF;
END
$$;

-- Fix Step 1 regression on ai_briefings & ai_briefing_schedules so background scheduler/worker contexts operate under tracemind_app
DROP POLICY IF EXISTS ai_briefings_tenant_isolation ON "ai_briefings";
CREATE POLICY ai_briefings_tenant_isolation ON "ai_briefings"
  USING (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR (
      organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        current_setting('app.current_system_role', true) IN ('ORGANIZATION_ADMIN', 'SYSTEM_WORKER')
        OR requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      )
    )
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR (
      organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        current_setting('app.current_system_role', true) IN ('ORGANIZATION_ADMIN', 'SYSTEM_WORKER')
        OR requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      )
    )
  );

DROP POLICY IF EXISTS ai_briefing_schedules_owner_isolation ON "ai_briefing_schedules";
CREATE POLICY ai_briefing_schedules_owner_isolation ON "ai_briefing_schedules"
  USING (
    current_setting('app.current_system_role', true) = 'SYSTEM_SCHEDULER'
    OR (
      owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      AND (
        current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
        OR organization_id IS NULL
        OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      )
    )
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) = 'SYSTEM_SCHEDULER'
    OR (
      owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      AND (
        current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
        OR organization_id IS NULL
        OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      )
    )
  );

-- Enable & Force real PostgreSQL RLS on all 6 new Phase 2B.3.6 tables
ALTER TABLE "operational_recommendations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operational_recommendations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS operational_recommendations_tenant_isolation ON "operational_recommendations";
CREATE POLICY operational_recommendations_tenant_isolation ON "operational_recommendations"
  USING (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  );

ALTER TABLE "recommendation_review_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recommendation_review_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recommendation_review_events_tenant_isolation ON "recommendation_review_events";
CREATE POLICY recommendation_review_events_tenant_isolation ON "recommendation_review_events"
  USING (
    EXISTS (
      SELECT 1 FROM "operational_recommendations" r
      WHERE r.id = "recommendation_review_events".recommendation_id
        AND (
          current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
          OR r.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "operational_recommendations" r
      WHERE r.id = "recommendation_review_events".recommendation_id
        AND (
          current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
          OR r.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
        )
    )
  );

ALTER TABLE "recommendation_generation_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recommendation_generation_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recommendation_runs_tenant_isolation ON "recommendation_generation_runs";
CREATE POLICY recommendation_runs_tenant_isolation ON "recommendation_generation_runs"
  USING (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  );

ALTER TABLE "intelligence_report_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "intelligence_report_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS intelligence_report_schedules_owner_isolation ON "intelligence_report_schedules";
CREATE POLICY intelligence_report_schedules_owner_isolation ON "intelligence_report_schedules"
  USING (
    current_setting('app.current_system_role', true) = 'SYSTEM_SCHEDULER'
    OR (
      owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      AND (
        current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
        OR organization_id IS NULL
        OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      )
    )
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) = 'SYSTEM_SCHEDULER'
    OR (
      owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      AND (
        current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
        OR organization_id IS NULL
        OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      )
    )
  );

ALTER TABLE "intelligence_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "intelligence_reports" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS intelligence_reports_tenant_isolation ON "intelligence_reports";
CREATE POLICY intelligence_reports_tenant_isolation ON "intelligence_reports"
  USING (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR (
      organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        current_setting('app.current_system_role', true) IN ('ORGANIZATION_ADMIN', 'SYSTEM_WORKER')
        OR requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      )
    )
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
    OR (
      organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        current_setting('app.current_system_role', true) IN ('ORGANIZATION_ADMIN', 'SYSTEM_WORKER')
        OR requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      )
    )
  );

ALTER TABLE "intelligence_report_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "intelligence_report_files" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS intelligence_report_files_tenant_isolation ON "intelligence_report_files";
CREATE POLICY intelligence_report_files_tenant_isolation ON "intelligence_report_files"
  USING (
    EXISTS (
      SELECT 1 FROM "intelligence_reports" r
      WHERE r.id = "intelligence_report_files".report_id
        AND (
          current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
          OR (
            r.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
            AND (
              current_setting('app.current_system_role', true) IN ('ORGANIZATION_ADMIN', 'SYSTEM_WORKER')
              OR r.requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "intelligence_reports" r
      WHERE r.id = "intelligence_report_files".report_id
        AND (
          current_setting('app.current_system_role', true) IN ('SUPER_ADMIN', 'SYSTEM_SCHEDULER')
          OR (
            r.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
            AND (
              current_setting('app.current_system_role', true) IN ('ORGANIZATION_ADMIN', 'SYSTEM_WORKER')
              OR r.requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
            )
          )
        )
    )
  );
