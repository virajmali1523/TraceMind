import * as React from 'react';
import { cn } from '@/lib/utils';

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, required, children, ...props }, ref) => {
    return (
      <label
        ref={ref}
        className={cn(
          'inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-foreground/85',
          className,
        )}
        {...props}
      >
        {children}
        {required ? (
          <span aria-hidden="true" className="text-danger-text">
            *
          </span>
        ) : null}
      </label>
    );
  },
);
Label.displayName = 'Label';
