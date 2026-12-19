import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import {
  PrismaClient,
  SystemRole,
  UserStatus,
  VisitStatus,
  VisitVerificationStatus,
} from '@prisma/client';
import { GeofencingService } from '../../src/modules/geofencing/geofencing.module';
import { AssignmentPlan } from './seed-assignments';
import { ENTERPRISE_PRISMA_DIR, EnterpriseSeedConfig } from './seed-config';
import { SeededCustomerBlueprint } from './seed-customers';
import { OrganizationBlueprint } from './seed-organizations';
import { deterministicUuid, SeededRandom } from './seed-random';
import { OperationalScenarioPlan } from './seed-scenarios';
import { SeededTeamBlueprint } from './seed-teams';
import { SeededUserBlueprint } from './seed-users';

export interface VisitPlan {
  id: string;
  organizationId: string;
  assignmentId: string | null;
  customerId: string;
  agentId: string;
  verifiedById: string | null;
  status: VisitStatus;
  verificationStatus: VisitVerificationStatus;
  scheduledAt: Date | null;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  checkInLat: number | null;
  checkInLng: number | null;
  checkOutLat: number | null;
  checkOutLng: number | null;
  distanceFromSiteM: number | null;
  isWithinGeofence: boolean;
  summary: string | null;
  reviewNotes: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
}

export interface VisitEvidencePlan {
  id: string;
  organizationId: string;
  visitId: string;
  uploadedById: string;
  fileKey: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  caption: string;
  capturedAt: Date;
}

// Valid minimal 1x1 transparent PNG header + IHDR + IDAT + IEND bytes
const BASE_VALID_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

