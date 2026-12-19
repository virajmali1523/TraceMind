import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import {
  AnomalyRunStatus,
  AnomalyRunTriggerType,
  AnomalyStatus,
  AIBriefingStatus,
  IntelligenceReportFormat,
  IntelligenceReportStatus,
  IntelligenceReportType,
  PrismaClient,
  RecommendationRunStatus,
  RecommendationRunTriggerType,
  RecommendationStatus,
  SystemRole,
} from '@prisma/client';
import { AuthenticatedUser, PermissionCode } from '@tracemind/shared-types';
import type { PrismaService as PrismaServiceType } from '../../src/database/prisma.service';
import type { AIAnomalyService as AIAnomalyServiceType } from '../../src/modules/intelligence/ai-anomaly.service';
import type { AIBriefingService as AIBriefingServiceType } from '../../src/modules/intelligence/ai-briefing.service';
import type { AIRecommendationService as AIRecommendationServiceType } from '../../src/modules/intelligence/ai-recommendation.service';
import type { AIReportService as AIReportServiceType } from '../../src/modules/intelligence/ai-report.service';
import { AssignmentPlan } from './seed-assignments';
import { AttendanceRecordPlan } from './seed-attendance';
import { EnterpriseSeedConfig } from './seed-config';
import { SeededCustomerBlueprint } from './seed-customers';
import { OrganizationBlueprint } from './seed-organizations';
import { deterministicUuid, SeededRandom } from './seed-random';
import { SeededTeamBlueprint } from './seed-teams';
import { SeededUserBlueprint } from './seed-users';
import { VisitPlan } from './seed-visits';

export interface PostEnginesResult {
  activityEventIds: string[];
  auditLogIds: string[];
  anomalyRunIds: string[];
  anomalyIds: string[];
  recommendationRunIds: string[];
  recommendationIds: string[];
  briefingIds: string[];
  reportIds: string[];
  reportFileKeys: string[];
  notificationIds: string[];
}

