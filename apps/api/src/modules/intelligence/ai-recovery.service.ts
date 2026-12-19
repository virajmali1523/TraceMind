import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AIBriefingStatus,
  AIMessageStatus,
  AnomalyRunStatus,
  IntelligenceReportStatus,
  RecommendationRunStatus,
} from '@prisma/client';
import { StorageService } from '@/common/storage/storage.service';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls, type RlsExecutionScope } from '@/database/rls.util';
import { AIMetricsService } from './ai-metrics.service';

@Injectable()
export class AIRecoveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AIRecoveryService.name);
  private timer: NodeJS.Timeout | null = null;
  private readonly systemScope: RlsExecutionScope = { role: 'SYSTEM_SCHEDULER' };

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storageService: StorageService,
    private readonly metricsService: AIMetricsService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    // Recover any interrupted jobs on startup and schedule every 10 minutes
    void this.runMaintenanceCycle().catch((err) => {
      this.logger.warn(`Initial AI recovery/retention sweep skipped: ${(err as Error).message}`);
    });
    this.timer = setInterval(() => {
      void this.runMaintenanceCycle().catch((err) => {
        this.logger.warn(`Scheduled AI recovery/retention sweep failed: ${(err as Error).message}`);
      });
    }, 10 * 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runMaintenanceCycle(now = new Date()): Promise<{
    recoveredMessages: number;
    recoveredBriefings: number;
    recoveredReports: number;
    recoveredRuns: number;
    purgedReports: number;
    purgedConversations: number;
    purgedUsageRecords: number;
  }> {
    const recovered = await this.recoverStaleGenerations(now);
    const retained = await this.runRetentionCleanup(now);
    return { ...recovered, ...retained };
  }

  async recoverStaleGenerations(now = new Date()): Promise<{
    recoveredMessages: number;
    recoveredBriefings: number;
    recoveredReports: number;
    recoveredRuns: number;
  }> {
    const msgCutoff = new Date(now.getTime() - 5 * 60_000);
    const jobCutoff = new Date(now.getTime() - 15 * 60_000);

    const [msgs, briefings, reports, anomRuns, recRuns] = await withPrismaRls(
      this.prisma,
      this.systemScope,
      (db) =>
        Promise.all([
          db.aIMessage.updateMany({
            where: {
              status: { in: [AIMessageStatus.PENDING, AIMessageStatus.STREAMING] },
              updatedAt: { lt: msgCutoff },
            },
            data: {
              status: AIMessageStatus.FAILED,
              errorCode: 'AI_GENERATION_INTERRUPTED',
            },
          }),
          db.aIBriefing.updateMany({
            where: {
              generationStatus: { in: [AIBriefingStatus.QUEUED, AIBriefingStatus.GENERATING] },
              updatedAt: { lt: jobCutoff },
            },
            data: {
              generationStatus: AIBriefingStatus.FAILED,
              errorCode: 'JOB_STALLED_RECOVERED',
              errorMessage: 'Briefing generation exceeded runtime window and was recovered cleanly.',
            },
          }),
          db.intelligenceReport.updateMany({
            where: {
              generationStatus: {
                in: [IntelligenceReportStatus.QUEUED, IntelligenceReportStatus.GENERATING],
              },
              updatedAt: { lt: jobCutoff },
            },
            data: {
              generationStatus: IntelligenceReportStatus.FAILED,
              errorCode: 'JOB_STALLED_RECOVERED',
              errorMessage: 'Report generation exceeded runtime window and was recovered cleanly.',
            },
          }),
          db.anomalyDetectionRun.updateMany({
            where: {
              status: { in: [AnomalyRunStatus.QUEUED, AnomalyRunStatus.RUNNING] },
              createdAt: { lt: jobCutoff },
            },
            data: {
              status: AnomalyRunStatus.FAILED,
              completedAt: now,
              failureMetadata: { reason: 'JOB_STALLED_RECOVERED' },
            },
          }),
          db.recommendationGenerationRun.updateMany({
            where: {
              status: { in: [RecommendationRunStatus.QUEUED, RecommendationRunStatus.RUNNING] },
              createdAt: { lt: jobCutoff },
            },
            data: {
              status: RecommendationRunStatus.FAILED,
              completedAt: now,
              failureMetadata: { reason: 'JOB_STALLED_RECOVERED' },
            },
          }),
        ]),
    );

    return {
      recoveredMessages: msgs.count,
      recoveredBriefings: briefings.count,
      recoveredReports: reports.count,
      recoveredRuns: anomRuns.count + recRuns.count,
    };
  }

  async runRetentionCleanup(now = new Date()): Promise<{
    purgedReports: number;
    purgedConversations: number;
    purgedUsageRecords: number;
  }> {
    const convRetentionDays = this.configService.get<number>(
      'intelligence.conversationRetentionDays',
      180,
    );
    const usageRetentionDays = this.configService.get<number>('intelligence.usageRetentionDays', 180);
    const convCutoff = new Date(now.getTime() - convRetentionDays * 86400_000);
    const usageCutoff = new Date(now.getTime() - usageRetentionDays * 86400_000);

    // 1) Purge expired IntelligenceReport rows + associated storage files
    const expiredReports = await withPrismaRls(this.prisma, this.systemScope, (db) =>
      db.intelligenceReport.findMany({
        where: {
          OR: [{ expiresAt: { lte: now } }, { deletedAt: { lt: convCutoff } }],
        },
        include: { files: true },
        take: 100,
      }),
    );

    let purgedReports = 0;
    for (const rep of expiredReports) {
      for (const f of rep.files) {
        try {
          await this.storageService.deleteReportObject(f.storageKey);
        } catch {
          this.metricsService.recordStorageCleanupFailure();
        }
      }
      await withPrismaRls(this.prisma, this.systemScope, (db) =>
        db.intelligenceReport.deleteMany({ where: { id: rep.id } }),
      );
      purgedReports += 1;
    }

    // 2) Purge soft-deleted conversations older than retention window + old telemetry
    // Note: AuditLog rows are explicitly preserved and never purged here.
    const [purgedConvs, purgedUsage] = await withPrismaRls(this.prisma, this.systemScope, (db) =>
      Promise.all([
        db.aIConversation.deleteMany({
          where: { deletedAt: { lt: convCutoff } },
        }),
        db.aIUsageRecord.deleteMany({
          where: { createdAt: { lt: usageCutoff } },
        }),
      ]),
    );

    return {
      purgedReports,
      purgedConversations: purgedConvs.count,
      purgedUsageRecords: purgedUsage.count,
    };
  }
}
