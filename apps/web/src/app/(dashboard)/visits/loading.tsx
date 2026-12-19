import {
  FilterBarSkeleton,
  PageHeaderSkeleton,
} from '@/components/ui/skeleton-presets';
import { TableSkeleton } from '@/components/ui/states';

export default function VisitsLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction={false} />
      <FilterBarSkeleton inputs={4} />
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}
