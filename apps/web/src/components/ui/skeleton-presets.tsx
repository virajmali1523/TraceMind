import * as React from 'react';
import { SystemRole } from '@tracemind/shared-types';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { AvatarSkeleton, ButtonSkeleton, Skeleton, TextSkeleton } from '@/components/ui/skeleton';
import { TableSkeleton } from '@/components/ui/states';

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

export function MyAttendanceCardSkeleton() {
  return (
    <Card aria-hidden="true">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-6 w-24 rounded-md" />
          <ButtonSkeleton width="w-32" />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5 rounded-lg border border-border p-3">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-5 w-24" />
            </div>
          ))}
        </div>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-3.5 w-72 max-w-full" />
          <Skeleton className="h-4 w-36" />
        </div>
      </CardContent>
    </Card>
  );
}

function DashboardSummaryCardSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <Card aria-hidden="true">
      <CardHeader className="space-y-1.5 pb-3">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-3.5 w-60 max-w-full" />
      </CardHeader>
      <CardContent className="space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between border-b border-border/70 pb-2 last:border-b-0 last:pb-0"
          >
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-5 w-14 rounded-md" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function DashboardFilterStripSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 sm:flex-row sm:items-center"
    >
      <Skeleton className="h-4 w-56 max-w-full" />
      <Skeleton className="h-10 w-full rounded-lg sm:w-44" />
    </div>
  );
}

