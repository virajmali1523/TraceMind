'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useBreadcrumbs } from '@/hooks/use-breadcrumbs';

export function Breadcrumbs() {
  const segments = useBreadcrumbs();

  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
      <Link
        href="/dashboard"
        className="hidden shrink-0 text-xs font-medium text-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline"
      >
        Workspace
      </Link>
      {segments.map((segment, index) => (
        <span
          key={`${segment.label}-${index}`}
          className="flex min-w-0 items-center gap-1.5"
        >
          <ChevronRight
            aria-hidden="true"
            className="hidden h-3.5 w-3.5 shrink-0 text-muted sm:inline"
          />
          {segment.isCurrent ? (
            <span
              aria-current="page"
              className="truncate text-sm font-semibold text-foreground"
            >
              {segment.label}
            </span>
          ) : segment.href ? (
            <Link
              href={segment.href}
              className="hidden truncate text-xs font-medium text-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline"
            >
              {segment.label}
            </Link>
          ) : (
            <span className="hidden truncate text-xs font-medium text-muted sm:inline">
              {segment.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
