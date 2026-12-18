import { ApiErrorResponse, ApiSuccessResponse } from '@tracemind/shared-types';
import { WEB_ENV } from '@/config/env';

export class ApiClientError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: Array<{ field?: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

let accessTokenMemory: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  accessTokenMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

async function attemptRefresh(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${WEB_ENV.apiUrl}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (!response.ok) return null;
        const json = (await response.json()) as ApiSuccessResponse<{
          tokens: { accessToken: string };
        }>;
        const newToken = json.data?.tokens?.accessToken ?? null;
        accessTokenMemory = newToken;
        return newToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh = false, headers, ...rest } = options;

  const makeFetch = (token: string | null) =>
    fetch(`${WEB_ENV.apiUrl}${path}`, {
      credentials: 'include',
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers ?? {}),
      },
    });

  let response = await makeFetch(accessTokenMemory);

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/')) {
    const refreshedToken = await attemptRefresh();
    if (refreshedToken) {
      response = await makeFetch(refreshedToken);
    }
  }

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const errPayload = payload as ApiErrorResponse | null;
    throw new ApiClientError(
      response.status,
      errPayload?.error?.code ?? 'REQUEST_FAILED',
      errPayload?.error?.message ?? `Request failed with status ${response.status}`,
      errPayload?.error?.details,
    );
  }

  const successPayload = payload as ApiSuccessResponse<T>;
  return successPayload.data;
}
