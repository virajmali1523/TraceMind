'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import {
  getBreadcrumbsForRoute,
  type BreadcrumbSegment,
} from '@/lib/navigation';
import { useAuth } from '@/providers/auth-provider';

export type { BreadcrumbSegment };

export function useLocationHash(): string {
  const pathname = usePathname();
  const [hash, setHash] = React.useState('');

  React.useEffect(() => {
    const syncHash = () => {
      setHash(window.location.hash || '');
    };
    const onCustomHash = (event: Event) => {
      const custom = event as CustomEvent<{ hash?: string }>;
      if (typeof custom.detail?.hash === 'string') {
        setHash(custom.detail.hash);
      } else {
        syncHash();
      }
    };
    syncHash();
    const raf = window.requestAnimationFrame(syncHash);
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('popstate', syncHash);
    window.addEventListener('tm:hashchange', onCustomHash);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('popstate', syncHash);
      window.removeEventListener('tm:hashchange', onCustomHash);
    };
  }, [pathname]);

  return hash;
}

export function useBreadcrumbs(): BreadcrumbSegment[] {
  const pathname = usePathname() || '/dashboard';
  const hash = useLocationHash();
  const { user } = useAuth();

  return React.useMemo(
    () => getBreadcrumbsForRoute(pathname, hash, user?.role),
    [pathname, hash, user?.role],
  );
}
