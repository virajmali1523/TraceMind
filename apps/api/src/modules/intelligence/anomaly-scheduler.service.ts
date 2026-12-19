import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AIAnomalyService } from './ai-anomaly.service';

@Injectable()
export class AnomalySchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AnomalySchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private isTickRunning = false;

  constructor(
    private readonly anomalyService: AIAnomalyService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get<string>('app.nodeEnv', 'development');
    const enabled = this.configService.get<boolean>('intelligence.anomalySchedulerEnabled', true);
    const intervalMin = this.configService.get<number>(
      'intelligence.anomalyEvaluationIntervalMinutes',
      60,
    );

    if (!enabled || nodeEnv === 'test') {
      this.logger.log(
        `Anomaly detection scheduler disabled (nodeEnv=${nodeEnv}, enabled=${enabled})`,
      );
      return;
    }

    const tickMs = Math.max(5 * 60_000, Math.min(intervalMin, 60) * 60_000);
    this.timer = setInterval(() => {
      void this.runTick();
    }, tickMs);
    this.timer.unref?.();
    this.logger.log(`Automated anomaly detection scheduler initialized (${intervalMin}m cadence)`);
  }

  async runTick(now = new Date()): Promise<number> {
    if (this.isTickRunning) return 0;
    this.isTickRunning = true;
    try {
      return await this.anomalyService.triggerScheduledEvaluations(now);
    } catch (err) {
      this.logger.error(`Anomaly scheduler tick failed: ${(err as Error).message}`);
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
