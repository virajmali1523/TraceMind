import { PrismaClient } from '@prisma/client';
import { executeEnrichmentPlan } from './enterprise/enrich-executor';
import { writeEnrichmentVerification } from './enterprise/enrich-manifest';
import {
  buildEnrichmentPlan,
  ENRICHMENT_PROVENANCE,
  ENRICHMENT_VERSION,
} from './enterprise/enrich-planner';
import { validateEnrichmentDataset } from './enterprise/enrich-validation';
import { assertSafeTargetDatabase, loadSeedEnv } from './enterprise/seed-config';

function hasArg(argv: string[], flag: string): string | boolean {
  for (const token of argv) {
    if (token === `--${flag}`) return true;
    if (token.startsWith(`--${flag}=`)) return token.slice(flag.length + 3);
  }
  return false;
}

async function main() {
  loadSeedEnv();
  const argv = process.argv.slice(2);
  const executeMode = Boolean(hasArg(argv, 'execute'));
  const dryRun = Boolean(hasArg(argv, 'dry-run')) || !executeMode;
  const confirmToken = hasArg(argv, 'confirm');

  const target = assertSafeTargetDatabase(process.env.DATABASE_URL);
  const prisma = new PrismaClient();
  await prisma.$connect();

  try {
    const plan = await buildEnrichmentPlan(prisma, new Date());

    if (dryRun) {
      console.log('======================================================================');
      console.log(`TraceMind Enterprise Data Enrichment — DRY RUN (${ENRICHMENT_VERSION})`);
      console.log(`Target Database : ${target.host}:${target.port}/${target.database}`);
      console.log(`Provenance Tag  : ${ENRICHMENT_PROVENANCE}`);
      console.log('Mode            : READ-ONLY SIMULATION (ZERO DB OR DISK MUTATIONS)');
      console.log('======================================================================');
      console.log('\nPlanned Entity Counts & Projected Final Totals Across All 35 Tables:');
      const sortedTables = Object.keys(plan.baselineCounts).sort();
      for (const tbl of sortedTables) {
        const base = plan.baselineCounts[tbl] ?? 0;
        const add = plan.plannedAdditionsByTable[tbl] ?? 0;
        const fin = plan.projectedFinalByTable[tbl] ?? base;
        console.log(
          `  ${tbl.padEnd(32)} | base=${String(base).padStart(6)} | +add=${String(add).padStart(5)} | final=${String(fin).padStart(6)}`,
        );
      }

      const evidenceFormatCounts = plan.visitEvidences.reduce<Record<string, number>>((acc, e) => {
        acc[e.mimeType] = (acc[e.mimeType] ?? 0) + 1;
        return acc;
      }, {});
      const attNullCoords = plan.attendance.length;
      const visitNullCoords = plan.visits.length;
      const custNullCoords = plan.customers.length;

      console.log('\nEnrichment Details & Zero-Location Verification:');
      console.log(`  - New Users (+${plan.users.length}) & Team Members (+${plan.teamMembers.length}):`);
      for (const u of plan.users) {
        console.log(`      • ${u.organizationSlug} | ${u.systemRole} | ${u.status} | ${u.email}`);
      }
      console.log(`  - Non-location Customers: +${custNullCoords} (100% null lat/lng/location)`);
      console.log(`  - Non-location Attendance: +${attNullCoords} (100% null punchIn/punchOut lat/lng)`);
      console.log(`  - Non-location Assignments: +${plan.assignments.length}`);
      console.log(`  - Non-location Visits: +${visitNullCoords} (100% null coords, isWithinGeofence=false)`);
      console.log(`  - Multi-format Visit Evidence: +${plan.visitEvidences.length} (${JSON.stringify(evidenceFormatCounts)})`);
      console.log(`  - Anomaly Rule Configs: +${plan.anomalyRuleConfigs.length} (REPEATED_GEOFENCE_VERIFICATION_FAILURE disabled on Apex & Summit)`);
      console.log(`  - Schedules (disabled=true, non-PLATFORM): +${plan.briefingSchedules.length} briefing, +${plan.reportSchedules.length} report`);
      console.log(`  - Notifications: +${plan.notifications.length} (includes 4 SA governance notifications with organizationId=null)`);
      console.log(`  - Activity Events: +${plan.activityEvents.length} (90-day timeline, 12 event types)`);
      console.log(`  - Audit Logs: +${plan.auditLogs.length}`);
      console.log(`  - Ask TraceMind: +${plan.conversations.length} conversations (OA + TL only, 0 SUPER_ADMIN), +${plan.conversations.reduce((s, c) => s + c.messages.length, 0)} messages`);
      console.log(`  - Review Events Planned: +${plan.anomalyReviews.length} anomaly_review_events (incl. DISMISSED), +${plan.recommendationReviews.length} recommendation_review_events (incl. DISMISSED)`);
      console.log(`  - Real Engine Targets (AI_ENABLED=false): ${plan.engineTargets.anomalyOrgIds.length} anomaly/rec org runs, ${plan.engineTargets.briefingTargets.length} briefings, ${plan.engineTargets.reportTargets.length} reports (${plan.engineTargets.estimatedEngineAdditions.intelligenceReportFiles} files)`);
      console.log('\nDry-run finished cleanly. Zero database writes performed.');
      return;
    }

    if (confirmToken !== 'ENRICH_LOCAL_DEV_DB') {
      throw new Error(
        'Execution refused: pass --execute --confirm=ENRICH_LOCAL_DEV_DB after reviewing dry-run & backup.',
      );
    }

    const startMs = Date.now();
    const { manifest, evidenceBytesWritten } = await executeEnrichmentPlan(prisma, plan, target);
    const validation = await validateEnrichmentDataset(prisma, manifest);
    writeEnrichmentVerification(validation);

    console.log(`Enrichment execution completed in ${Date.now() - startMs} ms.`);
    console.log(`Evidence files written: ${manifest.files.evidenceStorageKeys.length} (${evidenceBytesWritten} bytes).`);
    console.log(`Report files written: ${manifest.files.reportStorageKeys.length}.`);
    console.log(`Validation passed: ${validation.overallPassed}`);
    for (const c of validation.checks) {
      console.log(`  [${c.passed ? 'PASS' : 'FAIL'}] ${c.name}: ${c.details}`);
    }
    if (!validation.overallPassed) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Enrichment script failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
