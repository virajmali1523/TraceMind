import { SetMetadata } from '@nestjs/common';
import { ClientPlatform } from '@tracemind/shared-types';

export const ALLOWED_PLATFORMS_KEY = 'allowedPlatforms';

/**
 * Restricts a controller or route to specific client platforms ('web' | 'mobile').
 * Routes without this decorator default to allowing authenticated roles within their
 * platform policy (FIELD_AGENT is always restricted to 'mobile').
 */
export const AllowPlatforms = (...platforms: ClientPlatform[]) =>
  SetMetadata(ALLOWED_PLATFORMS_KEY, platforms);
