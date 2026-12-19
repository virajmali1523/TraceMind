'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AuthenticatedUser } from '@tracemind/shared-types';
import { LoginInput, RegisterOrganizationInput } from '@tracemind/validation';
import { authService } from '@/services/auth.service';

interface AuthContextValue {
  user: AuthenticatedUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<AuthenticatedUser>;
  registerOrganization: (input: RegisterOrganizationInput) => Promise<AuthenticatedUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = React.useState<AuthenticatedUser | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  const hydrateSession = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const session = await authService.refreshSession();
      if (!session?.user) {
        queryClient.clear();
      }
      setUser(session?.user ?? null);
    } finally {
      setIsLoading(false);
    }
  }, [queryClient]);

  React.useEffect(() => {
    let cancelled = false;
    authService
      .refreshSession()
      .then((session) => {
        if (!cancelled) {
          if (!session?.user) {
            queryClient.clear();
          }
          setUser(session?.user ?? null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [queryClient]);

  const login = React.useCallback(async (input: LoginInput) => {
    queryClient.clear();
    const session = await authService.login(input);
    setUser(session.user);
    return session.user;
  }, [queryClient]);

  const registerOrganization = React.useCallback(async (input: RegisterOrganizationInput) => {
    queryClient.clear();
    const session = await authService.registerOrganization(input);
    setUser(session.user);
    return session.user;
  }, [queryClient]);

  const logout = React.useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      queryClient.clear();
      setUser(null);
    }
  }, [queryClient]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      registerOrganization,
      logout,
      refresh: hydrateSession,
    }),
    [user, isLoading, login, registerOrganization, logout, hydrateSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
