-- Safe non-destructive migration for Role Hierarchy, Platform-level Super Admin,
-- and tenant-scoped TeamMember relationships.
-- Preserves all existing organizations, users, teams, and team memberships.

ALTER TABLE "users" ALTER COLUMN "organization_id" DROP NOT NULL;

ALTER TABLE "refresh_tokens" ALTER COLUMN "organization_id" DROP NOT NULL;

ALTER TABLE "team_members" ADD COLUMN "organization_id" UUID;

-- Backfill team_members.organization_id from parent teams
UPDATE "team_members" AS tm
SET "organization_id" = t."organization_id"
FROM "teams" AS t
WHERE tm."team_id" = t."id" AND tm."organization_id" IS NULL;

ALTER TABLE "team_members" ALTER COLUMN "organization_id" SET NOT NULL;

CREATE INDEX "team_members_organization_id_user_id_idx" ON "team_members"("organization_id", "user_id");
CREATE INDEX "team_members_organization_id_team_id_idx" ON "team_members"("organization_id", "team_id");

ALTER TABLE "team_members"
  ADD CONSTRAINT "team_members_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