export async function seedActivityEventsAndAudit(
  prisma: PrismaClient,
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  users: SeededUserBlueprint[],
  customers: SeededCustomerBlueprint[],
  attendance: AttendanceRecordPlan[],
  assignments: AssignmentPlan[],
  visits: VisitPlan[],
  rng: SeededRandom,
): Promise<{ activityEventIds: string[]; auditLogIds: string[] }> {
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const userById = new Map(users.map((u) => [u.id, u]));
  const activityRows: Array<{
    id: string;
    organizationId: string;
    actorId: string | null;
    eventType: string;
    entityType: string;
    entityId: string | null;
    summary: string;
    occurredAt: Date;
    createdAt: Date;
  }> = [];

  for (const org of orgs) {
    // Sample recent attendance events (up to 70 per org)
    const orgAtt = attendance
      .filter((a) => a.organizationId === org.id && a.punchInAt !== null)
      .sort((a, b) => b.punchInAt!.getTime() - a.punchInAt!.getTime())
      .slice(0, 70);

    for (const att of orgAtt) {
      const actor = userById.get(att.userId);
      const name = actor ? `${actor.firstName} ${actor.lastName}` : 'Field Agent';
      activityRows.push({
        id: deterministicUuid('act-att-in', att.id),
        organizationId: org.id,
        actorId: att.userId,
        eventType: 'ATTENDANCE_PUNCH_IN',
        entityType: 'attendance',
        entityId: att.id,
        summary: `${name} punched in (${att.status})`,
        occurredAt: att.punchInAt!,
        createdAt: att.punchInAt!,
      });
    }

    // Sample recent visit events (up to 100 per org)
    const orgVisits = visits
      .filter((v) => v.organizationId === org.id && v.checkedInAt !== null)
      .sort((a, b) => b.checkedInAt!.getTime() - a.checkedInAt!.getTime())
      .slice(0, 100);

    for (const vis of orgVisits) {
      const actor = userById.get(vis.agentId);
      const cust = customerById.get(vis.customerId);
      const name = actor ? `${actor.firstName} ${actor.lastName}` : 'Field Agent';
      const site = cust ? cust.companyName : 'Customer Site';
      const eventTs = vis.checkedOutAt ?? vis.checkedInAt!;
      activityRows.push({
        id: deterministicUuid('act-vis', vis.id),
        organizationId: org.id,
        actorId: vis.agentId,
        eventType: vis.checkedOutAt ? 'VISIT_CHECK_OUT' : 'VISIT_CHECK_IN',
        entityType: 'visit',
        entityId: vis.id,
        summary: `${name} ${vis.checkedOutAt ? 'completed' : 'checked in at'} ${site}`,
        occurredAt: eventTs,
        createdAt: eventTs,
      });
    }

    // Sample recent completed/assigned assignments (up to 60 per org)
    const orgAss = assignments
      .filter((a) => a.organizationId === org.id && a.completedAt !== null)
      .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime())
      .slice(0, 60);

    for (const ass of orgAss) {
      const actorId = ass.assigneeId ?? ass.createdById;
      const actor = userById.get(actorId);
      const name = actor ? `${actor.firstName} ${actor.lastName}` : 'Field Agent';
      activityRows.push({
        id: deterministicUuid('act-ass', ass.id),
        organizationId: org.id,
        actorId,
        eventType: 'ASSIGNMENT_COMPLETED',
        entityType: 'assignment',
        entityId: ass.id,
        summary: `${name} completed assignment: ${ass.title.slice(0, 120)}`,
        occurredAt: ass.completedAt!,
        createdAt: ass.completedAt!,
      });
    }
  }

  const BATCH = 500;
  for (let i = 0; i < activityRows.length; i += BATCH) {
    await prisma.activityEvent.createMany({
      data: activityRows.slice(i, i + BATCH),
      skipDuplicates: true,
    });
  }

  // Record truthful seed audit trail (never fabricating user logins)
  const superAdmin = users.find((u) => u.systemRole === SystemRole.SUPER_ADMIN);
  const auditIds: string[] = [];
  for (const org of orgs) {
    const auditId = deterministicUuid('audit-seed', `${config.datasetVersion}:${org.id}`);
    await prisma.auditLog.upsert({
      where: { id: auditId },
      update: {},
      create: {
        id: auditId,
        organizationId: org.id,
        actorId: superAdmin?.id ?? null,
        action: 'ENTERPRISE_SYNTHETIC_DATASET_SEEDED',
        resourceType: 'organization',
        resourceId: org.id,
        afterState: {
          datasetVersion: config.datasetVersion,
          profile: config.profile,
          seed: config.seed,
          synthetic: true,
        },
        createdAt: rng.bool(0.5) ? config.referenceDate : new Date(),
      },
    });
    auditIds.push(auditId);
  }

  return {
    activityEventIds: activityRows.map((a) => a.id),
    auditLogIds: auditIds,
  };
}

function toAuthActor(
  user: SeededUserBlueprint,
  permissionCodes: string[],
  org?: OrganizationBlueprint,
): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    organizationId: user.organizationId,
    role: user.systemRole as unknown as AuthenticatedUser['role'],
    platform: 'web',
    permissions: permissionCodes as PermissionCode[],
    firstName: user.firstName,
    lastName: user.lastName,
    organization: org
      ? {
          id: org.id,
          name: org.name,
          slug: org.slug,
          industry: org.industry,
          timezone: org.timezone,
          subscriptionTier: org.subscriptionTier,
          isActive: true,
        }
      : null,
  };
}

