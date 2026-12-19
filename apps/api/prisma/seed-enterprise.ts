import { randomBytes } from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { PrismaClient, SystemRole } from '@prisma/client';
import {
  planAssignments,
  seedAssignments,
} from './enterprise/seed-assignments';
import {
  planAttendanceRecords,
  seedAttendanceRecords,
} from './enterprise/seed-attendance';
import {
  assertSafeTargetDatabase,
  CREDENTIALS_FILE_PATH,
  loadSeedEnv,
  MANIFEST_FILE_PATH,
  parseEnterpriseSeedArgs,
  VERIFICATION_REPORT_PATH,
} from './enterprise/seed-config';
import {
  planCustomers,
  seedCustomers,
} from './enterprise/seed-customers';
import {
  EnterpriseSeedManifest,
  writeManifest,
  writeSyntheticCredentials,
} from './enterprise/seed-manifest';
import {
  buildOrganizationBlueprints,
  seedOrganizations,
} from './enterprise/seed-organizations';
import { SeededRandom } from './enterprise/seed-random';
import { planOperationalScenarios } from './enterprise/seed-scenarios';
import {
  planTeams,
  seedTeamsAndMembers,
} from './enterprise/seed-teams';
import {
  planWorkforce,
  seedUsersAndRoles,
} from './enterprise/seed-users';
import { validateEnterpriseDataset } from './enterprise/seed-validation';
import {
  planVisitsAndEvidences,
  seedVisitsAndEvidences,
} from './enterprise/seed-visits';

async function collectTableCounts(prisma: PrismaClient): Promise<Record<string, number>> {
  const [
    organizations,
    roles,
    permissions,
    users,
    teams,
    teamMembers,
    customers,
    assignments,
    visits,
    visitEvidences,
    attendance,
    gpsPoints,
    activityEvents,
    notifications,
    auditLogs,
    aiConversations,
    aiMessages,
    aiBriefings,
    operationalAnomalies,
    anomalyDetectionRuns,
    operationalRecommendations,
    recommendationRuns,
    intelligenceReports,
  ] = await Promise.all([
    prisma.organization.count(),
    prisma.role.count(),
    prisma.permission.count(),
    prisma.user.count(),
    prisma.team.count(),
    prisma.teamMember.count(),
    prisma.customer.count(),
    prisma.assignment.count(),
    prisma.visit.count(),
    prisma.visitEvidence.count(),
    prisma.attendance.count(),
    prisma.gPSPoint.count(),
    prisma.activityEvent.count(),
    prisma.notification.count(),
    prisma.auditLog.count(),
    prisma.aIConversation.count(),
    prisma.aIMessage.count(),
    prisma.aIBriefing.count(),
    prisma.operationalAnomaly.count(),
    prisma.anomalyDetectionRun.count(),
    prisma.operationalRecommendation.count(),
    prisma.recommendationGenerationRun.count(),
    prisma.intelligenceReport.count(),
  ]);

  return {
    organizations,
    roles,
    permissions,
    users,
    teams,
    teamMembers,
    customers,
    assignments,
    visits,
    visitEvidences,
    attendance,
    gpsPoints,
    activityEvents,
    notifications,
    auditLogs,
    aiConversations,
    aiMessages,
    aiBriefings,
    operationalAnomalies,
    anomalyDetectionRuns,
    operationalRecommendations,
    recommendationRuns,
    intelligenceReports,
  };
}

