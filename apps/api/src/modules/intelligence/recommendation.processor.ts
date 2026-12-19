import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import type { Job } from 'bullmq';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import {
  AIRecommendationService,
  type RecommendationJobPayload,
} from './ai-recommendation.service';

@Processor(TRACEMIND_QUEUES.RECOMMENDATION_GENERATION, {
  concurrency: Number(
    process.env.AI_RECOMMENDATION_MAX_CONCURRENCY ?? process.env.AI_ANOMALY_MAX_CONCURRENCY ?? 3,
  ),
})
export class RecommendationProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(RecommendationProcessor.name);

  constructor(private readonly recommendationService: AIRecommendationService) {
    super();
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.worker?.close();
    } catch {
      // Ignore shutdown close error during teardown
    }
  }

  async process(job: Job<RecommendationJobPayload>): Promise<unknown> {
    return this.recommendationService.executeGenerationRunJob(job.data);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<RecommendationJobPayload>, error: Error): void {
    this.logger.warn(
      `Recommendation generation job ${job.id} (org=${job.data.organizationId}) failed: ${error.message}`,
    );
  }
}
