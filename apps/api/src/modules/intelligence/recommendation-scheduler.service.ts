import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AIRecommendationService } from './ai-recommendation.service';

@Injectable()
export class RecommendationSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RecommendationSchedulerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private isTicking = false;

  constructor(
    private readonly recommendationService: AIRecommendationService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' && process.env.AI_REDIS_TEST_REAL !== 'true') {
      return;
    }
    const enabled = this.configService.get<boolean>(
      'intelligence.recommendationSchedulerEnabled',
      true,
    );
    if (!enabled) {
      this.logger.log('Recommendation generation scheduler disabled by configuration.');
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
      const queued = await this.recommendationService.triggerScheduledEvaluations(new Date());
      if (queued > 0) {
        this.logger.log(`Queued ${queued} scheduled recommendation evaluation run(s).`);
      }
    } catch (err) {
      this.logger.warn(`Recommendation scheduler tick error: ${(err as Error).message}`);
    } finally {
      this.isTicking = false;
    }
  }
}
