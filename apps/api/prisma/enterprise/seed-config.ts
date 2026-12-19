import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const currentDir = typeof __dirname !== 'undefined' ? __dirname : dirname(process.argv[1] ?? '.');

export const ENTERPRISE_PRISMA_DIR = resolve(currentDir, '..');
export const ENTERPRISE_ARTIFACT_DIR = resolve(ENTERPRISE_PRISMA_DIR, '.local');
export const MANIFEST_FILE_PATH = resolve(
  ENTERPRISE_ARTIFACT_DIR,
  'enterprise-seed-manifest.local.json',
);
export const CREDENTIALS_FILE_PATH = resolve(
  ENTERPRISE_ARTIFACT_DIR,
  'enterprise-seed-credentials.local.json',
);
export const VERIFICATION_REPORT_PATH = resolve(
  ENTERPRISE_ARTIFACT_DIR,
  'enterprise-seed-verification.local.json',
);

export type DatasetProfileName = 'SMALL' | 'STANDARD' | 'LARGE';

export interface ProfilePreset {
  profile: DatasetProfileName;
  organizationCount: number;
  teamsPerOrgDefault: number;
  employeesPerTeamDefault: number;
  customersPerOrgDefault: number;
  historyDays: number;
}

export const DATASET_PROFILE_PRESETS: Record<DatasetProfileName, ProfilePreset> = {
  SMALL: {
    profile: 'SMALL',
    organizationCount: 1,
    teamsPerOrgDefault: 2,
    employeesPerTeamDefault: 6,
    customersPerOrgDefault: 50,
    historyDays: 30,
  },
  STANDARD: {
    profile: 'STANDARD',
    organizationCount: 5,
    teamsPerOrgDefault: 4,
    employeesPerTeamDefault: 8,
    customersPerOrgDefault: 150,
    historyDays: 180,
  },
  LARGE: {
    profile: 'LARGE',
    organizationCount: 10,
    teamsPerOrgDefault: 5,
    employeesPerTeamDefault: 10,
    customersPerOrgDefault: 300,
    historyDays: 365,
  },
};

export interface EnterpriseSeedConfig {
  datasetVersion: string;
  profile: DatasetProfileName;
  seed: number;
  organizationCount: number;
  teamsOverride?: number;
  employeesPerTeamOverride?: number;
  customersPerOrgOverride?: number;
  historyDays: number;
  referenceDate: Date;
  scenarioIntensity: number;
  dryRun: boolean;
  skipPostEngines: boolean;
  liveGeminiSampleCount: number;
}

export function loadSeedEnv(): void {
  const candidates = [
    resolve(ENTERPRISE_PRISMA_DIR, '../../../.env'),
    resolve(ENTERPRISE_PRISMA_DIR, '../.env'),
    resolve(process.cwd(), '.env'),
  ];
  for (const envPath of candidates) {
    if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
      try {
        process.loadEnvFile(envPath);
      } catch {
        // Ignore non-fatal parse warnings for optional override files
      }
    }
  }
  // Ensure relative STORAGE_LOCAL_DIR always anchors to apps/api/uploads regardless of caller cwd
  if (!process.env.STORAGE_LOCAL_DIR || process.env.STORAGE_LOCAL_DIR === './uploads') {
    process.env.STORAGE_LOCAL_DIR = resolve(ENTERPRISE_PRISMA_DIR, '../uploads');
  }
}

