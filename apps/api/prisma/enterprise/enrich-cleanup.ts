import { existsSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { AnomalyStatus, PrismaClient, RecommendationStatus } from '@prisma/client';
import {
  ENRICHMENT_CREDENTIALS_PATH,
  ENRICHMENT_MANIFEST_PATH,
  ENRICHMENT_VERIFICATION_PATH,
  readEnrichmentManifest,
} from './enrich-manifest';
import { assertSafeTargetDatabase, ENTERPRISE_PRISMA_DIR, loadSeedEnv } from './seed-config';

function hasArgFlag(argv: string[], key: string): string | boolean {
  for (const token of argv) {
    if (token === `--${key}`) return true;
    if (token.startsWith(`--${key}=`)) return token.slice(key.length + 3);
  }
  return false;
}

async function deleteInBatches(
  ids: string[],
  deleter: (batchIds: string[]) => Promise<{ count: number }>,
): Promise<number> {
  let total = 0;
  const BATCH = 500;
  for (let i = 0; i < ids.length; i += BATCH) {
    const res = await deleter(ids.slice(i, i + BATCH));
    total += res.count;
  }
  return total;
}

async function withCleanupRls<T>(
  prisma: PrismaClient,
  fn: (tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    // Allow cleanup access to manifest-tracked rows via SUPER_ADMIN system role context
    await tx.$executeRawUnsafe(
      `SELECT set_config('app.current_user_id', '', true),
              set_config('app.current_organization_id', '', true),
              set_config('app.current_system_role', 'SUPER_ADMIN', true)`,
    );
    return fn(tx);
  });
}

async function main() {
  loadSeedEnv();
  const argv = process.argv.slice(2);
  const dryRun = Boolean(hasArgFlag(argv, 'dry-run'));
  const confirmValue = hasArgFlag(argv, 'confirm');

  const target = assertSafeTargetDatabase(process.env.DATABASE_URL);
  const manifest = readEnrichmentManifest();

  if (!dryRun && confirmValue !== 'DELETE_ENRICHMENT_DATASET') {
    throw new Error(
      'Cleanup aborted: pass --confirm=DELETE_ENRICHMENT_DATASET (or --dry-run to preview) to remove strictly enrichment-manifest-tracked entities.',
    );
  }

  console.log(
    `Enrichment Dataset Cleanup (${dryRun ? 'DRY RUN' : 'EXECUTING'}) on ${target.host}:${target.port}/${target.database}`,
  );
  console.log(`Manifest version=${manifest.enrichmentVersion}, executedAt=${manifest.executedAt}`);

  const uploadBaseDir = resolve(
    process.env.STORAGE_LOCAL_DIR ?? resolve(ENTERPRISE_PRISMA_DIR, '../uploads'),
  );
  const allFiles = [
    ...manifest.files.evidenceStorageKeys,
    ...manifest.files.reportStorageKeys,
  ];

  if (dryRun) {
    console.log('Dry-run entity counts slated for removal:');
    for (const [key, list] of Object.entries(manifest.entityIds)) {
      console.log(`  - ${key}: ${list.length}`);
    }
    console.log(`  - storage files on disk: ${allFiles.length}`);
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  try {
    const ids = manifest.entityIds;

    // 1. Revert anomaly & recommendation status transitions back to OPEN for pre-existing records
    await withCleanupRls(prisma, async (tx) => {
      if (ids.anomalyReviewEvents.length > 0) {
        const events = await tx.anomalyReviewEvent.findMany({
          where: { id: { in: ids.anomalyReviewEvents } },
          select: { anomalyId: true },
        });
        await tx.anomalyReviewEvent.deleteMany({ where: { id: { in: ids.anomalyReviewEvents } } });
        if (events.length > 0) {
          await tx.operationalAnomaly.updateMany({
            where: { id: { in: events.map((e) => e.anomalyId) } },
            data: {
              status: AnomalyStatus.OPEN,
              reviewedByUserId: null,
              reviewedAt: null,
              resolvedAt: null,
            },
          });
        }
      }

      if (ids.recommendationReviewEvents.length > 0) {
        const events = await tx.recommendationReviewEvent.findMany({
          where: { id: { in: ids.recommendationReviewEvents } },
          select: { recommendationId: true },
        });
        await tx.recommendationReviewEvent.deleteMany({
          where: { id: { in: ids.recommendationReviewEvents } },
        });
        if (events.length > 0) {
          await tx.operationalRecommendation.updateMany({
            where: { id: { in: events.map((e) => e.recommendationId) } },
            data: {
              status: RecommendationStatus.OPEN,
              reviewedByUserId: null,
              reviewedAt: null,
              implementedAt: null,
            },
          });
        }
      }
    });

    // 2. Delete RLS-scoped AI enrichment records
    await withCleanupRls(prisma, async (tx) => {
      await deleteInBatches(ids.aiUsageRecords, (batch) =>
        tx.aIUsageRecord.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.intelligenceReportFiles, (batch) =>
        tx.intelligenceReportFile.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.intelligenceReports, (batch) =>
        tx.intelligenceReport.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.intelligenceReportSchedules, (batch) =>
        tx.intelligenceReportSchedule.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.operationalRecommendations, (batch) =>
        tx.operationalRecommendation.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.recommendationRuns, (batch) =>
        tx.recommendationGenerationRun.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.operationalAnomalies, (batch) =>
        tx.operationalAnomaly.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.anomalyDetectionRuns, (batch) =>
        tx.anomalyDetectionRun.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.anomalyRuleConfigs, (batch) =>
        tx.anomalyRuleConfiguration.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.aiBriefings, (batch) =>
        tx.aIBriefing.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.aiBriefingSchedules, (batch) =>
        tx.aIBriefingSchedule.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.aiMessages, (batch) =>
        tx.aIMessage.deleteMany({ where: { id: { in: batch } } }),
      );
      await deleteInBatches(ids.aiConversations, (batch) =>
        tx.aIConversation.deleteMany({ where: { id: { in: batch } } }),
      );
    });

    // 3. Delete operational enrichment rows in FK-safe order
    await deleteInBatches(ids.notifications, (batch) =>
      prisma.notification.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.auditLogs, (batch) =>
      prisma.auditLog.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.activityEvents, (batch) =>
      prisma.activityEvent.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.visitEvidences, (batch) =>
      prisma.visitEvidence.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.visits, (batch) =>
      prisma.visit.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.assignments, (batch) =>
      prisma.assignment.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.attendance, (batch) =>
      prisma.attendance.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.customers, (batch) =>
      prisma.customer.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.teamMembers, (batch) =>
      prisma.teamMember.deleteMany({ where: { id: { in: batch } } }),
    );
    await deleteInBatches(ids.users, (batch) =>
      prisma.user.deleteMany({ where: { id: { in: batch } } }),
    );

    // 4. Delete files written on disk + manifest artifacts
    let filesDeleted = 0;
    for (const key of allFiles) {
      const abs = resolve(uploadBaseDir, key);
      if (existsSync(abs)) {
        unlinkSync(abs);
        filesDeleted += 1;
      }
    }
    for (const artifactPath of [
      ENRICHMENT_MANIFEST_PATH,
      ENRICHMENT_CREDENTIALS_PATH,
      ENRICHMENT_VERIFICATION_PATH,
    ]) {
      if (existsSync(artifactPath)) {
        unlinkSync(artifactPath);
      }
    }

    console.log(`Enrichment cleanup complete: removed ${filesDeleted} files and all manifest-tracked DB rows.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Enrichment cleanup failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
