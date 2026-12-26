import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { API_CONSTANTS } from '@tracemind/shared-config';
import { AuthenticatedUser, AuthSessionResponse } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterOrganizationDto,
  ResetPasswordDto,
  UpdateProfileDto,
} from './dto/auth.dto';

@ApiTags('Authentication')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post('register-organization')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Register a new organization and initial administrator account',
  })
  async registerOrganization(
    @Body() dto: RegisterOrganizationDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponse> {
    const session = await this.authService.registerOrganization(dto, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    if (session.tokens.refreshToken) {
      this.setRefreshCookie(res, session.tokens.refreshToken);
    }

    return {
      user: session.user,
      tokens: {
        accessToken: session.tokens.accessToken,
        expiresInSeconds: session.tokens.expiresInSeconds,
      },
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Authenticate user; web roles use HttpOnly cookies, mobile employees receive access and refresh tokens',
  })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponse> {
    const session = await this.authService.login(dto, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    if (dto.deviceType === 'mobile') {
      return session;
    }

    if (session.tokens.refreshToken) {
      this.setRefreshCookie(res, session.tokens.refreshToken);
    }

    return {
      user: session.user,
      tokens: {
        accessToken: session.tokens.accessToken,
        expiresInSeconds: session.tokens.expiresInSeconds,
      },
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({
    summary: 'Rotate refresh token and issue a new access/refresh token pair',
  })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponse> {
    const cookieToken = req.cookies?.[API_CONSTANTS.refreshTokenCookieName] as
      | string
      | undefined;
    const isMobileBodyFlow = Boolean(dto.refreshToken);
    const rawToken = dto.refreshToken ?? cookieToken ?? '';

    const session = await this.authService.refreshTokens(rawToken, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      requestPlatform: isMobileBodyFlow ? 'mobile' : 'web',
    });

    if (isMobileBodyFlow) {
      return session;
    }

    if (session.tokens.refreshToken) {
      this.setRefreshCookie(res, session.tokens.refreshToken);
    }

    return {
      user: session.user,
      tokens: {
        accessToken: session.tokens.accessToken,
        expiresInSeconds: session.tokens.expiresInSeconds,
      },
    };
  }

  @Post('logout')
  @AllowPlatforms('web', 'mobile')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke refresh token and clear session cookie' })
  async logout(
    @Body() dto: RefreshTokenDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieToken = req.cookies?.[API_CONSTANTS.refreshTokenCookieName] as
      | string
      | undefined;
    const result = await this.authService.logout(dto.refreshToken ?? cookieToken, user);
    res.clearCookie(API_CONSTANTS.refreshTokenCookieName, {
      path: '/',
    });
    return result;
  }

  @Get('me')
  @AllowPlatforms('web', 'mobile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated user profile, role, permissions, and tenant' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getProfile(user);
  }

  @Patch('me')
  @AllowPlatforms('web', 'mobile')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update authenticated user profile fields (firstName, lastName, phone)' })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
    @Req() req: Request,
  ) {
    return this.authService.updateProfile(user, dto, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
  }

  @Post('change-password')
  @AllowPlatforms('web', 'mobile')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change authenticated user password and revoke other sessions' })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ) {
    const cookieToken = req.cookies?.[API_CONSTANTS.refreshTokenCookieName] as string | undefined;
    return this.authService.changePassword(user, dto, cookieToken, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
  }

  @Post('logout-other-sessions')
  @AllowPlatforms('web', 'mobile')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all other active refresh token sessions for current user' })
  logoutOtherSessions(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const cookieToken = req.cookies?.[API_CONSTANTS.refreshTokenCookieName] as string | undefined;
    return this.authService.logoutOtherSessions(user, cookieToken, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Request a password reset token' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Reset password using a valid reset token' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  private setRefreshCookie(res: Response, token: string): void {
    const secure = this.configService.get<boolean>('auth.cookieSecure', false);
    res.cookie(API_CONSTANTS.refreshTokenCookieName, token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
}
