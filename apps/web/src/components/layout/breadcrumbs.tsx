'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useBreadcrumbs } from '@/hooks/use-breadcrumbs';

export function Breadcrumbs() {
  const segments = useBreadcrumbs();

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
      <Link
        href="/dashboard"
        className="hidden text-xs font-medium text-muted hover:text-foreground sm:inline"
      >
        Workspace
      </Link>
      {segments.map((segment) => (
        <span key={segment.href} className="flex items-center gap-1.5">
          <ChevronRight className="hidden h-3.5 w-3.5 text-muted sm:inline" />
          {segment.isCurrent ? (
            <span className="text-sm font-semibold text-foreground">{segment.label}</span>
          ) : (
            <Link
              href={segment.href}
              className="text-xs font-medium text-muted hover:text-foreground"
            >
              {segment.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}