export function parseEnterpriseSeedArgs(argv: string[]): EnterpriseSeedConfig {
  const args = new Map<string, string>();
  const flags = new Set<string>();

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token || !token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx > 0) {
      args.set(token.slice(2, eqIdx), token.slice(eqIdx + 1));
    } else if (i + 1 < argv.length && argv[i + 1] && !argv[i + 1]!.startsWith('--')) {
      args.set(token.slice(2), argv[i + 1]!);
      i++;
    } else {
      flags.add(token.slice(2));
    }
  }

  const profileRaw = (args.get('profile') ?? 'STANDARD').toUpperCase();
  if (!['SMALL', 'STANDARD', 'LARGE'].includes(profileRaw)) {
    throw new Error(`Unsupported profile "${profileRaw}". Use SMALL, STANDARD, or LARGE.`);
  }
  const profile = profileRaw as DatasetProfileName;
  const preset = DATASET_PROFILE_PRESETS[profile];

  const parseOptionalInt = (key: string): number | undefined => {
    const val = args.get(key);
    if (val === undefined) return undefined;
    const parsed = Number.parseInt(val, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error(`Invalid positive integer for --${key}: ${val}`);
    }
    return parsed;
  };

  const seed = parseOptionalInt('seed') ?? 20261219;
  const organizationCount = parseOptionalInt('orgs') ?? preset.organizationCount;
  const teamsOverride = parseOptionalInt('teams');
  const employeesPerTeamOverride = parseOptionalInt('employees-per-team');
  const customersPerOrgOverride = parseOptionalInt('customers-per-org');
  const historyDays = parseOptionalInt('days') ?? preset.historyDays;

  const refDateRaw = args.get('ref-date') ?? args.get('reference-date');
  const referenceDate = refDateRaw ? new Date(refDateRaw) : new Date();
  if (Number.isNaN(referenceDate.getTime())) {
    throw new Error(`Invalid --ref-date value: ${refDateRaw}`);
  }

  const intensityRaw = args.get('intensity');
  const scenarioIntensity = intensityRaw ? Number.parseFloat(intensityRaw) : 1.0;
  if (!Number.isFinite(scenarioIntensity) || scenarioIntensity < 0.2 || scenarioIntensity > 2.0) {
    throw new Error(`Invalid --intensity "${intensityRaw}". Must be between 0.2 and 2.0.`);
  }

  const liveGeminiSampleCount = parseOptionalInt('live-gemini') ?? 0;

  return {
    datasetVersion: '2026.12.enterprise-v1',
    profile,
    seed,
    organizationCount,
    teamsOverride,
    employeesPerTeamOverride,
    customersPerOrgOverride,
    historyDays,
    referenceDate,
    scenarioIntensity,
    dryRun: flags.has('dry-run') || args.get('dry-run') === 'true',
    skipPostEngines: flags.has('skip-post-engines'),
    liveGeminiSampleCount,
  };
}

export interface TargetDatabaseSummary {
  host: string;
  port: string;
  database: string;
  user: string;
}

/**
 * Safety gate: refuses execution against production or non-local databases unless explicitly allowed.
 */
export function assertSafeTargetDatabase(databaseUrl: string | undefined): TargetDatabaseSummary {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured. Cannot verify target database.');
  }

  if ((process.env.NODE_ENV ?? '').toLowerCase() === 'production') {
    throw new Error(
      'REFUSING TO EXECUTE: NODE_ENV is "production". Enterprise seeding is strictly restricted to development/staging.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL format.');
  }

  const host = parsed.hostname.toLowerCase();
  const port = parsed.port || '5432';
  const database = parsed.pathname.replace(/^\//, '');
  const user = parsed.username || 'unknown';

  if (/prod|production/i.test(database) || /prod|production/i.test(host)) {
    throw new Error(
      `REFUSING TO EXECUTE: Database target "${host}/${database}" looks like a production database.`,
    );
  }

  const isLocalHost = ['localhost', '127.0.0.1', '::1', 'postgres', 'db'].includes(host);
  const allowNonLocal = process.env.ENTERPRISE_SEED_ALLOW_NONLOCAL === 'true';

  if (!isLocalHost && !allowNonLocal) {
    throw new Error(
      `REFUSING TO EXECUTE: Host "${host}" is not local and ENTERPRISE_SEED_ALLOW_NONLOCAL is not "true".`,
    );
  }

  return { host, port, database, user };
}
