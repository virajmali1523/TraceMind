import {
  FilterBarSkeleton,
  PageHeaderSkeleton,
} from '@/components/ui/skeleton-presets';
import { TableSkeleton } from '@/components/ui/states';

export default function DashboardSectionLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton />
      <FilterBarSkeleton inputs={4} />
      <TableSkeleton rows={6} columns={5} />
    </div>
  );
}