export async function runRealIntelligenceEngines(
  prisma: PrismaClient,
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  teams: SeededTeamBlueprint[],
  users: SeededUserBlueprint[],
): Promise<Omit<PostEnginesResult, 'activityEventIds' | 'auditLogIds'>> {
  // Ensure background schedulers don't race while we drive engines synchronously
  process.env.AI_BRIEFING_SCHEDULER_ENABLED = 'false';
  process.env.AI_ANOMALY_SCHEDULER_ENABLED = 'false';
  process.env.AI_RECOMMENDATION_SCHEDULER_ENABLED = 'false';
  process.env.AI_REPORT_SCHEDULER_ENABLED = 'false';
  process.env.AI_BRIEFING_MANUAL_RATE_LIMIT_PER_HOUR = '60';
  process.env.AI_REPORT_MANUAL_RATE_LIMIT_PER_HOUR = '100';
  if (config.liveGeminiSampleCount <= 0) {
    process.env.AI_ENABLED = 'false';
  }

  // Load compiled dist/ modules so NestJS receives emitted design:paramtypes decorator metadata
  const { AppModule } = require('../../dist/app.module') as {
    AppModule: Parameters<typeof NestFactory.createApplicationContext>[0];
  };
  const { PrismaService } = require('../../dist/database/prisma.service') as {
    PrismaService: new (...args: never[]) => PrismaServiceType;
  };
  const { withPrismaRls } = require('../../dist/database/rls.util') as typeof import('../../src/database/rls.util');
  const { RedisService } = require('../../dist/common/redis/redis.service') as {
    RedisService: new (...args: never[]) => {
      acquireLock(key: string, val: string, ttlSec: number): Promise<boolean>;
    };
  };
  const { AIAnomalyService } = require('../../dist/modules/intelligence/ai-anomaly.service') as {
    AIAnomalyService: new (...args: never[]) => AIAnomalyServiceType;
  };
  const { AIRecommendationService } = require('../../dist/modules/intelligence/ai-recommendation.service') as {
    AIRecommendationService: new (...args: never[]) => AIRecommendationServiceType;
  };
  const { AIBriefingService } = require('../../dist/modules/intelligence/ai-briefing.service') as {
    AIBriefingService: new (...args: never[]) => AIBriefingServiceType;
  };
  const { AIReportService } = require('../../dist/modules/intelligence/ai-report.service') as {
    AIReportService: new (...args: never[]) => AIReportServiceType;
  };

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['warn', 'error'],
  });

  const anomalyRunIds: string[] = [];
  const anomalyIds: string[] = [];
  const recommendationRunIds: string[] = [];
  const recommendationIds: string[] = [];
  const briefingIds: string[] = [];
  const reportIds: string[] = [];
  const reportFileKeys: string[] = [];
  const notificationIds: string[] = [];

  try {
    const prismaService = app.get(PrismaService);
    const redisService = app.get(RedisService);
    const anomalyService = app.get(AIAnomalyService);
    const recommendationService = app.get(AIRecommendationService);
    const briefingService = app.get(AIBriefingService);
    const reportService = app.get(AIReportService);

    const permissions = await prisma.permission.findMany({ select: { code: true } });
    const allPermCodes = permissions.map((p) => p.code);

    const superAdmin = users.find((u) => u.systemRole === SystemRole.SUPER_ADMIN)!;
    const superActor = toAuthActor(superAdmin, allPermCodes);

    const runStartedBefore = new Date();

    // 1. Run real Anomaly Detection + Recommendation Generation for each enterprise org
    for (const org of orgs) {
      const orgAdmin = users.find(
        (u) => u.organizationId === org.id && u.systemRole === SystemRole.ORGANIZATION_ADMIN,
      )!;
      const orgAdminActor = toAuthActor(orgAdmin, allPermCodes, org);

      // Acquire post-anomaly Redis lock so executeDetectionRunJob doesn't enqueue a parallel BullMQ race
      await redisService.acquireLock(`ai:rec:post-anomaly:${org.id}`, 'seed-sync', 300);

      // Create run & execute synchronously so BullMQ worker races cannot interfere
      const anomRun = await withPrismaRls(
        prismaService,
        { organizationId: org.id, userId: orgAdmin.id, role: 'ORGANIZATION_ADMIN' },
        (db) =>
          db.anomalyDetectionRun.create({
            data: {
              organizationId: org.id,
              triggerType: AnomalyRunTriggerType.MANUAL,
              status: AnomalyRunStatus.QUEUED,
            },
          }),
      );
      anomalyRunIds.push(anomRun.id);

      await anomalyService.executeDetectionRunJob({
        runId: anomRun.id,
        organizationId: org.id,
        triggerType: 'MANUAL',
        requestedByUserId: orgAdmin.id,
      });

      // Execute recommendations synchronously based on newly persisted anomalies
      const recRun = await withPrismaRls(
        prismaService,
        { organizationId: org.id, userId: orgAdmin.id, role: 'ORGANIZATION_ADMIN' },
        (db) =>
          db.recommendationGenerationRun.create({
            data: {
              organizationId: org.id,
              triggerType: RecommendationRunTriggerType.MANUAL,
              status: RecommendationRunStatus.QUEUED,
            },
          }),
      );
      recommendationRunIds.push(recRun.id);

      await recommendationService.executeGenerationRunJob({
        runId: recRun.id,
        organizationId: org.id,
        triggerType: 'MANUAL',
        requestedByUserId: orgAdmin.id,
      });

      // Collect generated anomalies/recommendations & advance a realistic minority review lifecycle
      const orgAnomalies = await prisma.operationalAnomaly.findMany({
        where: { organizationId: org.id },
        orderBy: [{ severity: 'asc' }, { createdAt: 'desc' }],
        select: { id: true, status: true },
      });
      anomalyIds.push(...orgAnomalies.map((a) => a.id));

      // Transition ~15% (every 7th item) to ACKNOWLEDGED / UNDER_REVIEW / RESOLVED
      for (let i = 0; i < orgAnomalies.length; i++) {
        if (i % 7 !== 3) continue;
        const item = orgAnomalies[i]!;
        const targetStatus =
          i % 21 === 3
            ? AnomalyStatus.RESOLVED
            : i % 14 === 3
              ? AnomalyStatus.UNDER_REVIEW
              : AnomalyStatus.ACKNOWLEDGED;
        await prisma.operationalAnomaly.update({
          where: { id: item.id },
          data: {
            status: targetStatus,
            reviewedByUserId: orgAdmin.id,
            reviewedAt: new Date(),
            resolvedAt: targetStatus === AnomalyStatus.RESOLVED ? new Date() : null,
          },
        });
      }

      const orgRecs = await prisma.operationalRecommendation.findMany({
        where: { organizationId: org.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      recommendationIds.push(...orgRecs.map((r) => r.id));

      for (let i = 0; i < orgRecs.length; i++) {
        if (i % 7 !== 4) continue;
        const item = orgRecs[i]!;
        const recStatus =
          i % 21 === 4
            ? RecommendationStatus.IMPLEMENTED
            : i % 14 === 4
              ? RecommendationStatus.IN_PROGRESS
              : RecommendationStatus.ACKNOWLEDGED;
        await prisma.operationalRecommendation.update({
          where: { id: item.id },
          data: {
            status: recStatus,
            reviewedByUserId: orgAdmin.id,
            reviewedAt: new Date(),
            implementedAt: recStatus === RecommendationStatus.IMPLEMENTED ? new Date() : null,
          },
        });
      }

      // 2. Generate real Briefings for this org (DAILY, WEEKLY, MONTHLY) & primary team (DAILY)
      for (const briefingType of ['DAILY', 'WEEKLY', 'MONTHLY'] as const) {
        const res = await briefingService.generateOnDemand({
          actor: orgAdminActor,
          dto: {
            briefingType,
            scopeType: 'ORGANIZATION',
            organizationId: org.id,
          },
          requestId: `seed-briefing-${org.key}-${briefingType.toLowerCase()}`,
        });
        briefingIds.push(res.briefing.id);

        if (res.briefing.generationStatus !== AIBriefingStatus.COMPLETED) {
          await briefingService.executeBriefingGenerationJob({
            briefingId: res.briefing.id,
            actorUserId: orgAdminActor.id,
            generationMode: 'ON_DEMAND',
          });
        }
      }

      const orgFirstTeam = teams.find((t) => t.organizationId === org.id);
      if (orgFirstTeam) {
        const tlUser = users.find((u) => u.id === orgFirstTeam.leaderId)!;
        const tlActor = toAuthActor(tlUser, allPermCodes, org);
        const tlRes = await briefingService.generateOnDemand({
          actor: tlActor,
          dto: {
            briefingType: 'DAILY',
            scopeType: 'TEAM',
            teamId: orgFirstTeam.id,
          },
          requestId: `seed-briefing-${org.key}-team-daily`,
        });
        briefingIds.push(tlRes.briefing.id);
        if (tlRes.briefing.generationStatus !== AIBriefingStatus.COMPLETED) {
          await briefingService.executeBriefingGenerationJob({
            briefingId: tlRes.briefing.id,
            actorUserId: tlActor.id,
            generationMode: 'ON_DEMAND',
          });
        }
      }

      // Mark organization admin as checked for the generated briefing count cleanly; also ensure Reports cover all 8 types across orgs
      const startDateKey = new Date(config.referenceDate.getTime() - 29 * 86400_000)
        .toISOString()
        .slice(0, 10);
      const endDateKey = new Date(config.referenceDate.getTime() - 86400_000)
        .toISOString()
        .slice(0, 10);

      const reportTypesForOrg: IntelligenceReportType[] =
        orgs.indexOf(org) === 0
          ? [
              'EXECUTIVE_PERFORMANCE',
              'ATTENDANCE',
              'VISIT_PERFORMANCE',
              'ASSIGNMENT_PERFORMANCE',
              'WORKFORCE_OPERATIONS',
              'CUSTOMER_ENGAGEMENT',
              'ANOMALY_REVIEW',
              'CUSTOM_INTELLIGENCE',
            ]
          : ['EXECUTIVE_PERFORMANCE', 'ATTENDANCE', 'ANOMALY_REVIEW'];

      for (const reportType of reportTypesForOrg) {
        const formats: IntelligenceReportFormat[] =
          orgs.indexOf(org) === 0 && reportType === 'EXECUTIVE_PERFORMANCE'
            ? ['PDF', 'XLSX', 'CSV']
            : orgs.indexOf(org) === 0
              ? ['PDF', 'CSV']
              : ['PDF'];

        const repRes = await reportService.generateOnDemand({
          actor: orgAdminActor,
          dto: {
            reportType,
            cadence: 'CUSTOM',
            scopeType: 'ORGANIZATION',
            organizationId: org.id,
            startDate: startDateKey,
            endDate: endDateKey,
            formats,
          },
          requestId: `seed-report-${org.key}-${reportType.toLowerCase()}`,
        });
        reportIds.push(repRes.report.id);

        if (repRes.report.generationStatus !== IntelligenceReportStatus.COMPLETED) {
          await reportService.executeReportGenerationJob({
            reportId: repRes.report.id,
            actorUserId: orgAdminActor.id,
            generationMode: 'ON_DEMAND',
            requestedFormats: formats,
          });
        }
      }
    }

    // 3. Platform-wide Super Admin DAILY briefing & EXECUTIVE_PERFORMANCE report
    const saBrief = await briefingService.generateOnDemand({
      actor: superActor,
      dto: {
        briefingType: 'DAILY',
        scopeType: 'PLATFORM',
      },
      requestId: 'seed-briefing-platform-daily',
    });
    briefingIds.push(saBrief.briefing.id);
    if (saBrief.briefing.generationStatus !== AIBriefingStatus.COMPLETED) {
      await briefingService.executeBriefingGenerationJob({
        briefingId: saBrief.briefing.id,
        actorUserId: superActor.id,
        generationMode: 'ON_DEMAND',
      });
    }

    const saStart = new Date(config.referenceDate.getTime() - 29 * 86400_000)
      .toISOString()
      .slice(0, 10);
    const saEnd = new Date(config.referenceDate.getTime() - 86400_000)
      .toISOString()
      .slice(0, 10);

    const saReport = await reportService.generateOnDemand({
      actor: superActor,
      dto: {
        reportType: 'EXECUTIVE_PERFORMANCE',
        cadence: 'CUSTOM',
        scopeType: 'PLATFORM',
        startDate: saStart,
        endDate: saEnd,
        formats: ['PDF', 'XLSX', 'CSV'],
      },
      requestId: 'seed-report-platform-exec',
    });
    reportIds.push(saReport.report.id);
    if (saReport.report.generationStatus !== IntelligenceReportStatus.COMPLETED) {
      await reportService.executeReportGenerationJob({
        reportId: saReport.report.id,
        actorUserId: superActor.id,
        generationMode: 'ON_DEMAND',
        requestedFormats: ['PDF', 'XLSX', 'CSV'],
      });
    }

    // Collect generated report file keys and notification IDs scoped to our enterprise orgs
    const generatedFiles = await prisma.intelligenceReportFile.findMany({
      where: { reportId: { in: reportIds } },
      select: { storageKey: true },
    });
    for (const f of generatedFiles) {
      if (f.storageKey) reportFileKeys.push(f.storageKey);
    }

    const createdNotifs = await prisma.notification.findMany({
      where: {
        organizationId: { in: orgs.map((o) => o.id) },
        createdAt: { gte: runStartedBefore },
      },
      select: { id: true },
    });
    notificationIds.push(...createdNotifs.map((n) => n.id));

    // Allow any asynchronous BullMQ post-job DB flush to complete cleanly before closing context
    await new Promise((r) => setTimeout(r, 1000));
  } finally {
    await app.close();
  }

  return {
    anomalyRunIds,
    anomalyIds,
    recommendationRunIds,
    recommendationIds,
    briefingIds: Array.from(new Set(briefingIds)),
    reportIds: Array.from(new Set(reportIds)),
    reportFileKeys: Array.from(new Set(reportFileKeys)),
    notificationIds,
  };
}
