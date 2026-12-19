import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import type { Job } from 'bullmq';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { AIAnomalyService, type AnomalyDetectionJobPayload } from './ai-anomaly.service';

@Processor(TRACEMIND_QUEUES.ANOMALY_DETECTION, {
  concurrency: Number(process.env.AI_ANOMALY_MAX_CONCURRENCY ?? 3),
})
export class AnomalyProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(AnomalyProcessor.name);

  constructor(private readonly anomalyService: AIAnomalyService) {
    super();
  }

  async process(job: Job<AnomalyDetectionJobPayload>) {
    this.logger.log(
      `Running anomaly detection job ${job.id} for org=${job.data.organizationId} (${job.data.triggerType})`,
    );
    return this.anomalyService.executeDetectionRunJob(job.data);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<AnomalyDetectionJobPayload> | undefined, err: Error) {
    this.logger.warn(
      `Anomaly job ${job?.id ?? 'unknown'} failed on attempt ${(job?.attemptsMade ?? 0) + 1}: ${err.message}`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close().catch((err) => {
        this.logger.warn(`Graceful anomaly worker close warning: ${(err as Error).message}`);
      });
    }
  }
}
