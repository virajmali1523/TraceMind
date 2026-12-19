import {
  FilterBarSkeleton,
  KpiCardSkeleton,
  PageHeaderSkeleton,
} from '@/components/ui/skeleton-presets';
import { TableSkeleton } from '@/components/ui/states';

export default function AttendanceLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton />
      <KpiCardSkeleton count={4} compact />
      <FilterBarSkeleton inputs={4} />
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}
