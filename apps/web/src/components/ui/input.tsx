import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', error = false, ...props }, ref) => {
    const isInvalid = Boolean(error || props['aria-invalid'] === true || props['aria-invalid'] === 'true');
    return (
      <input
        type={type}
        ref={ref}
        aria-invalid={isInvalid || undefined}
        className={cn(
          'flex h-10 w-full rounded-lg border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-muted disabled:opacity-75 read-only:bg-surface-subtle transition-shadow',
          isInvalid
            ? 'border-danger focus-visible:ring-danger focus-visible:border-danger'
            : 'border-border-strong focus-visible:ring-ring focus-visible:border-ring',
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';
