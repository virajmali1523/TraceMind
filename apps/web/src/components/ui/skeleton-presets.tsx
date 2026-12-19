import * as React from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { AvatarSkeleton, ButtonSkeleton, Skeleton, TextSkeleton } from '@/components/ui/skeleton';

function LoadingRegion({
  label = 'Loading content',
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function PageHeaderSkeleton({ withAction = true }: { withAction?: boolean }) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56 sm:w-72" />
        <Skeleton className="h-4 w-72 max-w-full sm:w-96" />
      </div>
      {withAction ? (
        <div className="flex items-center gap-2">
          <ButtonSkeleton width="w-32" />
        </div>
      ) : null}
    </div>
  );
}

export function KpiCardSkeleton({
  count = 4,
  columnsClass = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4',
  compact = false,
}: {
  count?: number;
  columnsClass?: string;
  compact?: boolean;
}) {
  return (
    <div aria-hidden="true" className={columnsClass}>
      {Array.from({ length: count }).map((_, idx) => (
        <Card key={idx}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <Skeleton className="h-3.5 w-28" />
            {!compact ? <Skeleton className="h-8 w-8 rounded-lg" /> : null}
          </CardHeader>
          <CardContent className="space-y-2">
            <Skeleton className={compact ? 'h-7 w-16' : 'h-8 w-24'} />
            {!compact ? <Skeleton className="h-3 w-36" /> : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function ChartSkeleton({
  heightClass = 'h-64',
  titleWidth = 'w-44',
}: {
  heightClass?: string;
  titleWidth?: string;
}) {
  return (
    <Card>
      <CardHeader className="space-y-1.5">
        <Skeleton className={cn('h-5', titleWidth)} />
        <Skeleton className="h-3.5 w-60 max-w-full" />
      </CardHeader>
      <CardContent>
        <div
          aria-hidden="true"
          className={cn(
            'flex items-end gap-2 rounded-lg border border-border/60 bg-surface-subtle/30 p-4',
            heightClass,
          )}
        >
          {[42, 68, 54, 82, 64, 74, 48, 88, 60, 72].map((pct, idx) => (
            <div key={idx} className="flex h-full flex-1 items-end">
              <Skeleton className="w-full rounded-t-sm" style={{ height: `${pct}%` }} />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function FilterBarSkeleton({
  inputs = 4,
  className,
}: {
  inputs?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'grid gap-3 rounded-xl border border-border bg-surface p-3.5 sm:grid-cols-2 lg:grid-cols-4',
        className,
      )}
    >
      {Array.from({ length: inputs }).map((_, idx) => (
        <Skeleton key={idx} className="h-10 w-full rounded-lg" />
      ))}
    </div>
  );
}

export function FormSkeleton({
  fields = 4,
  twoColumn = false,
}: {
  fields?: number;
  twoColumn?: boolean;
}) {
  return (
    <LoadingRegion label="Loading form">
      <div className={cn('grid gap-4', twoColumn && 'sm:grid-cols-2')}>
        {Array.from({ length: fields }).map((_, idx) => (
          <div key={idx} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function ListSkeleton({
  rows = 5,
  compact = false,
  label = 'Loading items',
}: {
  rows?: number;
  compact?: boolean;
  label?: string;
}) {
  return (
    <LoadingRegion label={label} className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className={cn(
            'rounded-xl border border-border bg-surface',
            compact ? 'p-3' : 'p-4',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-16" />
          </div>
          <div className="mt-2.5 space-y-1.5">
            <Skeleton className="h-4 w-4/5" />
            {!compact ? <Skeleton className="h-3 w-2/3" /> : null}
          </div>
        </div>
      ))}
    </LoadingRegion>
  );
}

export function MapSkeleton({
  heightClass = 'h-48',
}: {
  heightClass?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn('relative overflow-hidden rounded-b-xl bg-surface-subtle', heightClass)}
    >
      <Skeleton className="h-full w-full rounded-none" />
    </div>
  );
}

export function DetailDrawerSkeleton({
  sections = 3,
  showMap = false,
}: {
  sections?: number;
  showMap?: boolean;
}) {
  return (
    <LoadingRegion label="Loading details" className="space-y-5">
      <div className="flex items-center gap-2">
        <Skeleton className="h-6 w-20 rounded-md" />
        <Skeleton className="h-6 w-24 rounded-md" />
      </div>
      {showMap ? (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3.5 w-20" />
          </div>
          <MapSkeleton heightClass="h-48" />
        </div>
      ) : null}
      {Array.from({ length: sections }).map((_, idx) => (
        <div key={idx} className="space-y-2.5 rounded-xl border border-border p-4">
          <Skeleton className="h-3.5 w-28" />
          <TextSkeleton lines={3} />
        </div>
      ))}
    </LoadingRegion>
  );
}

export function DashboardSkeleton() {
  return (
    <LoadingRegion label="Loading dashboard metrics" className="space-y-6">
      <PageHeaderSkeleton />
      <KpiCardSkeleton count={6} columnsClass="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="space-y-1.5">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between border-b border-border pb-2 last:border-b-0 last:pb-0"
              >
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3.5 w-36" />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="space-y-1.5">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-3.5 w-56 max-w-full" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Skeleton key={idx} className="h-11 w-full rounded-lg" />
            ))}
          </CardContent>
        </Card>
      </div>
    </LoadingRegion>
  );
}

export function HierarchySkeleton({ groups = 2 }: { groups?: number }) {
  return (
    <LoadingRegion label="Loading organization hierarchy" className="space-y-6">
      <PageHeaderSkeleton withAction={false} />
      {Array.from({ length: groups }).map((_, gIdx) => (
        <Card key={gIdx}>
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-3.5 w-64" />
            </div>
            <Skeleton className="h-6 w-20 rounded-md" />
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 2 }).map((_, tIdx) => (
              <div key={tIdx} className="space-y-3 rounded-xl border border-border p-4">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-5 w-16 rounded-md" />
                </div>
                {Array.from({ length: 3 }).map((_, mIdx) => (
                  <div key={mIdx} className="flex items-center gap-3">
                    <AvatarSkeleton size="sm" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-44" />
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </LoadingRegion>
  );
}

export function ConversationListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <LoadingRegion label="Loading conversations" className="space-y-2 p-2">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="space-y-1.5 rounded-lg border border-border/60 p-2.5">
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-2.5 w-1/3" />
        </div>
      ))}
    </LoadingRegion>
  );
}

export function MessageHistorySkeleton({ turns = 2 }: { turns?: number }) {
  return (
    <LoadingRegion label="Loading conversation messages" className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
      {Array.from({ length: turns }).map((_, idx) => (
        <div key={idx} className="mx-auto max-w-4xl space-y-4">
          <div className="flex justify-end">
            <Skeleton className="h-12 w-64 max-w-[75%] rounded-2xl" />
          </div>
          <div className="space-y-2.5 rounded-2xl border border-border bg-surface p-4">
            <Skeleton className="h-4 w-40" />
            <TextSkeleton lines={3} />
          </div>
        </div>
      ))}
    </LoadingRegion>
  );
}

export function ReportPreviewSkeleton() {
  return (
    <LoadingRegion
      label="Loading briefing or report details"
      className="space-y-4 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-2">
          <div className="flex gap-2">
            <Skeleton className="h-5 w-20 rounded-md" />
            <Skeleton className="h-5 w-32 rounded-md" />
          </div>
          <Skeleton className="h-6 w-64 max-w-full" />
          <Skeleton className="h-3.5 w-48" />
        </div>
        <div className="flex gap-2">
          <ButtonSkeleton size="sm" width="w-16" />
          <ButtonSkeleton size="sm" width="w-16" />
        </div>
      </div>
      <KpiCardSkeleton count={4} columnsClass="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" compact />
      <ChartSkeleton heightClass="h-44" titleWidth="w-40" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-border p-3.5">
          <Skeleton className="h-3.5 w-36" />
          <TextSkeleton lines={4} />
        </div>
        <div className="space-y-2 rounded-lg border border-border p-3.5">
          <Skeleton className="h-3.5 w-36" />
          <TextSkeleton lines={4} />
        </div>
      </div>
    </LoadingRegion>
  );
}

export function AnalyticsSectionSkeleton({
  kpiCount = 8,
  charts = 2,
  hasTable = false,
}: {
  kpiCount?: number;
  charts?: number;
  hasTable?: boolean;
}) {
  return (
    <LoadingRegion label="Loading analytics section" className="space-y-6">
      <KpiCardSkeleton count={kpiCount} />
      {charts > 0 ? (
        <div className={cn('grid gap-6', charts > 1 && 'lg:grid-cols-2')}>
          {Array.from({ length: charts }).map((_, idx) => (
            <ChartSkeleton key={idx} heightClass="h-72" />
          ))}
        </div>
      ) : null}
      {hasTable ? (
        <Card>
          <CardHeader className="space-y-1.5">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-3.5 w-60" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </CardContent>
        </Card>
      ) : null}
    </LoadingRegion>
  );
}

export function IntelligenceWorkspaceSkeleton({
  mode = 'chat',
}: {
  mode?: 'chat' | 'briefings' | 'anomalies' | 'recommendations' | 'reports';
}) {
  if (mode === 'chat') {
    return (
      <LoadingRegion
        label="Loading Ask TraceMind workspace"
        className="flex h-[calc(100vh-8.5rem)] min-h-[540px] overflow-hidden rounded-xl border border-border bg-surface"
      >
        <div className="hidden w-72 shrink-0 border-r border-border p-3 lg:block">
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="mt-2.5 h-8 w-full rounded-md" />
          <ConversationListSkeleton count={5} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-6 w-20 rounded-md" />
          </div>
          <MessageHistorySkeleton turns={2} />
          <div className="border-t border-border p-4">
            <Skeleton className="mx-auto h-16 max-w-4xl rounded-xl" />
          </div>
        </div>
      </LoadingRegion>
    );
  }

  if (mode === 'anomalies') {
    return (
      <LoadingRegion label="Loading anomaly detection workspace" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
          </div>
          <div className="flex gap-2">
            <ButtonSkeleton size="sm" width="w-24" />
            <ButtonSkeleton size="sm" width="w-28" />
          </div>
        </div>
        <KpiCardSkeleton count={4} compact />
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartSkeleton heightClass="h-44" titleWidth="w-40" />
          <ChartSkeleton heightClass="h-44" titleWidth="w-40" />
        </div>
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="w-full shrink-0 lg:w-96">
            <ListSkeleton rows={4} />
          </div>
          <div className="min-w-0 flex-1">
            <ReportPreviewSkeleton />
          </div>
        </div>
      </LoadingRegion>
    );
  }

  if (mode === 'recommendations') {
    return (
      <LoadingRegion label="Loading smart recommendations" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-56" />
            <Skeleton className="h-3.5 w-80 max-w-full" />
          </div>
          <ButtonSkeleton size="sm" width="w-36" />
        </div>
        <KpiCardSkeleton count={4} compact />
        <FilterBarSkeleton inputs={4} />
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ListSkeleton rows={4} />
          </div>
          <div className="lg:col-span-7">
            <ReportPreviewSkeleton />
          </div>
        </div>
      </LoadingRegion>
    );
  }

  if (mode === 'reports') {
    return (
      <LoadingRegion label="Loading AI reports workspace" className="space-y-5">
        <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
          <Skeleton className="h-5 w-56" />
          <FilterBarSkeleton inputs={4} className="border-0 p-0" />
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <ListSkeleton rows={4} />
          </div>
          <div className="lg:col-span-8">
            <ReportPreviewSkeleton />
          </div>
        </div>
      </LoadingRegion>
    );
  }

  return (
    <LoadingRegion label="Loading operational briefings" className="flex flex-col gap-4 lg:flex-row">
      <div className="w-full shrink-0 lg:w-80">
        <ListSkeleton rows={5} />
      </div>
      <div className="min-w-0 flex-1">
        <ReportPreviewSkeleton />
      </div>
    </LoadingRegion>
  );
}

export function SettingsSkeleton({ isAdmin = true }: { isAdmin?: boolean }) {
  return (
    <LoadingRegion label="Loading settings and audit logs" className="space-y-6">
      <PageHeaderSkeleton withAction={false} />
      {isAdmin ? (
        <Card>
          <CardHeader className="space-y-1.5">
            <Skeleton className="h-5 w-52" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
          </CardHeader>
          <CardContent className="space-y-4">
            <FormSkeleton fields={4} twoColumn />
            <ButtonSkeleton width="w-36" />
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-10 w-56 rounded-lg" />
        </CardHeader>
        <CardContent className="space-y-2.5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </CardContent>
      </Card>
    </LoadingRegion>
  );
}
