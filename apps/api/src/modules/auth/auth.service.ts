import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import {
  AuthenticatedUser,
  AuthSessionResponse,
  ClientPlatform,
  PermissionCode,
  SystemRole,
} from '@tracemind/shared-types';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterOrganizationDto,
  ResetPasswordDto,
  UpdateProfileDto,
} from './dto/auth.dto';
import { ROLE_DESCRIPTIONS, SYSTEM_ROLE_PERMISSIONS } from './role-defaults';
import { JwtAccessPayload } from './strategies/jwt.strategy';

export interface AuthRequestContext {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  async registerOrganization(
    dto: RegisterOrganizationDto,
    ctx: AuthRequestContext = {},
  ): Promise<AuthSessionResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await this.hashPassword(dto.password);
    const baseSlug = this.slugify(dto.organizationName);
    const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

    const created = await this.prisma.$transaction(async (tx) => {
      const allPermissions = Object.values(SystemRole).flatMap(
        (role) => SYSTEM_ROLE_PERMISSIONS[role],
      );
      const uniqueCodes = Array.from(new Set(allPermissions));

      for (const code of uniqueCodes) {
        const moduleName = code.split(':')[0] ?? 'general';
        await tx.permission.upsert({
          where: { code },
          update: {},
          create: {
            code,
            module: moduleName,
            description: `Allows ${code.replaceAll(':', ' ')}`,
          },
        });
      }

      const permissionRows = await tx.permission.findMany({
        where: { code: { in: uniqueCodes } },
      });
      const permissionMap = new Map(permissionRows.map((p) => [p.code, p.id]));

      const organization = await tx.organization.create({
        data: {
          name: dto.organizationName.trim(),
          slug,
          industry: dto.industry ?? 'Real Estate Sales',
          timezone: dto.timezone ?? 'UTC',
        },
      });

      const tenantRoles = [
        SystemRole.ORGANIZATION_ADMIN,
        SystemRole.TEAM_LEADER,
        SystemRole.FIELD_AGENT,
      ];

      let adminRoleId = '';

      for (const roleEnum of tenantRoles) {
        const role = await tx.role.create({
          data: {
            organizationId: organization.id,
            name: roleEnum,
            systemRole: roleEnum,
            description: ROLE_DESCRIPTIONS[roleEnum],
            isSystem: true,
          },
        });

        if (roleEnum === SystemRole.ORGANIZATION_ADMIN) {
          adminRoleId = role.id;
        }

        const codes = SYSTEM_ROLE_PERMISSIONS[roleEnum];
        const rolePermissionsData = codes
          .map((code) => permissionMap.get(code))
          .filter((id): id is string => Boolean(id))
          .map((permissionId) => ({
            roleId: role.id,
            permissionId,
          }));

        if (rolePermissionsData.length > 0) {
          await tx.rolePermission.createMany({
            data: rolePermissionsData,
            skipDuplicates: true,
          });
        }
      }

      const user = await tx.user.create({
        data: {
          organizationId: organization.id,
          roleId: adminRoleId,
          email: normalizedEmail,
          passwordHash,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          jobTitle: 'Organization Administrator',
          status: 'ACTIVE',
          lastLoginAt: new Date(),
        },
        include: {
          organization: true,
          role: {
            include: {
              permissions: {
                include: { permission: true },
              },
            },
          },
        },
      });

      return user;
    });

    const authUser = this.mapToAuthenticatedUser(created, 'web');
    const tokens = await this.issueTokenPair(authUser, 'web', ctx);

    await this.auditService.record({
      organizationId: authUser.organizationId,
      actorId: authUser.id,
      action: 'auth.organization_registered',
      resourceType: 'Organization',
      resourceId: authUser.organizationId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      afterState: {
        organizationName: authUser.organization?.name ?? null,
        adminEmail: authUser.email,
      },
    });

