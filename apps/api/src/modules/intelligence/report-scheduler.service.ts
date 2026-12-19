import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AIReportService } from './ai-report.service';

@Injectable()
export class ReportSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportSchedulerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private isTicking = false;

  constructor(
    private readonly reportService: AIReportService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' && process.env.AI_REDIS_TEST_REAL !== 'true') {
      return;
    }
    const enabled = this.configService.get<boolean>('intelligence.reportSchedulerEnabled', true);
    if (!enabled) {
      this.logger.log('AI Report scheduler disabled by configuration.');
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, 300_000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    if (this.isTicking) return;
    this.isTicking = true;
    try {
      const queued = await this.reportService.triggerDueSchedules(new Date());
      if (queued > 0) {
        this.logger.log(`Queued ${queued} scheduled AI report job(s).`);
      }
      const cleaned = await this.reportService.cleanupExpiredReports(new Date());
      if (cleaned > 0) {
        this.logger.log(`Cleaned up ${cleaned} expired report file(s).`);
      }
    } catch (err) {
      this.logger.warn(`AI Report scheduler tick error: ${(err as Error).message}`);
    } finally {
      this.isTicking = false;
    }
  }
}
