-- CreateEnum
CREATE TYPE "AnomalyCategory" AS ENUM ('ATTENDANCE', 'VISITS', 'ASSIGNMENTS', 'WORKFORCE', 'CUSTOMERS');
CREATE TYPE "AnomalySeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "AnomalyStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');
CREATE TYPE "AnomalyDetectionMethod" AS ENUM ('DETERMINISTIC_RULE', 'STATISTICAL_BASELINE', 'HYBRID');
CREATE TYPE "AnomalyExplanationStatus" AS ENUM ('NOT_REQUESTED', 'COMPLETED', 'SYSTEM_FALLBACK', 'FAILED');
CREATE TYPE "AnomalyRunTriggerType" AS ENUM ('SCHEDULED', 'MANUAL');
CREATE TYPE "AnomalyRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable: anomaly_rule_configurations
CREATE TABLE "anomaly_rule_configurations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "rule_code" VARCHAR(80) NOT NULL,
    "category" "AnomalyCategory" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "threshold_configuration" JSONB NOT NULL,
    "observation_window_days" INTEGER NOT NULL DEFAULT 14,
    "minimum_sample_size" INTEGER NOT NULL DEFAULT 3,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "anomaly_rule_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable: operational_anomalies
CREATE TABLE "operational_anomalies" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "team_id" UUID,
    "employee_id" UUID,
    "customer_id" UUID,
    "rule_code" VARCHAR(80) NOT NULL,
    "rule_version" INTEGER NOT NULL DEFAULT 1,
    "category" "AnomalyCategory" NOT NULL,
    "severity" "AnomalySeverity" NOT NULL,
    "status" "AnomalyStatus" NOT NULL DEFAULT 'OPEN',
    "detection_method" "AnomalyDetectionMethod" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "summary" TEXT NOT NULL,
    "observation_start" TIMESTAMP(3) NOT NULL,
    "observation_end" TIMESTAMP(3) NOT NULL,
    "observed_metric" JSONB NOT NULL,
    "baseline_metric" JSONB,
    "evidence" JSONB NOT NULL,
    "limitations" JSONB,
    "fingerprint" VARCHAR(200) NOT NULL,
    "evidence_hash" VARCHAR(64),
    "occurrence_count" INTEGER NOT NULL DEFAULT 1,
    "first_detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ai_explanation" JSONB,
    "explanation_status" "AnomalyExplanationStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operational_anomalies_pkey" PRIMARY KEY ("id")
);