async function main() {
  const startedAt = Date.now();
  loadSeedEnv();
  const config = parseEnterpriseSeedArgs(process.argv.slice(2));
  const targetDb = assertSafeTargetDatabase(process.env.DATABASE_URL);

  const prisma = new PrismaClient();

  try {
    console.log('=== TraceMind Enterprise Dataset Generator ===');
    console.log(
      `Target DB: postgresql://${targetDb.user}@${targetDb.host}:${targetDb.port}/${targetDb.database}`,
    );
    console.log(
      `Profile: ${config.profile} | Seed: ${config.seed} | History Days: ${config.historyDays} | DryRun: ${config.dryRun}`,
    );

    const livePreSeedCounts = await collectTableCounts(prisma);
    let preSeedCounts = livePreSeedCounts;
    if (existsSync(MANIFEST_FILE_PATH) && !config.dryRun) {
      try {
        const prev = JSON.parse(readFileSync(MANIFEST_FILE_PATH, 'utf8')) as EnterpriseSeedManifest;
        if (!prev.postSeedCounts && prev.preSeedCounts) {
          preSeedCounts = prev.preSeedCounts;
        }
      } catch {
        // Ignore corrupt prior partial manifest
      }
    }
    const existingRoleDistribution = await prisma.user.groupBy({
      by: ['roleId'],
      _count: { _all: true },
    });
    const roleMeta = await prisma.role.findMany({
      where: { id: { in: existingRoleDistribution.map((r) => r.roleId) } },
      select: { id: true, systemRole: true },
    });
    const roleById = new Map(roleMeta.map((r) => [r.id, r.systemRole ?? 'CUSTOM']));
    const existingByRole: Record<string, number> = {};
    for (const row of existingRoleDistribution) {
      const label = roleById.get(row.roleId) ?? 'CUSTOM';
      existingByRole[label] = (existingByRole[label] ?? 0) + row._count._all;
    }

    const seedPassword =
      process.env.ENTERPRISE_SEED_PASSWORD?.trim() ||
      `TmEnt_${randomBytes(6).toString('base64url')}!9`;

    const rng = new SeededRandom(config.seed);
    const orgs = buildOrganizationBlueprints(config);
    const workforce = planWorkforce(config, orgs, rng, seedPassword);
    const teams = planTeams(config, orgs, workforce.users);
    const customers = planCustomers(config, orgs, teams, rng);
    const scenarios = planOperationalScenarios(config, orgs, teams, workforce.users, customers);
    const attendance = planAttendanceRecords(config, orgs, teams, workforce.users, scenarios, rng);
    const assignments = planAssignments(
      config,
      orgs,
      teams,
      workforce.users,
      customers,
      scenarios,
      rng,
    );
    const { visits, evidences } = planVisitsAndEvidences(
      config,
      orgs,
      teams,
      workforce.users,
      customers,
      assignments,
      scenarios,
      rng,
    );

    const roleBreakdown = {
      SUPER_ADMIN: workforce.users.filter((u) => u.systemRole === SystemRole.SUPER_ADMIN).length,
      ORGANIZATION_ADMIN: workforce.users.filter(
        (u) => u.systemRole === SystemRole.ORGANIZATION_ADMIN,
      ).length,
      TEAM_LEADER: workforce.users.filter((u) => u.systemRole === SystemRole.TEAM_LEADER).length,
      FIELD_AGENT: workforce.users.filter((u) => u.systemRole === SystemRole.FIELD_AGENT).length,
    };

    console.log('\n=== Existing Database Baseline (Preserved Untouched) ===');
    console.log('Pre-seed counts:', preSeedCounts);
    console.log('Existing users by role:', existingByRole);

    console.log('\n=== Planned Synthetic Enterprise Dataset ===');
    console.log(`Organizations: ${orgs.length}`);
    for (const o of orgs) {
      const empTotal = o.teamEmployeeCounts.reduce((a, b) => a + b, 0);
      console.log(
        `  - ${o.name} (${o.industry}, ${o.regionLabel}): ${o.teamCount} teams, ${empTotal} field agents, ${o.customerCount} customers`,
      );
    }
    console.log(`Users to create: ${workforce.users.length}`, roleBreakdown);
    console.log(`Teams: ${teams.length}`);
    console.log(`Customers: ${customers.length}`);
    console.log(`Attendance records: ${attendance.length}`);
    console.log(`Assignments: ${assignments.length}`);
    console.log(`Visits: ${visits.length}`);
    console.log(`Visit Evidences (PNG files): ${evidences.length}`);
    console.log(`Scenario Verification Cases Planned: ${scenarios.expectations.length}`);

    if (config.dryRun) {
      console.log(
        `\n[DRY RUN] No database writes, files, or background jobs executed. Estimated live execution time: ~20-45 seconds.`,
      );
      return;
    }

    // Check if dataset slugs already exist cleanly (idempotency warning)
    const existingSlugs = await prisma.organization.findMany({
      where: { slug: { in: orgs.map((o) => o.slug) } },
      select: { slug: true },
    });
    if (existingSlugs.length > 0) {
      console.log(
        `Notice: ${existingSlugs.length} synthetic organization slug(s) already present (${existingSlugs.map((s) => s.slug).join(', ')}). Proceeding cleanly with skipDuplicates/upsert while preserving pre-existing data.`,
      );
    }

    console.log('\n[1/7] Seeding Organizations (with PostGIS HQ coordinates)...');
    const manifest: EnterpriseSeedManifest = {
      datasetVersion: config.datasetVersion,
      profile: config.profile,
      seed: config.seed,
      generatedAt: new Date().toISOString(),
      referenceDate: config.referenceDate.toISOString(),
      historyDays: config.historyDays,
      targetDatabase: targetDb,
      preSeedCounts,
      entityIds: {
        organizations: [],
        roles: [],
        users: [],
        teams: [],
        teamMembers: [],
        customers: [],
        attendance: [],
        assignments: [],
        visits: [],
        visitEvidences: [],
        activityEvents: [],
        notifications: [],
        auditLogs: [],
        anomalyRuleConfigs: [],
        anomalyDetectionRuns: [],
        operationalAnomalies: [],
        recommendationRuns: [],
        operationalRecommendations: [],
        aiBriefings: [],
        intelligenceReports: [],
      },
      files: {
        evidenceStorageKeys: [],
        reportStorageKeys: [],
      },
      scenarios: scenarios.expectations,
    };

    manifest.entityIds.organizations = await seedOrganizations(prisma, orgs, rng);
    writeManifest(manifest);

    console.log('[2/7] Seeding Roles, Permissions & Workforce Hierarchy...');
    const { createdRoleIds, createdUserIds } = await seedUsersAndRoles(prisma, workforce, orgs);
    manifest.entityIds.roles = createdRoleIds;
    manifest.entityIds.users = createdUserIds;
    writeManifest(manifest);
    writeSyntheticCredentials(workforce.credentials);

    console.log('[3/7] Seeding Teams & Team Memberships...');
    const { createdTeamIds, createdTeamMemberIds } = await seedTeamsAndMembers(prisma, teams);
    manifest.entityIds.teams = createdTeamIds;
    manifest.entityIds.teamMembers = createdTeamMemberIds;
    writeManifest(manifest);

    console.log('[4/7] Seeding Customers & Geographic Coordinates...');
    manifest.entityIds.customers = await seedCustomers(prisma, customers);
    writeManifest(manifest);

    console.log('[5/7] Seeding Historical Attendance, Assignments & Visits + Evidence PNGs...');
    manifest.entityIds.attendance = await seedAttendanceRecords(prisma, attendance);
    manifest.entityIds.assignments = await seedAssignments(prisma, assignments);
    const { visitIds, evidenceIds, evidenceFileKeys } = await seedVisitsAndEvidences(
      prisma,
      visits,
      evidences,
    );
    manifest.entityIds.visits = visitIds;
    manifest.entityIds.visitEvidences = evidenceIds;
    manifest.files.evidenceStorageKeys = evidenceFileKeys;
    writeManifest(manifest);

    console.log('[6/7] Seeding Activity Events & Seed Audit Trail...');
    const { seedActivityEventsAndAudit, runRealIntelligenceEngines } = await import(
      './enterprise/seed-operations'
    );
    const { activityEventIds, auditLogIds } = await seedActivityEventsAndAudit(
      prisma,
      config,
      orgs,
      workforce.users,
      customers,
      attendance,
      assignments,
      visits,
      rng,
    );
    manifest.entityIds.activityEvents = activityEventIds;
    manifest.entityIds.auditLogs = auditLogIds;
    writeManifest(manifest);

    if (!config.skipPostEngines) {
      console.log(
        '[7/7] Running Real Anomaly Detection, Recommendations, Briefings & Report Exporters...',
      );
      const engineResult = await runRealIntelligenceEngines(
        prisma,
        config,
        orgs,
        teams,
        workforce.users,
      );
      manifest.entityIds.anomalyDetectionRuns = engineResult.anomalyRunIds;
      manifest.entityIds.operationalAnomalies = engineResult.anomalyIds;
      manifest.entityIds.recommendationRuns = engineResult.recommendationRunIds;
      manifest.entityIds.operationalRecommendations = engineResult.recommendationIds;
      manifest.entityIds.aiBriefings = engineResult.briefingIds;
      manifest.entityIds.intelligenceReports = engineResult.reportIds;
      manifest.entityIds.notifications = engineResult.notificationIds;
      manifest.files.reportStorageKeys = engineResult.reportFileKeys;
    } else {
      console.log('[7/7] Skipped post-seed intelligence engines (--skip-post-engines).');
    }

    manifest.postSeedCounts = await collectTableCounts(prisma);
    writeManifest(manifest);

    if (!config.skipPostEngines) {
      const validation = await validateEnterpriseDataset(prisma, manifest);
      writeFileSync(VERIFICATION_REPORT_PATH, JSON.stringify(validation, null, 2), 'utf8');
      console.log(
        `Validation: ${validation.overallPassed ? 'PASSED' : 'FAILED'} (${validation.checks.filter((c) => c.passed).length}/${validation.checks.length} checks) | Rules triggered: ${validation.anomalyRuleCoverage.triggeredCount}/${validation.anomalyRuleCoverage.totalRules}`,
      );
      if (!validation.overallPassed) {
        for (const c of validation.checks.filter((x) => !x.passed)) {
          console.log(`  [FAIL] ${c.name}: ${c.details}`);
        }
      }
    }

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.log(`\nEnterprise seed completed in ${elapsedSec}s.`);
    console.log(`Manifest: ${MANIFEST_FILE_PATH}`);
    console.log(`Synthetic Credentials: ${CREDENTIALS_FILE_PATH}`);
    console.log('Post-seed counts:', manifest.postSeedCounts);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