export function DashboardSkeleton({ role }: { role?: SystemRole } = {}) {
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const isOrgAdmin = role === SystemRole.ORGANIZATION_ADMIN;
  const isTeamLeader = role === SystemRole.TEAM_LEADER;

  return (
    <LoadingRegion label="Loading dashboard metrics" className="space-y-6">
      <PageHeaderSkeleton />
      <DashboardFilterStripSkeleton />
      <KpiCardSkeleton count={6} columnsClass="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" />

      {isOrgAdmin ? (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <ChartSkeleton heightClass="h-72" />
            <ChartSkeleton heightClass="h-72" />
          </div>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            <DashboardSummaryCardSkeleton rows={7} />
            <DashboardSummaryCardSkeleton rows={7} />
            <DashboardSummaryCardSkeleton rows={7} />
            <DashboardSummaryCardSkeleton rows={7} />
          </div>
        </>
      ) : isTeamLeader ? (
        <>
          <MyAttendanceCardSkeleton />
          <div className="grid gap-6 lg:grid-cols-3">
            <DashboardSummaryCardSkeleton rows={7} />
            <DashboardSummaryCardSkeleton rows={7} />
            <DashboardSummaryCardSkeleton rows={4} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <ChartSkeleton heightClass="h-72" />
            <DashboardSummaryCardSkeleton rows={7} />
          </div>
        </>
      ) : isSuperAdmin ? (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <ChartSkeleton heightClass="h-72" />
            <ChartSkeleton heightClass="h-72" />
          </div>
          <DashboardSummaryCardSkeleton rows={7} />
        </>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <ChartSkeleton heightClass="h-72" />
          <ChartSkeleton heightClass="h-72" />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <DashboardSummaryCardSkeleton rows={4} />
        <DashboardSummaryCardSkeleton rows={4} />
        <DashboardSummaryCardSkeleton rows={4} />
      </div>
    </LoadingRegion>
  );
}

export function HierarchySkeleton({ groups = 2 }: { groups?: number }) {
  return (
    <LoadingRegion label="Loading organization hierarchy" className="space-y-6">
      <PageHeaderSkeleton />
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={4} />
      {Array.from({ length: groups }).map((_, gIdx) => (
        <Card key={gIdx}>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-subtle/40">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <div className="space-y-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3.5 w-64 max-w-full" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-20 rounded-md" />
              <Skeleton className="h-6 w-20 rounded-md" />
              <Skeleton className="h-9 w-9 rounded-lg" />
            </div>
          </CardHeader>
          <CardContent className="space-y-5 pt-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 2 }).map((_, aIdx) => (
                <div key={aIdx} className="flex items-center gap-3 rounded-lg border border-border p-3">
                  <AvatarSkeleton size="sm" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="h-3 w-40 max-w-full" />
                  </div>
                </div>
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              {Array.from({ length: 2 }).map((_, tIdx) => (
                <div key={tIdx} className="space-y-3 rounded-xl border border-border p-4">
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-3 w-28" />
                    </div>
                    <Skeleton className="h-8 w-16 rounded-md" />
                  </div>
                  <div className="flex items-center gap-3 rounded-lg border border-border p-2.5">
                    <AvatarSkeleton size="sm" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-44 max-w-full" />
                    </div>
                  </div>
                  {Array.from({ length: 3 }).map((_, mIdx) => (
                    <div key={mIdx} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5">
                      <div className="flex flex-1 items-center gap-2.5">
                        <AvatarSkeleton size="sm" />
                        <div className="flex-1 space-y-1.5">
                          <Skeleton className="h-3.5 w-32" />
                          <Skeleton className="h-3 w-44 max-w-full" />
                        </div>
                      </div>
                      <Skeleton className="h-9 w-16 rounded-lg" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
    </LoadingRegion>
  );
}

export function WorkforceDirectorySkeleton({
  rows = 8,
  showActions = true,
}: {
  rows?: number;
  showActions?: boolean;
}) {
  const headers = showActions
    ? ['Member', 'Role', 'Assigned Team & Leader', 'Status', 'Joined', 'Actions']
    : ['Member', 'Role', 'Assigned Team & Leader', 'Status', 'Joined'];

  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction={showActions} />
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={4} />
      <TableSkeleton rows={rows} headers={headers} />
      <div
        aria-hidden="true"
        className="flex flex-col justify-between gap-2 border-t border-border pt-4 sm:flex-row sm:items-center"
      >
        <Skeleton className="h-4 w-48" />
        <div className="flex gap-2">
          <ButtonSkeleton width="w-20" size="sm" />
          <ButtonSkeleton width="w-16" size="sm" />
        </div>
      </div>
    </div>
  );
}

export function CustomersPageSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction />
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={3} />
      <TableSkeleton
        rows={rows}
        headers={['Customer / Site', 'Contact', 'Location & Geofence', 'Operations', 'Added', 'Actions']}
        label="Loading customer directory"
      />
      <div
        aria-hidden="true"
        className="flex flex-col justify-between gap-2 border-t border-border pt-4 sm:flex-row sm:items-center"
      >
        <Skeleton className="h-4 w-48" />
        <div className="flex gap-2">
          <ButtonSkeleton width="w-20" size="sm" />
          <ButtonSkeleton width="w-16" size="sm" />
        </div>
      </div>
    </div>
  );
}

export function AssignmentsPageSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction />
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={5} className="sm:grid-cols-2 lg:grid-cols-5" />
      <TableSkeleton
        rows={rows}
        headers={['Assignment', 'Customer Site', 'Assignee & Team', 'Priority & Due', 'Status', 'Actions']}
        label="Loading field assignments"
      />
      <div
        aria-hidden="true"
        className="flex flex-col justify-between gap-2 border-t border-border pt-4 sm:flex-row sm:items-center"
      >
        <Skeleton className="h-4 w-48" />
        <div className="flex gap-2">
          <ButtonSkeleton width="w-20" size="sm" />
          <ButtonSkeleton width="w-16" size="sm" />
        </div>
      </div>
    </div>
  );
}

export function AttendancePageSkeleton({
  rows = 8,
  showPersonalCard = false,
  showTabs = false,
}: {
  rows?: number;
  showPersonalCard?: boolean;
  showTabs?: boolean;
}) {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction />
      {showTabs ? (
        <div aria-hidden="true" className="flex gap-2">
          <Skeleton className="h-9 w-36 rounded-lg" />
          <Skeleton className="h-9 w-36 rounded-lg" />
        </div>
      ) : null}
      {showPersonalCard ? <MyAttendanceCardSkeleton /> : null}
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={5} className="sm:grid-cols-2 lg:grid-cols-5" />
      <TableSkeleton
        rows={rows}
        headers={['Employee & Team', 'Date', 'Punch In & Out', 'Duration', 'Location', 'Status', 'Actions']}
        label="Loading attendance directory"
      />
      <div
        aria-hidden="true"
        className="flex flex-col justify-between gap-2 border-t border-border pt-4 sm:flex-row sm:items-center"
      >
        <Skeleton className="h-4 w-48" />
        <div className="flex gap-2">
          <ButtonSkeleton width="w-20" size="sm" />
          <ButtonSkeleton width="w-16" size="sm" />
        </div>
      </div>
    </div>
  );
}

export function VisitsPageSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction={false} />
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={5} className="sm:grid-cols-2 lg:grid-cols-5" />
      <TableSkeleton
        rows={rows}
        headers={[
          'Customer & Employee',
          'Visit Lifecycle',
          'Timing & Duration',
          'Geofence',
          'Evidence',
          'Verification',
          'Actions',
        ]}
        label="Loading visits directory"
      />
      <div
        aria-hidden="true"
        className="flex flex-col justify-between gap-2 border-t border-border pt-4 sm:flex-row sm:items-center"
      >
        <Skeleton className="h-4 w-48" />
        <div className="flex gap-2">
          <ButtonSkeleton width="w-20" size="sm" />
          <ButtonSkeleton width="w-16" size="sm" />
        </div>
      </div>
    </div>
  );
}

export function VisitEvidenceSkeleton() {
  return (
    <LoadingRegion label="Loading visit evidence preview" className="space-y-2.5">
      <Skeleton className="h-48 w-full rounded-lg" />
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-36" />
        <ButtonSkeleton size="sm" width="w-24" />
      </div>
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

export function PlatformAnalyticsSkeleton() {
  return (
    <LoadingRegion label="Loading platform governance analytics" className="space-y-6">
      <KpiCardSkeleton count={4} />
      <Card>
        <CardHeader className="space-y-1.5">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartSkeleton heightClass="h-72" />
        <ChartSkeleton heightClass="h-72" />
      </div>
      <TableSkeleton
        rows={6}
        headers={['Organization', 'Status', 'Teams', 'Org Admins', 'Team Leaders', 'Field Employees', 'Created']}
        label="Loading platform organization summary"
      />
    </LoadingRegion>
  );
}

export function AskTraceMindWorkspaceSkeleton() {
  return (
    <LoadingRegion
      label="Loading Ask TraceMind workspace"
      className="flex h-[calc(100dvh-10.5rem)] min-h-[480px] overflow-hidden rounded-xl border border-border bg-surface lg:h-[calc(100dvh-8.5rem)] lg:min-h-[540px]"
    >
      <div className="hidden w-72 shrink-0 border-r border-border p-3 lg:block">
        <Skeleton className="h-9 w-full rounded-lg" />
        <Skeleton className="mt-2.5 h-9 w-full rounded-md" />
        <ConversationListSkeleton count={5} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-9 rounded-md" />
            <Skeleton className="h-5 w-36" />
          </div>
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
          <Skeleton className="h-8 w-24 rounded-lg" />
          <Skeleton className="h-9 w-36 rounded-lg" />
          <Skeleton className="hidden h-5 w-28 rounded sm:block" />
        </div>
        <MessageHistorySkeleton turns={2} />
        <div className="shrink-0 border-t border-border p-3 sm:p-4">
          <Skeleton className="mx-auto h-14 max-w-4xl rounded-xl" />
          <div className="mx-auto mt-1.5 flex max-w-4xl justify-between">
            <Skeleton className="h-3 w-44" />
            <Skeleton className="h-3 w-14" />
          </div>
        </div>
      </div>
    </LoadingRegion>
  );
}

export function BriefingHistorySkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading briefing history" className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="rounded-lg border border-border/80 bg-surface p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Skeleton className="h-4 w-12 rounded-full" />
              <Skeleton className="h-4 w-16 rounded-full" />
            </div>
            <Skeleton className="h-3 w-14" />
          </div>
          <Skeleton className="h-3.5 w-11/12" />
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function BriefingDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading briefing details" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-5 w-14 rounded-full" />
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-6 w-80 max-w-full" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <div className="flex gap-2">
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-20" />
        </div>
      </div>
      <div className="rounded-xl border border-border bg-surface-subtle/35 p-4 space-y-2.5">
        <Skeleton className="h-3.5 w-36" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
      <KpiCardSkeleton count={6} columnsClass="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" />
      <ChartSkeleton heightClass="h-56" titleWidth="w-44" />
    </div>
  );
}

export function BriefingScheduleSkeleton({ rows = 3 }: { rows?: number }) {
  return <ListSkeleton rows={rows} compact label="Loading briefing schedules" />;
}

export function OperationalBriefingsWorkspaceSkeleton() {
  return (
    <LoadingRegion label="Loading operational briefings" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-52" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-32" />
        </div>
      </div>
      <KpiCardSkeleton count={3} compact columnsClass="grid gap-3 sm:grid-cols-3" />
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="w-full shrink-0 rounded-xl border border-border bg-surface p-3.5 xl:w-[340px] 2xl:w-[360px] space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
          <BriefingHistorySkeleton rows={4} />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-5">
          <BriefingDetailSkeleton />
        </div>
      </div>
    </LoadingRegion>
  );
}

export function AnomalyListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading operational anomalies" className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="rounded-lg border border-border/80 bg-surface p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Skeleton className="h-4 w-16 rounded-md" />
              <Skeleton className="h-4 w-14 rounded-md" />
            </div>
            <Skeleton className="h-3 w-8" />
          </div>
          <Skeleton className="h-3.5 w-11/12" />
          <Skeleton className="h-3 w-4/5" />
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AnomalyDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading anomaly details" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-24 rounded-md" />
            <Skeleton className="h-5 w-32 rounded-md" />
          </div>
          <Skeleton className="h-6 w-80 max-w-full" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-36" />
        </div>
      </div>
      <div className="rounded-xl border border-border bg-surface-subtle/35 p-4 space-y-2">
        <Skeleton className="h-3.5 w-48" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-border p-4 space-y-2">
          <Skeleton className="h-3.5 w-32" />
          <TextSkeleton lines={3} />
        </div>
        <div className="rounded-xl border border-border p-4 space-y-2">
          <Skeleton className="h-3.5 w-36" />
          <TextSkeleton lines={3} />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-border p-4 space-y-2">
          <Skeleton className="h-3.5 w-32" />
          <TextSkeleton lines={3} />
        </div>
        <div className="rounded-xl border border-border p-4 space-y-2">
          <Skeleton className="h-3.5 w-40" />
          <TextSkeleton lines={3} />
        </div>
      </div>
    </div>
  );
}

export function AnomaliesWorkspaceSkeleton() {
  return (
    <LoadingRegion label="Loading anomaly detection workspace" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-28" />
        </div>
      </div>
      <KpiCardSkeleton count={4} compact />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartSkeleton heightClass="h-44" titleWidth="w-44" />
        <ChartSkeleton heightClass="h-44" titleWidth="w-40" />
      </div>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="w-full shrink-0 rounded-xl border border-border bg-surface p-3.5 xl:w-[380px] 2xl:w-[400px] space-y-3">
          <Skeleton className="h-9 w-full rounded-lg" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
          <AnomalyListSkeleton rows={4} />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-5">
          <AnomalyDetailSkeleton />
        </div>
      </div>
    </LoadingRegion>
  );
}

export function RecommendationListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading operational recommendations" className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="rounded-lg border border-border/80 bg-surface p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Skeleton className="h-4 w-16 rounded-md" />
              <Skeleton className="h-4 w-16 rounded-md" />
            </div>
            <Skeleton className="h-3 w-14" />
          </div>
          <Skeleton className="h-3.5 w-11/12" />
          <Skeleton className="h-3 w-4/5" />
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RecommendationDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading recommendation details" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-24 rounded-md" />
            <Skeleton className="h-5 w-32 rounded-md" />
          </div>
          <Skeleton className="h-6 w-80 max-w-full" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-32" />
        </div>
      </div>
      <div className="rounded-xl border border-border bg-surface-subtle/35 p-4 space-y-2">
        <Skeleton className="h-3.5 w-52" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
      <div className="rounded-xl border border-border p-4 space-y-2">
        <Skeleton className="h-3.5 w-44" />
        <TextSkeleton lines={3} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-border p-4 space-y-2">
          <Skeleton className="h-3.5 w-36" />
          <TextSkeleton lines={3} />
        </div>
        <div className="rounded-xl border border-border p-4 space-y-2">
          <Skeleton className="h-3.5 w-36" />
          <TextSkeleton lines={3} />
        </div>
      </div>
    </div>
  );
}

