import { randomUUID, timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import {
  AIToolName,
  AuthenticatedUser,
  PermissionCode,
  SystemRole,
} from '@tracemind/shared-types';
import { PrismaService } from '@/database/prisma.service';
import { AIExecutionContextService } from '../ai-execution-context.service';

export interface InternalToolRequest extends Request {
  actor?: AuthenticatedUser;
  executionRequestId?: string;
}

@Injectable()
export class InternalToolExecutionGuard implements CanActivate {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly executionContextService: AIExecutionContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<InternalToolRequest>();

    const expectedToken = this.configService.get<string>('intelligence.internalToken')?.trim();
    const providedTokenHeader = request.headers['x-internal-service-token'];
    const providedToken =
      typeof providedTokenHeader === 'string' ? providedTokenHeader.trim() : '';

    if (!expectedToken || !providedToken || !this.constantTimeEquals(providedToken, expectedToken)) {
      throw new UnauthorizedException('Invalid internal service authentication token');
    }

    const contextHeader = request.headers['x-ai-execution-context'];
    const contextToken = typeof contextHeader === 'string' ? contextHeader.trim() : '';
    if (!contextToken) {
      throw new UnauthorizedException('Missing signed AI execution context');
    }

    const headerRequestId = request.headers['x-request-id'];
    const requestId =
      (typeof headerRequestId === 'string' && headerRequestId.trim()) ||
      request.id ||
      randomUUID();

    const bodyTool =
      request.body && typeof request.body === 'object'
        ? String((request.body as Record<string, unknown>).tool ?? '')
        : '';

    const claims = await this.executionContextService.verifyAndConsumeToolCall({
      token: contextToken,
      requestId: String(requestId),
      tool: bodyTool as AIToolName,
    });

    const dbUser = await this.prisma.user.findFirst({
      where: {
        id: claims.sub,
        deletedAt: null,
      },
      include: {
        role: {
          include: {
            permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
        organization: true,
      },
    });

    if (!dbUser || dbUser.status !== 'ACTIVE') {
      throw new UnauthorizedException('Authenticated user is no longer active');
    }

    if (
      dbUser.role.systemRole === SystemRole.FIELD_AGENT ||
      dbUser.role.systemRole === SystemRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'Your role is not permitted to execute operational AI tools',
      );
    }

    if (
      dbUser.role.systemRole !== claims.role ||
      (dbUser.organizationId ?? null) !== (claims.organizationId ?? null)
    ) {
      throw new ForbiddenException('User authorization scope no longer matches execution context');
    }

    if (dbUser.organization && !dbUser.organization.isActive) {
      throw new ForbiddenException('Organization account is suspended');
    }

    request.actor = {
      id: dbUser.id,
      organizationId: dbUser.organizationId ?? null,
      email: dbUser.email,
      firstName: dbUser.firstName,
      lastName: dbUser.lastName,
      role: dbUser.role.systemRole as SystemRole,
      platform: 'web',
      permissions: dbUser.role.permissions.map(
        (rp) => rp.permission.code as PermissionCode,
      ),
      organization: dbUser.organization
        ? {
            id: dbUser.organization.id,
            name: dbUser.organization.name,
            slug: dbUser.organization.slug,
            industry: dbUser.organization.industry,
            timezone: dbUser.organization.timezone,
            subscriptionTier: dbUser.organization.subscriptionTier,
            isActive: dbUser.organization.isActive,
          }
        : null,
    };
    request.executionRequestId = String(requestId);
    return true;
  }

  private constantTimeEquals(a: string, b: string): boolean {
    const aBuf = Buffer.from(a, 'utf8');
    const bBuf = Buffer.from(b, 'utf8');
    return aBuf.length === bBuf.length && timingSafeEqual(aBuf, bBuf);
  }
}
