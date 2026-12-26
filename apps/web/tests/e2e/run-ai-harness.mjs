import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockAiServer } from './mock-ai-server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');
const require = createRequire(path.join(ROOT, 'apps/api/package.json'));
const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');

const FIXTURES_PATH = '/tmp/tracemind-e2e-fixtures.json';
const MOCK_AI_PORT = Number(process.env.MOCK_AI_PORT || 8010);
const API_PORT = Number(process.env.HARNESS_API_PORT || 4010);
const WEB_PORT = Number(process.env.HARNESS_WEB_PORT || 3010);
const E2E_PREFIX = '[E2E_TMP]';

function loadRootEnv() {
  const envPath = path.join(ROOT, '.env');
  const map = {};
  if (!fs.existsSync(envPath)) return map;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map[trimmed.slice(0, eq).trim()] = val;
  }
  return map;
}

function runCommand(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      ...opts,
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`));
    });
    child.on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 45_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function seedFixtures(prisma) {
  const roles = await prisma.role.findMany();
  const byRole = new Map(roles.map((r) => [r.systemRole, r]));
  const passwordPlain = 'E2ePass#2026!';
  const passwordHash = await argon2.hash(passwordPlain, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const org = await prisma.organization.create({
    data: {
      name: `${E2E_PREFIX} Browser Realty`,
      slug: `e2e-tmp-realty-${Date.now()}`,
      industry: 'Real Estate',
      timezone: 'Asia/Kolkata',
      workdayStartHour: 9,
      workdayEndHour: 18,
      defaultGeofenceM: 150,
      isActive: true,
    },
  });

  const superAdmin = await prisma.user.create({
    data: {
      organizationId: null,
      roleId: byRole.get('SUPER_ADMIN').id,
      email: `e2e.tmp.sa.${Date.now()}@tracemind.local`,
      passwordHash,
      firstName: 'E2E',
      lastName: 'SuperAdmin',
      employeeCode: 'E2E-SA',
      status: 'ACTIVE',
    },
  });

  const orgAdmin = await prisma.user.create({
    data: {
      organizationId: org.id,
      roleId: byRole.get('ORGANIZATION_ADMIN').id,
      email: `e2e.tmp.org.${Date.now()}@tracemind.local`,
      passwordHash,
      firstName: 'E2E',
      lastName: 'OrgAdmin',
      employeeCode: 'E2E-OA',
      status: 'ACTIVE',
    },
  });

  const teamLeader = await prisma.user.create({
    data: {
      organizationId: org.id,
      roleId: byRole.get('TEAM_LEADER').id,
      email: `e2e.tmp.tl.${Date.now()}@tracemind.local`,
      passwordHash,
      firstName: 'E2E',
      lastName: 'TeamLeader',
      employeeCode: 'E2E-TL1',
      status: 'ACTIVE',
    },
  });

  const fieldAgent = await prisma.user.create({
    data: {
      organizationId: org.id,
      roleId: byRole.get('FIELD_AGENT').id,
      email: `e2e.tmp.emp1.${Date.now()}@tracemind.local`,
      passwordHash,
      firstName: 'E2E',
      lastName: 'FieldAgent',
      employeeCode: 'E2E-EMP1',
      status: 'ACTIVE',
    },
  });

  const teamAlpha = await prisma.team.create({
    data: {
      organizationId: org.id,
      name: `${E2E_PREFIX} Team Alpha`,
      leaderId: teamLeader.id,
    },
  });

  const teamBeta = await prisma.team.create({
    data: {
      organizationId: org.id,
      name: `${E2E_PREFIX} Team Beta`,
      leaderId: null,
    },
  });

  const teamGamma = await prisma.team.create({
    data: {
      organizationId: org.id,
      name: `${E2E_PREFIX} [E2E_AI_INVALID] Gamma`,
      leaderId: null,
    },
  });

  await prisma.teamMember.create({
    data: {
      organizationId: org.id,
      teamId: teamAlpha.id,
      userId: fieldAgent.id,
    },
  });

  const customer = await prisma.customer.create({
    data: {
      organizationId: org.id,
      name: `${E2E_PREFIX} Skyline Towers`,
      companyName: `${E2E_PREFIX} Skyline Corp`,
      phone: '+919900001122',
      addressLine1: 'Baner Road',
      city: 'Pune',
      geofenceRadiusM: 150,
    },
  });

  const today = new Date();
  for (let d = 1; d <= 4; d += 1) {
    const day = new Date(today.getTime() - d * 86400_000);
    day.setUTCHours(0, 0, 0, 0);
    await prisma.attendance.create({
      data: {
        organizationId: org.id,
        userId: fieldAgent.id,
        attendanceDate: day,
        status: d <= 3 ? 'LATE' : 'PRESENT',
        punchInAt: new Date(day.getTime() + 5 * 3600_000),
        punchOutAt: d === 4 ? null : new Date(day.getTime() + 13 * 3600_000),
        totalMinutes: d === 4 ? null : 480,
      },
    });
  }

  for (let v = 1; v <= 3; v += 1) {
    const checkIn = new Date(today.getTime() - v * 86400_000);
    await prisma.visit.create({
      data: {
        organizationId: org.id,
        agentId: fieldAgent.id,
        customerId: customer.id,
        status: 'CHECKED_OUT',
        verificationStatus: v <= 2 ? 'REJECTED' : 'VERIFIED',
        checkedInAt: checkIn,
        checkedOutAt: new Date(checkIn.getTime() + 3600_000),
      },
    });
  }

  await prisma.assignment.create({
    data: {
      organizationId: org.id,
      customerId: customer.id,
      assigneeId: fieldAgent.id,
      teamId: teamAlpha.id,
      createdById: orgAdmin.id,
      title: `${E2E_PREFIX} Overdue Site Inspection`,
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      dueAt: new Date(today.getTime() - 2 * 86400_000),
    },
  });

  const anomAlpha = await prisma.operationalAnomaly.create({
    data: {
      organizationId: org.id,
      teamId: teamAlpha.id,
      employeeId: fieldAgent.id,
      ruleCode: 'REPEATED_LATE_ATTENDANCE',
      ruleVersion: 1,
      category: 'ATTENDANCE',
      severity: 'HIGH',
      status: 'OPEN',
      detectionMethod: 'DETERMINISTIC_RULE',
      title: `${E2E_PREFIX} Repeated late attendance for Field Agent`,
      summary: 'Field Agent recorded 5 late check-ins across 8 attendance entries.',
      observationStart: new Date(today.getTime() - 14 * 86400_000),
      observationEnd: today,
      observedMetric: { lateCount: 5, recordedEntries: 8, unit: 'count' },
      baselineMetric: { threshold: 3, unit: 'count' },
      evidence: {
        sampleSize: 8,
        dates: ['2026-12-18', '2026-12-19', '2026-12-20'],
        attendanceIds: ['e2e-att-1', 'e2e-att-2'],
      },
      limitations: ['Leave and shift exception calendars are not modeled separately.'],
      fingerprint: `${org.id}:REPEATED_LATE_ATTENDANCE:employee:${fieldAgent.id}`,
      evidenceHash: 'e2e-hash-alpha-1',
      occurrenceCount: 2,
      firstDetectedAt: new Date(today.getTime() - 2 * 86400_000),
      lastDetectedAt: today,
    },
  });

  await prisma.operationalAnomaly.create({
    data: {
      organizationId: org.id,
      teamId: teamBeta.id,
      ruleCode: 'HIGH_MISSED_VISIT_RATE',
      ruleVersion: 1,
      category: 'VISITS',
      severity: 'MEDIUM',
      status: 'OPEN',
      detectionMethod: 'DETERMINISTIC_RULE',
      title: `${E2E_PREFIX} High missed visit rate in Team Beta`,
      summary: 'Team Beta missed 35% of scheduled customer visits.',
      observationStart: new Date(today.getTime() - 7 * 86400_000),
      observationEnd: today,
      observedMetric: { missedCount: 7, missedRatePercent: 35, unit: 'percent' },
      baselineMetric: { maxMissedRatePercent: 20, unit: 'percent' },
      evidence: { sampleSize: 20, missedVisitIds: ['e2e-visit-1'] },
      limitations: ['Customer-initiated reschedules without CANCELLED status may appear as missed.'],
      fingerprint: `${org.id}:HIGH_MISSED_VISIT_RATE:team:${teamBeta.id}`,
      evidenceHash: 'e2e-hash-beta-1',
      occurrenceCount: 1,
      firstDetectedAt: today,
      lastDetectedAt: today,
    },
  });

  await prisma.operationalRecommendation.createMany({
    data: [
      {
        organizationId: org.id,
        teamId: teamAlpha.id,
        employeeId: fieldAgent.id,
        sourceAnomalyId: anomAlpha.id,
        ruleCode: 'REVIEW_REPEATED_LATE_ATTENDANCE',
        ruleVersion: 1,
        category: 'ATTENDANCE',
        priority: 'HIGH',
        status: 'OPEN',
        title: `${E2E_PREFIX} Review Repeated Late Attendance: E2E FieldAgent`,
        summary:
          'E2E FieldAgent recorded 5 late check-ins across 8 entries. Suggested review focus: confirm first-stop travel buffers.',
        suggestedActions: [
          'Confirm first-stop territory distance vs workday start hour with the team leader.',
          'Verify whether mobile check-in connectivity delayed punch-in timestamps.',
        ],
        evidence: {
          suggestedActionType: 'SCHEDULE_AND_SHIFT_REVIEW',
          sourceAnomalyId: anomAlpha.id,
          sourceAnomalyRuleCode: 'REPEATED_LATE_ATTENDANCE',
          sourceAnomalySeverity: 'HIGH',
          occurrenceCount: 2,
          metricReferences: [
            {
              metricKey: 'lateCount',
              label: 'Late Check-Ins',
              observedValue: 5,
              baselineOrThreshold: 3,
              unit: 'count',
              scopeLabel: 'E2E FieldAgent',
              periodStart: '2026-12-07',
              periodEnd: '2026-12-21',
            },
          ],
          sourceEvidence: { sampleSize: 8, dates: ['2026-12-18', '2026-12-19', '2026-12-20'] },
        },
        evidenceVersion: 2,
        evidenceHash: 'e2e-rec-hash-alpha-1',
        limitations: ['Leave calendars are not stored separately.'],
        reportingPeriodStart: new Date(today.getTime() - 14 * 86400_000),
        reportingPeriodEnd: today,
        fingerprint: `${org.id}:REVIEW_REPEATED_LATE_ATTENDANCE:employee:${fieldAgent.id}`,
        firstGeneratedAt: new Date(today.getTime() - 2 * 86400_000),
        lastEvaluatedAt: today,
        expiresAt: new Date(today.getTime() + 14 * 86400_000),
      },
      {
        organizationId: org.id,
        teamId: teamBeta.id,
        customerId: customer.id,
        sourceAnomalyId: null,
        ruleCode: 'REVIEW_MISSED_CUSTOMER_ENGAGEMENTS',
        ruleVersion: 1,
        category: 'CUSTOMERS',
        priority: 'MEDIUM',
        status: 'OPEN',
        title: `${E2E_PREFIX} Review missed customer engagements in Team Beta`,
        summary: 'Team Beta recorded missed customer visits and overdue assignments across the active 14-day window.',
        suggestedActions: [
          'Review missed visit reasons and reassign coverage where needed.',
          'Confirm follow-up assignment deadlines with the customer desk.',
        ],
        evidence: {
          suggestedActionType: 'CUSTOMER_FOLLOWUP_SCHEDULING',
          sampleSize: 4,
          missedVisitIds: ['e2e-visit-1', 'e2e-visit-2'],
          overdueAssignmentIds: ['e2e-asn-1'],
          metricReferences: [
            {
              metricKey: 'missedScheduledVisits',
              label: 'Missed/Overdue Scheduled Visits',
              observedValue: 3,
              baselineOrThreshold: 2,
              unit: 'count',
              scopeLabel: 'Team Beta',
              periodStart: '2026-12-07',
              periodEnd: '2026-12-21',
            },
          ],
        },
        evidenceVersion: 1,
        evidenceHash: 'e2e-rec-hash-beta-1',
        limitations: ['Evaluated strictly from scheduled visits and due-dated assignments.'],
        reportingPeriodStart: new Date(today.getTime() - 14 * 86400_000),
        reportingPeriodEnd: today,
        fingerprint: `${org.id}:REVIEW_MISSED_CUSTOMER_ENGAGEMENTS:team:${teamBeta.id}`,
        firstGeneratedAt: today,
        lastEvaluatedAt: today,
        expiresAt: new Date(today.getTime() + 14 * 86400_000),
      },
    ],
  });

  const failedTeamAlphaReport = await prisma.intelligenceReport.create({
    data: {
      reportType: 'ATTENDANCE',
      generationMode: 'ON_DEMAND',
      scopeType: 'TEAM',
      cadence: 'WEEKLY',
      organizationId: org.id,
      teamId: teamAlpha.id,
      requestedByUserId: teamLeader.id,
      title: `${E2E_PREFIX} Failed Team Alpha Attendance Report`,
      periodStart: new Date(today.getTime() - 7 * 86400_000),
      periodEnd: today,
      periodStartKey: new Date(today.getTime() - 7 * 86400_000).toISOString().slice(0, 10),
      periodEndKey: today.toISOString().slice(0, 10),
      isPartialPeriod: false,
      timezone: org.timezone,
      cacheKey: `e2e-failed-report-${Date.now()}`,
      generationStatus: 'FAILED',
      errorCode: 'SIMULATED_WORKER_TIMEOUT',
      errorMessage: 'Simulated transient timeout before retry.',
      expiresAt: new Date(today.getTime() + 7 * 86400_000),
    },
  });

  const fixtures = {
    orgId: org.id,
    teamAlphaId: teamAlpha.id,
    teamBetaId: teamBeta.id,
    teamGammaId: teamGamma.id,
    customerId: customer.id,
    fieldAgentId: fieldAgent.id,
    failedTeamAlphaReportId: failedTeamAlphaReport.id,
    password: passwordPlain,
    users: {
      superAdmin: { id: superAdmin.id, email: superAdmin.email },
      orgAdmin: { id: orgAdmin.id, email: orgAdmin.email },
      teamLeader: { id: teamLeader.id, email: teamLeader.email },
      fieldAgent: { id: fieldAgent.id, email: fieldAgent.email },
    },
  };
  fs.writeFileSync(FIXTURES_PATH, JSON.stringify(fixtures, null, 2));
  return fixtures;
}

async function sweepResidualE2E(prisma) {
  const staleOrgs = await prisma.organization.findMany({
    where: { name: { startsWith: E2E_PREFIX } },
    select: { id: true },
  });
  const staleUsers = await prisma.user.findMany({
    where: { email: { startsWith: 'e2e.tmp.' } },
    select: { id: true },
  });
  const orgIds = staleOrgs.map((o) => o.id);
  const userIds = staleUsers.map((u) => u.id);
  if (orgIds.length === 0 && userIds.length === 0) return;
  await prisma.$transaction([
    prisma.aIUsageRecord.deleteMany({ where: { OR: [{ organizationId: { in: orgIds } }, { userId: { in: userIds } }] } }),
    prisma.intelligenceReport.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.intelligenceReportSchedule.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.operationalRecommendation.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.recommendationGenerationRun.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.operationalAnomaly.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.anomalyDetectionRun.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.anomalyRuleConfiguration.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.aIBriefing.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.aIBriefingSchedule.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.aIConversation.deleteMany({ where: { OR: [{ organizationId: { in: orgIds } }, { ownerUserId: { in: userIds } }] } }),
    prisma.notification.deleteMany({ where: { OR: [{ organizationId: { in: orgIds } }, { userId: { in: userIds } }] } }),
    prisma.auditLog.deleteMany({ where: { OR: [{ organizationId: { in: orgIds } }, { actorId: { in: userIds } }] } }),
    prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }),
    prisma.assignment.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.visit.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.attendance.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.customer.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.teamMember.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.team.deleteMany({ where: { organizationId: { in: orgIds } } }),
    prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    prisma.organization.deleteMany({ where: { id: { in: orgIds } } }),
  ]);
  for (const orgId of orgIds) {
    fs.rmSync(path.join(ROOT, 'apps/api/uploads/reports', orgId), { recursive: true, force: true });
  }
}

async function cleanupFixtures(prisma) {
  await sweepResidualE2E(prisma);
  if (fs.existsSync(FIXTURES_PATH)) fs.rmSync(FIXTURES_PATH, { force: true });
}

async function main() {
  const rootEnv = loadRootEnv();
  const dbUrl =
    process.env.DATABASE_URL ||
    rootEnv.DATABASE_URL ||
    'postgresql://tracemind:tracemind_dev_password@localhost:5432/tracemind_db?schema=public';
  const dbParsed = new URL(dbUrl);
  const tmpRoleName = 'e2e_tmp_runtime';
  const tmpRolePass = 'e2e_tmp_runtime_pass_2026';
  const runtimeUrl = `postgresql://${tmpRoleName}:${tmpRolePass}@${dbParsed.hostname}:${dbParsed.port || 5432}${dbParsed.pathname}?schema=public`;

  const specArgs = process.argv.slice(2);
  const specsToRun =
    specArgs.length > 0
      ? specArgs
      : [
          'tests/e2e/auth-and-intelligence.spec.ts',
          'tests/e2e/ask-tracemind.spec.ts',
          'tests/e2e/operational-briefings.spec.ts',
        ];

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  let mockServer;
  let apiProc;
  let webProc;

  try {
    await sweepResidualE2E(prisma);
    await prisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${tmpRoleName}') THEN
          CREATE ROLE ${tmpRoleName} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${tmpRolePass}';
        ELSE
          ALTER ROLE ${tmpRoleName} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${tmpRolePass}';
        END IF;
        GRANT tracemind_app TO ${tmpRoleName};
      END $$;
    `);

    mockServer = await startMockAiServer(MOCK_AI_PORT);
    await seedFixtures(prisma);

    if (process.env.HARNESS_SKIP_BUILD !== 'true') {
      await runCommand(path.join(ROOT, 'apps/api/node_modules/.bin/nest'), ['build'], {
        cwd: path.join(ROOT, 'apps/api'),
      });

      await runCommand(
        path.join(ROOT, 'apps/web/node_modules/.bin/next'),
        ['build', '--webpack'],
        {
          cwd: path.join(ROOT, 'apps/web'),
          env: {
            ...process.env,
            NODE_ENV: 'production',
            NEXT_DIST_DIR: '.next-e2e',
            NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}/api/v1`,
            NEXT_PUBLIC_WS_URL: `http://localhost:${API_PORT}`,
          },
        },
      );
    }

    const apiEnv = {
      ...process.env,
      ...rootEnv,
      NODE_ENV: 'development',
      API_PORT: String(API_PORT),
      WEB_URL: `http://localhost:${WEB_PORT}`,
      CORS_ORIGINS: `http://localhost:${WEB_PORT}`,
      COOKIE_DOMAIN: 'localhost',
      COOKIE_SECURE: 'false',
      DATABASE_URL: dbUrl,
      RUNTIME_DATABASE_URL: runtimeUrl,
      AI_ENABLED: 'true',
      AI_SERVICE_URL: `http://127.0.0.1:${MOCK_AI_PORT}`,
      AI_INTERNAL_SERVICE_TOKEN: 'e2e-internal-service-token-32chars-min',
      AI_EXECUTION_CONTEXT_SECRET: 'e2e-execution-context-secret-32-chars-min',
      AI_BRIEFING_SCHEDULER_ENABLED: 'false',
      AI_ANOMALY_SCHEDULER_ENABLED: 'false',
      AI_RECOMMENDATION_SCHEDULER_ENABLED: 'false',
      AI_REPORT_SCHEDULER_ENABLED: 'false',
    };

    apiProc = spawn('node', ['dist/main.js'], {
      cwd: path.join(ROOT, 'apps/api'),
      env: apiEnv,
      stdio: 'pipe',
    });
    apiProc.stdout.on('data', (d) => process.stdout.write(`[API-HARNESS] ${d}`));
    apiProc.stderr.on('data', (d) => process.stderr.write(`[API-HARNESS-ERR] ${d}`));

    await waitForHttp(`http://localhost:${API_PORT}/api/v1/health`, 30_000);

    webProc = spawn(
      path.join(ROOT, 'apps/web/node_modules/.bin/next'),
      ['start', '-p', String(WEB_PORT)],
      {
        cwd: path.join(ROOT, 'apps/web'),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          NEXT_DIST_DIR: '.next-e2e',
          NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}/api/v1`,
          NEXT_PUBLIC_WS_URL: `http://localhost:${API_PORT}`,
        },
        stdio: 'pipe',
      },
    );
    webProc.stderr.on('data', (d) => process.stderr.write(`[WEB-HARNESS-ERR] ${d}`));

    await waitForHttp(`http://localhost:${WEB_PORT}/login`, 30_000);

    await runCommand(
      path.join(ROOT, 'apps/web/node_modules/.bin/playwright'),
      ['test', ...specsToRun],
      {
        cwd: path.join(ROOT, 'apps/web'),
        env: {
          ...process.env,
          PLAYWRIGHT_BASE_URL: `http://localhost:${WEB_PORT}`,
          PLAYWRIGHT_FIXTURES_PATH: FIXTURES_PATH,
        },
      },
    );
  } finally {
    if (webProc && !webProc.killed) webProc.kill('SIGTERM');
    if (apiProc && !apiProc.killed) apiProc.kill('SIGTERM');
    if (mockServer) await new Promise((r) => mockServer.close(() => r()));
    await cleanupFixtures(prisma);
    await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS ${tmpRoleName};`).catch(() => {});
    await prisma.$disconnect();
    fs.rmSync(path.join(ROOT, 'apps/web/.next-e2e'), { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
