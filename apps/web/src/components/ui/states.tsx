import * as React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from './button';
import { Card, CardContent } from './card';
import { Skeleton } from './skeleton';

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center justify-center py-12 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-surface-subtle text-muted">
          <Icon className="h-5 w-5" />
        </div>
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <p className="mt-1 max-w-md text-sm text-muted">{description}</p>
        {action ? <div className="mt-4">{action}</div> : null}
      </CardContent>
    </Card>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  description,
  onRetry,
}: {
  title?: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <Card className="border-danger/30 bg-danger-tint/70">
      <CardContent className="flex flex-col items-center justify-center py-10 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-danger/10 text-danger-text">
          <AlertCircle className="h-5 w-5" />
        </div>
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <p className="mt-1 max-w-md text-sm text-muted">{description}</p>
        {onRetry ? (
          <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function InlineErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger-text"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function TableSkeleton({
  rows = 6,
  columns = 5,
  headers,
  headerClasses,
  label = 'Loading table records',
}: {
  rows?: number;
  columns?: number;
  headers?: string[];
  headerClasses?: string[];
  label?: string;
}) {
  const columnCount = headers ? headers.length : columns;

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--tm-shadow-sm)]"
    >
      <span className="sr-only">{label}</span>
      <div tabIndex={0} role="region" aria-label="Scrollable loading table" className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-border bg-surface-subtle/70 text-xs font-semibold uppercase tracking-wider text-muted">
            <tr>
              {headers
                ? headers.map((hdr, idx) => (
                    <th
                      key={`${hdr}-${idx}`}
                      scope="col"
                      className={`px-4 py-3 ${headerClasses?.[idx] ?? ''}`}
                    >
                      {hdr}
                    </th>
                  ))
                : Array.from({ length: columnCount }).map((_, idx) => (
                    <th key={idx} scope="col" className="px-4 py-3">
                      <Skeleton className="h-3.5 w-20" />
                    </th>
                  ))}
            </tr>
          </thead>
          <tbody aria-hidden="true" className="divide-y divide-border">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                {Array.from({ length: columnCount }).map((__, colIdx) => (
                  <td key={colIdx} className="px-4 py-3.5">
                    {colIdx === 0 ? (
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    ) : colIdx === columnCount - 1 ? (
                      <Skeleton className="h-7 w-20 rounded-md" />
                    ) : (
                      <Skeleton className="h-4 w-24" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PageSkeleton({ label = 'Loading workspace' }: { label?: string } = {}) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-6">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Card key={idx}>
            <CardContent className="space-y-3 pt-5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card aria-hidden="true">
        <CardContent className="space-y-3 pt-5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-40 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}
