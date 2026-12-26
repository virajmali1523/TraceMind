import { AuthenticatedUser, AuthSessionResponse } from '@tracemind/shared-types';
import {
  ForgotPasswordInput,
  LoginInput,
  RegisterOrganizationInput,
  ResetPasswordInput,
} from '@tracemind/validation';
import { apiRequest, setAccessToken } from '@/lib/api-client';

let inFlightSessionRefresh: Promise<AuthSessionResponse | null> | null = null;

export const authService = {
  async login(input: LoginInput): Promise<AuthSessionResponse> {
    const session = await apiRequest<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRefresh: true,
    });
    setAccessToken(session.tokens.accessToken);
    return session;
  },

  async registerOrganization(input: RegisterOrganizationInput): Promise<AuthSessionResponse> {
    const session = await apiRequest<AuthSessionResponse>('/auth/register-organization', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRefresh: true,
    });
    setAccessToken(session.tokens.accessToken);
    return session;
  },

  async refreshSession(): Promise<AuthSessionResponse | null> {
    if (inFlightSessionRefresh) {
      return inFlightSessionRefresh;
    }

    inFlightSessionRefresh = (async () => {
      try {
        const session = await apiRequest<AuthSessionResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({}),
          skipAuthRefresh: true,
        });
        setAccessToken(session.tokens.accessToken);
        return session;
      } catch {
        setAccessToken(null);
        return null;
      } finally {
        setTimeout(() => {
          inFlightSessionRefresh = null;
        }, 50);
      }
    })();

    return inFlightSessionRefresh;
  },

  async getMe(): Promise<AuthenticatedUser> {
    return apiRequest<AuthenticatedUser>('/auth/me');
  },

  async updateProfile(input: {
    firstName?: string;
    lastName?: string;
    phone?: string | null;
  }): Promise<AuthenticatedUser> {
    return apiRequest<AuthenticatedUser>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  async changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ changed: true; revokedOtherSessions: number }> {
    return apiRequest<{ changed: true; revokedOtherSessions: number }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async logoutOtherSessions(): Promise<{ revokedCount: number }> {
    return apiRequest<{ revokedCount: number }>('/auth/logout-other-sessions', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async logout(): Promise<void> {
    try {
      await apiRequest<{ loggedOut: true }>('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({}),
      });
    } finally {
      setAccessToken(null);
    }
  },

  async forgotPassword(input: ForgotPasswordInput): Promise<{ accepted: true }> {
    return apiRequest<{ accepted: true }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRefresh: true,
    });
  },

  async resetPassword(input: Omit<ResetPasswordInput, 'confirmPassword'>): Promise<{ reset: true }> {
    return apiRequest<{ reset: true }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthRefresh: true,
    });
  },
};
