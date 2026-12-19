import { SetMetadata } from '@nestjs/common';
import { PermissionCode } from '@tracemind/shared-types';

export const PERMISSIONS_KEY = 'permissions';
export const PERMISSIONS_ANY_KEY = 'permissions_any';

export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const RequireAnyPermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSIONS_ANY_KEY, permissions);
