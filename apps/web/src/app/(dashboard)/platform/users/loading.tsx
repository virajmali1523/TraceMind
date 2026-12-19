import { PlatformDirectorySkeleton } from '@/components/ui/skeleton-presets';

export default function PlatformUsersLoading() {
  return (
    <PlatformDirectorySkeleton
      withAction={false}
      filterCount={4}
      label="Loading platform users"
      headers={['User', 'Organization', 'Role', 'Team & Lead', 'Status', 'Joined']}
      headerClasses={[
        'text-left',
        'text-left',
        'text-left',
        'text-left',
        'text-left',
        'text-right tabular-nums',
      ]}
    />
  );
}