export function SmartRecommendationsWorkspaceSkeleton() {
  return (
    <LoadingRegion label="Loading smart recommendations workspace" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-60" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonSkeleton size="sm" width="w-28" />
          <ButtonSkeleton size="sm" width="w-24" />
          <ButtonSkeleton size="sm" width="w-28" />
        </div>
      </div>
      <KpiCardSkeleton count={4} compact />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartSkeleton heightClass="h-44" titleWidth="w-44" />
        <ChartSkeleton heightClass="h-44" titleWidth="w-40" />
      </div>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="w-full shrink-0 rounded-xl border border-border bg-surface p-3.5 xl:w-[380px] 2xl:w-[400px] space-y-3">
          <Skeleton className="h-9 w-full rounded-lg" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
          <RecommendationListSkeleton rows={4} />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-5">
          <RecommendationDetailSkeleton />
        </div>
      </div>
    </LoadingRegion>
  );
}

export function ReportHistorySkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading report history" className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="rounded-lg border border-border/80 bg-surface p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Skeleton className="h-4 w-20 rounded-md" />
              <Skeleton className="h-4 w-16 rounded-md" />
            </div>
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-4 w-11/12" />
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-36" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ReportDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading report details" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <Skeleton className="h-5 w-20 rounded-md" />
            <Skeleton className="h-5 w-36 rounded-md" />
            <Skeleton className="h-5 w-24 rounded-md" />
          </div>
          <Skeleton className="h-6 w-80 max-w-full" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonSkeleton size="sm" width="w-16" />
          <ButtonSkeleton size="sm" width="w-16" />
          <ButtonSkeleton size="sm" width="w-16" />
          <ButtonSkeleton size="sm" width="w-28" />
        </div>
      </div>
      <div className="rounded-xl border border-border bg-surface-subtle/35 p-4 space-y-2">
        <Skeleton className="h-3.5 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
      <KpiCardSkeleton count={6} columnsClass="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" compact />
      <ChartSkeleton heightClass="h-44" titleWidth="w-44" />
    </div>
  );
}

