import { PrismaClient } from '@prisma/client';
import { existsSync } from 'node:fs';
import { ENRICHMENT_MANIFEST_PATH, readEnrichmentManifest } from './enrich-manifest';
import { validateEnrichmentDataset } from './enrich-validation';
import { assertSafeTargetDatabase, loadSeedEnv } from './seed-config';

async function main() {
  loadSeedEnv();
  const target = assertSafeTargetDatabase(process.env.DATABASE_URL);
  console.log(`Verifying enrichment checks against ${target.host}:${target.port}/${target.database}...`);

  const prisma = new PrismaClient();
  await prisma.$connect();
  try {
    const manifest = existsSync(ENRICHMENT_MANIFEST_PATH) ? readEnrichmentManifest() : undefined;
    const result = await validateEnrichmentDataset(prisma, manifest);
    for (const check of result.checks) {
      console.log(`  [${check.passed ? 'PASS' : 'FAIL'}] ${check.name}: ${check.details}`);
    }
    if (!result.overallPassed) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Verification failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