export function planVisitsAndEvidences(
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  teams: SeededTeamBlueprint[],
  users: SeededUserBlueprint[],
  customers: SeededCustomerBlueprint[],
  assignments: AssignmentPlan[],
  scenarios: OperationalScenarioPlan,
  rng: SeededRandom,
): { visits: VisitPlan[]; evidences: VisitEvidencePlan[] } {
  const geofencing = new GeofencingService();
  const visits: VisitPlan[] = [];
  const evidences: VisitEvidencePlan[] = [];

  const dayMs = 24 * 60 * 60 * 1000;
  const hourMs = 60 * 60 * 1000;
  const minMs = 60 * 1000;
  const refMs = config.referenceDate.getTime();

  const scaleFactor = Math.max(0.25, config.historyDays / 180);

  for (const org of orgs) {
    const orgTeams = teams.filter((t) => t.organizationId === org.id);
    const teamById = new Map(orgTeams.map((t) => [t.id, t]));
    const orgAdmin = users.find(
      (u) => u.organizationId === org.id && u.systemRole === SystemRole.ORGANIZATION_ADMIN,
    )!;
    const orgCustomers = customers.filter(
      (c) => c.organizationId === org.id && c.deletedAt === null && c.archetype !== 'UNATTENDED',
    );
    const assignmentsByAgent = new Map<string, AssignmentPlan[]>();
    for (const a of assignments) {
      if (a.organizationId === org.id && a.assigneeId) {
        const list = assignmentsByAgent.get(a.assigneeId) ?? [];
        list.push(a);
        assignmentsByAgent.set(a.assigneeId, list);
      }
    }

    let visitSeq = 1;
    let evidenceCounter = 0;

    // 1. Seed CUSTOMER_ACTIVITY_DECLINE & FREQUENT_ACTIVE customer baselines cleanly
    const declineCustomers = orgCustomers.filter((c) => c.archetype === 'ACTIVITY_DECLINE');
    const activeControlCustomers = orgCustomers.filter((c) => c.archetype === 'FREQUENT_ACTIVE');

    const getTeamAgentForCustomer = (cust: SeededCustomerBlueprint): SeededUserBlueprint | undefined => {
      const team = teamById.get(cust.primaryTeamId);
      const agents = users.filter(
        (u) =>
          u.organizationId === org.id &&
          u.teamId === cust.primaryTeamId &&
          u.systemRole === SystemRole.FIELD_AGENT &&
          u.status === UserStatus.ACTIVE &&
          !u.isColdStart &&
          (scenarios.employeeTags.get(u.id) ?? 'NORMAL') === 'NORMAL',
      );
      if (agents.length > 0) return rng.pick(agents);
      return users.find(
        (u) =>
          u.organizationId === org.id &&
          team?.agentUserIds.includes(u.id) &&
          u.status === UserStatus.ACTIVE,
      );
    };

    for (const cust of declineCustomers) {
      const agent = getTeamAgentForCustomer(cust);
      if (!agent) continue;
      // 7 visits in baseline days 33..57 ago ([30..60d] prior window), 0 visits in last 30 days
      for (let k = 0; k < 7; k++) {
        const daysAgo = rng.int(33, Math.min(57, config.historyDays - 2));
        const baseTs = new Date(refMs - daysAgo * dayMs);
        const checkInTs = new Date(baseTs.getTime() + rng.int(10, 15) * hourMs);
        const checkOutTs = new Date(checkInTs.getTime() + rng.int(25, 65) * minMs);
        const pos = rng.offsetCoordinates(cust.latitude, cust.longitude, 12, 85);
        const geo = geofencing.evaluateGeofence({
          siteLat: cust.latitude,
          siteLng: cust.longitude,
          siteRadiusM: cust.geofenceRadiusM,
          defaultRadiusM: org.defaultGeofenceM,
          actualLat: pos.lat,
          actualLng: pos.lng,
        });

        visits.push({
          id: deterministicUuid('visit', `${org.id}:declcust:${visitSeq++}`),
          organizationId: org.id,
          assignmentId: null,
          customerId: cust.id,
          agentId: agent.id,
          verifiedById: orgAdmin.id,
          status: VisitStatus.CHECKED_OUT,
          verificationStatus: VisitVerificationStatus.VERIFIED,
          scheduledAt: new Date(checkInTs.getTime() - 2 * hourMs),
          checkedInAt: checkInTs,
          checkedOutAt: checkOutTs,
          checkInLat: pos.lat,
          checkInLng: pos.lng,
          checkOutLat: pos.lat,
          checkOutLng: pos.lng,
          distanceFromSiteM: geo.distanceFromSiteM,
          isWithinGeofence: geo.isWithinGeofence,
          summary: 'Historical baseline consultation completed.',
          reviewNotes: 'Verified within geofence.',
          verifiedAt: new Date(checkOutTs.getTime() + 4 * hourMs),
          createdAt: new Date(checkInTs.getTime() - 2 * hourMs),
        });
      }
    }

    for (const cust of activeControlCustomers.slice(0, 4)) {
      const agent = getTeamAgentForCustomer(cust);
      if (!agent) continue;
      // Equal 5 baseline visits (33..56d) + 6 recent visits (3..26d) so negative control is strictly non-declining
      for (const daysAgo of [33, 39, 44, 50, 56, 3, 8, 13, 18, 22, 26]) {
        if (daysAgo >= config.historyDays) continue;
        const baseTs = new Date(refMs - daysAgo * dayMs);
        const checkInTs = new Date(baseTs.getTime() + rng.int(10, 15) * hourMs);
        const checkOutTs = new Date(checkInTs.getTime() + rng.int(30, 75) * minMs);
        const pos = rng.offsetCoordinates(cust.latitude, cust.longitude, 15, 75);
        const geo = geofencing.evaluateGeofence({
          siteLat: cust.latitude,
          siteLng: cust.longitude,
          siteRadiusM: cust.geofenceRadiusM,
          defaultRadiusM: org.defaultGeofenceM,
          actualLat: pos.lat,
          actualLng: pos.lng,
        });

        visits.push({
          id: deterministicUuid('visit', `${org.id}:freqcust:${visitSeq++}`),
          organizationId: org.id,
          assignmentId: null,
          customerId: cust.id,
          agentId: agent.id,
          verifiedById: orgAdmin.id,
          status: VisitStatus.CHECKED_OUT,
          verificationStatus: VisitVerificationStatus.VERIFIED,
          scheduledAt: new Date(checkInTs.getTime() - 2 * hourMs),
          checkedInAt: checkInTs,
          checkedOutAt: checkOutTs,
          checkInLat: pos.lat,
          checkInLng: pos.lng,
          checkOutLat: pos.lat,
          checkOutLng: pos.lng,
          distanceFromSiteM: geo.distanceFromSiteM,
          isWithinGeofence: geo.isWithinGeofence,
          summary: 'Regular account cadence follow-up.',
          reviewNotes: 'Consistent site cadence verified.',
          verifiedAt: new Date(checkOutTs.getTime() + 3 * hourMs),
          createdAt: new Date(checkInTs.getTime() - 2 * hourMs),
        });
      }
    }

    // 2. Agent operational visits (~140 visits/agent over 180d -> ~20,000 rows in STANDARD)
    const activeAgents = users.filter(
      (u) =>
        u.organizationId === org.id &&
        u.systemRole === SystemRole.FIELD_AGENT &&
        u.status === UserStatus.ACTIVE,
    );

    for (const agent of activeAgents) {
      const team = agent.teamId ? teamById.get(agent.teamId) : undefined;
      const teamCustomers = orgCustomers.filter(
        (c) =>
          c.primaryTeamId === agent.teamId &&
          c.archetype !== 'ACTIVITY_DECLINE' &&
          c.archetype !== 'FREQUENT_ACTIVE',
      );
      const customerPool =
        teamCustomers.length > 0
          ? teamCustomers
          : orgCustomers.filter(
              (c) => c.archetype !== 'ACTIVITY_DECLINE' && c.archetype !== 'FREQUENT_ACTIVE',
            );
      if (customerPool.length === 0) continue;

      const agentAssignments = assignmentsByAgent.get(agent.id) ?? [];
      const tag = scenarios.employeeTags.get(agent.id) ?? 'NORMAL';
      const teamProfile = agent.teamId ? scenarios.teamProfiles.get(agent.teamId) : 'STABLE_OPERATIONS';

      const visitCount = tag === 'COLD_START' ? 6 : Math.max(18, Math.round(135 * scaleFactor));

      for (let i = 0; i < visitCount; i++) {
        const cust = rng.pick(customerPool);
        const linkedAssignment = i < agentAssignments.length ? agentAssignments[i] : null;
        const maxDaysBack = tag === 'COLD_START' ? 4 : Math.max(7, config.historyDays - 2);
        let daysAgo = rng.int(0, maxDaysBack);

        // Scenario window placement
        if (teamProfile === 'DECLINING_OPERATIONS' && i < 8) {
          // Sharp drop + missed/rejected concentration across current 14-day window (mostly last 7d, plus 2 in 8..10d)
          daysAgo = i < 6 ? rng.int(1, 6) : rng.int(8, 10);
        } else if (teamProfile === 'DECLINING_OPERATIONS' && i >= 8 && i < 58) {
          // Strong uniform weekly baseline across 5 prior weeks (daysAgo = 8..42, 10 visits/agent/week)
          const weekSlot = (i - 8) % 5; // 0..4
          daysAgo = rng.int(8 + weekSlot * 7, 14 + weekSlot * 7);
        } else if (
          (tag === 'REJECTED_VISITS_TRIGGER' ||
            tag === 'REJECTED_VISITS_CONTROL' ||
            tag === 'MISSED_VISITS_TRIGGER' ||
            tag === 'GEOFENCE_FAILURE_TRIGGER' ||
            tag === 'INCOMPLETE_VISIT_TRIGGER' ||
            tag === 'RECENT_CHECKIN_CONTROL') &&
          i < 10
        ) {
          daysAgo = rng.int(1, 10);
        } else if (teamProfile === 'DECLINING_OPERATIONS' && daysAgo <= 14) {
          // Avoid random background completions landing inside current 14d decline window
          daysAgo = rng.int(15, Math.max(20, maxDaysBack));
        }

        const scheduledAt = new Date(
          refMs - daysAgo * dayMs + rng.int(org.workdayStartHour, org.workdayEndHour - 2) * hourMs,
        );
        const clampedScheduledAt =
          scheduledAt < cust.createdAt
            ? new Date(cust.createdAt.getTime() + 3 * hourMs)
            : scheduledAt < agent.createdAt
              ? new Date(agent.createdAt.getTime() + 3 * hourMs)
              : scheduledAt;

        let status: VisitStatus = VisitStatus.CHECKED_OUT;
        let verificationStatus: VisitVerificationStatus = VisitVerificationStatus.VERIFIED;
        let forceOutsideGeofence = false;
        let openCheckInHoursAgo: number | null = null;

        if (tag === 'REJECTED_VISITS_TRIGGER' && i < 7) {
          status = VisitStatus.CHECKED_OUT;
          verificationStatus =
            i < 4 ? VisitVerificationStatus.REJECTED : VisitVerificationStatus.VERIFIED;
        } else if (tag === 'REJECTED_VISITS_CONTROL' && i < 10) {
          status = VisitStatus.CHECKED_OUT;
          verificationStatus =
            i === 0 ? VisitVerificationStatus.REJECTED : VisitVerificationStatus.VERIFIED;
        } else if (tag === 'MISSED_VISITS_TRIGGER' && i < 8) {
          status = i < 3 ? VisitStatus.MISSED : VisitStatus.CHECKED_OUT;
          verificationStatus = VisitVerificationStatus.VERIFIED;
        } else if (tag === 'GEOFENCE_FAILURE_TRIGGER' && i < 7) {
          status = VisitStatus.CHECKED_OUT;
          if (i < 4) {
            forceOutsideGeofence = true;
            verificationStatus = VisitVerificationStatus.FLAGGED;
          } else {
            verificationStatus = VisitVerificationStatus.VERIFIED;
          }
        } else if (tag === 'INCOMPLETE_VISIT_TRIGGER' && i < 2) {
          status = VisitStatus.CHECKED_IN;
          openCheckInHoursAgo = 20 + i * 4;
          verificationStatus = VisitVerificationStatus.PENDING;
        } else if (tag === 'RECENT_CHECKIN_CONTROL' && i === 0) {
          status = VisitStatus.CHECKED_IN;
          openCheckInHoursAgo = 1.5; // < 12h grace control
          verificationStatus = VisitVerificationStatus.PENDING;
        } else if (teamProfile === 'DECLINING_OPERATIONS' && (daysAgo <= 7 || i < 8)) {
          // In last 7d & dedicated 14d decline batch: heavy MISSED (50%) + CHECKED_OUT (50% REJECTED)
          status = i < 2 ? VisitStatus.CHECKED_OUT : VisitStatus.MISSED;
        } else if (teamProfile === 'DECLINING_OPERATIONS' && daysAgo > 7 && daysAgo <= 14) {
          status = VisitStatus.CHECKED_OUT;
        } else if (teamProfile === 'DECLINING_OPERATIONS' && daysAgo > 14 && daysAgo <= 43) {
          status = VisitStatus.CHECKED_OUT;
          verificationStatus = VisitVerificationStatus.VERIFIED;
        } else if (daysAgo === 0) {
          status = rng.weighted([
            { value: VisitStatus.CHECKED_OUT, weight: 50 },
            { value: VisitStatus.CHECKED_IN, weight: 20 },
            { value: VisitStatus.SCHEDULED, weight: 30 },
          ]);
          if (status === VisitStatus.CHECKED_IN) {
            openCheckInHoursAgo = 1.5;
          }
        } else {
          // Standard historical balance (~75% CHECKED_OUT, ~10% SCHEDULED/upcoming, ~8% MISSED, ~5% CHECKED_IN, ~2% CANCELLED -> keep past <10% MISSED to avoid false positives)
          status = rng.weighted([
            { value: VisitStatus.CHECKED_OUT, weight: 82 },
            { value: VisitStatus.MISSED, weight: 7 },
            { value: VisitStatus.CANCELLED, weight: 4 },
            { value: VisitStatus.SCHEDULED, weight: 7 },
          ]);
          if (status === VisitStatus.SCHEDULED) {
            // Put non-missed SCHEDULED visits slightly into the future so scheduledGraceHours isn't accidentally breached
            clampedScheduledAt.setTime(refMs + rng.int(1, 5) * dayMs);
          }
        }

        const effectiveScheduledAt = clampedScheduledAt;
        const createdAt =
          status === VisitStatus.SCHEDULED && effectiveScheduledAt.getTime() > refMs
            ? new Date(refMs - rng.int(1, 3) * dayMs)
            : new Date(effectiveScheduledAt.getTime() - 2 * hourMs);

        let checkedInAt: Date | null = null;
        let checkedOutAt: Date | null = null;
        let checkInLat: number | null = null;
        let checkInLng: number | null = null;
        let checkOutLat: number | null = null;
        let checkOutLng: number | null = null;
        let distanceFromSiteM: number | null = null;
        let isWithinGeofence = false;
        let verifiedById: string | null = null;
        let verifiedAt: Date | null = null;
        let reviewNotes: string | null = null;
        let summary: string | null = null;

        if (status === VisitStatus.CHECKED_IN || status === VisitStatus.CHECKED_OUT) {
          checkedInAt =
            openCheckInHoursAgo !== null
              ? new Date(refMs - openCheckInHoursAgo * hourMs)
              : new Date(effectiveScheduledAt.getTime() + rng.int(0, 20) * minMs);

          if (checkedInAt.getTime() > refMs) {
            checkedInAt = new Date(refMs - rng.int(40, 120) * minMs);
          }

          const outOfFenceRoll =
            forceOutsideGeofence ||
            (tag === 'NORMAL' && rng.bool(0.06)); // ~6% realistic mild geofence miss

          const offsetPos = outOfFenceRoll
            ? rng.offsetCoordinates(
                cust.latitude,
                cust.longitude,
                cust.geofenceRadiusM + 120,
                cust.geofenceRadiusM + 650,
              )
            : rng.offsetCoordinates(
                cust.latitude,
                cust.longitude,
                8,
                Math.max(25, cust.geofenceRadiusM - 25),
              );

          checkInLat = offsetPos.lat;
          checkInLng = offsetPos.lng;

          const geo = geofencing.evaluateGeofence({
            siteLat: cust.latitude,
            siteLng: cust.longitude,
            siteRadiusM: cust.geofenceRadiusM,
            defaultRadiusM: org.defaultGeofenceM,
            actualLat: checkInLat,
            actualLng: checkInLng,
          });
          distanceFromSiteM = geo.distanceFromSiteM;
          isWithinGeofence = geo.isWithinGeofence;

          if (status === VisitStatus.CHECKED_OUT) {
            const candidateOut = new Date(checkedInAt.getTime() + rng.int(22, 85) * minMs);
            checkedOutAt =
              candidateOut.getTime() > refMs
                ? new Date(refMs - rng.int(5, 20) * minMs)
                : candidateOut;
            const outPos = rng.offsetCoordinates(checkInLat, checkInLng, 4, 28);
            checkOutLat = outPos.lat;
            checkOutLng = outPos.lng;
            summary = `Site discussion completed at ${cust.companyName}; next follow-up logged.`;

            if (tag === 'REJECTED_VISITS_TRIGGER' || tag === 'REJECTED_VISITS_CONTROL') {
              if (verificationStatus === VisitVerificationStatus.REJECTED) {
                verifiedById = team?.leaderId ?? orgAdmin.id;
                verifiedAt = new Date(checkedOutAt.getTime() + 4 * hourMs);
                reviewNotes = 'Missing customer verification receipt / incomplete visit notes.';
              } else {
                verifiedById = team?.leaderId ?? orgAdmin.id;
                verifiedAt = new Date(checkedOutAt.getTime() + 3 * hourMs);
                reviewNotes = 'Verified visit report and GPS check-in.';
              }
            } else if (teamProfile === 'DECLINING_OPERATIONS' && daysAgo <= 14) {
              // Drive team-level HIGH_VISIT_REJECTION_RATE (>= 35% of reviewed visits rejected)
              verificationStatus = i % 2 === 0 ? VisitVerificationStatus.REJECTED : VisitVerificationStatus.VERIFIED;
              verifiedById = team?.leaderId ?? orgAdmin.id;
              verifiedAt = new Date(checkedOutAt.getTime() + 4 * hourMs);
              reviewNotes =
                verificationStatus === VisitVerificationStatus.REJECTED
                  ? 'Rejected during audit: incomplete documentation.'
                  : 'Verified visit summary.';
            } else if (tag === 'GEOFENCE_FAILURE_TRIGGER' && forceOutsideGeofence) {
              verificationStatus = VisitVerificationStatus.FLAGGED;
              verifiedById = team?.leaderId ?? orgAdmin.id;
              verifiedAt = new Date(checkedOutAt.getTime() + 2 * hourMs);
              reviewNotes = `Check-in recorded ${Math.round(distanceFromSiteM ?? 0)}m outside site boundary.`;
            } else if (!isWithinGeofence) {
              verificationStatus = rng.weighted([
                { value: VisitVerificationStatus.FLAGGED, weight: 65 },
                { value: VisitVerificationStatus.VERIFIED, weight: 20 },
                { value: VisitVerificationStatus.REJECTED, weight: 15 },
              ]);
              verifiedById = team?.leaderId ?? orgAdmin.id;
              verifiedAt = new Date(checkedOutAt.getTime() + 5 * hourMs);
              reviewNotes = 'Location variance reviewed by supervisor.';
            } else {
              verificationStatus = rng.weighted([
                { value: VisitVerificationStatus.VERIFIED, weight: 78 },
                { value: VisitVerificationStatus.PENDING, weight: 16 },
                { value: VisitVerificationStatus.FLAGGED, weight: 4 },
                { value: VisitVerificationStatus.REJECTED, weight: 2 },
              ]);
              if (verificationStatus !== VisitVerificationStatus.PENDING) {
                verifiedById = rng.bool(0.7) ? (team?.leaderId ?? orgAdmin.id) : orgAdmin.id;
                verifiedAt = new Date(checkedOutAt.getTime() + rng.int(1, 18) * hourMs);
                reviewNotes =
                  verificationStatus === VisitVerificationStatus.VERIFIED
                    ? 'Site coordinates and field summary verified.'
                    : 'Supervisor review logged.';
              }
            }
          } else {
            verificationStatus = VisitVerificationStatus.PENDING;
            summary = 'Visit currently checked in at customer premises.';
          }
        } else if (status === VisitStatus.MISSED) {
          verificationStatus = VisitVerificationStatus.PENDING;
          summary = 'Planned field visit not initiated within window.';
        } else if (status === VisitStatus.CANCELLED) {
          verificationStatus = VisitVerificationStatus.PENDING;
          summary = 'Rescheduled per customer availability.';
        }

        const visitId = deterministicUuid('visit', `${org.id}:${visitSeq++}`);

        visits.push({
          id: visitId,
          organizationId: org.id,
          assignmentId: linkedAssignment ? linkedAssignment.id : null,
          customerId: cust.id,
          agentId: agent.id,
          verifiedById,
          status,
          verificationStatus,
          scheduledAt: effectiveScheduledAt,
          checkedInAt,
          checkedOutAt,
          checkInLat,
          checkInLng,
          checkOutLat,
          checkOutLng,
          distanceFromSiteM,
          isWithinGeofence,
          summary,
          reviewNotes,
          verifiedAt,
          createdAt,
        });

        // Create ~50 real tiny PNG evidence attachments across verified/flagged/recent visits
        if (
          status === VisitStatus.CHECKED_OUT &&
          checkedOutAt &&
          evidenceCounter < org.teamCount * 3 &&
          i < 3
        ) {
          const evId = deterministicUuid('visit-evidence', visitId);
          const fileName = `site-checkin-${cust.id.slice(0, 8)}.png`;
          const fileKey = `${org.id}/evidence/${evId}-${fileName}`;
          evidences.push({
            id: evId,
            organizationId: org.id,
            visitId,
            uploadedById: agent.id,
            fileKey,
            fileName,
            mimeType: 'image/png',
            fileSizeBytes: BASE_VALID_PNG.byteLength,
            caption: `On-site verification snapshot — ${cust.companyName}`,
            capturedAt: checkedOutAt,
          });
          evidenceCounter++;
        }
      }
    }
  }

  return { visits, evidences };
}

