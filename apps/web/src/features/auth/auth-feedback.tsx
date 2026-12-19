'use client';

import * as React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

type AlertTone = 'danger' | 'success' | 'info';

export const AuthAlert = React.forwardRef<
  HTMLDivElement,
  {
    tone?: AlertTone;
    children: React.ReactNode;
    className?: string;
  }
>(({ tone = 'danger', children, className }, ref) => {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
        tone === 'danger' && 'border-danger/30 bg-danger-tint text-danger-text',
        tone === 'success' && 'border-success/30 bg-success-tint text-success-text',
        tone === 'info' && 'border-info/30 bg-info-tint text-info-text',
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 break-words leading-snug">{children}</div>
    </div>
  );
});
AuthAlert.displayName = 'AuthAlert';

export function formatAuthError(error: unknown, fallbackMessage: string): string {
  if (error instanceof ApiClientError) {
    if (error.statusCode === 429) {
      return 'Too many attempts detected. Please wait a moment before trying again.';
    }
    if (error.statusCode >= 500) {
      return 'Authentication service is temporarily unavailable. Please try again shortly.';
    }
    return error.message || fallbackMessage;
  }

  return 'Unable to reach authentication service. Check your connection and try again.';
}

const PASSWORD_RULES = [
  { id: 'len', label: '10 to 128 characters', test: (pw: string) => pw.length >= 10 && pw.length <= 128 },
  { id: 'upper', label: 'At least one uppercase letter (A–Z)', test: (pw: string) => /[A-Z]/.test(pw) },
  { id: 'lower', label: 'At least one lowercase letter (a–z)', test: (pw: string) => /[a-z]/.test(pw) },
  { id: 'digit', label: 'At least one number (0–9)', test: (pw: string) => /[0-9]/.test(pw) },
] as const;

export function PasswordRequirementsList({
  id,
  password = '',
}: {
  id: string;
  password?: string;
}) {
  const hasInput = password.length > 0;

  return (
    <div id={id} className="rounded-lg border border-border bg-surface-subtle/60 px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        Password requirements
      </p>
      <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
        {PASSWORD_RULES.map((rule) => {
          const met = hasInput && rule.test(password);
          return (
            <li
              key={rule.id}
              className={cn(
                'flex items-center gap-1.5 text-xs transition-colors',
                met ? 'font-medium text-success-text' : 'text-muted',
              )}
            >
              <CheckCircle2
                aria-hidden="true"
                className={cn(
                  'h-3.5 w-3.5 shrink-0',
                  met ? 'text-success-text' : 'text-disabled',
                )}
              />
              <span>{rule.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
