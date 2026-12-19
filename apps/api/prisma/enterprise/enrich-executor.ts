import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import {
  AIBriefingStatus,
  AnomalyRunStatus,
  AnomalyRunTriggerType,
  AnomalyStatus,
  IntelligenceReportStatus,
  Prisma,
  PrismaClient,
  RecommendationRunStatus,
  RecommendationRunTriggerType,
  RecommendationStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import type { PrismaService as PrismaServiceType } from '../../src/database/prisma.service';
import type { AIAnomalyService as AIAnomalyServiceType } from '../../src/modules/intelligence/ai-anomaly.service';
import type { AIBriefingService as AIBriefingServiceType } from '../../src/modules/intelligence/ai-briefing.service';
import type { AIRecommendationService as AIRecommendationServiceType } from '../../src/modules/intelligence/ai-recommendation.service';
import type { AIReportService as AIReportServiceType } from '../../src/modules/intelligence/ai-report.service';
import type { AuthenticatedUser, PermissionCode } from '@tracemind/shared-types';
import { generateSyntheticEvidenceBuffer } from './enrich-evidence';
import {
  createEmptyEnrichmentEntityIds,
  ENRICHMENT_MANIFEST_PATH,
  EnrichmentEntityIds,
  EnrichmentManifest,
  writeEnrichmentCredentials,
  writeEnrichmentManifest,
} from './enrich-manifest';
import {
  ENRICHMENT_PROVENANCE,
  ENRICHMENT_VERSION,
  EnrichmentPlan,
} from './enrich-planner';
import { ENTERPRISE_PRISMA_DIR, TargetDatabaseSummary } from './seed-config';

async function withTxRls<T>(
  prisma: PrismaClient,
  scope: { userId?: string; organizationId?: string; role?: string },
  fn: (tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT set_config('app.current_user_id', $1, true),
              set_config('app.current_organization_id', $2, true),
              set_config('app.current_system_role', $3, true)`,
      scope.userId ?? '',
      scope.organizationId ?? '',
      scope.role ?? '',
    );
    return fn(tx);
  });
}

async function createManyChunked<T>(
  rows: readonly T[],
  chunkSize: number,
  writer: (batch: T[]) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += chunkSize) {
    await writer(rows.slice(i, i + chunkSize));
  }
}

export async function executeEnrichmentPlan(
  prisma: PrismaClient,
  plan: EnrichmentPlan,
  targetDb: TargetDatabaseSummary,
): Promise<{
  manifest: EnrichmentManifest;
  evidenceBytesWritten: number;
}> {
  if (existsSync(ENRICHMENT_MANIFEST_PATH)) {
    throw new Error(
      `Enrichment manifest already exists at ${ENRICHMENT_MANIFEST_PATH}. Run db:seed:enterprise:enrich:cleanup first before re-executing.`,
    );
  }

  const entityIds: EnrichmentEntityIds = createEmptyEnrichmentEntityIds();
  const evidenceStorageKeys: string[] = [];
  const reportStorageKeys: string[] = [];
  const uploadBaseDir = resolve(
    process.env.STORAGE_LOCAL_DIR ?? resolve(ENTERPRISE_PRISMA_DIR, '../uploads'),
  );

  // 1. Insert Workforce Additions (+6 users, +1 team_members) with strong Argon2 password
  const defaultPass = `Enrich#${randomBytes(6).toString('hex')}`;
  const passwordHash = await argon2.hash(defaultPass, { type: argon2.argon2id });

  const credentialEntries: Array<{
    email: string;
    password: string;
    organizationSlug: string;
    systemRole: string;
    status: string;
  }> = [];

  for (const u of plan.users) {
    await prisma.user.create({
      data: {
        id: u.id,
        organizationId: u.organizationId,
        roleId: u.roleId,
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        phone: u.phone,
        employeeCode: u.employeeCode,
        jobTitle: u.jobTitle,
        status: u.status,
      },
    });
    entityIds.users.push(u.id);
    credentialEntries.push({
      email: u.email,
      password: defaultPass,
      organizationSlug: u.organizationSlug,
      systemRole: u.systemRole,
      status: u.status,
    });
  }

  if (plan.teamMembers.length > 0) {
    await prisma.teamMember.createMany({ data: plan.teamMembers, skipDuplicates: true });
    entityIds.teamMembers.push(...plan.teamMembers.map((tm) => tm.id));
  }

  // 2. Customers (strictly null lat/lng/location)
  await createManyChunked(plan.customers, 50, async (batch) => {
    await prisma.customer.createMany({
      data: batch.map((c) => ({
        id: c.id,
        organizationId: c.organizationId,
        name: c.name,
        companyName: c.companyName,
        email: c.email,
        phone: c.phone,
        addressLine1: c.addressLine1,
        city: c.city,
        state: c.state,
        postalCode: c.postalCode,
        country: c.country,
        latitude: null,
        longitude: null,
        geofenceRadiusM: c.geofenceRadiusM,
        notes: c.notes,
        createdAt: c.createdAt,
        deletedAt: c.deletedAt,
      })),
      skipDuplicates: true,
    });
  });
  entityIds.customers.push(...plan.customers.map((c) => c.id));

  // 3. Attendance (strictly null coordinates)
  await createManyChunked(plan.attendance, 250, async (batch) => {
    await prisma.attendance.createMany({
      data: batch.map((a) => ({
        id: a.id,
        organizationId: a.organizationId,
        userId: a.userId,
        attendanceDate: a.attendanceDate,
        status: a.status,
        punchInAt: a.punchInAt,
        punchOutAt: a.punchOutAt,
        punchInLat: null,
        punchInLng: null,
        punchInAccuracyM: null,
        punchOutLat: null,
        punchOutLng: null,
        punchOutAccuracyM: null,
        totalMinutes: a.totalMinutes,
        notes: a.notes,
      })),
      skipDuplicates: true,
    });
  });
  entityIds.attendance.push(...plan.attendance.map((a) => a.id));

  // 4. Assignments & Visits (strictly null coordinates, isWithinGeofence = false)
  await createManyChunked(plan.assignments, 100, async (batch) => {
    await prisma.assignment.createMany({
      data: batch.map((asg) => ({
        id: asg.id,
        organizationId: asg.organizationId,
        customerId: asg.customerId,
        assigneeId: asg.assigneeId,
        teamId: asg.teamId,
        createdById: asg.createdById,
        title: asg.title,
        description: asg.description,
        status: asg.status,
        priority: asg.priority,
        scheduledStart: asg.scheduledStart,
        scheduledEnd: asg.scheduledEnd,
        dueAt: asg.dueAt,
        completedAt: asg.completedAt,
        createdAt: asg.createdAt,
      })),
      skipDuplicates: true,
    });
  });
  entityIds.assignments.push(...plan.assignments.map((a) => a.id));

  await createManyChunked(plan.visits, 100, async (batch) => {
    await prisma.visit.createMany({
      data: batch.map((v) => ({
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
        checkInLat: null,
        checkInLng: null,
        checkOutLat: null,
        checkOutLng: null,
        distanceFromSiteM: null,
        isWithinGeofence: false,
        summary: v.summary,
        reviewNotes: v.reviewNotes,
        verifiedAt: v.verifiedAt,
        createdAt: v.createdAt,
      })),
      skipDuplicates: true,
    });
  });
  entityIds.visits.push(...plan.visits.map((v) => v.id));

  // 5. Multi-Format Visit Evidences (+18 PDF/JPEG/WebP/PNG, EXIF-free, real binary files)
  let evidenceBytesWritten = 0;
  for (const ev of plan.visitEvidences) {
    const buffer = await generateSyntheticEvidenceBuffer({
      mimeType: ev.mimeType,
      title: `Visit Documentation — ${ev.customerName}`,
      organizationName: ev.organizationName,
      customerName: ev.customerName,
      agentName: ev.agentName,
      caption: ev.caption,
    });
    const absPath = resolve(uploadBaseDir, ev.fileKey);
    mkdirSync(dirname(absPath), { recursive: true });
    writeFileSync(absPath, buffer);
    evidenceBytesWritten += buffer.length;
    evidenceStorageKeys.push(ev.fileKey);

    await prisma.visitEvidence.create({
      data: {
        id: ev.id,
        organizationId: ev.organizationId,
        visitId: ev.visitId,
        uploadedById: ev.uploadedById,
        fileKey: ev.fileKey,
        fileName: ev.fileName,
        mimeType: ev.mimeType,
        fileSizeBytes: buffer.length,
        caption: ev.caption,
        capturedAt: ev.capturedAt,
      },
    });
    entityIds.visitEvidences.push(ev.id);
  }

  // 6. Anomaly Rule Configurations + Briefing & Report Schedules (RLS-scoped)
  for (const cfg of plan.anomalyRuleConfigs) {
    await withTxRls(
      prisma,
      { organizationId: cfg.organizationId, userId: cfg.updatedByUserId, role: 'ORGANIZATION_ADMIN' },
      (tx) =>
        tx.anomalyRuleConfiguration.create({
          data: {
            id: cfg.id,
            organizationId: cfg.organizationId,
            ruleCode: cfg.ruleCode,
            category: cfg.category,
            enabled: cfg.enabled,
            thresholdConfiguration: cfg.thresholdConfiguration,
            observationWindowDays: cfg.observationWindowDays,
            minimumSampleSize: cfg.minimumSampleSize,
            updatedByUserId: cfg.updatedByUserId,
          },
        }),
    );
    entityIds.anomalyRuleConfigs.push(cfg.id);
  }

  for (const bsched of plan.briefingSchedules) {
    await withTxRls(
      prisma,
      { organizationId: bsched.organizationId, userId: bsched.ownerUserId, role: bsched.scopeType === 'TEAM' ? 'TEAM_LEADER' : 'ORGANIZATION_ADMIN' },
      (tx) =>
        tx.aIBriefingSchedule.create({
          data: {
            id: bsched.id,
            ownerUserId: bsched.ownerUserId,
            organizationId: bsched.organizationId,
            teamId: bsched.teamId,
            scopeType: bsched.scopeType,
            briefingType: bsched.briefingType,
            timezone: bsched.timezone,
            scheduledLocalTime: bsched.scheduledLocalTime,
            scheduledWeekday: bsched.scheduledWeekday,
            scheduledMonthDay: bsched.scheduledMonthDay,
            enabled: false,
          },
        }),
    );
    entityIds.aiBriefingSchedules.push(bsched.id);
  }

  for (const rsched of plan.reportSchedules) {
    await withTxRls(
      prisma,
      { organizationId: rsched.organizationId, userId: rsched.ownerUserId, role: rsched.scopeType === 'TEAM' ? 'TEAM_LEADER' : 'ORGANIZATION_ADMIN' },
      (tx) =>
        tx.intelligenceReportSchedule.create({
          data: {
            id: rsched.id,
            ownerUserId: rsched.ownerUserId,
            organizationId: rsched.organizationId,
            teamId: rsched.teamId,
            scopeType: rsched.scopeType,
            reportType: rsched.reportType,
            frequency: rsched.frequency,
            formats: rsched.formats,
            timezone: rsched.timezone,
            scheduledLocalTime: rsched.scheduledLocalTime,
            scheduledWeekday: rsched.scheduledWeekday,
            scheduledMonthDay: rsched.scheduledMonthDay,
            enabled: false,
          },
        }),
    );
    entityIds.intelligenceReportSchedules.push(rsched.id);
  }

  // 7. Anomaly & Recommendation Review Events (note: existing records get reviewed & status updated)
  for (const rev of plan.anomalyReviews) {
    await withTxRls(
      prisma,
      { organizationId: rev.organizationId, userId: rev.actorUserId, role: 'ORGANIZATION_ADMIN' },
      async (tx) => {
        await tx.anomalyReviewEvent.create({
          data: {
            id: rev.reviewEventId,
            anomalyId: rev.anomalyId,
            actorUserId: rev.actorUserId,
            previousStatus: rev.previousStatus,
            newStatus: rev.newStatus,
            reviewNotes: rev.reviewNotes,
            createdAt: rev.createdAt,
          },
        });
        await tx.operationalAnomaly.update({
          where: { id: rev.anomalyId },
          data: {
            status: rev.newStatus,
            reviewedByUserId: rev.actorUserId,
            reviewedAt: rev.createdAt,
            resolvedAt:
              rev.newStatus === AnomalyStatus.RESOLVED || rev.newStatus === AnomalyStatus.DISMISSED
                ? rev.createdAt
                : null,
          },
        });
      },
    );
    entityIds.anomalyReviewEvents.push(rev.reviewEventId);
  }

  for (const recRev of plan.recommendationReviews) {
    await withTxRls(
      prisma,
      { organizationId: recRev.organizationId, userId: recRev.actorUserId, role: 'ORGANIZATION_ADMIN' },
      async (tx) => {
        await tx.recommendationReviewEvent.create({
          data: {
            id: recRev.reviewEventId,
            recommendationId: recRev.recommendationId,
            actorUserId: recRev.actorUserId,
            previousStatus: recRev.previousStatus,
            newStatus: recRev.newStatus,
            notes: recRev.notes,
            createdAt: recRev.createdAt,
          },
        });
        await tx.operationalRecommendation.update({
          where: { id: recRev.recommendationId },
          data: {
            status: recRev.newStatus,
            reviewedByUserId: recRev.actorUserId,
            reviewedAt: recRev.createdAt,
            implementedAt:
              recRev.newStatus === RecommendationStatus.IMPLEMENTED ? recRev.createdAt : null,
          },
        });
      },
    );
    entityIds.recommendationReviewEvents.push(recRev.reviewEventId);
  }

  // 8. Activity Events, Notifications & Audit Logs
  await createManyChunked(plan.activityEvents, 100, async (batch) => {
    await prisma.activityEvent.createMany({ data: batch, skipDuplicates: true });
  });
  entityIds.activityEvents.push(...plan.activityEvents.map((a) => a.id));

  await createManyChunked(plan.notifications, 50, async (batch) => {
    await prisma.notification.createMany({
      data: batch.map((n) => ({
        id: n.id,
        organizationId: n.organizationId,
        userId: n.userId,
        title: n.title,
        body: n.body,
        isRead: n.isRead,
        readAt: n.readAt,
        dedupeKey: n.dedupeKey,
        actionUrl: n.actionUrl,
        metadata: n.metadata,
        createdAt: n.createdAt,
      })),
      skipDuplicates: true,
    });
  });
  entityIds.notifications.push(...plan.notifications.map((n) => n.id));

  await createManyChunked(plan.auditLogs, 50, async (batch) => {
    await prisma.auditLog.createMany({ data: batch, skipDuplicates: true });
  });
  entityIds.auditLogs.push(...plan.auditLogs.map((a) => a.id));

  // 9. Ask TraceMind Conversations & Messages (RLS-scoped; zero SUPER_ADMIN)
  for (const conv of plan.conversations) {
    await withTxRls(
      prisma,
      { organizationId: conv.organizationId, userId: conv.ownerUserId, role: conv.roleAtCreation },
      async (tx) => {
        await tx.aIConversation.create({
          data: {
            id: conv.id,
            ownerUserId: conv.ownerUserId,
            organizationId: conv.organizationId,
            title: conv.title,
            roleAtCreation: conv.roleAtCreation,
            scopeMetadata: conv.scopeMetadata,
            activeFilters: conv.activeFilters,
            summaryText: conv.summaryText,
            lastMessageAt: conv.lastMessageAt,
          },
        });
        for (const msg of conv.messages) {
          await tx.aIMessage.create({
            data: {
              id: msg.id,
              conversationId: conv.id,
              role: msg.role,
              status: 'COMPLETED',
              content: msg.content,
              requestId: msg.requestId,
              idempotencyKey: msg.idempotencyKey,
              appliedFilters: conv.activeFilters,
              dataSources: msg.dataSources,
              limitations: msg.limitations,
              structuredBlocks: msg.structuredBlocks ?? Prisma.DbNull,
              provider: msg.role === 'ASSISTANT' ? 'SYSTEM_FALLBACK' : null,
              model: msg.role === 'ASSISTANT' ? 'deterministic-enrichment-v1' : null,
              latencyMs: msg.role === 'ASSISTANT' ? 140 : null,
              createdAt: msg.createdAt,
            },
          });
          entityIds.aiMessages.push(msg.id);
        }
      },
    );
    entityIds.aiConversations.push(conv.id);
  }

  // 10. Drive Real Intelligence Engines on Newly Enriched Demo Organizations (Apex & Summit)
  // Force AI_ENABLED=false and schedulers off so zero paid Gemini calls are ever made
  process.env.AI_ENABLED = 'false';
  process.env.AI_BRIEFING_SCHEDULER_ENABLED = 'false';
  process.env.AI_ANOMALY_SCHEDULER_ENABLED = 'false';
  process.env.AI_RECOMMENDATION_SCHEDULER_ENABLED = 'false';
  process.env.AI_REPORT_SCHEDULER_ENABLED = 'false';
  process.env.AI_BRIEFING_MANUAL_RATE_LIMIT_PER_HOUR = '100';
  process.env.AI_REPORT_MANUAL_RATE_LIMIT_PER_HOUR = '100';

  const engineStartTimestamp = new Date();
  const orgRows = await prisma.organization.findMany();
  const orgMap = new Map(orgRows.map((o) => [o.id, o]));
  const allPerms = (await prisma.permission.findMany({ select: { code: true } })).map(
    (p) => p.code as PermissionCode,
  );
  const allActors = await prisma.user.findMany({
    include: { role: { select: { systemRole: true } } },
  });
  const actorMap = new Map(allActors.map((u) => [u.id, u]));

  const buildActor = (userId: string, orgId: string): AuthenticatedUser => {
    const u = actorMap.get(userId)!;
    const o = orgMap.get(orgId)!;
    return {
      id: u.id,
      email: u.email,
      organizationId: u.organizationId,
      role: u.role.systemRole as unknown as AuthenticatedUser['role'],
      platform: 'web',
      permissions: allPerms,
      firstName: u.firstName,
      lastName: u.lastName,
      organization: {
        id: o.id,
        name: o.name,
        slug: o.slug,
        industry: o.industry,
        timezone: o.timezone,
        subscriptionTier: o.subscriptionTier,
        isActive: true,
      },
    };
  };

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

  try {
    const prismaService = app.get(PrismaService);
    const redisService = app.get(RedisService);
    const anomalyService = app.get(AIAnomalyService);
    const recommendationService = app.get(AIRecommendationService);
    const briefingService = app.get(AIBriefingService);
    const reportService = app.get(AIReportService);

    for (const orgId of plan.engineTargets.anomalyOrgIds) {
      const admin = allActors.find(
        (u) => u.organizationId === orgId && u.role.systemRole === 'ORGANIZATION_ADMIN',
      );
      const actorId = admin?.id;
      if (!actorId) continue;

      await redisService.acquireLock(`ai:rec:post-anomaly:${orgId}`, 'enrich-sync', 300);

      const anomRun = await withPrismaRls(
        prismaService,
        { organizationId: orgId, userId: actorId, role: 'ORGANIZATION_ADMIN' },
        (db) =>
          db.anomalyDetectionRun.create({
            data: {
              organizationId: orgId,
              triggerType: AnomalyRunTriggerType.MANUAL,
              status: AnomalyRunStatus.QUEUED,
            },
          }),
      );
      entityIds.anomalyDetectionRuns.push(anomRun.id);

      await anomalyService.executeDetectionRunJob({
        runId: anomRun.id,
        organizationId: orgId,
        triggerType: 'MANUAL',
        requestedByUserId: actorId,
      });

      const recRun = await withPrismaRls(
        prismaService,
        { organizationId: orgId, userId: actorId, role: 'ORGANIZATION_ADMIN' },
        (db) =>
          db.recommendationGenerationRun.create({
            data: {
              organizationId: orgId,
              triggerType: RecommendationRunTriggerType.MANUAL,
              status: RecommendationRunStatus.QUEUED,
            },
          }),
      );
      entityIds.recommendationRuns.push(recRun.id);

      await recommendationService.executeGenerationRunJob({
        runId: recRun.id,
        organizationId: orgId,
        triggerType: 'MANUAL',
        requestedByUserId: actorId,
      });

      const createdAnoms = await withPrismaRls(
        prismaService,
        { organizationId: orgId, userId: actorId, role: 'ORGANIZATION_ADMIN' },
        (db) =>
          db.operationalAnomaly.findMany({
            where: { organizationId: orgId, createdAt: { gte: engineStartTimestamp } },
            select: { id: true },
          }),
      );
      entityIds.operationalAnomalies.push(...createdAnoms.map((a) => a.id));

      const createdRecs = await withPrismaRls(
        prismaService,
        { organizationId: orgId, userId: actorId, role: 'ORGANIZATION_ADMIN' },
        (db) =>
          db.operationalRecommendation.findMany({
            where: { organizationId: orgId, createdAt: { gte: engineStartTimestamp } },
            select: { id: true },
          }),
      );
      entityIds.operationalRecommendations.push(...createdRecs.map((r) => r.id));
    }

    const startDateKey = new Date(plan.referenceDate.getTime() - 29 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const endDateKey = new Date(plan.referenceDate.getTime() - 86_400_000)
      .toISOString()
      .slice(0, 10);

    for (let i = 0; i < plan.engineTargets.briefingTargets.length; i += 1) {
      const bt = plan.engineTargets.briefingTargets[i]!;
      const actor = buildActor(bt.actorUserId, bt.organizationId);
      const res = await briefingService.generateOnDemand({
        actor,
        dto: {
          briefingType: bt.briefingType,
          scopeType: bt.scopeType,
          ...(bt.scopeType === 'ORGANIZATION' ? { organizationId: bt.organizationId } : { teamId: bt.teamId }),
          ...(bt.briefingType === 'CUSTOM'
            ? { startDate: startDateKey, endDate: endDateKey }
            : {}),
        },
        requestId: `enrich-brief-${i}-${bt.label.toLowerCase().replace(/\s+/g, '-')}`,
      });
      entityIds.aiBriefings.push(res.briefing.id);
      if (res.briefing.generationStatus !== AIBriefingStatus.COMPLETED) {
        await briefingService.executeBriefingGenerationJob({
          briefingId: res.briefing.id,
          actorUserId: actor.id,
          generationMode: 'ON_DEMAND',
        });
      }
    }

    for (let i = 0; i < plan.engineTargets.reportTargets.length; i += 1) {
      const rt = plan.engineTargets.reportTargets[i]!;
      const actor = buildActor(rt.actorUserId, rt.organizationId);
      const repRes = await reportService.generateOnDemand({
        actor,
        dto: {
          reportType: rt.reportType,
          cadence: 'CUSTOM',
          scopeType: rt.scopeType,
          ...(rt.scopeType === 'ORGANIZATION' ? { organizationId: rt.organizationId } : { teamId: rt.teamId }),
          startDate: startDateKey,
          endDate: endDateKey,
          formats: rt.formats,
        },
        requestId: `enrich-report-${i}-${rt.label.toLowerCase().replace(/\s+/g, '-')}`,
      });
      entityIds.intelligenceReports.push(repRes.report.id);
      if (repRes.report.generationStatus !== IntelligenceReportStatus.COMPLETED) {
        await reportService.executeReportGenerationJob({
          reportId: repRes.report.id,
          actorUserId: actor.id,
          generationMode: 'ON_DEMAND',
          requestedFormats: rt.formats,
        });
      }
    }

    // Collect newly created ReportFiles, AIUsageRecords, and engine Notifications
    const createdFiles = await withPrismaRls(
      prismaService,
      { role: 'SUPER_ADMIN', userId: '' },
      (db) =>
        db.intelligenceReportFile.findMany({
          where: { reportId: { in: entityIds.intelligenceReports } },
          select: { id: true, storageKey: true },
        }),
    );
    entityIds.intelligenceReportFiles.push(...createdFiles.map((f) => f.id));
    reportStorageKeys.push(...createdFiles.map((f) => f.storageKey).filter(Boolean));

    const createdUsage = await withPrismaRls(
      prismaService,
      { role: 'SUPER_ADMIN', userId: '' },
      (db) =>
        db.aIUsageRecord.findMany({
          where: { createdAt: { gte: engineStartTimestamp } },
          select: { id: true },
        }),
    );
    entityIds.aiUsageRecords.push(...createdUsage.map((u) => u.id));

    const createdEngineNotifs = await prisma.notification.findMany({
      where: {
        createdAt: { gte: engineStartTimestamp },
        id: { notIn: entityIds.notifications },
      },
      select: { id: true },
    });
    entityIds.notifications.push(...createdEngineNotifs.map((n) => n.id));
  } finally {
    await app.close();
  }

  // Write local credentials & manifest outside git repo tracking
  writeEnrichmentCredentials(
    credentialEntries.map((c) => ({
      email: c.email,
      password: c.password,
      organizationSlug: c.organizationSlug,
      systemRole: c.systemRole,
      status: c.status,
      provenance: ENRICHMENT_PROVENANCE,
    })),
  );

  const manifest: EnrichmentManifest = {
    enrichmentVersion: ENRICHMENT_VERSION,
    syntheticProvenance: ENRICHMENT_PROVENANCE,
    seed: plan.seed,
    executedAt: new Date().toISOString(),
    referenceDate: plan.referenceDate.toISOString(),
    targetDatabase: targetDb,
    preEnrichCounts: plan.baselineCounts,
    entityIds,
    files: {
      evidenceStorageKeys,
      reportStorageKeys,
    },
  };
  writeEnrichmentManifest(manifest);

  return { manifest, evidenceBytesWritten };
}
