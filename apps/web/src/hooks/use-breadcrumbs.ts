'use client';

import { usePathname } from 'next/navigation';
import { ROUTE_TITLES } from '@/lib/navigation';

export interface BreadcrumbSegment {
  label: string;
  href: string;
  isCurrent: boolean;
}

export function useBreadcrumbs(): BreadcrumbSegment[] {
  const pathname = usePathname() || '/dashboard';
  const parts = pathname.split('/').filter(Boolean);

  if (parts.length === 0) {
    return [{ label: 'Overview', href: '/dashboard', isCurrent: true }];
  }

  return parts.map((part, index) => {
    const href = `/${parts.slice(0, index + 1).join('/')}`;
    const mapped = ROUTE_TITLES[href];
    const formatted =
      mapped ??
      part
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    return {
      label: formatted,
      href,
      isCurrent: index === parts.length - 1,
    };
  });
}
