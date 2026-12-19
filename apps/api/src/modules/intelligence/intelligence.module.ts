import { Module } from '@nestjs/common';
import { StorageService } from '@/common/storage/storage.service';
import { AnalyticsModule } from '../analytics/analytics.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AIAnomalyService } from './ai-anomaly.service';
import { AIBriefingService } from './ai-briefing.service';
import { AIConversationService } from './ai-conversation.service';
import { AIExecutionContextService } from './ai-execution-context.service';
import { AIMetricsService } from './ai-metrics.service';
import { AIRecommendationService } from './ai-recommendation.service';
import { AIRecoveryService } from './ai-recovery.service';
import { AIReportService } from './ai-report.service';
import { AIToolRegistryService } from './ai-tool-registry.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';
import { AnomalyDetectionEngineService } from './anomaly-detection-engine.service';
import { AnomalySchedulerService } from './anomaly-scheduler.service';
import { AnomalyProcessor } from './anomaly.processor';
import { BriefingAccuracyValidator } from './briefing-accuracy.validator';
import { BriefingSchedulerService } from './briefing-scheduler.service';
import { BriefingSnapshotService } from './briefing-snapshot.service';
import { BriefingProcessor } from './briefing.processor';
import { InternalToolExecutionGuard } from './guards/internal-tool-execution.guard';
import { IntelligenceClient } from './intelligence.client';
import { IntelligenceController } from './intelligence.controller';
import { IntelligenceService } from './intelligence.service';
import { InternalIntelligenceController } from './internal-intelligence.controller';
import { RecommendationEngineService } from './recommendation-engine.service';
import { RecommendationSchedulerService } from './recommendation-scheduler.service';
import { RecommendationProcessor } from './recommendation.processor';
import { ReportExporterService } from './report-exporter.service';
import { ReportSchedulerService } from './report-scheduler.service';
import { ReportSnapshotService } from './report-snapshot.service';
import { ReportProcessor } from './report.processor';

const workerProviders =
  process.env.NODE_ENV !== 'test' || process.env.AI_REDIS_TEST_REAL === 'true'
    ? [BriefingProcessor, AnomalyProcessor, RecommendationProcessor, ReportProcessor]
    : [];

@Module({
  imports: [AnalyticsModule, NotificationsModule],
  controllers: [IntelligenceController, InternalIntelligenceController],
  providers: [
    StorageService,
    AIMetricsService,
    IntelligenceClient,
    AIExecutionContextService,
    AIUsageQuotaService,
    AIRecoveryService,
    AnomalyDetectionEngineService,
    AIAnomalyService,
    AnomalySchedulerService,
    RecommendationEngineService,
    AIRecommendationService,
    RecommendationSchedulerService,
    ReportSnapshotService,
    ReportExporterService,
    AIReportService,
    ReportSchedulerService,
    AIToolRegistryService,
    AIConversationService,
    BriefingSnapshotService,
    BriefingAccuracyValidator,
    AIBriefingService,
    BriefingSchedulerService,
    ...workerProviders,
    InternalToolExecutionGuard,
    IntelligenceService,
  ],
  exports: [
    IntelligenceService,
    IntelligenceClient,
    AIMetricsService,
    AIUsageQuotaService,
    AIConversationService,
    AIBriefingService,
    AIAnomalyService,
    AIRecommendationService,
    AIReportService,
  ],
})
export class IntelligenceModule {}
