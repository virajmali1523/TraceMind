import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AIToolName, SystemRole } from '@tracemind/shared-types';
import { RedisService } from '@/common/redis/redis.service';

export interface AIExecutionContextClaims {
  jti: string;
  requestId: string;
  sub: string;
  organizationId: string | null;
  role: SystemRole;
  allowedTools: AIToolName[];
  maxToolCalls: number;
  iat: number;
  exp: number;
}

@Injectable()
export class AIExecutionContextService {
  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  createContextToken(params: {
    requestId: string;
    userId: string;
    organizationId: string | null;
    role: SystemRole;
    allowedTools: AIToolName[];
    ttlSeconds?: number;
  }): { token: string; claims: AIExecutionContextClaims } {
    const secret = this.getSigningSecret();
    const nowSec = Math.floor(Date.now() / 1000);
    const maxToolCalls = this.configService.get<number>('intelligence.maxToolCalls', 6);
    const ttlSeconds = params.ttlSeconds ?? 90;

    const claims: AIExecutionContextClaims = {
      jti: randomUUID(),
      requestId: params.requestId,
      sub: params.userId,
      organizationId: params.organizationId,
      role: params.role,
      allowedTools: params.allowedTools,
      maxToolCalls,
      iat: nowSec,
      exp: nowSec + ttlSeconds,
    };

    const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
    const signatureB64 = this.signPayload(payloadB64, secret);

    return {
      token: `${payloadB64}.${signatureB64}`,
      claims,
    };
  }

  async verifyAndConsumeToolCall(params: {
    token: string;
    requestId: string;
    tool: AIToolName;
  }): Promise<AIExecutionContextClaims> {
    const secret = this.getSigningSecret();
    const parts = params.token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new UnauthorizedException('Malformed AI execution context token');
    }

    const [payloadB64, providedSigB64] = parts;
    const expectedSigB64 = this.signPayload(payloadB64, secret);

    const providedBuf = Buffer.from(providedSigB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
    if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
      throw new UnauthorizedException('Invalid AI execution context signature');
    }

    let claims: AIExecutionContextClaims;
    try {
      claims = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8'),
      ) as AIExecutionContextClaims;
    } catch {
      throw new UnauthorizedException('Invalid AI execution context payload');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims.exp || claims.exp <= nowSec) {
      throw new UnauthorizedException('AI execution context has expired');
    }

    if (!claims.requestId || claims.requestId !== params.requestId) {
      throw new UnauthorizedException('AI execution context correlation mismatch');
    }

    if (!Array.isArray(claims.allowedTools) || !claims.allowedTools.includes(params.tool)) {
      throw new ForbiddenException(`Tool '${params.tool}' is not permitted in this context`);
    }

    const ttlRemaining = Math.max(5, claims.exp - nowSec + 5);
    const count = await this.redisService.incrementWithTtl(`ai:ctx:${claims.jti}`, ttlRemaining);
    if (count > claims.maxToolCalls) {
      throw new ForbiddenException('Maximum tool execution count exceeded for this AI request');
    }

    return claims;
  }

  async acquireQueryQuota(userId: string, organizationId: string | null): Promise<() => Promise<void>> {
    const userLimit = this.configService.get<number>('intelligence.queryRateLimitPerMin', 20);
    const orgLimit = this.configService.get<number>('intelligence.orgRateLimitPerMin', 100);
    const maxConcurrency = this.configService.get<number>('intelligence.maxQueryConcurrency', 2);

    const userCount = await this.redisService.incrementWithTtl(`ai:rl:user:${userId}`, 60);
    if (userCount > userLimit) {
      throw new HttpException(
        {
          code: 'AI_RATE_LIMITED',
          message: 'User AI query rate limit exceeded. Please try again shortly.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (organizationId) {
      const orgCount = await this.redisService.incrementWithTtl(`ai:rl:org:${organizationId}`, 60);
      if (orgCount > orgLimit) {
        throw new HttpException(
          {
            code: 'AI_RATE_LIMITED',
            message: 'Organization AI query rate limit exceeded. Please try again shortly.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const concKey = `ai:conc:user:${userId}`;
    const active = await this.redisService.incrementWithTtl(concKey, 120);
    if (active > maxConcurrency) {
      await this.redisService.decrementIfPositive(concKey);
      throw new HttpException(
        {
          code: 'AI_CONCURRENCY_LIMIT',
          message:
            'Too many concurrent AI queries in flight. Please wait for the active query to finish.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return async () => {
      await this.redisService.decrementIfPositive(concKey);
    };
  }

  async acquireConversationLock(conversationId: string, requestId: string): Promise<() => Promise<void>> {
    const lockKey = `ai:lock:conv:${conversationId}`;
    const acquired = await this.redisService.acquireLock(lockKey, requestId, 120);
    if (!acquired) {
      throw new ConflictException({
        code: 'CONVERSATION_GENERATION_IN_PROGRESS',
        message: 'A response is already being generated for this conversation.',
      });
    }
    return async () => {
      await this.redisService.releaseLock(lockKey, requestId);
    };
  }

  async markConversationCancelled(conversationId: string): Promise<void> {
    await this.redisService.setFlag(`ai:cancel:conv:${conversationId}`, '1', 120);
  }

  async isConversationCancelled(conversationId: string): Promise<boolean> {
    const val = await this.redisService.getFlag(`ai:cancel:conv:${conversationId}`);
    return val === '1';
  }

  async clearConversationCancellation(conversationId: string): Promise<void> {
    if (typeof this.redisService.deleteFlag === 'function') {
      await this.redisService.deleteFlag(`ai:cancel:conv:${conversationId}`);
    } else {
      await this.redisService.setFlag(`ai:cancel:conv:${conversationId}`, '0', 1);
    }
  }

  private getSigningSecret(): string {
    const nodeEnv = this.configService.get<string>('app.nodeEnv', 'development');
    const dedicated = this.configService.get<string>('intelligence.executionContextSecret');
    const configured =
      nodeEnv === 'production'
        ? dedicated
        : dedicated ||
          this.configService.get<string>('intelligence.internalToken') ||
          this.configService.get<string>('auth.accessSecret');

    if (!configured || configured.trim().length < 16) {
      throw new UnauthorizedException('AI execution context signing secret is not configured');
    }
    return configured;
  }

  private signPayload(payloadB64: string, secret: string): string {
    return createHmac('sha256', secret).update(payloadB64).digest('base64url');
  }
}
