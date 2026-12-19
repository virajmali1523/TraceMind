import {
  FilterBarSkeleton,
  KpiCardSkeleton,
  MyAttendanceCardSkeleton,
  PageHeaderSkeleton,
} from '@/components/ui/skeleton-presets';
import { Skeleton } from '@/components/ui/skeleton';
import { TableSkeleton } from '@/components/ui/states';

export default function AttendanceLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton />
      <div className="flex gap-2" aria-hidden="true">
        <Skeleton className="h-9 w-36 rounded-lg" />
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>
      <MyAttendanceCardSkeleton />
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={5} />
      <TableSkeleton
        rows={6}
        headers={['Employee & Role', 'Date', 'Status', 'Punch In', 'Punch Out', 'Duration', 'Details']}
      />
    </div>
  );
}
