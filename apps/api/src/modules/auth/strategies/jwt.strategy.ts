import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import {
  AuthenticatedUser,
  ClientPlatform,
  PermissionCode,
  SystemRole,
} from '@tracemind/shared-types';
import { PrismaService } from '@/database/prisma.service';

export interface JwtAccessPayload {
  sub: string;
  orgId: string | null;
  role: SystemRole;
  email: string;
  platform: ClientPlatform;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('auth.accessSecret', ''),
    });
  }

  async validate(payload: JwtAccessPayload): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: payload.sub,
        deletedAt: null,
        status: 'ACTIVE',
      },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            industry: true,
            timezone: true,
            subscriptionTier: true,
            isActive: true,
            deletedAt: true,
          },
        },
        role: {
          include: {
            permissions: {
              include: {
                permission: {
                  select: { code: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User session is no longer active');
    }

    const role = (user.role.systemRole ?? SystemRole.FIELD_AGENT) as SystemRole;
    const platform: ClientPlatform = payload.platform === 'mobile' ? 'mobile' : 'web';

    if (role !== SystemRole.SUPER_ADMIN) {
      if (!user.organization || !user.organization.isActive || user.organization.deletedAt) {
        throw new UnauthorizedException('Organization workspace is inactive or unavailable');
      }
    }

    if (role === SystemRole.FIELD_AGENT && platform !== 'mobile') {
      throw new ForbiddenException(
        'Employees are restricted to the mobile application and cannot access the web portal.',
      );
    }

    const permissions = user.role.permissions.map(
      (rp) => rp.permission.code as PermissionCode,
    );

    return {
      id: user.id,
      organizationId: user.organizationId ?? null,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role,
      platform,
      permissions,
      organization: user.organization
        ? {
            id: user.organization.id,
            name: user.organization.name,
            slug: user.organization.slug,
            industry: user.organization.industry,
            timezone: user.organization.timezone,
            subscriptionTier: user.organization.subscriptionTier,
            isActive: user.organization.isActive,
          }
        : null,
    };
  }
}
