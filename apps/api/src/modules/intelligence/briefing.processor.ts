import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import type { Job } from 'bullmq';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { AIBriefingService, type BriefingQueueJobPayload } from './ai-briefing.service';

@Processor(TRACEMIND_QUEUES.BRIEFING_GENERATION, {
  concurrency: Number(process.env.AI_BRIEFING_MAX_CONCURRENCY ?? 3),
})
export class BriefingProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(BriefingProcessor.name);

  constructor(private readonly briefingService: AIBriefingService) {
    super();
  }

  async process(job: Job<BriefingQueueJobPayload>): Promise<{ briefingId: string; status: string }> {
    const attemptNumber = (job.attemptsMade ?? 0) + 1;
    const maxAttempts = typeof job.opts?.attempts === 'number' ? job.opts.attempts : 3;

    this.logger.log(
      `Processing briefing job ${job.id} (briefing=${job.data.briefingId}, attempt=${attemptNumber}/${maxAttempts})`,
    );

    const result = await this.briefingService.executeBriefingGenerationJob(job.data, {
      attemptNumber,
      maxAttempts,
    });

    return {
      briefingId: result.id,
      status: result.generationStatus,
    };
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<BriefingQueueJobPayload> | undefined, err: Error) {
    this.logger.warn(
      `Briefing job ${job?.id ?? 'unknown'} failed on attempt ${(job?.attemptsMade ?? 0) + 1}: ${err.message}`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close().catch((err) => {
        this.logger.warn(`Graceful worker close warning: ${(err as Error).message}`);
      });
    }
  }
}
