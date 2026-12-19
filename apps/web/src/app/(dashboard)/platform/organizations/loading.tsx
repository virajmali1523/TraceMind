import { PlatformDirectorySkeleton } from '@/components/ui/skeleton-presets';

export default function PlatformOrganizationsLoading() {
  return (
    <PlatformDirectorySkeleton
      withAction
      filterCount={2}
      label="Loading client organizations"
      headers={['Organization', 'Administered Scale', 'Tier', 'Created & TZ', 'Status', 'Actions']}
      headerClasses={[
        'text-left',
        'text-right tabular-nums',
        'text-left',
        'text-left',
        'text-left',
        'text-right',
      ]}
    />
  );
}
