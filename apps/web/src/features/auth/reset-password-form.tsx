'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema, type ResetPasswordInput } from '@tracemind/validation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { authService } from '@/services/auth.service';

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { notify } = useToast();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token: searchParams.get('token') ?? '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    setServerError(null);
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
      setServerError(
        error instanceof ApiClientError ? error.message : 'Unable to reset password',
      );
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {serverError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="token">Reset Token</Label>
        <Input id="token" placeholder="Paste reset token" {...register('token')} />
        {errors.token ? <p className="text-xs text-danger">{errors.token.message}</p> : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="newPassword">New Password</Label>
        <Input id="newPassword" type="password" {...register('newPassword')} />
        {errors.newPassword ? (
          <p className="text-xs text-danger">{errors.newPassword.message}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="confirmPassword">Confirm Password</Label>
        <Input id="confirmPassword" type="password" {...register('confirmPassword')} />
        {errors.confirmPassword ? (
          <p className="text-xs text-danger">{errors.confirmPassword.message}</p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" isLoading={isSubmitting}>
        Update Password
      </Button>

      <p className="pt-2 text-center text-xs text-muted">
        <Link href="/login" className="font-semibold text-secondary hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
