import {
  AnalyticsSectionSkeleton,
  FilterBarSkeleton,
  PageHeaderSkeleton,
} from '@/components/ui/skeleton-presets';

export default function AnalyticsLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton withAction={false} />
      <FilterBarSkeleton inputs={4} />
      <AnalyticsSectionSkeleton kpiCount={8} charts={2} />
    </div>
  );
}
