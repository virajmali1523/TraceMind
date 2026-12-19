import { writeFileSync } from 'fs';
import { PrismaClient } from '@prisma/client';
import {
  assertSafeTargetDatabase,
  loadSeedEnv,
  VERIFICATION_REPORT_PATH,
} from './seed-config';
import { readManifest } from './seed-manifest';
import { validateEnterpriseDataset } from './seed-validation';

async function main() {
  loadSeedEnv();
  const target = assertSafeTargetDatabase(process.env.DATABASE_URL);
  const manifest = readManifest();
  const prisma = new PrismaClient();

  try {
    console.log(
      `Verifying TraceMind enterprise dataset (${manifest.profile}, seed=${manifest.seed}) on ${target.host}:${target.port}/${target.database}...`,
    );

    const summary = await validateEnterpriseDataset(prisma, manifest);
    writeFileSync(VERIFICATION_REPORT_PATH, JSON.stringify(summary, null, 2), 'utf8');

    console.log('\n=== Validation Checks ===');
    for (const check of summary.checks) {
      const tag = check.passed ? 'PASS' : 'FAIL';
      console.log(`  [${tag}] ${check.name}: ${check.details}`);
    }

    console.log(
      `\nAnomaly Rule Coverage: ${summary.anomalyRuleCoverage.triggeredCount}/${summary.anomalyRuleCoverage.totalRules}`,
    );
    if (summary.anomalyRuleCoverage.missingRules.length > 0) {
      console.log(`  Missing rules: ${summary.anomalyRuleCoverage.missingRules.join(', ')}`);
    }

    const failedScenarios = summary.scenarioExpectationResults.filter((s) => !s.passed);
    if (failedScenarios.length > 0) {
      console.log('\n=== Failed Scenario Expectations ===');
      for (const f of failedScenarios) {
        console.log(`  [FAIL] ${f.entityType} (${f.profile}): ${f.details}`);
      }
    }

    console.log('\n=== DB-Derived Ask TraceMind Ground-Truth Baselines ===');
    for (const item of summary.askTraceMindBaselines) {
      console.log(`  - ${item.organizationName}: ${JSON.stringify(item.expectedFacts)}`);
    }

    console.log(`\nVerification report saved to: ${VERIFICATION_REPORT_PATH}`);
    if (!summary.overallPassed) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main();
