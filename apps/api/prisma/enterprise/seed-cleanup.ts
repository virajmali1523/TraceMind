import { existsSync, unlinkSync } from 'fs';
import { resolve } from 'path';
import { PrismaClient } from '@prisma/client';
import {
  assertSafeTargetDatabase,
  ENTERPRISE_PRISMA_DIR,
  loadSeedEnv,
  MANIFEST_FILE_PATH,
  CREDENTIALS_FILE_PATH,
  VERIFICATION_REPORT_PATH,
} from './seed-config';
import { readManifest } from './seed-manifest';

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

async function main() {
  loadSeedEnv();
  const argv = process.argv.slice(2);
  const dryRun = Boolean(hasArgFlag(argv, 'dry-run'));
  const confirmValue = hasArgFlag(argv, 'confirm');

  const target = assertSafeTargetDatabase(process.env.DATABASE_URL);
  const manifest = readManifest();

  if (!dryRun && confirmValue !== 'DELETE_ENTERPRISE_DATASET') {
    throw new Error(
      'Cleanup aborted: pass --confirm=DELETE_ENTERPRISE_DATASET (or --dry-run to preview) to delete strictly manifest-tracked synthetic entities.',
    );
  }

  console.log(
    `Enterprise Dataset Cleanup (${dryRun ? 'DRY RUN' : 'EXECUTING'}) on ${target.host}:${target.port}/${target.database}`,
  );
  console.log(`Manifest datasetVersion=${manifest.datasetVersion}, profile=${manifest.profile}`);

  const uploadBaseDir = resolve(
    process.env.STORAGE_LOCAL_DIR ?? resolve(ENTERPRISE_PRISMA_DIR, '../uploads'),
  );
  const allFiles = [
    ...manifest.files.evidenceStorageKeys,
    ...manifest.files.reportStorageKeys,
  ];

  if (dryRun) {
    console.log('Planned manifest-only deletions (existing pre-seed data will NOT be touched):');
    console.log(`  notifications: ${manifest.entityIds.notifications.length}`);
    console.log(`  activityEvents: ${manifest.entityIds.activityEvents.length}`);
    console.log(`  intelligenceReports: ${manifest.entityIds.intelligenceReports.length}`);
    console.log(`  aiBriefings: ${manifest.entityIds.aiBriefings.length}`);
    console.log(`  operationalRecommendations: ${manifest.entityIds.operationalRecommendations.length}`);
    console.log(`  operationalAnomalies: ${manifest.entityIds.operationalAnomalies.length}`);
    console.log(`  visitEvidences: ${manifest.entityIds.visitEvidences.length}`);
    console.log(`  visits: ${manifest.entityIds.visits.length}`);
    console.log(`  assignments: ${manifest.entityIds.assignments.length}`);
    console.log(`  attendance: ${manifest.entityIds.attendance.length}`);
    console.log(`  customers: ${manifest.entityIds.customers.length}`);
    console.log(`  teamMembers: ${manifest.entityIds.teamMembers.length}`);
    console.log(`  teams: ${manifest.entityIds.teams.length}`);
    console.log(`  auditLogs: ${manifest.entityIds.auditLogs.length}`);
    console.log(`  users: ${manifest.entityIds.users.length}`);
    console.log(`  roles: ${manifest.entityIds.roles.length}`);
    console.log(`  organizations: ${manifest.entityIds.organizations.length}`);
    console.log(`  stored files (evidence + reports): ${allFiles.length}`);
    return;
  }

  const prisma = new PrismaClient();
  try {
    const e = manifest.entityIds;

    const deletedSummary: Record<string, number> = {};
    deletedSummary.notifications = await deleteInBatches(e.notifications, (b) =>
      prisma.notification.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.activityEvents = await deleteInBatches(e.activityEvents, (b) =>
      prisma.activityEvent.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.intelligenceReports = await deleteInBatches(e.intelligenceReports, (b) =>
      prisma.intelligenceReport.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.aiBriefings = await deleteInBatches(e.aiBriefings, (b) =>
      prisma.aIBriefing.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.operationalRecommendations = await deleteInBatches(
      e.operationalRecommendations,
      (b) => prisma.operationalRecommendation.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.recommendationRuns = await deleteInBatches(e.recommendationRuns, (b) =>
      prisma.recommendationGenerationRun.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.operationalAnomalies = await deleteInBatches(e.operationalAnomalies, (b) =>
      prisma.operationalAnomaly.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.anomalyDetectionRuns = await deleteInBatches(e.anomalyDetectionRuns, (b) =>
      prisma.anomalyDetectionRun.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.visitEvidences = await deleteInBatches(e.visitEvidences, (b) =>
      prisma.visitEvidence.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.visits = await deleteInBatches(e.visits, (b) =>
      prisma.visit.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.assignments = await deleteInBatches(e.assignments, (b) =>
      prisma.assignment.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.attendance = await deleteInBatches(e.attendance, (b) =>
      prisma.attendance.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.customers = await deleteInBatches(e.customers, (b) =>
      prisma.customer.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.teamMembers = await deleteInBatches(e.teamMembers, (b) =>
      prisma.teamMember.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.teams = await deleteInBatches(e.teams, (b) =>
      prisma.team.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.auditLogs = await deleteInBatches(e.auditLogs, (b) =>
      prisma.auditLog.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.users = await deleteInBatches(e.users, (b) =>
      prisma.user.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.roles = await deleteInBatches(e.roles, (b) =>
      prisma.role.deleteMany({ where: { id: { in: b } } }),
    );
    deletedSummary.organizations = await deleteInBatches(e.organizations, (b) =>
      prisma.organization.deleteMany({ where: { id: { in: b } } }),
    );

    let removedFiles = 0;
    for (const fileKey of allFiles) {
      const absPath = resolve(uploadBaseDir, fileKey);
      if (existsSync(absPath)) {
        unlinkSync(absPath);
        removedFiles++;
      }
    }

    for (const localFile of [MANIFEST_FILE_PATH, CREDENTIALS_FILE_PATH, VERIFICATION_REPORT_PATH]) {
      if (existsSync(localFile)) {
        unlinkSync(localFile);
      }
    }

    console.log('Cleanup complete:', { ...deletedSummary, removedFiles });
  } finally {
    await prisma.$disconnect();
  }
}

void main();
