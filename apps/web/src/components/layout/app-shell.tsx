'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { SystemRole } from '@tracemind/shared-types';
import { DashboardSkeleton } from '@/components/ui/skeleton-presets';
import { getContentWidthClass } from '@/lib/navigation';
import { useAuth } from '@/providers/auth-provider';
import { Header } from './header';
import { Sidebar } from './sidebar';

const SIDEBAR_STORAGE_KEY = 'tm.sidebar.collapsed';
const SIDEBAR_EVENT = 'tm:sidebar-collapsed';

function subscribeSidebarState(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(SIDEBAR_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(SIDEBAR_EVENT, callback);
  };
}

function getClientSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const sidebarCollapsed = React.useSyncExternalStore(
    subscribeSidebarState,
    getClientSidebarCollapsed,
    () => false,
  );
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const mobileTriggerRef = React.useRef<HTMLButtonElement>(null);

  const handleToggleCollapse = React.useCallback(() => {
    const next = !getClientSidebarCollapsed();
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      window.dispatchEvent(new Event(SIDEBAR_EVENT));
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const handleCloseMobile = React.useCallback(() => {
    setMobileOpen(false);
    window.setTimeout(() => {
      mobileTriggerRef.current?.focus();
    }, 0);
  }, []);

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
        <div className={getContentWidthClass(pathname)}>
          <DashboardSkeleton />
        </div>
      </div>
    );
  }

  if (!isAuthenticated || user?.role === SystemRole.FIELD_AGENT) {
    return null;
  }

  const contentContainerClass = getContentWidthClass(pathname);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={handleCloseMobile}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          mobileOpen={mobileOpen}
          onOpenMobileNav={() => setMobileOpen(true)}
          mobileTriggerRef={mobileTriggerRef}
        />
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 p-4 outline-none sm:p-5 lg:p-6">
          <div className={contentContainerClass}>{children}</div>
        </main>
      </div>
    </div>
  );
}