export function AIReportsWorkspaceSkeleton() {
  return (
    <LoadingRegion label="Loading AI reports workspace" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-60" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonSkeleton size="sm" width="w-32" />
          <ButtonSkeleton size="sm" width="w-28" />
        </div>
      </div>
      <KpiCardSkeleton count={4} compact />
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <Skeleton className="h-4 w-44" />
        <FilterBarSkeleton inputs={4} className="border-0 p-0" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartSkeleton heightClass="h-44" titleWidth="w-44" />
        <ChartSkeleton heightClass="h-44" titleWidth="w-40" />
      </div>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="w-full shrink-0 rounded-xl border border-border bg-surface p-3.5 xl:w-[380px] 2xl:w-[400px] space-y-3">
          <Skeleton className="h-9 w-full rounded-lg" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-9 w-full rounded-lg" />
          </div>
          <ReportHistorySkeleton rows={4} />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-5">
          <ReportDetailSkeleton />
        </div>
      </div>
    </LoadingRegion>
  );
}

export function IntelligenceWorkspaceSkeleton({
  mode = 'chat',
}: {
  mode?: 'chat' | 'briefings' | 'anomalies' | 'recommendations' | 'reports';
}) {
  if (mode === 'chat') {
    return <AskTraceMindWorkspaceSkeleton />;
  }

  if (mode === 'anomalies') {
    return <AnomaliesWorkspaceSkeleton />;
  }

  if (mode === 'recommendations') {
    return <SmartRecommendationsWorkspaceSkeleton />;
  }

  if (mode === 'reports') {
    return <AIReportsWorkspaceSkeleton />;
  }

  return <OperationalBriefingsWorkspaceSkeleton />;
}

