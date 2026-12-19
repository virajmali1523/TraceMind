import { existsSync } from 'fs';
import { resolve } from 'path';
import { PrismaClient, SystemRole } from '@prisma/client';
import { ANOMALY_RULE_CODES } from '../../src/modules/intelligence/anomaly-rule-registry';
import { ENTERPRISE_PRISMA_DIR } from './seed-config';
import { EnterpriseSeedManifest } from './seed-manifest';

export interface ValidationCheckResult {
  name: string;
  passed: boolean;
  details: string;
}

export interface AskTraceMindBaselineFact {
  id: string;
  role: string;
  organizationName: string;
  question: string;
  expectedFacts: Record<string, string | number>;
}

export interface EnterpriseValidationSummary {
  validatedAt: string;
  overallPassed: boolean;
  checks: ValidationCheckResult[];
  anomalyRuleCoverage: {
    totalRules: number;
    triggeredCount: number;
    triggeredRules: string[];
    missingRules: string[];
  };
  scenarioExpectationResults: Array<{
    entityType: string;
    entityId: string;
    profile: string;
    passed: boolean;
    details: string;
  }>;
  askTraceMindBaselines: AskTraceMindBaselineFact[];
}

export async function validateEnterpriseDataset(
  prisma: PrismaClient,
  manifest: EnterpriseSeedManifest,
): Promise<EnterpriseValidationSummary> {
  const checks: ValidationCheckResult[] = [];
  const orgIds = manifest.entityIds.organizations;

  // 1. Relational integrity & zero cross-org leakage checks
  const crossOrgTeamMembers = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM team_members tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.organization_id != u.organization_id`,
  );
  const crossTeamCount = Number(crossOrgTeamMembers[0]?.cnt ?? 0);
  checks.push({
    name: 'team_members_organization_isolation',
    passed: crossTeamCount === 0,
    details: `${crossTeamCount} cross-organization team memberships found`,
  });

  const crossOrgVisits = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM visits v
     JOIN customers c ON c.id = v.customer_id
     JOIN users u ON u.id = v.agent_id
     WHERE v.organization_id != c.organization_id OR v.organization_id != u.organization_id`,
  );
  const crossVisitCount = Number(crossOrgVisits[0]?.cnt ?? 0);
  checks.push({
    name: 'visits_organization_isolation',
    passed: crossVisitCount === 0,
    details: `${crossVisitCount} cross-organization visit links found`,
  });

  // 2. Chronological integrity checks
  const invalidAttendanceTimes = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM attendance
     WHERE punch_in_at IS NOT NULL AND punch_out_at IS NOT NULL AND punch_out_at <= punch_in_at`,
  );
  const badAttCount = Number(invalidAttendanceTimes[0]?.cnt ?? 0);
  checks.push({
    name: 'attendance_chronological_integrity',
    passed: badAttCount === 0,
    details: `${badAttCount} attendance rows with punch_out_at <= punch_in_at`,
  });

  const invalidVisitTimes = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM visits
     WHERE checked_in_at IS NOT NULL AND checked_out_at IS NOT NULL AND checked_out_at <= checked_in_at`,
  );
  const badVisitCount = Number(invalidVisitTimes[0]?.cnt ?? 0);
  checks.push({
    name: 'visit_chronological_integrity',
    passed: badVisitCount === 0,
    details: `${badVisitCount} visits with checked_out_at <= checked_in_at`,
  });

  // 3. PostGIS spatial columns populated
  const missingCustomerGeo = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM customers WHERE organization_id = ANY($1::uuid[]) AND location IS NULL`,
    orgIds,
  );
  checks.push({
    name: 'customers_postgis_populated',
    passed: Number(missingCustomerGeo[0]?.cnt ?? 0) === 0,
    details: `${Number(missingCustomerGeo[0]?.cnt ?? 0)} enterprise customers missing PostGIS location`,
  });

  // 4. Report and Evidence files exist on local storage
  const uploadBaseDir = resolve(
    process.env.STORAGE_LOCAL_DIR ?? resolve(ENTERPRISE_PRISMA_DIR, '../uploads'),
  );
  const missingEvidenceFiles = manifest.files.evidenceStorageKeys.filter(
    (k) => !existsSync(resolve(uploadBaseDir, k)),
  );
  checks.push({
    name: 'visit_evidence_files_present',
    passed: missingEvidenceFiles.length === 0,
    details: `${manifest.files.evidenceStorageKeys.length - missingEvidenceFiles.length}/${manifest.files.evidenceStorageKeys.length} evidence files verified on disk`,
  });

  const missingReportFiles = manifest.files.reportStorageKeys.filter(
    (k) => !existsSync(resolve(uploadBaseDir, k)),
  );
  checks.push({
    name: 'report_export_files_present',
    passed: manifest.files.reportStorageKeys.length > 0 && missingReportFiles.length === 0,
    details: `${manifest.files.reportStorageKeys.length - missingReportFiles.length}/${manifest.files.reportStorageKeys.length} exported PDF/XLSX/CSV files verified on disk`,
  });

  // 5. Anomaly rule coverage across all 17 rules
  const triggeredRows = await prisma.operationalAnomaly.findMany({
    where: { organizationId: { in: orgIds } },
    select: {
      ruleCode: true,
      teamId: true,
      employeeId: true,
      customerId: true,
      organizationId: true,
      status: true,
    },
  });

  const triggeredRules = Array.from(new Set(triggeredRows.map((r) => r.ruleCode)));
  const missingRules = ANOMALY_RULE_CODES.filter((code) => !triggeredRules.includes(code));
  checks.push({
    name: 'all_17_anomaly_rules_covered',
    passed: missingRules.length === 0,
    details: `${triggeredRules.length}/${ANOMALY_RULE_CODES.length} rules triggered${missingRules.length > 0 ? `; missing: ${missingRules.join(', ')}` : ''}`,
  });

  // 6. Scenario expectation verification (triggers & negative controls)
  const triggeredByEntity = new Map<string, Set<string>>();
  for (const r of triggeredRows) {
    const scopeKey = r.customerId
      ? `CUSTOMER:${r.customerId}`
      : r.employeeId
        ? `EMPLOYEE:${r.employeeId}`
        : r.teamId
          ? `TEAM:${r.teamId}`
          : `ORGANIZATION:${r.organizationId}`;
    const set = triggeredByEntity.get(scopeKey) ?? new Set<string>();
    set.add(r.ruleCode);
    triggeredByEntity.set(scopeKey, set);
  }

  const scenarioExpectationResults = manifest.scenarios.map((exp) => {
    const mappedEntityType = exp.entityType === 'USER' ? 'EMPLOYEE' : exp.entityType;
    const key = `${mappedEntityType}:${exp.entityId}`;
    const actualRules = triggeredByEntity.get(key) ?? new Set<string>();

    const missingExpected = exp.expectedTriggeredRules.filter((r) => !actualRules.has(r));
    const unexpectedFalsePositives = exp.expectedNegativeControlRules.filter((r) =>
      actualRules.has(r),
    );
    const passed = missingExpected.length === 0 && unexpectedFalsePositives.length === 0;

    return {
      entityType: exp.entityType,
      entityId: exp.entityId,
      profile: exp.profile,
      passed,
      details: passed
        ? `OK (triggered=[${Array.from(actualRules).join(',')}])`
        : `Missing=[${missingExpected.join(',')}], FalsePositives=[${unexpectedFalsePositives.join(',')}]`,
    };
  });

  const scenarioFailures = scenarioExpectationResults.filter((s) => !s.passed);
  checks.push({
    name: 'scenario_triggers_and_negative_controls',
    passed: scenarioFailures.length === 0,
    details: `${scenarioExpectationResults.length - scenarioFailures.length}/${scenarioExpectationResults.length} scenario expectations passed`,
  });

  // 7. Recommendations, Briefings & Reports completeness checks
  const recCount = await prisma.operationalRecommendation.count({
    where: { organizationId: { in: orgIds } },
  });
  checks.push({
    name: 'recommendations_generated',
    passed: recCount > 0,
    details: `${recCount} recommendations generated across seeded organizations`,
  });

  const completedBriefings = await prisma.aIBriefing.count({
    where: { id: { in: manifest.entityIds.aiBriefings }, generationStatus: 'COMPLETED' },
  });
  checks.push({
    name: 'briefings_completed',
    passed:
      manifest.entityIds.aiBriefings.length > 0 &&
      completedBriefings === manifest.entityIds.aiBriefings.length,
    details: `${completedBriefings}/${manifest.entityIds.aiBriefings.length} briefings COMPLETED`,
  });

  const completedReports = await prisma.intelligenceReport.count({
    where: {
      id: { in: manifest.entityIds.intelligenceReports },
      generationStatus: 'COMPLETED',
    },
  });
  checks.push({
    name: 'reports_completed',
    passed:
      manifest.entityIds.intelligenceReports.length > 0 &&
      completedReports === manifest.entityIds.intelligenceReports.length,
    details: `${completedReports}/${manifest.entityIds.intelligenceReports.length} reports COMPLETED`,
  });

  // 8. Compute DB ground-truth metrics for Ask TraceMind verification
  const askTraceMindBaselines: AskTraceMindBaselineFact[] = [];
  const orgs = await prisma.organization.findMany({
    where: { id: { in: orgIds } },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });

  for (const org of orgs.slice(0, 3)) {
    const [empCount, custCount, visitTotal, verifiedVisits, openAnoms, pendingAss] =
      await Promise.all([
        prisma.user.count({
          where: {
            organizationId: org.id,
            role: { systemRole: SystemRole.FIELD_AGENT },
            deletedAt: null,
          },
        }),
        prisma.customer.count({ where: { organizationId: org.id, deletedAt: null } }),
        prisma.visit.count({ where: { organizationId: org.id, deletedAt: null } }),
        prisma.visit.count({
          where: {
            organizationId: org.id,
            deletedAt: null,
            verificationStatus: 'VERIFIED',
          },
        }),
        prisma.operationalAnomaly.count({
          where: { organizationId: org.id, status: 'OPEN' },
        }),
        prisma.assignment.count({
          where: {
            organizationId: org.id,
            deletedAt: null,
            status: { in: ['PENDING', 'ASSIGNED', 'IN_PROGRESS'] },
          },
        }),
      ]);

    askTraceMindBaselines.push({
      id: `baseline-${org.id}`,
      role: 'ORGANIZATION_ADMIN',
      organizationName: org.name,
      question: `Summarize ${org.name} active workforce, customer base, verified visits, open assignments, and open anomalies.`,
      expectedFacts: {
        fieldEmployees: empCount,
        activeCustomers: custCount,
        totalVisits: visitTotal,
        verifiedVisits,
        openAssignments: pendingAss,
        openAnomalies: openAnoms,
      },
    });
  }

  const overallPassed = checks.every((c) => c.passed);

  return {
    validatedAt: new Date().toISOString(),
    overallPassed,
    checks,
    anomalyRuleCoverage: {
      totalRules: ANOMALY_RULE_CODES.length,
      triggeredCount: triggeredRules.length,
      triggeredRules,
      missingRules,
    },
    scenarioExpectationResults,
    askTraceMindBaselines,
  };
}
