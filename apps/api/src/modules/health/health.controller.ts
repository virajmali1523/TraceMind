import { timingSafeEqual } from 'node:crypto';
import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  Optional,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { SystemRole } from '@tracemind/shared-types';
import type { Request } from 'express';
import { Public } from '@/common/decorators/public.decorator';
import { RedisService } from '@/common/redis/redis.service';
import { StorageService } from '@/common/storage/storage.service';
import { PrismaService } from '@/database/prisma.service';
import { AIMetricsService } from '@/modules/intelligence/ai-metrics.service';
import { AIUsageQuotaService } from '@/modules/intelligence/ai-usage-quota.service';
import { IntelligenceClient } from '@/modules/intelligence/intelligence.client';

@ApiTags('Health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly storageService: StorageService,
    private readonly jwtService: JwtService,
    @Optional() private readonly intelligenceClient?: IntelligenceClient,
    @Optional() private readonly metricsService?: AIMetricsService,
    @Optional() private readonly usageQuota?: AIUsageQuotaService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness probe' })
  liveness() {
    return {
      status: 'ok',
      service: 'tracemind-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  @HealthCheck()
  @ApiOperation({
    summary: 'Readiness probe checking PostgreSQL, Redis, Storage, Queues, and AI configuration',
  })
  async readiness(): Promise<HealthCheckResult> {
    const isProd = this.configService.get<string>('app.nodeEnv') === 'production';

    return this.health.check([
      async (): Promise<HealthIndicatorResult> => {
        try {
          await this.prisma.$queryRaw`SELECT 1`;
          return { database: { status: 'up' } };
        } catch (error) {
          return {
            database: {
              status: 'down',
              ...(isProd ? {} : { message: (error as Error).message }),
            },
          };
        }
      },
      async (): Promise<HealthIndicatorResult> => {
        const status = await this.redisService.ping();
        return { redis: { status } };
      },
      async (): Promise<HealthIndicatorResult> => {
        const res = await this.storageService.checkReadiness();
        return { storage: { status: res.status, driver: res.driver } };
      },
      async (): Promise<HealthIndicatorResult> => {
        if (!this.intelligenceClient) {
          return { ai: { status: 'up', state: 'unwired' } };
        }
        const cfg = this.intelligenceClient.getConfiguration();
        if (!cfg.enabled) {
          return { ai: { status: 'up', state: 'disabled' } };
        }
        const statusRes = await this.intelligenceClient.fetchStatus('health-ready');
        return {
          ai: {
            status: 'up',
            state: statusRes.ok && statusRes.data?.providerConfigured ? 'ready' : 'degraded',
          },
        };
      },
    ]);
  }

  @Public()
  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @ApiOperation({
    summary: 'Prometheus-compatible operational metrics (requires SUPER_ADMIN JWT or internal token)',
  })
  async metrics(@Req() req: Request): Promise<string> {
    await this.assertMetricsAuthorized(req);
    const queues = this.usageQuota ? await this.usageQuota.getQueueHealthSnapshots() : [];
    const mapped = queues.map((q) => ({ name: q.queueName, waiting: q.waiting, failed: q.failed }));
    return this.metricsService ? this.metricsService.renderPrometheusMetrics(mapped) : '';
  }

  private async assertMetricsAuthorized(req: Request): Promise<void> {
    const internalExpected = this.configService.get<string>('intelligence.internalToken')?.trim();
    const internalProvided =
      typeof req.headers['x-internal-service-token'] === 'string'
        ? req.headers['x-internal-service-token'].trim()
        : '';

    if (internalExpected && internalProvided) {
      const a = Buffer.from(internalExpected, 'utf8');
      const b = Buffer.from(internalProvided, 'utf8');
      if (a.length === b.length && timingSafeEqual(a, b)) {
        return;
      }
    }

    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    if (!token) {
      throw new UnauthorizedException('Metrics endpoint requires SUPER_ADMIN or internal token');
    }
    try {
      const payload = await this.jwtService.verifyAsync<{ role?: string; sub?: string }>(token, {
        secret: this.configService.get<string>('auth.accessSecret'),
      });
      if (payload.role !== SystemRole.SUPER_ADMIN) {
        throw new ForbiddenException('Only SUPER_ADMIN may access platform telemetry metrics');
      }
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw new UnauthorizedException('Invalid metrics authorization token');
    }
  }
}
