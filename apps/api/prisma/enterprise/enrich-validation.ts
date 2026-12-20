import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { SupportedEvidenceMime, verifyBinarySignature } from './enrich-evidence';
import { EnrichmentManifest } from './enrich-manifest';
import { ENTERPRISE_PRISMA_DIR } from './seed-config';

export interface EnrichmentCheckResult {
  name: string;
  passed: boolean;
  details: string;
}

export async function validateEnrichmentDataset(
  prisma: PrismaClient,
  manifest?: EnrichmentManifest,
): Promise<{
  validatedAt: string;
  overallPassed: boolean;
  checks: EnrichmentCheckResult[];
}> {
  const checks: EnrichmentCheckResult[] = [];

  // 1. Strict Zero Location Violations Check
  const gpsCount = await prisma.gPSPoint.count();
  checks.push({
    name: 'gps_points_zero_records',
    passed: gpsCount === 0,
    details: `${gpsCount} rows in gps_points (expected 0)`,
  });

  if (manifest && manifest.entityIds.customers.length > 0) {
    const locCustomers = await prisma.customer.count({
      where: {
        id: { in: manifest.entityIds.customers },
        OR: [{ latitude: { not: null } }, { longitude: { not: null } }],
      },
    });
    checks.push({
      name: 'enriched_customers_zero_coordinates',
      passed: locCustomers === 0,
      details: `${locCustomers} enriched customers contain lat/lng (expected 0)`,
    });
  }

  if (manifest && manifest.entityIds.attendance.length > 0) {
    const locAtt = await prisma.attendance.count({
      where: {
        id: { in: manifest.entityIds.attendance },
        OR: [
          { punchInLat: { not: null } },
          { punchInLng: { not: null } },
          { punchInAccuracyM: { not: null } },
          { punchOutLat: { not: null } },
          { punchOutLng: { not: null } },
          { punchOutAccuracyM: { not: null } },
        ],
      },
    });
    checks.push({
      name: 'enriched_attendance_zero_coordinates',
      passed: locAtt === 0,
      details: `${locAtt} enriched attendance rows contain lat/lng (expected 0)`,
    });
  }

  if (manifest && manifest.entityIds.visits.length > 0) {
    const locVisits = await prisma.visit.count({
      where: {
        id: { in: manifest.entityIds.visits },
        OR: [
          { checkInLat: { not: null } },
          { checkInLng: { not: null } },
          { checkOutLat: { not: null } },
          { checkOutLng: { not: null } },
          { distanceFromSiteM: { not: null } },
          { isWithinGeofence: true },
        ],
      },
    });
    checks.push({
      name: 'enriched_visits_zero_location_and_geofence',
      passed: locVisits === 0,
      details: `${locVisits} enriched visits contain coordinates or geofence=true (expected 0)`,
    });
  }

  // 2. Relational & Cross-Organization Isolation
  const crossTeam = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM team_members tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.organization_id != u.organization_id`,
  );
  checks.push({
    name: 'team_members_org_isolation',
    passed: Number(crossTeam[0]?.cnt ?? 0) === 0,
    details: `${Number(crossTeam[0]?.cnt ?? 0)} cross-org team memberships`,
  });

  const crossVisits = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM visits v
     JOIN customers c ON c.id = v.customer_id
     JOIN users u ON u.id = v.agent_id
     WHERE v.organization_id != c.organization_id OR v.organization_id != u.organization_id`,
  );
  checks.push({
    name: 'visits_org_isolation',
    passed: Number(crossVisits[0]?.cnt ?? 0) === 0,
    details: `${Number(crossVisits[0]?.cnt ?? 0)} cross-org visits`,
  });

  // 3. Chronological Integrity
  const badAttendance = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM attendance
     WHERE (punch_in_at IS NOT NULL AND punch_out_at IS NOT NULL AND punch_out_at <= punch_in_at)
        OR total_minutes < 0`,
  );
  checks.push({
    name: 'attendance_chronology_and_duration',
    passed: Number(badAttendance[0]?.cnt ?? 0) === 0,
    details: `${Number(badAttendance[0]?.cnt ?? 0)} invalid attendance timestamps or negative minutes`,
  });

  const badVisits = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM visits
     WHERE checked_in_at IS NOT NULL AND checked_out_at IS NOT NULL AND checked_out_at <= checked_in_at`,
  );
  checks.push({
    name: 'visits_chronology',
    passed: Number(badVisits[0]?.cnt ?? 0) === 0,
    details: `${Number(badVisits[0]?.cnt ?? 0)} visits with checked_out_at <= checked_in_at`,
  });

  // 4. Governance Separation Preserved
  const saRoles = await prisma.role.findMany({
    where: { systemRole: 'SUPER_ADMIN' },
    select: {
      permissions: { select: { permission: { select: { code: true } } } },
    },
  });
  const saPermsValid = saRoles.every((r) => {
    const codes = r.permissions.map((x) => x.permission.code);
    return codes.length === 8 && codes.every((c) => c.startsWith('platform:'));
  });
  checks.push({
    name: 'super_admin_eight_governance_permissions',
    passed: saPermsValid,
    details: `${saRoles.length} SUPER_ADMIN role rows checked against 8 platform:* codes`,
  });

  const badSaSchedules = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT (
       (SELECT COUNT(*) FROM ai_briefing_schedules WHERE scope_type = 'PLATFORM' OR enabled = true) +
       (SELECT COUNT(*) FROM intelligence_report_schedules WHERE scope_type = 'PLATFORM' OR enabled = true)
     ) AS cnt`,
  );
  checks.push({
    name: 'schedules_disabled_and_non_platform',
    passed: Number(badSaSchedules[0]?.cnt ?? 0) === 0,
    details: `${Number(badSaSchedules[0]?.cnt ?? 0)} platform or enabled schedules`,
  });

  const saNotifsBad = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM notifications n
     JOIN users u ON u.id = n.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE r.system_role = 'SUPER_ADMIN' AND n.organization_id IS NOT NULL`,
  );
  checks.push({
    name: 'super_admin_notifications_governance_only',
    passed: Number(saNotifsBad[0]?.cnt ?? 0) === 0,
    details: `${Number(saNotifsBad[0]?.cnt ?? 0)} org-scoped notifications targeting SUPER_ADMIN`,
  });

  // 5. Evidence & Report Storage File Verification
  const uploadBaseDir = resolve(
    process.env.STORAGE_LOCAL_DIR ?? resolve(ENTERPRISE_PRISMA_DIR, '../uploads'),
  );
  const evidences = await prisma.visitEvidence.findMany({
    select: { fileKey: true, mimeType: true, fileSizeBytes: true },
  });
  let badEvFiles = 0;
  for (const ev of evidences) {
    const abs = resolve(uploadBaseDir, ev.fileKey);
    if (!existsSync(abs)) {
      badEvFiles += 1;
      continue;
    }
    const stat = statSync(abs);
    if (stat.size !== ev.fileSizeBytes) {
      badEvFiles += 1;
      continue;
    }
    const buf = readFileSync(abs);
    if (!verifyBinarySignature(ev.mimeType as SupportedEvidenceMime, buf)) {
      badEvFiles += 1;
    }
  }
  checks.push({
    name: 'visit_evidence_files_valid_and_matched',
    passed: badEvFiles === 0 && evidences.length > 0,
    details: `${evidences.length - badEvFiles}/${evidences.length} evidence files valid & size-matched on disk`,
  });

  const reportFiles = await prisma.intelligenceReportFile.findMany({
    where: { generationStatus: 'COMPLETED' },
    select: { storageKey: true, fileSizeBytes: true },
  });
  let missingReports = 0;
  for (const rf of reportFiles) {
    const abs = resolve(uploadBaseDir, rf.storageKey);
    if (!existsSync(abs) || statSync(abs).size !== rf.fileSizeBytes) {
      missingReports += 1;
    }
  }
  checks.push({
    name: 'report_export_files_present_and_matched',
    passed: missingReports === 0 && reportFiles.length > 0,
    details: `${reportFiles.length - missingReports}/${reportFiles.length} report exports present & size-matched on disk`,
  });

  // 6. Permanent Review Audit Invariants & Seed Schedule Completeness Verification
  const [
    anomDismissed,
    anomRevCount,
    recRevDismissed,
    recRevTotal,
    recDismissedCurrent,
    schedBriefCount,
    schedRepCount,
    ruleCfgCount,
  ] = await Promise.all([
    prisma.operationalAnomaly.count({ where: { status: 'DISMISSED' } }),
    prisma.anomalyReviewEvent.count(),
    prisma.recommendationReviewEvent.count({ where: { newStatus: 'DISMISSED' } }),
    prisma.recommendationReviewEvent.count(),
    prisma.operationalRecommendation.count({ where: { status: 'DISMISSED' } }),
    prisma.aIBriefingSchedule.count(),
    prisma.intelligenceReportSchedule.count(),
    prisma.anomalyRuleConfiguration.count(),
  ]);
  checks.push({
    name: 'lifecycle_audit_and_schedule_invariants',
    passed:
      anomDismissed > 0 &&
      anomRevCount > 0 &&
      recRevDismissed > 0 &&
      recRevTotal > 0 &&
      schedBriefCount > 0 &&
      schedRepCount > 0 &&
      ruleCfgCount > 0,
    details: `anomDismissed=${anomDismissed}, anomReviewEvents=${anomRevCount}, recDismissedAuditEvents=${recRevDismissed}, recReviewEvents=${recRevTotal}, briefSchedules=${schedBriefCount}, reportSchedules=${schedRepCount}, ruleConfigs=${ruleCfgCount}`,
  });
  checks.push({
    name: 'point_in_time_dismissed_recommendation_coverage',
    passed: recDismissedCurrent > 0,
    details: `activeDismissedRecommendations=${recDismissedCurrent} (human DISMISSED states preserved across scheduler ticks)`,
  });

  // 7. Team Leader Historical Attendance Coverage & Non-Location Verification
  const tlAttSummary = await prisma.$queryRawUnsafe<
    Array<{ total: bigint; present: bigint; late: bigint; absent: bigint; half_day: bigint; missing_out: bigint; loc_cnt: bigint; invited_cnt: bigint }>
  >(
    `SELECT
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND u.status = 'ACTIVE') AS total,
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND a.status = 'PRESENT') AS present,
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND a.status = 'LATE') AS late,
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND a.status = 'ABSENT') AS absent,
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND a.status = 'HALF_DAY') AS half_day,
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND a.punch_in_at IS NOT NULL AND a.punch_out_at IS NULL) AS missing_out,
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND (a.punch_in_lat IS NOT NULL OR a.punch_out_lat IS NOT NULL OR a.punch_in_accuracy_m IS NOT NULL)) AS loc_cnt,
       COUNT(*) FILTER (WHERE r.system_role = 'TEAM_LEADER' AND u.status != 'ACTIVE') AS invited_cnt
     FROM attendance a
     JOIN users u ON u.id = a.user_id
     JOIN roles r ON r.id = u.role_id`,
  );
  const tlRow = tlAttSummary[0];
  const tlPassed =
    tlRow !== undefined &&
    Number(tlRow.total) > 0 &&
    Number(tlRow.present) > 0 &&
    Number(tlRow.late) > 0 &&
    Number(tlRow.absent) > 0 &&
    Number(tlRow.half_day) > 0 &&
    Number(tlRow.missing_out) > 0 &&
    Number(tlRow.loc_cnt) === 0 &&
    Number(tlRow.invited_cnt) === 0;
  checks.push({
    name: 'team_leader_historical_attendance_and_zero_location',
    passed: tlPassed,
    details: tlRow
      ? `total=${tlRow.total}, present=${tlRow.present}, late=${tlRow.late}, absent=${tlRow.absent}, halfDay=${tlRow.half_day}, missingOut=${tlRow.missing_out}, locCount=${tlRow.loc_cnt}, inactiveUserRows=${tlRow.invited_cnt}`
      : 'no rows',
  });

  // 8. Anomaly Rule Config Integrity (disabled geofence strictly on non-location demo orgs)
  const badRuleCfg = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
    `SELECT COUNT(*) AS cnt FROM anomaly_rule_configurations arc
     JOIN organizations o ON o.id = arc.organization_id
     WHERE arc.enabled = false
       AND NOT (arc.rule_code = 'REPEATED_GEOFENCE_VERIFICATION_FAILURE' AND o.slug IN ('apex-realty-demo', 'summit-inspections-demo'))`,
  );
  checks.push({
    name: 'anomaly_rule_configurations_valid',
    passed: Number(badRuleCfg[0]?.cnt ?? 0) === 0,
    details: `${Number(badRuleCfg[0]?.cnt ?? 0)} unexpected disabled rule configurations`,
  });

  return {
    validatedAt: new Date().toISOString(),
    overallPassed: checks.every((c) => c.passed),
    checks,
  };
}
