import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const nodeEnv = process.env.NODE_ENV ?? 'development';
    const configuredRuntimeUrl = process.env.RUNTIME_DATABASE_URL?.trim();
    if (nodeEnv === 'production' && !configuredRuntimeUrl) {
      throw new Error(
        'RUNTIME_DATABASE_URL is required in production so Prisma cannot fall back to privileged migration credentials.',
      );
    }
    const runtimeUrl = configuredRuntimeUrl || process.env.DATABASE_URL;
    super({
      ...(runtimeUrl ? { datasources: { db: { url: runtimeUrl } } } : {}),
      log:
        nodeEnv === 'development'
          ? ['warn', 'error']
          : ['error'],
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Connected to PostgreSQL database');
    } catch (error) {
      this.logger.warn(
        `Database connection deferred or unavailable on startup: ${(error as Error).message}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Executes a callback inside an organization-scoped transaction that also sets
   * `app.current_organization_id` for defense-in-depth PostgreSQL RLS policies.
   */
  async withTenantContext<T>(
    organizationId: string,
    fn: (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${organizationId}, true)`;
      return fn(tx);
    });
  }

  /**
   * Executes a callback inside an actor- and tenant-scoped transaction setting
   * `app.current_user_id`, `app.current_organization_id`, and `app.current_system_role`
   * for defense-in-depth PostgreSQL Row-Level Security enforcement.
   */
  async withActorContext<T>(
    actor: { id: string; organizationId: string | null; role: string },
    fn: (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${actor.id}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${actor.organizationId ?? ''}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_system_role', ${actor.role}, true)`;
      return fn(tx);
    });
  }
}
