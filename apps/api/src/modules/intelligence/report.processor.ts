import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleDestroy } from '@nestjs/common';
import type { Job } from 'bullmq';
import { TRACEMIND_QUEUES } from '@/common/queues/queue.constants';
import { AIReportService, type ReportQueueJobPayload } from './ai-report.service';

@Processor(TRACEMIND_QUEUES.REPORT_GENERATION, {
  concurrency: Number(process.env.AI_REPORT_MAX_CONCURRENCY ?? 2),
})
export class ReportProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(ReportProcessor.name);

  constructor(private readonly reportService: AIReportService) {
    super();
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.worker?.close();
    } catch {
      // Ignore shutdown close error during teardown
    }
  }

  async process(job: Job<ReportQueueJobPayload>): Promise<unknown> {
    return this.reportService.executeReportGenerationJob(job.data);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<ReportQueueJobPayload>, error: Error): void {
    this.logger.warn(`Report generation job ${job.id} (${job.data.reportId}) failed: ${error.message}`);
  }
}