export function NotificationDropdownSkeleton({ rows = 3 }: { rows?: number }) {
  return <ListSkeleton rows={rows} compact label="Loading notifications" />;
}

export function NotificationCenterSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <LoadingRegion label="Loading notification center" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <ButtonSkeleton size="sm" width="w-32" />
      </div>
      <FilterBarSkeleton inputs={2} className="border-0 p-0" />
      <ListSkeleton rows={rows} label="Loading notifications list" />
    </LoadingRegion>
  );
}

export function SettingsSkeleton({ isAdmin = true }: { isAdmin?: boolean }) {
  return (
    <LoadingRegion label="Loading settings and audit logs" className="space-y-6">
      <PageHeaderSkeleton withAction={false} />
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="h-9 w-full rounded-lg" />
          <Skeleton className="h-9 w-full rounded-lg" />
          {isAdmin ? <Skeleton className="h-9 w-full rounded-lg" /> : null}
        </div>
        <div className="space-y-6">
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
        </div>
      </div>
    </LoadingRegion>
  );
}

export function PlatformDirectorySkeleton({
  withAction = false,
  filterCount = 2,
  headers,
  headerClasses,
  rows = 6,
  label = 'Loading platform directory',
}: {
  withAction?: boolean;
  filterCount?: number;
  headers: string[];
  headerClasses?: string[];
  rows?: number;
  label?: string;
}) {
  return (
    <div className="space-y-6">
      <div aria-hidden="true">
        <PageHeaderSkeleton withAction={withAction} />
      </div>
      <KpiCardSkeleton count={4} columnsClass="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" />
      <FilterBarSkeleton
        inputs={filterCount}
        className={filterCount <= 2 ? 'sm:grid-cols-2 lg:grid-cols-3' : undefined}
      />
      <div className="space-y-0">
        <TableSkeleton
          label={label}
          rows={rows}
          headers={headers}
          headerClasses={headerClasses}
        />
        <div
          aria-hidden="true"
          className="flex flex-wrap items-center justify-between gap-2 rounded-b-xl border border-t-0 border-border bg-surface-subtle/40 px-4 py-2.5"
        >
          <Skeleton className="h-3.5 w-36" />
          <div className="flex items-center gap-2">
            <ButtonSkeleton size="sm" width="w-20" />
            <ButtonSkeleton size="sm" width="w-16" />
          </div>
        </div>
      </div>
    </div>
  );
}
