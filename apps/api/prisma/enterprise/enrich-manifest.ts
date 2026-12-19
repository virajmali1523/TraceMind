import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ENTERPRISE_ARTIFACT_DIR, TargetDatabaseSummary } from './seed-config';

export const ENRICHMENT_MANIFEST_PATH = resolve(
  ENTERPRISE_ARTIFACT_DIR,
  'enterprise-enrichment-manifest.local.json',
);

export const ENRICHMENT_CREDENTIALS_PATH = resolve(
  ENTERPRISE_ARTIFACT_DIR,
  'enterprise-enrichment-credentials.local.json',
);

export const ENRICHMENT_VERIFICATION_PATH = resolve(
  ENTERPRISE_ARTIFACT_DIR,
  'enterprise-enrichment-verification.local.json',
);

export interface EnrichmentEntityIds {
  users: string[];
  teamMembers: string[];
  customers: string[];
  attendance: string[];
  assignments: string[];
  visits: string[];
  visitEvidences: string[];
  activityEvents: string[];
  notifications: string[];
  auditLogs: string[];
  aiConversations: string[];
  aiMessages: string[];
  aiBriefingSchedules: string[];
  aiBriefings: string[];
  anomalyRuleConfigs: string[];
  anomalyDetectionRuns: string[];
  operationalAnomalies: string[];
  anomalyReviewEvents: string[];
  recommendationRuns: string[];
  operationalRecommendations: string[];
  recommendationReviewEvents: string[];
  intelligenceReportSchedules: string[];
  intelligenceReports: string[];
  intelligenceReportFiles: string[];
  aiUsageRecords: string[];
}

export interface EnrichmentManifest {
  enrichmentVersion: string;
  syntheticProvenance: string;
  seed: number;
  executedAt: string;
  referenceDate: string;
  targetDatabase: TargetDatabaseSummary;
  preEnrichCounts: Record<string, number>;
  postEnrichCounts?: Record<string, number>;
  entityIds: EnrichmentEntityIds;
  files: {
    evidenceStorageKeys: string[];
    reportStorageKeys: string[];
  };
}

export function createEmptyEnrichmentEntityIds(): EnrichmentEntityIds {
  return {
    users: [],
    teamMembers: [],
    customers: [],
    attendance: [],
    assignments: [],
    visits: [],
    visitEvidences: [],
    activityEvents: [],
    notifications: [],
    auditLogs: [],
    aiConversations: [],
    aiMessages: [],
    aiBriefingSchedules: [],
    aiBriefings: [],
    anomalyRuleConfigs: [],
    anomalyDetectionRuns: [],
    operationalAnomalies: [],
    anomalyReviewEvents: [],
    recommendationRuns: [],
    operationalRecommendations: [],
    recommendationReviewEvents: [],
    intelligenceReportSchedules: [],
    intelligenceReports: [],
    intelligenceReportFiles: [],
    aiUsageRecords: [],
  };
}

export function writeEnrichmentManifest(manifest: EnrichmentManifest): void {
  mkdirSync(dirname(ENRICHMENT_MANIFEST_PATH), { recursive: true });
  writeFileSync(ENRICHMENT_MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
}

export function readEnrichmentManifest(): EnrichmentManifest {
  if (!existsSync(ENRICHMENT_MANIFEST_PATH)) {
    throw new Error(
      `Enrichment manifest not found at ${ENRICHMENT_MANIFEST_PATH}. Run enrichment execution first.`,
    );
  }
  return JSON.parse(readFileSync(ENRICHMENT_MANIFEST_PATH, 'utf8')) as EnrichmentManifest;
}

export function writeEnrichmentCredentials(entries: unknown[]): void {
  mkdirSync(dirname(ENRICHMENT_CREDENTIALS_PATH), { recursive: true });
  const payload = {
    generatedAt: new Date().toISOString(),
    warning:
      'Synthetic development enrichment accounts only. Gitignored locally; never commit to version control.',
    accounts: entries,
  };
  writeFileSync(ENRICHMENT_CREDENTIALS_PATH, JSON.stringify(payload, null, 2), 'utf8');
}

export function writeEnrichmentVerification(report: unknown): void {
  mkdirSync(dirname(ENRICHMENT_VERIFICATION_PATH), { recursive: true });
  writeFileSync(ENRICHMENT_VERIFICATION_PATH, JSON.stringify(report, null, 2), 'utf8');
}
