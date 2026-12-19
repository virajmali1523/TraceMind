import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-primary/15 bg-primary-tint text-primary',
        secondary: 'border-transparent bg-primary-tint/80 text-primary-hover',
        success: 'border-success/25 bg-success-tint text-success-text',
        warning: 'border-warning/30 bg-warning-tint text-warning-text',
        danger: 'border-danger/25 bg-danger-tint text-danger-text',
        info: 'border-info/25 bg-info-tint text-info-text',
        neutral: 'border-border bg-surface-subtle text-foreground/85',
        outline: 'border-border-strong bg-surface text-muted',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
