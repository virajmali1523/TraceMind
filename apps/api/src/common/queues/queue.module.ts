import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_JOB_OPTIONS, TRACEMIND_QUEUES } from './queue.constants';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redisUrl = configService.get<string>('redis.url');
        if (redisUrl) {
          const parsed = new URL(redisUrl);
          return {
            connection: {
              host: parsed.hostname,
              port: Number(parsed.port || 6379),
              password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
              username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
              ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
              lazyConnect: true,
              maxRetriesPerRequest: null,
              enableOfflineQueue: false,
            },
            defaultJobOptions: DEFAULT_JOB_OPTIONS,
          };
        }
        return {
          connection: {
            host: configService.get<string>('redis.host', 'localhost'),
            port: configService.get<number>('redis.port', 6379),
            password: configService.get<string>('redis.password'),
            lazyConnect: true,
            maxRetriesPerRequest: null,
            enableOfflineQueue: false,
          },
          defaultJobOptions: DEFAULT_JOB_OPTIONS,
        };
      },
    }),
    BullModule.registerQueue(
      { name: TRACEMIND_QUEUES.GPS_PROCESSING },
      { name: TRACEMIND_QUEUES.ROUTE_CALCULATION },
      { name: TRACEMIND_QUEUES.VISIT_VERIFICATION },
      { name: TRACEMIND_QUEUES.REPORT_GENERATION },
      { name: TRACEMIND_QUEUES.NOTIFICATION_DELIVERY },
      { name: TRACEMIND_QUEUES.AI_ANALYSIS },
      { name: TRACEMIND_QUEUES.BRIEFING_GENERATION },
      { name: TRACEMIND_QUEUES.ANOMALY_DETECTION },
      { name: TRACEMIND_QUEUES.RECOMMENDATION_GENERATION },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
