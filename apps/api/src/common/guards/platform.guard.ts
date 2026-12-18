import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AuthenticatedUser,
  ClientPlatform,
  SystemRole,
  WEB_ALLOWED_ROLES,
} from '@tracemind/shared-types';
import { ALLOWED_PLATFORMS_KEY } from '../decorators/platform.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class PlatformAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) {
      return true;
    }

    // Employees (FIELD_AGENT) are strictly forbidden from using web sessions/routes.
    if (user.role === SystemRole.FIELD_AGENT && user.platform !== 'mobile') {
      throw new ForbiddenException(
        'Employees do not have access to the web application. Use the TraceMind mobile app.',
      );
    }

    const allowedPlatforms = this.reflector.getAllAndOverride<ClientPlatform[]>(
      ALLOWED_PLATFORMS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (allowedPlatforms && allowedPlatforms.length > 0) {
      if (!allowedPlatforms.includes(user.platform)) {
        throw new ForbiddenException(
          `This endpoint is not accessible from the ${user.platform} platform`,
        );
      }

      if (
        allowedPlatforms.length === 1 &&
        allowedPlatforms[0] === 'web' &&
        !WEB_ALLOWED_ROLES.includes(user.role)
      ) {
        throw new ForbiddenException(
          'Your role is not permitted to access web management endpoints',
        );
      }
    }

    return true;
  }
}
