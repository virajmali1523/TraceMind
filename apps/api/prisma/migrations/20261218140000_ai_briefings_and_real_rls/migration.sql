-- CreateEnum
CREATE TYPE "AIBriefingType" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "AIBriefingGenerationMode" AS ENUM ('SCHEDULED', 'ON_DEMAND');

-- CreateEnum
CREATE TYPE "AIBriefingScopeType" AS ENUM ('PLATFORM', 'ORGANIZATION', 'TEAM');

-- CreateEnum
CREATE TYPE "AIBriefingStatus" AS ENUM ('QUEUED', 'GENERATING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- Non-destructive extension to notifications for platform-level recipients and deduplication
ALTER TABLE "notifications" ALTER COLUMN "organization_id" DROP NOT NULL;
ALTER TABLE "notifications" ADD COLUMN "dedupe_key" VARCHAR(160);
ALTER TABLE "notifications" ADD COLUMN "action_url" VARCHAR(255);
CREATE UNIQUE INDEX "notifications_dedupe_key_key" ON "notifications"("dedupe_key");
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");

-- CreateTable: ai_briefing_schedules
CREATE TABLE "ai_briefing_schedules" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "organization_id" UUID,
    "team_id" UUID,
    "scope_type" "AIBriefingScopeType" NOT NULL,
    "briefing_type" "AIBriefingType" NOT NULL,
    "timezone" VARCHAR(80) NOT NULL DEFAULT 'UTC',
    "scheduled_local_time" VARCHAR(5) NOT NULL DEFAULT '07:00',
    "scheduled_weekday" INTEGER,
    "scheduled_month_day" INTEGER,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "next_run_at" TIMESTAMP(3),
    "last_run_at" TIMESTAMP(3),
    "last_status" "AIBriefingStatus",
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_briefing_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ai_briefings
CREATE TABLE "ai_briefings" (
    "id" UUID NOT NULL,
    "briefing_type" "AIBriefingType" NOT NULL,
    "generation_mode" "AIBriefingGenerationMode" NOT NULL,
    "scope_type" "AIBriefingScopeType" NOT NULL,
    "organization_id" UUID,
    "team_id" UUID,
    "requested_by_user_id" UUID,
    "schedule_id" UUID,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "period_start_key" VARCHAR(16) NOT NULL,
    "period_end_key" VARCHAR(16) NOT NULL,
    "is_partial_period" BOOLEAN NOT NULL DEFAULT false,
    "timezone" VARCHAR(80) NOT NULL,
    "cache_key" VARCHAR(255) NOT NULL,
    "schedule_period_key" VARCHAR(160),
    "title" VARCHAR(200) NOT NULL,
    "executive_summary" TEXT,
    "structured_content" JSONB,
    "metric_snapshot" JSONB,
    "data_sources" JSONB,
    "limitations" JSONB,
    "generation_status" "AIBriefingStatus" NOT NULL DEFAULT 'QUEUED',
    "is_system_fallback" BOOLEAN NOT NULL DEFAULT false,
    "job_id" VARCHAR(128),
    "provider" VARCHAR(40),
    "model" VARCHAR(80),
    "token_usage" JSONB,
    "latency_ms" INTEGER,
    "error_code" VARCHAR(64),
    "error_message" TEXT,
    "generated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_briefings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_briefing_schedules_enabled_next_run_at_deleted_at_idx" ON "ai_briefing_schedules"("enabled", "next_run_at", "deleted_at");
CREATE INDEX "ai_briefing_schedules_owner_user_id_deleted_at_idx" ON "ai_briefing_schedules"("owner_user_id", "deleted_at");
CREATE INDEX "ai_briefing_schedules_organization_id_deleted_at_idx" ON "ai_briefing_schedules"("organization_id", "deleted_at");

CREATE UNIQUE INDEX "ai_briefings_schedule_period_key_key" ON "ai_briefings"("schedule_period_key");
CREATE INDEX "ai_briefings_organization_id_scope_type_briefing_type_delet_idx" ON "ai_briefings"("organization_id", "scope_type", "briefing_type", "deleted_at", "created_at");
CREATE INDEX "ai_briefings_requested_by_user_id_deleted_at_created_at_idx" ON "ai_briefings"("requested_by_user_id", "deleted_at", "created_at");
CREATE INDEX "ai_briefings_team_id_deleted_at_created_at_idx" ON "ai_briefings"("team_id", "deleted_at", "created_at");
CREATE INDEX "ai_briefings_cache_key_generation_status_deleted_at_idx" ON "ai_briefings"("cache_key", "generation_status", "deleted_at");
CREATE INDEX "ai_briefings_schedule_id_period_start_key_period_end_key_idx" ON "ai_briefings"("schedule_id", "period_start_key", "period_end_key");

-- AddForeignKey
ALTER TABLE "ai_briefing_schedules" ADD CONSTRAINT "ai_briefing_schedules_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_briefing_schedules" ADD CONSTRAINT "ai_briefing_schedules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_briefing_schedules" ADD CONSTRAINT "ai_briefing_schedules_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ai_briefings" ADD CONSTRAINT "ai_briefings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_briefings" ADD CONSTRAINT "ai_briefings_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_briefings" ADD CONSTRAINT "ai_briefings_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_briefings" ADD CONSTRAINT "ai_briefings_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "ai_briefing_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Ensure non-superuser application role exists for verifiable PostgreSQL RLS enforcement
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tracemind_app') THEN
    CREATE ROLE tracemind_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN NULL;
END
$$;

DO $$
BEGIN
  GRANT USAGE ON SCHEMA public TO tracemind_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_conversations", "ai_messages", "ai_briefings", "ai_briefing_schedules", "notifications" TO tracemind_app;
  GRANT SELECT ON TABLE "organizations", "users", "teams", "team_members", "roles" TO tracemind_app;
EXCEPTION
  WHEN insufficient_privilege THEN NULL;
END
$$;

-- Enable and force real Row-Level Security on AI Conversations, Messages, Briefings & Schedules
ALTER TABLE "ai_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_conversations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_conversations_owner_isolation ON "ai_conversations";
CREATE POLICY ai_conversations_owner_isolation ON "ai_conversations"
  USING (
    owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
    AND (
      current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
      OR organization_id IS NULL
      OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
    )
  )
  WITH CHECK (
    owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
    AND (
      current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
      OR organization_id IS NULL
      OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
    )
  );

ALTER TABLE "ai_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_messages" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_messages_owner_isolation ON "ai_messages";
CREATE POLICY ai_messages_owner_isolation ON "ai_messages"
  USING (
    EXISTS (
      SELECT 1 FROM "ai_conversations" c
      WHERE c.id = "ai_messages".conversation_id
        AND c.owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
        AND (
          current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
          OR c.organization_id IS NULL
          OR c.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "ai_conversations" c
      WHERE c.id = "ai_messages".conversation_id
        AND c.owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
        AND (
          current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
          OR c.organization_id IS NULL
          OR c.organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
        )
    )
  );

ALTER TABLE "ai_briefings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_briefings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_briefings_tenant_isolation ON "ai_briefings";
CREATE POLICY ai_briefings_tenant_isolation ON "ai_briefings"
  USING (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR (
      organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        current_setting('app.current_system_role', true) = 'ORGANIZATION_ADMIN'
        OR requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      )
    )
  )
  WITH CHECK (
    current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
    OR (
      organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        current_setting('app.current_system_role', true) = 'ORGANIZATION_ADMIN'
        OR requested_by_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
      )
    )
  );

ALTER TABLE "ai_briefing_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_briefing_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_briefing_schedules_owner_isolation ON "ai_briefing_schedules";
CREATE POLICY ai_briefing_schedules_owner_isolation ON "ai_briefing_schedules"
  USING (
    owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
    AND (
      current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
      OR organization_id IS NULL
      OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
    )
  )
  WITH CHECK (
    owner_user_id::text = NULLIF(current_setting('app.current_user_id', true), '')
    AND (
      current_setting('app.current_system_role', true) = 'SUPER_ADMIN'
      OR organization_id IS NULL
      OR organization_id::text = NULLIF(current_setting('app.current_organization_id', true), '')
    )
  );