export async function seedVisitsAndEvidences(
  prisma: PrismaClient,
  visits: VisitPlan[],
  evidences: VisitEvidencePlan[],
): Promise<{ visitIds: string[]; evidenceIds: string[]; evidenceFileKeys: string[] }> {
  const BATCH_SIZE = 500;
  for (let i = 0; i < visits.length; i += BATCH_SIZE) {
    const chunk = visits.slice(i, i + BATCH_SIZE);
    await prisma.visit.createMany({
      data: chunk.map((v) => ({
        id: v.id,
        organizationId: v.organizationId,
        assignmentId: v.assignmentId,
        customerId: v.customerId,
        agentId: v.agentId,
        verifiedById: v.verifiedById,
        status: v.status,
        verificationStatus: v.verificationStatus,
        scheduledAt: v.scheduledAt,
        checkedInAt: v.checkedInAt,
        checkedOutAt: v.checkedOutAt,
        checkInLat: v.checkInLat,
        checkInLng: v.checkInLng,
        checkOutLat: v.checkOutLat,
        checkOutLng: v.checkOutLng,
        distanceFromSiteM: v.distanceFromSiteM,
        isWithinGeofence: v.isWithinGeofence,
        summary: v.summary,
        reviewNotes: v.reviewNotes,
        verifiedAt: v.verifiedAt,
        createdAt: v.createdAt,
      })),
      skipDuplicates: true,
    });

    const withInCoords = chunk.filter((v) => v.checkInLat !== null && v.checkInLng !== null);
    if (withInCoords.length > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE visits AS vis
         SET check_in_location = ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326)::geography
         FROM unnest($1::uuid[], $2::double precision[], $3::double precision[]) AS v(id, lng, lat)
         WHERE vis.id = v.id`,
        withInCoords.map((v) => v.id),
        withInCoords.map((v) => v.checkInLng),
        withInCoords.map((v) => v.checkInLat),
      );
    }

    const withOutCoords = chunk.filter((v) => v.checkOutLat !== null && v.checkOutLng !== null);
    if (withOutCoords.length > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE visits AS vis
         SET check_out_location = ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326)::geography
         FROM unnest($1::uuid[], $2::double precision[], $3::double precision[]) AS v(id, lng, lat)
         WHERE vis.id = v.id`,
        withOutCoords.map((v) => v.id),
        withOutCoords.map((v) => v.checkOutLng),
        withOutCoords.map((v) => v.checkOutLat),
      );
    }
  }

  const uploadBaseDir = resolve(
    process.env.STORAGE_LOCAL_DIR ?? resolve(ENTERPRISE_PRISMA_DIR, '../uploads'),
  );
  const evidenceFileKeys: string[] = [];

  for (const ev of evidences) {
    const absPath = resolve(uploadBaseDir, ev.fileKey);
    mkdirSync(dirname(absPath), { recursive: true });
    writeFileSync(absPath, BASE_VALID_PNG);
    evidenceFileKeys.push(ev.fileKey);
  }

  if (evidences.length > 0) {
    await prisma.visitEvidence.createMany({
      data: evidences.map((ev) => ({
        id: ev.id,
        organizationId: ev.organizationId,
        visitId: ev.visitId,
        uploadedById: ev.uploadedById,
        fileKey: ev.fileKey,
        fileName: ev.fileName,
        mimeType: ev.mimeType,
        fileSizeBytes: ev.fileSizeBytes,
        caption: ev.caption,
        capturedAt: ev.capturedAt,
        createdAt: ev.capturedAt,
      })),
      skipDuplicates: true,
    });
  }

  return {
    visitIds: visits.map((v) => v.id),
    evidenceIds: evidences.map((e) => e.id),
    evidenceFileKeys,
  };
}
