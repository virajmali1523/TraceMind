import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { SystemRole } from '@tracemind/shared-types';
import { PrismaService } from '@/database/prisma.service';
import { AuditService } from '@/modules/audit/audit.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let authService: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock };
    refreshToken: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  };
  let jwtService: { signAsync: jest.Mock };
  let configService: { get: jest.Mock };
  let auditService: { record: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      refreshToken: {
        findUnique: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'rt-new-id' }),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-jwt-access-token'),
    };
    configService = {
      get: jest.fn((key: string, defaultVal?: unknown) => {
        const map: Record<string, unknown> = {
          'auth.maxFailedAttempts': 5,
          'auth.lockoutMinutes': 15,
          'auth.accessExpiresIn': '15m',
          'auth.refreshExpiresIn': '7d',
          'auth.accessSecret': 'test-access-secret-minimum-32-chars-long',
        };
        return map[key] ?? defaultVal;
      }),
    };
    auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    authService = new AuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      auditService as unknown as AuditService,
    );
  });

  it('authenticates valid web credentials and issues rotated token pair', async () => {
    const passwordHash = await argon2.hash('TraceMind#2026', { type: argon2.argon2id });
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      organizationId: 'org-1',
      email: 'admin@apex.io',
      passwordHash,
      firstName: 'Elena',
      lastName: 'Vance',
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      organization: {
        id: 'org-1',
        name: 'Apex Realty',
        slug: 'apex-realty',
        industry: 'Real Estate Sales',
        timezone: 'UTC',
        subscriptionTier: 'GROWTH',
        isActive: true,
        deletedAt: null,
      },
      role: {
        systemRole: SystemRole.ORGANIZATION_ADMIN,
        permissions: [{ permission: { code: 'organizations:read' } }],
      },
    });

    const result = await authService.login({
      email: 'admin@apex.io',
      password: 'TraceMind#2026',
      deviceType: 'web',
    });

    expect(result.user.email).toBe('admin@apex.io');
    expect(result.user.platform).toBe('web');
    expect(result.tokens.accessToken).toBe('signed-jwt-access-token');
    expect(result.tokens.refreshToken).toBeTruthy();
  });

  it('denies web application login for Field Employees (FIELD_AGENT)', async () => {
    const passwordHash = await argon2.hash('pass@123', { type: argon2.argon2id });
    prisma.user.findUnique.mockResolvedValue({
      id: 'emp-1',
      organizationId: 'org-1',
      email: 'demo.emp1@gmail.com',
      passwordHash,
      firstName: 'Employee',
      lastName: 'One',
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      organization: {
        id: 'org-1',
        name: 'Apex Realty',
        slug: 'apex-realty',
        industry: 'Real Estate Sales',
        timezone: 'UTC',
        subscriptionTier: 'ENTERPRISE',
        isActive: true,
        deletedAt: null,
      },
      role: {
        systemRole: SystemRole.FIELD_AGENT,
        permissions: [{ permission: { code: 'attendance:write' } }],
      },
    });

    await expect(
      authService.login({
        email: 'demo.emp1@gmail.com',
        password: 'pass@123',
        deviceType: 'web',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.web_access_denied' }),
    );
  });

  it('allows mobile application login for Field Employees (FIELD_AGENT)', async () => {
    const passwordHash = await argon2.hash('pass@123', { type: argon2.argon2id });
    prisma.user.findUnique.mockResolvedValue({
      id: 'emp-1',
      organizationId: 'org-1',
      email: 'demo.emp1@gmail.com',
      passwordHash,
      firstName: 'Employee',
      lastName: 'One',
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      organization: {
        id: 'org-1',
        name: 'Apex Realty',
        slug: 'apex-realty',
        industry: 'Real Estate Sales',
        timezone: 'UTC',
        subscriptionTier: 'ENTERPRISE',
        isActive: true,
        deletedAt: null,
      },
      role: {
        systemRole: SystemRole.FIELD_AGENT,
        permissions: [{ permission: { code: 'attendance:write' } }],
      },
    });

    const result = await authService.login({
      email: 'demo.emp1@gmail.com',
      password: 'pass@123',
      deviceType: 'mobile',
    });

    expect(result.user.role).toBe(SystemRole.FIELD_AGENT);
    expect(result.user.platform).toBe('mobile');
    expect(result.tokens.accessToken).toBe('signed-jwt-access-token');
    expect(result.tokens.refreshToken).toBeTruthy();
  });

  it('allows platform-level Super Admin login without a bound client organization', async () => {
    const passwordHash = await argon2.hash('pass@123', { type: argon2.argon2id });
    prisma.user.findUnique.mockResolvedValue({
      id: 'sa-1',
      organizationId: null,
      email: 'viraj@gmail.com',
      passwordHash,
      firstName: 'Viraj',
      lastName: 'Mali',
      status: 'ACTIVE',
      failedLoginAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      organization: null,
      role: {
        systemRole: SystemRole.SUPER_ADMIN,
        permissions: [{ permission: { code: 'platform:organizations:read' } }],
      },
    });

    const result = await authService.login({
      email: 'viraj@gmail.com',
      password: 'pass@123',
      deviceType: 'web',
    });

    expect(result.user.role).toBe(SystemRole.SUPER_ADMIN);
    expect(result.user.organizationId).toBeNull();
    expect(result.user.organization).toBeNull();
  });

  it('locks user account after reaching max failed login attempts', async () => {
    const passwordHash = await argon2.hash('CorrectPass123!', { type: argon2.argon2id });
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      organizationId: 'org-1',
      email: 'admin@apex.io',
      passwordHash,
      firstName: 'Elena',
      lastName: 'Vance',
      status: 'ACTIVE',
      failedLoginAttempts: 4,
      lockedUntil: null,
      deletedAt: null,
      organization: { isActive: true, deletedAt: null },
      role: { systemRole: SystemRole.ORGANIZATION_ADMIN, permissions: [] },
    });

    await expect(
      authService.login({ email: 'admin@apex.io', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          failedLoginAttempts: 5,
          lockedUntil: expect.any(Date),
        }),
      }),
    );
  });

  it('rejects login while account is locked', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      organizationId: 'org-1',
      email: 'admin@apex.io',
      passwordHash: 'hash',
      status: 'ACTIVE',
      lockedUntil: new Date(Date.now() + 60_000),
      deletedAt: null,
      organization: { isActive: true, deletedAt: null },
      role: { systemRole: SystemRole.ORGANIZATION_ADMIN, permissions: [] },
    });

    await expect(
      authService.login({ email: 'admin@apex.io', password: 'AnyPassword' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('revokes entire refresh token family on token reuse detection', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: 'user-1',
      familyId: 'family-abc',
      deviceType: 'web',
      revokedAt: new Date(Date.now() - 5000),
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        status: 'ACTIVE',
        deletedAt: null,
        organization: { isActive: true, deletedAt: null },
        role: { systemRole: SystemRole.ORGANIZATION_ADMIN, permissions: [] },
      },
    });

    await expect(authService.refreshTokens('replayed-token')).rejects.toThrow(
      UnauthorizedException,
    );

    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'family-abc', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
