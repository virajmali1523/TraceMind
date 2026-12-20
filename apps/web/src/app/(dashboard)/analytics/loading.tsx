import {
  AnalyticsSectionSkeleton,
  FilterBarSkeleton,
  PageHeaderSkeleton,
} from '@/components/ui/skeleton-presets';
import { Skeleton } from '@/components/ui/skeleton';

export default function AnalyticsLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction={false} />
      <FilterBarSkeleton inputs={4} />
      <div aria-hidden="true" className="flex gap-2 overflow-hidden border-b border-border pb-2">
        <Skeleton className="h-9 w-24 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
        <Skeleton className="h-9 w-20 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
      <AnalyticsSectionSkeleton kpiCount={8} charts={2} />
    </div>
  );
}
