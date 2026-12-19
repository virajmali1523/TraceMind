'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@tracemind/validation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authService } from '@/services/auth.service';
import { AuthAlert, formatAuthError } from './auth-feedback';

export function ForgotPasswordForm() {
  const [submitted, setSubmitted] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const errorAlertRef = React.useRef<HTMLDivElement>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  React.useEffect(() => {
    if (serverError) {
      errorAlertRef.current?.focus();
    }
  }, [serverError]);

  const onSubmit = async (values: ForgotPasswordInput) => {
    if (isSubmitting) return;
    setServerError(null);
    try {
      await authService.forgotPassword(values);
      setSubmitted(true);
    } catch (error) {
      setServerError(formatAuthError(error, 'Unable to process recovery request'));
    }
  };

  if (submitted) {
    return (
      <div className="space-y-5">
        <AuthAlert tone="success">
          If an account exists for this email address, password reset instructions will be sent.
        </AuthAlert>
        <div className="flex flex-col gap-2 pt-1 text-center">
          <Link
            href="/reset-password"
            className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Have a reset token? Set new password
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-9 items-center justify-center rounded px-2 text-xs font-semibold text-primary transition-colors hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Return to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <AuthAlert ref={errorAlertRef} tone="danger">
          {serverError}
        </AuthAlert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="email" required>
          Work Email
        </Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="name@company.com"
          error={Boolean(errors.email)}
          aria-describedby={errors.email ? 'forgot-email-error' : undefined}
          {...register('email')}
        />
        {errors.email ? (
          <p id="forgot-email-error" className="text-xs font-medium text-danger-text">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting} isLoading={isSubmitting}>
        Send Reset Instructions
      </Button>

      <div className="border-t border-border pt-3 text-center text-xs text-muted">
        Remembered your password?{' '}
        <Link
          href="/login"
          className="inline-flex min-h-8 items-center rounded px-1 font-semibold text-primary transition-colors hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
