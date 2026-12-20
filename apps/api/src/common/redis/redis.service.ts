import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

const INCR_WITH_TTL_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return current
`;

const INCR_BY_WITH_TTL_LUA = `
local current = redis.call('INCRBY', KEYS[1], tonumber(ARGV[1]))
if current == tonumber(ARGV[1]) then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
elseif redis.call('TTL', KEYS[1]) < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
end
return current
`;

const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private connectPromise: Promise<void> | null = null;
  private readonly useInMemoryForTests: boolean;

  private readonly memValues = new Map<string, { value: string; expMs: number }>();
  private readonly memCounters = new Map<string, { count: number; expMs: number }>();

  constructor(private readonly configService: ConfigService) {
    const isTestEnv = configService.get<string>('app.nodeEnv', 'development') === 'test';
    const forceRealRedis = process.env.AI_REDIS_TEST_REAL === 'true';
    this.useInMemoryForTests = isTestEnv && !forceRealRedis;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
      this.client = null;
    }
  }

  private async getConnectedClient(): Promise<Redis> {
    if (!this.client) {
      const url = this.configService.get<string>('redis.url');
      const host = this.configService.get<string>('redis.host', 'localhost');
      const port = this.configService.get<number>('redis.port', 6379);
      const password = this.configService.get<string>('redis.password');

      this.client = url
        ? new Redis(url, {
            lazyConnect: true,
            maxRetriesPerRequest: 1,
            connectTimeout: 1500,
            enableOfflineQueue: false,
          })
        : new Redis({
            host,
            port,
            password,
            lazyConnect: true,
            maxRetriesPerRequest: 1,
            connectTimeout: 1500,
            enableOfflineQueue: false,
          });
      this.client.on('error', (err) => {
        this.logger.warn(`Redis connection error: ${err.message}`);
      });
    }

    if (this.client.status !== 'ready') {
      if (!this.connectPromise) {
        this.connectPromise = this.client.connect().finally(() => {
          this.connectPromise = null;
        });
      }
      await this.connectPromise;
    }
    return this.client;
  }

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
    if (this.useInMemoryForTests) {
      this.cleanupMem();
      const now = Date.now();
      const entry = this.memCounters.get(key);
      if (!entry || entry.expMs <= now) {
        this.memCounters.set(key, { count: 1, expMs: now + ttlSeconds * 1000 });
        return 1;
      }
      entry.count += 1;
      return entry.count;
    }

    try {
      const client = await this.getConnectedClient();
      const count = await client.eval(INCR_WITH_TTL_LUA, 1, key, String(ttlSeconds));
      return Number(count);
    } catch (error) {
      this.logger.error(`Redis atomic increment failed for ${key}: ${(error as Error).message}`);
      throw new ServiceUnavailableException({
        code: 'AI_SECURITY_STORE_UNAVAILABLE',
        message: 'Distributed security and rate-limit store is temporarily unavailable.',
      });
    }
  }

  async incrementByWithTtl(key: string, amount: number, ttlSeconds: number): Promise<number> {
    const safeAmount = Math.max(0, Math.floor(amount));
    if (this.useInMemoryForTests) {
      this.cleanupMem();
      const now = Date.now();
      const entry = this.memCounters.get(key);
      if (!entry || entry.expMs <= now) {
        this.memCounters.set(key, { count: safeAmount, expMs: now + ttlSeconds * 1000 });
        return safeAmount;
      }
      entry.count += safeAmount;
      return entry.count;
    }

    try {
      const client = await this.getConnectedClient();
      const count = await client.eval(
        INCR_BY_WITH_TTL_LUA,
        1,
        key,
        String(safeAmount),
        String(ttlSeconds),
      );
      return Number(count);
    } catch (error) {
      this.logger.error(`Redis atomic incrementBy failed for ${key}: ${(error as Error).message}`);
      throw new ServiceUnavailableException({
        code: 'AI_SECURITY_STORE_UNAVAILABLE',
        message: 'Distributed quota store is temporarily unavailable.',
      });
    }
  }

  async getCounterValue(key: string): Promise<number> {
    if (this.useInMemoryForTests) {
      this.cleanupMem();
      const entry = this.memCounters.get(key);
      return entry && entry.expMs > Date.now() ? entry.count : 0;
    }
    try {
      const client = await this.getConnectedClient();
      const raw = await client.get(key);
      return raw ? Number(raw) || 0 : 0;
    } catch (error) {
      this.logger.error(`Redis quota read failed for ${key}: ${(error as Error).message}`);
      throw new ServiceUnavailableException({
        code: 'AI_SECURITY_STORE_UNAVAILABLE',
        message: 'Distributed quota store is temporarily unavailable.',
      });
    }
  }

  async ping(): Promise<'up' | 'down'> {
    if (this.useInMemoryForTests) return 'up';
    try {
      const client = await this.getConnectedClient();
      const pong = await client.ping();
      return pong === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async decrementIfPositive(key: string): Promise<void> {
    if (this.useInMemoryForTests) {
      const entry = this.memCounters.get(key);
      if (entry) {
        if (entry.count <= 1) {
          this.memCounters.delete(key);
        } else {
          entry.count -= 1;
        }
      }
      return;
    }

    try {
      const client = await this.getConnectedClient();
      const val = await client.decr(key);
      if (val <= 0) {
        await client.del(key);
      }
    } catch (error) {
      this.logger.warn(`Redis decrement failed for ${key}: ${(error as Error).message}`);
    }
  }

  async acquireLock(key: string, ownerToken: string, ttlSeconds: number): Promise<boolean> {
    if (this.useInMemoryForTests) {
      this.cleanupMem();
      const existing = this.memValues.get(key);
      if (existing && existing.expMs > Date.now()) {
        return false;
      }
      this.memValues.set(key, { value: ownerToken, expMs: Date.now() + ttlSeconds * 1000 });
      return true;
    }

    try {
      const client = await this.getConnectedClient();
      const res = await client.set(key, ownerToken, 'EX', ttlSeconds, 'NX');
      return res === 'OK';
    } catch (error) {
      this.logger.error(`Redis lock acquire failed for ${key}: ${(error as Error).message}`);
      throw new ServiceUnavailableException({
        code: 'AI_SECURITY_STORE_UNAVAILABLE',
        message: 'Distributed lock store is temporarily unavailable.',
      });
    }
  }

  async releaseLock(key: string, ownerToken: string): Promise<void> {
    if (this.useInMemoryForTests) {
      const existing = this.memValues.get(key);
      if (existing && existing.value === ownerToken) {
        this.memValues.delete(key);
      }
      return;
    }

    try {
      const client = await this.getConnectedClient();
      await client.eval(RELEASE_LOCK_LUA, 1, key, ownerToken);
    } catch (error) {
      this.logger.warn(`Redis lock release failed for ${key}: ${(error as Error).message}`);
    }
  }

  async setFlag(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (this.useInMemoryForTests) {
      this.cleanupMem();
      this.memValues.set(key, { value, expMs: Date.now() + ttlSeconds * 1000 });
      return;
    }

    try {
      const client = await this.getConnectedClient();
      await client.set(key, value, 'EX', ttlSeconds);
    } catch (error) {
      this.logger.error(`Redis setFlag failed for ${key}: ${(error as Error).message}`);
      throw new ServiceUnavailableException({
        code: 'AI_SECURITY_STORE_UNAVAILABLE',
        message: 'Distributed cancellation state store is temporarily unavailable.',
      });
    }
  }

  async getFlag(key: string): Promise<string | null> {
    if (this.useInMemoryForTests) {
      this.cleanupMem();
      const entry = this.memValues.get(key);
      if (!entry || entry.expMs <= Date.now()) {
        return null;
      }
      return entry.value;
    }

    try {
      const client = await this.getConnectedClient();
      return await client.get(key);
    } catch (error) {
      this.logger.warn(`Redis getFlag failed for ${key}: ${(error as Error).message}`);
      return null;
    }
  }

  async deleteFlag(key: string): Promise<void> {
    if (this.useInMemoryForTests) {
      this.memValues.delete(key);
      return;
    }

    try {
      const client = await this.getConnectedClient();
      await client.del(key);
    } catch (error) {
      this.logger.warn(`Redis deleteFlag failed for ${key}: ${(error as Error).message}`);
    }
  }

  private cleanupMem(): void {
    const now = Date.now();
    for (const [k, v] of this.memValues.entries()) {
      if (v.expMs <= now) this.memValues.delete(k);
    }
    for (const [k, v] of this.memCounters.entries()) {
      if (v.expMs <= now) this.memCounters.delete(k);
    }
  }
}
