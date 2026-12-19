-- CreateEnum
CREATE TYPE "AIMessageRole" AS ENUM ('USER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "AIMessageStatus" AS ENUM ('PENDING', 'STREAMING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- DropIndex
DROP INDEX "attendance_punch_in_location_gix";

-- DropIndex
DROP INDEX "attendance_punch_out_location_gix";

-- DropIndex
DROP INDEX "customers_location_gix";

-- DropIndex
DROP INDEX "gps_points_location_gix";

-- DropIndex
DROP INDEX "organizations_hq_location_gix";

-- DropIndex
DROP INDEX "visits_check_in_location_gix";

-- DropIndex
DROP INDEX "visits_check_out_location_gix";

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "organization_id" UUID,
    "title" VARCHAR(160) NOT NULL,
    "role_at_creation" "SystemRole" NOT NULL,
    "scope_metadata" JSONB,
    "active_filters" JSONB,
    "summary_text" TEXT,
    "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "role" "AIMessageRole" NOT NULL,
    "status" "AIMessageStatus" NOT NULL DEFAULT 'COMPLETED',
    "content" TEXT NOT NULL,
    "request_id" VARCHAR(128),
    "idempotency_key" VARCHAR(128),
    "applied_filters" JSONB,
    "relevant_date_range" JSONB,
    "data_sources" JSONB,
    "structured_blocks" JSONB,
    "limitations" JSONB,
    "provider" VARCHAR(40),
    "model" VARCHAR(80),
    "prompt_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "total_tokens" INTEGER,
    "latency_ms" INTEGER,
    "error_code" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_conversations_owner_user_id_deleted_at_last_message_at_idx" ON "ai_conversations"("owner_user_id", "deleted_at", "last_message_at");

-- CreateIndex
CREATE INDEX "ai_conversations_organization_id_owner_user_id_deleted_at_idx" ON "ai_conversations"("organization_id", "owner_user_id", "deleted_at");

-- CreateIndex
CREATE INDEX "ai_messages_conversation_id_created_at_idx" ON "ai_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_messages_request_id_idx" ON "ai_messages"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_messages_conversation_id_idempotency_key_key" ON "ai_messages"("conversation_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