-- CreateTable: anomaly_review_events
CREATE TABLE "anomaly_review_events" (
    "id" UUID NOT NULL,
    "anomaly_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "previous_status" "AnomalyStatus" NOT NULL,
    "new_status" "AnomalyStatus" NOT NULL,
    "review_notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "anomaly_review_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable: anomaly_detection_runs
CREATE TABLE "anomaly_detection_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID,
    "trigger_type" "AnomalyRunTriggerType" NOT NULL,
    "status" "AnomalyRunStatus" NOT NULL DEFAULT 'QUEUED',
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "evaluated_rule_count" INTEGER NOT NULL DEFAULT 0,
    "detected_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "insufficient_data_count" INTEGER NOT NULL DEFAULT 0,
    "failure_metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "anomaly_detection_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "anomaly_rule_configurations_organization_id_rule_code_key" ON "anomaly_rule_configurations"("organization_id", "rule_code");
CREATE INDEX "anomaly_rule_configurations_organization_id_category_enabl_idx" ON "anomaly_rule_configurations"("organization_id", "category", "enabled");

CREATE UNIQUE INDEX "operational_anomalies_fingerprint_key" ON "operational_anomalies"("fingerprint");
CREATE INDEX "operational_anomalies_organization_id_status_severity_last_idx" ON "operational_anomalies"("organization_id", "status", "severity", "last_detected_at");
CREATE INDEX "operational_anomalies_organization_id_category_status_idx" ON "operational_anomalies"("organization_id", "category", "status");
CREATE INDEX "operational_anomalies_organization_id_team_id_status_idx" ON "operational_anomalies"("organization_id", "team_id", "status");
CREATE INDEX "operational_anomalies_organization_id_employee_id_rule_cod_idx" ON "operational_anomalies"("organization_id", "employee_id", "rule_code");

CREATE INDEX "anomaly_review_events_anomaly_id_created_at_idx" ON "anomaly_review_events"("anomaly_id", "created_at");

CREATE INDEX "anomaly_detection_runs_organization_id_created_at_idx" ON "anomaly_detection_runs"("organization_id", "created_at");
CREATE INDEX "anomaly_detection_runs_status_created_at_idx" ON "anomaly_detection_runs"("status", "created_at");

-- AddForeignKey
ALTER TABLE "anomaly_rule_configurations" ADD CONSTRAINT "anomaly_rule_configurations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "anomaly_rule_configurations" ADD CONSTRAINT "anomaly_rule_configurations_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "operational_anomalies" ADD CONSTRAINT "operational_anomalies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "operational_anomalies" ADD CONSTRAINT "operational_anomalies_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "operational_anomalies" ADD CONSTRAINT "operational_anomalies_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "operational_anomalies" ADD CONSTRAINT "operational_anomalies_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "operational_anomalies" ADD CONSTRAINT "operational_anomalies_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "anomaly_review_events" ADD CONSTRAINT "anomaly_review_events_anomaly_id_fkey" FOREIGN KEY ("anomaly_id") REFERENCES "operational_anomalies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "anomaly_review_events" ADD CONSTRAINT "anomaly_review_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "anomaly_detection_runs" ADD CONSTRAINT "anomaly_detection_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Least-privilege runtime role grants on operational tables, sequences, and PostGIS functions (non-superuser, no BYPASSRLS)
DO $$
BEGIN
  GRANT USAGE ON SCHEMA public TO tracemind_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    "organizations", "roles", "permissions", "role_permissions", "users",
    "refresh_tokens", "password_reset_tokens", "teams", "team_members",
    "customers", "assignments", "visits", "visit_evidences", "attendance",
    "gps_points", "activity_events", "notifications", "audit_logs",
    "ai_conversations", "ai_messages", "ai_briefings", "ai_briefing_schedules",
    "anomaly_rule_configurations", "operational_anomalies",
    "anomaly_review_events", "anomaly_detection_runs"
  TO tracemind_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracemind_app;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO tracemind_app;
EXCEPTION
  WHEN insufficient_privilege THEN NULL;
END
$$;

-- Enable & Force real PostgreSQL Row-Level Security on Anomaly tables
ALTER TABLE "anomaly_rule_configurations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "anomaly_rule_configurations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS anomaly_rules_tenant_isolation ON "anomaly_rule_configurations";
CREATE POLICY anomaly_rules_tenant_isolation ON "anomaly_rule_configurations"
  USING (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  );

ALTER TABLE "operational_anomalies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operational_anomalies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS operational_anomalies_tenant_isolation ON "operational_anomalies";
CREATE POLICY operational_anomalies_tenant_isolation ON "operational_anomalies"
  USING (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  );

ALTER TABLE "anomaly_review_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "anomaly_review_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS anomaly_review_events_tenant_isolation ON "anomaly_review_events";
CREATE POLICY anomaly_review_events_tenant_isolation ON "anomaly_review_events"
  USING (
    EXISTS (
      SELECT 1 FROM "operational_anomalies" a
      WHERE a.id = "anomaly_review_events".anomaly_id
        AND (
          current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
          OR a.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "operational_anomalies" a
      WHERE a.id = "anomaly_review_events".anomaly_id
        AND (
          current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
          OR a.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
        )
    )
  );

ALTER TABLE "anomaly_detection_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "anomaly_detection_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS anomaly_runs_tenant_isolation ON "anomaly_detection_runs";
CREATE POLICY anomaly_runs_tenant_isolation ON "anomaly_detection_runs"
  USING (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
  );
