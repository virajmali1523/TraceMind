import { Badge, type BadgeProps } from '@/components/ui/badge';

type BadgeVariant = NonNullable<BadgeProps['variant']>;

const STATUS_VARIANT_MAP: Record<string, BadgeVariant> = {
  ACTIVE: 'success',
  PRESENT: 'success',
  VERIFIED: 'success',
  COMPLETED: 'success',
  GENERATED: 'success',
  READY: 'success',
  RESOLVED: 'success',
  APPROVED: 'success',
  ON_TIME: 'success',

  LATE: 'warning',
  HALF_DAY: 'warning',
  FLAGGED: 'warning',
  UNDER_REVIEW: 'warning',
  IN_PROGRESS: 'warning',
  INCOMPLETE: 'warning',
  HIGH: 'warning',
  MEDIUM: 'warning',
  PARTIAL: 'warning',
  ACKNOWLEDGED: 'warning',

  ABSENT: 'danger',
  SUSPENDED: 'danger',
  REJECTED: 'danger',
  CANCELLED: 'danger',
  FAILED: 'danger',
  CRITICAL: 'danger',
  URGENT: 'danger',
  OUTSIDE_GEOFENCE: 'danger',
  OVERDUE: 'danger',
  OPEN: 'danger',

  PENDING: 'info',
  ASSIGNED: 'info',
  SCHEDULED: 'info',
  INVITED: 'info',
  INFO: 'info',
  INSIDE_GEOFENCE: 'success',

  INACTIVE: 'neutral',
  DISMISSED: 'neutral',
  ARCHIVED: 'neutral',
  LOW: 'neutral',
  ON_LEAVE: 'neutral',
};

function formatStatusLabel(status: string): string {
  return status
    .trim()
    .replaceAll(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export interface StatusBadgeProps extends Omit<BadgeProps, 'variant'> {
  status: string | null | undefined;
  label?: string;
  variantOverride?: BadgeVariant;
}

export function StatusBadge({
  status,
  label,
  variantOverride,
  className,
  ...props
}: StatusBadgeProps) {
  const normalized = (status ?? 'UNKNOWN').toUpperCase().trim();
  const variant = variantOverride ?? STATUS_VARIANT_MAP[normalized] ?? 'neutral';

  return (
    <Badge variant={variant} className={className} {...props}>
      {label ?? formatStatusLabel(normalized)}
    </Badge>
  );
}