    return { user: authUser, tokens };
  }

  async login(dto: LoginDto, ctx: AuthRequestContext = {}): Promise<AuthSessionResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const platform: ClientPlatform = dto.deviceType === 'mobile' ? 'mobile' : 'web';

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        organization: true,
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const userRole = (user.role.systemRole ?? SystemRole.FIELD_AGENT) as SystemRole;

    if (userRole !== SystemRole.SUPER_ADMIN) {
      if (!user.organization || user.organization.deletedAt) {
        throw new UnauthorizedException('Invalid email or password');
      }
      if (!user.organization.isActive) {
        throw new ForbiddenException(
          'Your organization workspace is currently suspended. Contact platform support.',
        );
      }
    }

    if (user.status === 'SUSPENDED') {
      throw new ForbiddenException('Account is suspended. Contact your administrator.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException(
        `Account temporarily locked due to repeated failed attempts. Try again after ${user.lockedUntil.toISOString()}.`,
      );
    }

    const passwordValid = await argon2.verify(user.passwordHash, dto.password);

    if (!passwordValid) {
      const maxAttempts = this.configService.get<number>('auth.maxFailedAttempts', 5);
      const lockoutMinutes = this.configService.get<number>('auth.lockoutMinutes', 15);
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= maxAttempts;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextAttempts,
          lockedUntil: shouldLock
            ? new Date(Date.now() + lockoutMinutes * 60 * 1000)
            : null,
        },
      });

      await this.auditService.record({
        organizationId: user.organizationId,
        actorId: user.id,
        action: shouldLock ? 'auth.account_locked' : 'auth.login_failed',
        resourceType: 'User',
        resourceId: user.id,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      throw new UnauthorizedException('Invalid email or password');
    }

    // Platform access separation: FIELD_AGENT (Employees) are mobile-only.
    if (userRole === SystemRole.FIELD_AGENT && platform !== 'mobile') {
      await this.auditService.record({
        organizationId: user.organizationId,
        actorId: user.id,
        action: 'auth.web_access_denied',
        resourceType: 'User',
        resourceId: user.id,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        afterState: { reason: 'FIELD_AGENT_WEB_DENIED' },
      });

      throw new ForbiddenException(
        'Employees do not have access to the web portal. Please sign in using the TraceMind mobile application.',
      );
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const authUser = this.mapToAuthenticatedUser(user, platform);
    const tokens = await this.issueTokenPair(authUser, platform, ctx);

    await this.auditService.record({
      organizationId: authUser.organizationId,
      actorId: authUser.id,
      action: 'auth.login_succeeded',
      resourceType: 'User',
      resourceId: authUser.id,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      afterState: { deviceType: platform, role: authUser.role },
    });

    return { user: authUser, tokens };
  }

  async refreshTokens(
    rawRefreshToken: string,
    ctx: AuthRequestContext & { requestPlatform?: ClientPlatform } = {},
  ): Promise<AuthSessionResponse> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const tokenHash = this.hashToken(rawRefreshToken);

    const existingToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            organization: true,
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!existingToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (existingToken.revokedAt) {
      this.logger.warn(
        `Refresh token reuse detected for user ${existingToken.userId}, family ${existingToken.familyId}`,
      );
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existingToken.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (existingToken.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = existingToken.user;
    const userRole = (user.role.systemRole ?? SystemRole.FIELD_AGENT) as SystemRole;
    const tokenPlatform: ClientPlatform =
      existingToken.deviceType === 'mobile' ? 'mobile' : 'web';

    if (user.deletedAt || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('User session is no longer valid');
    }

    if (userRole !== SystemRole.SUPER_ADMIN) {
      if (!user.organization || !user.organization.isActive || user.organization.deletedAt) {
        throw new ForbiddenException('Organization workspace is suspended or unavailable');
      }
    }

    if (
      userRole === SystemRole.FIELD_AGENT &&
      (tokenPlatform !== 'mobile' || ctx.requestPlatform === 'web')
    ) {
      throw new ForbiddenException(
        'Employees cannot refresh web sessions. Use the TraceMind mobile application.',
      );
    }

    const authUser = this.mapToAuthenticatedUser(user, tokenPlatform);
    const { tokens, newTokenId } = await this.issueTokenPairWithMetadata(
      authUser,
      tokenPlatform,
      existingToken.familyId,
      ctx,
    );

    await this.prisma.refreshToken.update({
      where: { id: existingToken.id },
      data: {
        revokedAt: new Date(),
        replacedByTokenId: newTokenId,
      },
    });

    return { user: authUser, tokens };
  }

  async getProfile(actor: AuthenticatedUser): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findFirst({
      where: { id: actor.id, deletedAt: null },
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
          },
        },
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });
    if (!user) {
      throw new NotFoundException('Authenticated user not found.');
    }
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      organizationId: user.organizationId,
      role: (user.role.systemRole as SystemRole) ?? actor.role,
      platform: actor.platform,
      permissions: user.role.permissions.map((rp) => rp.permission.code as PermissionCode),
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

  async updateProfile(
    actor: AuthenticatedUser,
    dto: UpdateProfileDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthenticatedUser> {
    const existing = await this.prisma.user.findFirst({
      where: { id: actor.id, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, phone: true },
    });
    if (!existing) {
      throw new NotFoundException('Authenticated user not found.');
    }

    const firstName = dto.firstName !== undefined ? dto.firstName.trim() : existing.firstName;
    const lastName = dto.lastName !== undefined ? dto.lastName.trim() : existing.lastName;
    const phone =
      dto.phone !== undefined
        ? dto.phone === null || dto.phone.trim() === ''
          ? null
          : dto.phone.trim()
        : existing.phone;

    await this.prisma.user.update({
      where: { id: actor.id },
      data: { firstName, lastName, phone },
    });

    await this.auditService.record({
      organizationId: actor.organizationId ?? null,
      actorId: actor.id,
      action: 'auth.profile_updated',
      resourceType: 'User',
      resourceId: actor.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      beforeState: {
        firstName: existing.firstName,
        lastName: existing.lastName,
        phone: existing.phone,
      },
      afterState: { firstName, lastName, phone },
    });

    return this.getProfile(actor);
  }

  async changePassword(
    actor: AuthenticatedUser,
    dto: ChangePasswordDto,
    currentRefreshToken?: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<{ changed: true; revokedOtherSessions: number }> {
    const user = await this.prisma.user.findFirst({
      where: { id: actor.id, deletedAt: null },
      select: { id: true, passwordHash: true, organizationId: true },
    });
    if (!user) {
      throw new NotFoundException('Authenticated user not found.');
    }

    const valid = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must be different from your current password.');
    }

    const newHash = await this.hashPassword(dto.newPassword);
    const currentHash = currentRefreshToken ? this.hashToken(currentRefreshToken) : null;

    const [, revoked] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: actor.id },
        data: { passwordHash: newHash },
      }),
      this.prisma.refreshToken.updateMany({
        where: {
          userId: actor.id,
          revokedAt: null,
          ...(currentHash ? { NOT: { tokenHash: currentHash } } : {}),
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.record({
      organizationId: user.organizationId,
      actorId: actor.id,
      action: 'auth.password_changed',
      resourceType: 'User',
      resourceId: actor.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: { revokedOtherSessions: revoked.count },
    });

    return { changed: true, revokedOtherSessions: revoked.count };
  }

  async logoutOtherSessions(
    actor: AuthenticatedUser,
    currentRefreshToken?: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ): Promise<{ revokedCount: number }> {
    const currentHash = currentRefreshToken ? this.hashToken(currentRefreshToken) : null;
    const revoked = await this.prisma.refreshToken.updateMany({
      where: {
        userId: actor.id,
        revokedAt: null,
        ...(currentHash ? { NOT: { tokenHash: currentHash } } : {}),
      },
      data: { revokedAt: new Date() },
    });

    await this.auditService.record({
      organizationId: actor.organizationId ?? null,
      actorId: actor.id,
      action: 'auth.other_sessions_revoked',
      resourceType: 'User',
      resourceId: actor.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: { revokedCount: revoked.count },
    });

    return { revokedCount: revoked.count };
  }

  async logout(rawRefreshToken?: string, actor?: AuthenticatedUser): Promise<{ loggedOut: true }> {
    if (rawRefreshToken) {
      const tokenHash = this.hashToken(rawRefreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    if (actor) {
      await this.auditService.record({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'auth.logout',
        resourceType: 'User',
        resourceId: actor.id,
      });
    }

    return { loggedOut: true };
  }

  async requestPasswordReset(dto: ForgotPasswordDto): Promise<{ accepted: true }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, organizationId: true, deletedAt: true, status: true },
    });

    if (!user || user.deletedAt || user.status === 'SUSPENDED') {
      return { accepted: true };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    await this.auditService.record({
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'auth.password_reset_requested',
      resourceType: 'User',
      resourceId: user.id,
    });

    if (this.configService.get<string>('app.nodeEnv') === 'development') {
      this.logger.debug(`Development password reset token generated for user ${user.id}`);
    }

    return { accepted: true };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ reset: true }> {
    const tokenHash = this.hashToken(dto.token);
    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= new Date()) {
      throw new UnauthorizedException('Password reset token is invalid or expired');
    }

    const passwordHash = await this.hashPassword(dto.newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.record({
      organizationId: resetRecord.user.organizationId,
      actorId: resetRecord.userId,
      action: 'auth.password_reset_completed',
      resourceType: 'User',
      resourceId: resetRecord.userId,
    });

    return { reset: true };
  }

  async hashPassword(plainPassword: string): Promise<string> {
    return argon2.hash(plainPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  private async issueTokenPair(
    user: AuthenticatedUser,
    deviceType: ClientPlatform,
    ctx: AuthRequestContext,
  ) {
    const familyId = crypto.randomUUID();
    const { tokens } = await this.issueTokenPairWithMetadata(user, deviceType, familyId, ctx);
    return tokens;
  }

  private async issueTokenPairWithMetadata(
    user: AuthenticatedUser,
    deviceType: ClientPlatform,
    familyId: string,
    ctx: AuthRequestContext,
  ) {
    const payload: JwtAccessPayload = {
      sub: user.id,
      orgId: user.organizationId,
      role: user.role,
      email: user.email,
      platform: deviceType,
    };

    const accessExpiresIn = this.configService.get<string>('auth.accessExpiresIn', '15m');
    const refreshExpiresIn = this.configService.get<string>('auth.refreshExpiresIn', '7d');

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get<string>('auth.accessSecret'),
      expiresIn: accessExpiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
    });

    const rawRefreshToken = crypto.randomBytes(48).toString('base64url');
    const refreshHash = this.hashToken(rawRefreshToken);
    const refreshTtlMs = this.parseDurationMs(refreshExpiresIn, 7 * 24 * 3600 * 1000);

    const createdRefresh = await this.prisma.refreshToken.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        tokenHash: refreshHash,
        familyId,
        deviceType,
        ipAddress: ctx.ipAddress ?? null,
        userAgent: ctx.userAgent ?? null,
        expiresAt: new Date(Date.now() + refreshTtlMs),
      },
      select: { id: true },
    });

    return {
      newTokenId: createdRefresh.id,
      tokens: {
        accessToken,
        refreshToken: rawRefreshToken,
        expiresInSeconds: Math.floor(this.parseDurationMs(accessExpiresIn, 900 * 1000) / 1000),
      },
    };
  }

  private mapToAuthenticatedUser(
    user: {
      id: string;
      organizationId: string | null;
      email: string;
      firstName: string;
      lastName: string;
      organization: {
        id: string;
        name: string;
        slug: string;
        industry: string;
        timezone: string;
        subscriptionTier: string;
        isActive: boolean;
      } | null;
      role: {
        systemRole: string | null;
        permissions: Array<{ permission: { code: string } }>;
      };
    },
    platform: ClientPlatform,
  ): AuthenticatedUser {
    return {
      id: user.id,
      organizationId: user.organizationId ?? null,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: (user.role.systemRole ?? SystemRole.FIELD_AGENT) as SystemRole,
      platform,
      permissions: user.role.permissions.map((rp) => rp.permission.code as PermissionCode),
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

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private slugify(input: string): string {
    return input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
  }

  private parseDurationMs(value: string, fallbackMs: number): number {
    const match = /^(\d+)([smhd])$/.exec(value.trim());
    if (!match) return fallbackMs;
    const amount = Number(match[1]);
    const unit = match[2];
    switch (unit) {
      case 's':
        return amount * 1000;
      case 'm':
        return amount * 60 * 1000;
      case 'h':
        return amount * 3600 * 1000;
      case 'd':
        return amount * 24 * 3600 * 1000;
      default:
        return fallbackMs;
    }
  }
}
