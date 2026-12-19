import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AIBriefingService } from './ai-briefing.service';

@Injectable()
export class BriefingSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BriefingSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private isTickRunning = false;

  constructor(
    private readonly briefingService: AIBriefingService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get<string>('app.nodeEnv', 'development');
    const enabled = this.configService.get<boolean>('intelligence.briefingSchedulerEnabled', true);

    if (!enabled || nodeEnv === 'test') {
      this.logger.log(
        `Briefing scheduler background polling disabled (nodeEnv=${nodeEnv}, enabled=${enabled})`,
      );
      return;
    }

    // Poll every 60 seconds for due enabled schedules (lightweight index lookup)
    this.timer = setInterval(() => {
      void this.runTick();
    }, 60_000);
    this.timer.unref?.();
    this.logger.log('Automated briefing scheduler initialized (60s interval)');
  }

  async runTick(now = new Date()): Promise<number> {
    if (this.isTickRunning) {
      return 0;
    }
    this.isTickRunning = true;
    try {
      return await this.briefingService.triggerDueSchedules(now);
    } catch (err) {
      this.logger.error(`Scheduler tick failed: ${(err as Error).message}`);
      return 0;
    } finally {
      this.isTickRunning = false;
    }
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
