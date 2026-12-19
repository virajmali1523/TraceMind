# TraceMind Backup, Recovery & Data Retention Guide

## 1. Automated Recovery & Retention Maintenance (`AIRecoveryService`)

`AIRecoveryService` executes at API startup (outside `test`) and every 10 minutes thereafter under a `SYSTEM_SCHEDULER` RLS scope:
- Marks stalled `AIMessage` records (`PENDING`/`STREAMING` older than 15 minutes) as `FAILED`.
- Marks stalled `AIBriefing`, `IntelligenceReport`, `AnomalyDetectionRun`, and `RecommendationGenerationRun` rows (`QUEUED`/`GENERATING`/`RUNNING` past stale thresholds) as `FAILED` with explicit `RECOVERY_STALE_TIMEOUT` error codes.
- Applies configured retention policies without altering or deleting immutable operational `AuditLog` entries:
  - Soft-deleted `AIConversation` cleanup (`AI_CONVERSATION_RETENTION_DAYS`, default `90`)
  - `AIUsageRecord` pruning (`AI_USAGE_RETENTION_DAYS`, default `180`)
  - Expired `IntelligenceReport` & `IntelligenceReportFile` cleanup (deleting associated local or S3 report artifacts)
  - Expired `OperationalRecommendation` cleanup beyond TTL + grace window.

## 2. Logical PostgreSQL Backup (`pg_dump`)

Execute compressed custom-format dumps using the migration/backup role (`DATABASE_URL`):

```bash
pg_dump -h <host> -U tracemind -d tracemind_db -Fc -Z 6 > tracemind_$(date -u +%Y%m%dT%H%M%SZ).dump
```

Redis AOF persistence (`--appendonly yes` on `tracemind_redisdata`) retains rate/lock state; BullMQ queues automatically re-hydrate from scheduled cron sweeps on restart. Report artifacts in S3 (`STORAGE_DRIVER=s3`) should use bucket versioning and cross-region replication.

## 3. Isolated Restore & Verification Procedure

Always restore backups into a staging/isolated database first:

```bash
createdb -h <host> -U tracemind -O tracemind tracemind_restore_verify
pg_restore -h <host> -U tracemind -d tracemind_restore_verify --no-owner --role=tracemind <dump_file>
```

Verify post-restore invariants before cutover:
1. Applied Prisma migrations count matches production (`SELECT COUNT(*) FROM _prisma_migrations;`, currently 8 migrations).
2. All 15 AI tables retain `ENABLE` + `FORCE ROW LEVEL SECURITY` (`SELECT COUNT(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relforcerowsecurity=true;`, expected `15`).
3. Re-run `./infrastructure/scripts/setup-runtime-db-role.sh` if restoring to a fresh PostgreSQL cluster without the `tracemind_app` role.
4. Run `SELECT * FROM ai_conversations` under `tracemind_app` without transaction GUCs to confirm zero rows leak.

## 4. Verified Restore Drill Result

An isolated `pg_dump -Fc -Z 6` (418 KB) -> `pg_restore` into `tracemind_restore_test` -> schema/RLS SQL verification -> `DROP DATABASE tracemind_restore_test` drill completed cleanly with `8` applied migrations and `15` `relforcerowsecurity=true` tables verified.
