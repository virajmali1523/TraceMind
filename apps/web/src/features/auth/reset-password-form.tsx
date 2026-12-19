'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema, type ResetPasswordInput } from '@tracemind/validation';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { authService } from '@/services/auth.service';
import { AuthAlert, PasswordRequirementsList, formatAuthError } from './auth-feedback';

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { notify } = useToast();
  const errorAlertRef = React.useRef<HTMLDivElement>(null);
  const prefilledToken = searchParams.get('token') ?? '';
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [isTokenRejected, setIsTokenRejected] = React.useState(false);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token: prefilledToken,
      newPassword: '',
      confirmPassword: '',
    },
  });

  const newPasswordValue = useWatch({ control, name: 'newPassword' }) ?? '';

  React.useEffect(() => {
    if (serverError) {
      errorAlertRef.current?.focus();
    }
  }, [serverError]);

  const onSubmit = async (values: ResetPasswordInput) => {
    if (isSubmitting) return;
    setServerError(null);
    setIsTokenRejected(false);
    try {
      await authService.resetPassword({
        token: values.token,
        newPassword: values.newPassword,
      });
      notify({
        tone: 'success',
        title: 'Password updated',
        description: 'You can now sign in with your new password.',
      });
      router.replace('/login');
    } catch (error) {
      const rejectedToken =
        error instanceof ApiClientError && (error.statusCode === 401 || error.statusCode === 400);
      setIsTokenRejected(rejectedToken);
      setServerError(formatAuthError(error, 'Unable to reset password'));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <AuthAlert ref={errorAlertRef} tone="danger">
          <div className="space-y-1.5">
            <p>{serverError}</p>
            {isTokenRejected ? (
              <Link
                href="/forgot-password"
                className="inline-flex min-h-8 items-center font-semibold underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Request a new reset link
              </Link>
            ) : null}
          </div>
        </AuthAlert>
      ) : prefilledToken ? (
        <AuthAlert tone="info">
          A recovery token was loaded from your link. Choose your new password below.
        </AuthAlert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="token" required>
          Reset Token
        </Label>
        <PasswordInput
          id="token"
          autoComplete="off"
          placeholder="Paste your password reset token"
          toggleShowLabel="Show reset token"
          toggleHideLabel="Hide reset token"
          error={Boolean(errors.token)}
          aria-describedby={errors.token ? 'reset-token-error' : undefined}
          {...register('token')}
        />
        {errors.token ? (
          <p id="reset-token-error" className="text-xs font-medium text-danger-text">
            {errors.token.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="newPassword" required>
          New Password
        </Label>
        <PasswordInput
          id="newPassword"
          autoComplete="new-password"
          placeholder="Enter a new strong password"
          error={Boolean(errors.newPassword)}
          aria-describedby={
            errors.newPassword
              ? 'reset-new-password-error reset-password-rules'
              : 'reset-password-rules'
          }
          {...register('newPassword')}
        />
        {errors.newPassword ? (
          <p id="reset-new-password-error" className="text-xs font-medium text-danger-text">
            {errors.newPassword.message}
          </p>
        ) : null}
        <PasswordRequirementsList id="reset-password-rules" password={newPasswordValue} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="confirmPassword" required>
          Confirm Password
        </Label>
        <PasswordInput
          id="confirmPassword"
          autoComplete="new-password"
          placeholder="Re-enter your new password"
          error={Boolean(errors.confirmPassword)}
          aria-describedby={errors.confirmPassword ? 'reset-confirm-error' : undefined}
          {...register('confirmPassword')}
        />
        {errors.confirmPassword ? (
          <p id="reset-confirm-error" className="text-xs font-medium text-danger-text">
            {errors.confirmPassword.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting} isLoading={isSubmitting}>
        Update Password
      </Button>

      <div className="border-t border-border pt-3 text-center text-xs text-muted">
        <Link
          href="/login"
          className="inline-flex min-h-8 items-center rounded px-2 font-semibold text-primary transition-colors hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
