'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { SystemRole } from '@tracemind/shared-types';
import { loginSchema } from '@tracemind/validation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';

type LoginFormValues = z.input<typeof loginSchema>;

export function LoginForm() {
  const { login, logout } = useAuth();
  const { notify } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const mobileOnlyBlocked = searchParams.get('error') === 'mobile_only';
  const [serverError, setServerError] = React.useState<string | null>(
    mobileOnlyBlocked
      ? 'Employees do not have access to the web portal. Please sign in using the TraceMind mobile application.'
      : null,
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      deviceType: 'web',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const user = await login({
        email: values.email,
        password: values.password,
        deviceType: 'web',
      });

      if (user.role === SystemRole.FIELD_AGENT) {
        await logout();
        setServerError(
          'Employees do not have access to the web portal. Please sign in using the TraceMind mobile application.',
        );
        return;
      }

      const scopeName = user.organization?.name ?? 'Platform Administration';
      notify({
        tone: 'success',
        title: 'Signed in',
        description: `Welcome back, ${user.firstName} (${scopeName})`,
      });
      router.replace('/dashboard');
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : 'Unable to reach authentication service';
      setServerError(message);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
        >
          {serverError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="email">Work Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="elena@apexrealty.io"
          {...register('email')}
        />
        {errors.email ? (
          <p className="text-xs text-danger">{errors.email.message}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-secondary hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••••••"
          {...register('password')}
        />
        {errors.password ? (
          <p className="text-xs text-danger">{errors.password.message}</p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" isLoading={isSubmitting}>
        Sign in to TraceMind
      </Button>

      <p className="pt-2 text-center text-xs text-muted">
        New organization?{' '}
        <Link href="/register" className="font-semibold text-secondary hover:underline">
          Register your workspace
        </Link>
      </p>
    </form>
  );
}
