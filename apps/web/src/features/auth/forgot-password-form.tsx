'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@tracemind/validation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/lib/api-client';
import { authService } from '@/services/auth.service';

export function ForgotPasswordForm() {
  const [submitted, setSubmitted] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotPasswordInput) => {
    setServerError(null);
    try {
      await authService.forgotPassword(values);
      setSubmitted(true);
    } catch (error) {
      setServerError(
        error instanceof ApiClientError ? error.message : 'Unable to process request',
      );
    }
  };

  if (submitted) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-foreground">
          If an active TraceMind account matches that email address, password reset
          instructions have been generated.
        </div>
        <Link
          href="/login"
          className="block text-center text-sm font-semibold text-secondary hover:underline"
        >
          Return to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {serverError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="email">Work Email</Label>
        <Input id="email" type="email" placeholder="elena@apexrealty.io" {...register('email')} />
        {errors.email ? <p className="text-xs text-danger">{errors.email.message}</p> : null}
      </div>

      <Button type="submit" className="w-full" isLoading={isSubmitting}>
        Send Reset Instructions
      </Button>

      <p className="pt-2 text-center text-xs text-muted">
        Remembered your password?{' '}
        <Link href="/login" className="font-semibold text-secondary hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
