import type { PrismaClient } from '@prisma/client';
import type { PrismaService } from './prisma.service';

export type PrismaTxClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

export interface RlsExecutionScope {
  userId?: string | null;
  organizationId?: string | null;
  role?: string | null;
}

/**
 * Executes a Prisma callback within an explicit transaction-local PostgreSQL RLS context
 * (`app.current_user_id`, `app.current_organization_id`, `app.current_system_role`) when
 * backed by real `PrismaService`, while gracefully executing against test mocks when
 * `withActorContext` is not defined.
 */
export async function withPrismaRls<T>(
  prisma: PrismaService,
  scope: RlsExecutionScope,
  fn: (db: PrismaTxClient) => Promise<T>,
): Promise<T> {
  if (typeof (prisma as { withActorContext?: unknown }).withActorContext === 'function') {
    return prisma.withActorContext(
      {
        id: scope.userId ?? '',
        organizationId: scope.organizationId ?? null,
        role: scope.role ?? '',
      },
      fn,
    );
  }
  return fn(prisma as unknown as PrismaTxClient);
}
