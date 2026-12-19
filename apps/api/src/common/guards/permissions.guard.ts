import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedUser, PermissionCode } from '@tracemind/shared-types';
import { PERMISSIONS_ANY_KEY, PERMISSIONS_KEY } from '../decorators/permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<PermissionCode[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    const anyPermissions = this.reflector.getAllAndOverride<PermissionCode[]>(
      PERMISSIONS_ANY_KEY,
      [context.getHandler(), context.getClass()],
    );

    const hasRequiredMeta = Boolean(requiredPermissions && requiredPermissions.length > 0);
    const hasAnyMeta = Boolean(anyPermissions && anyPermissions.length > 0);

    if (!hasRequiredMeta && !hasAnyMeta) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Missing authenticated user context');
    }

    const userPermissions = user.permissions ?? [];

    if (hasRequiredMeta && !requiredPermissions!.every((perm) => userPermissions.includes(perm))) {
      throw new ForbiddenException('Missing required permissions for this operation');
    }

    if (hasAnyMeta && !anyPermissions!.some((perm) => userPermissions.includes(perm))) {
      throw new ForbiddenException('Missing required governance or domain permissions for this operation');
    }

    return true;
  }
}
