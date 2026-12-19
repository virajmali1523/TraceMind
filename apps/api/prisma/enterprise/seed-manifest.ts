import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { dirname } from 'path';
import {
  CREDENTIALS_FILE_PATH,
  DatasetProfileName,
  MANIFEST_FILE_PATH,
  TargetDatabaseSummary,
} from './seed-config';

export interface ScenarioExpectation {
  entityType: 'ORGANIZATION' | 'TEAM' | 'USER' | 'CUSTOMER';
  entityId: string;
  organizationId: string;
  profile: string;
  expectedTriggeredRules: string[];
  expectedNegativeControlRules: string[];
  notes: string;
}

export interface EnterpriseSeedManifest {
  datasetVersion: string;
  profile: DatasetProfileName;
  seed: number;
  generatedAt: string;
  referenceDate: string;
  historyDays: number;
  targetDatabase: TargetDatabaseSummary;
  preSeedCounts: Record<string, number>;
  postSeedCounts?: Record<string, number>;
  entityIds: {
    organizations: string[];
    roles: string[];
    users: string[];
    teams: string[];
    teamMembers: string[];
    customers: string[];
    attendance: string[];
    assignments: string[];
    visits: string[];
    visitEvidences: string[];
    activityEvents: string[];
    notifications: string[];
    auditLogs: string[];
    anomalyRuleConfigs: string[];
    anomalyDetectionRuns: string[];
    operationalAnomalies: string[];
    recommendationRuns: string[];
    operationalRecommendations: string[];
    aiBriefings: string[];
    intelligenceReports: string[];
  };
  files: {
    evidenceStorageKeys: string[];
    reportStorageKeys: string[];
  };
  scenarios: ScenarioExpectation[];
}

export interface SyntheticCredentialEntry {
  role: string;
  platform: 'WEB' | 'MOBILE_ONLY';
  email: string;
  password: string;
  organizationId: string | null;
  organizationName: string | null;
  teamId: string | null;
  teamName: string | null;
  fullName: string;
}

export function writeManifest(manifest: EnterpriseSeedManifest): void {
  mkdirSync(dirname(MANIFEST_FILE_PATH), { recursive: true });
  writeFileSync(MANIFEST_FILE_PATH, JSON.stringify(manifest, null, 2), 'utf8');
}

export function readManifest(): EnterpriseSeedManifest {
  if (!existsSync(MANIFEST_FILE_PATH)) {
    throw new Error(
      `Enterprise seed manifest not found at ${MANIFEST_FILE_PATH}. Run pnpm db:seed:enterprise first.`,
    );
  }
  return JSON.parse(readFileSync(MANIFEST_FILE_PATH, 'utf8')) as EnterpriseSeedManifest;
}

export function writeSyntheticCredentials(entries: SyntheticCredentialEntry[]): void {
  mkdirSync(dirname(CREDENTIALS_FILE_PATH), { recursive: true });
  const payload = {
    generatedAt: new Date().toISOString(),
    warning:
      'Synthetic development/staging credentials only. Gitignored locally; never commit to version control.',
    accounts: entries,
  };
  writeFileSync(CREDENTIALS_FILE_PATH, JSON.stringify(payload, null, 2), 'utf8');
}
