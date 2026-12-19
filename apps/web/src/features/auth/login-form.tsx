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
import { PasswordInput } from '@/components/ui/password-input';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/providers/auth-provider';
import { AuthAlert, formatAuthError } from './auth-feedback';

type LoginFormValues = z.input<typeof loginSchema>;

export function LoginForm() {
  const { login, logout } = useAuth();
  const { notify } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const mobileOnlyBlocked = searchParams.get('error') === 'mobile_only';
  const errorAlertRef = React.useRef<HTMLDivElement>(null);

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

  React.useEffect(() => {
    if (serverError) {
      errorAlertRef.current?.focus();
    }
  }, [serverError]);

  const onSubmit = async (values: LoginFormValues) => {
    if (isSubmitting) return;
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
      setServerError(formatAuthError(error, 'Invalid email or password'));
    }
  };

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
          aria-describedby={errors.email ? 'login-email-error' : undefined}
          {...register('email')}
        />
        {errors.email ? (
          <p id="login-email-error" className="text-xs font-medium text-danger-text">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="password" required>
            Password
          </Label>
          <Link
            href="/forgot-password"
            className="inline-flex min-h-8 items-center rounded px-1 text-xs font-medium text-primary transition-colors hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          error={Boolean(errors.password)}
          aria-describedby={errors.password ? 'login-password-error' : undefined}
          {...register('password')}
        />
        {errors.password ? (
          <p id="login-password-error" className="text-xs font-medium text-danger-text">
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting} isLoading={isSubmitting}>
        Sign in to TraceMind
      </Button>

      <div className="border-t border-border pt-4 text-center text-xs text-muted">
        New organization?{' '}
        <Link
          href="/register"
          className="inline-flex min-h-8 items-center rounded px-1 font-semibold text-primary transition-colors hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Register your workspace
        </Link>
      </div>
    </form>
  );
}
