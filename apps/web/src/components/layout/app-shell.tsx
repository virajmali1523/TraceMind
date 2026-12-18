'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { SystemRole } from '@tracemind/shared-types';
import { PageSkeleton } from '@/components/ui/states';
import { useAuth } from '@/providers/auth-provider';
import { Header } from './header';
import { Sidebar } from './sidebar';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/login');
      return;
    }

    if (!isLoading && user?.role === SystemRole.FIELD_AGENT) {
      void logout().finally(() => {
        router.replace('/login?error=mobile_only');
      });
      return;
    }

    if (!isLoading && user && pathname?.startsWith('/platform') && user.role !== SystemRole.SUPER_ADMIN) {
      router.replace('/dashboard');
      return;
    }

    if (
      !isLoading &&
      user &&
      pathname?.startsWith('/settings') &&
      user.role === SystemRole.TEAM_LEADER
    ) {
      router.replace('/dashboard');
    }
  }, [isLoading, isAuthenticated, user, pathname, router, logout]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-6 lg:p-10">
        <div className="mx-auto max-w-7xl">
          <PageSkeleton />
        </div>
      </div>
    );
  }

  if (!isAuthenticated || user?.role === SystemRole.FIELD_AGENT) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMobileNav={() => setMobileOpen(true)} />
        <main className="flex-1 p-4 lg:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
