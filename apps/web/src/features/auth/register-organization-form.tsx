'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerOrganizationSchema } from '@tracemind/validation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/providers/auth-provider';
import { AuthAlert, PasswordRequirementsList, formatAuthError } from './auth-feedback';

type RegisterFormValues = z.input<typeof registerOrganizationSchema>;

export function RegisterOrganizationForm() {
  const { registerOrganization } = useAuth();
  const { notify } = useToast();
  const router = useRouter();
  const errorAlertRef = React.useRef<HTMLDivElement>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerOrganizationSchema),
    defaultValues: {
      organizationName: '',
      industry: 'Real Estate Sales',
      timezone: 'UTC',
      firstName: '',
      lastName: '',
      email: '',
      password: '',
    },
  });

  const passwordValue = useWatch({ control, name: 'password' }) ?? '';

  React.useEffect(() => {
    if (serverError) {
      errorAlertRef.current?.focus();
    }
  }, [serverError]);

  const onSubmit = async (values: RegisterFormValues) => {
    if (isSubmitting) return;
    setServerError(null);
    try {
      const user = await registerOrganization({
        organizationName: values.organizationName,
        industry: values.industry ?? 'Real Estate Sales',
        timezone: values.timezone ?? 'UTC',
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        password: values.password,
      });
      notify({
        tone: 'success',
        title: 'Organization created',
        description: `${user.organization?.name ?? values.organizationName} workspace is ready.`,
      });
      router.replace('/dashboard');
    } catch (error) {
      setServerError(formatAuthError(error, 'Unable to register organization right now'));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <AuthAlert ref={errorAlertRef} tone="danger">
          {serverError}
        </AuthAlert>
      ) : null}

      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">
          Organization Workspace
        </p>

        <div className="space-y-1.5">
          <Label htmlFor="organizationName" required>
            Organization Name
          </Label>
          <Input
            id="organizationName"
            autoComplete="organization"
            placeholder="Northstar Field Services"
            error={Boolean(errors.organizationName)}
            aria-describedby={errors.organizationName ? 'reg-org-error' : undefined}
            {...register('organizationName')}
          />
          {errors.organizationName ? (
            <p id="reg-org-error" className="text-xs font-medium text-danger-text">
              {errors.organizationName.message}
            </p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="industry">Industry</Label>
            <Input
              id="industry"
              placeholder="Real Estate Sales"
              error={Boolean(errors.industry)}
              aria-describedby={errors.industry ? 'reg-industry-error' : undefined}
              {...register('industry')}
            />
            {errors.industry ? (
              <p id="reg-industry-error" className="text-xs font-medium text-danger-text">
                {errors.industry.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="timezone">Timezone</Label>
            <Input
              id="timezone"
              placeholder="UTC"
              error={Boolean(errors.timezone)}
              aria-describedby={errors.timezone ? 'reg-timezone-error' : undefined}
              {...register('timezone')}
            />
            {errors.timezone ? (
              <p id="reg-timezone-error" className="text-xs font-medium text-danger-text">
                {errors.timezone.message}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">
          Organization Administrator
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="firstName" required>
              First Name
            </Label>
            <Input
              id="firstName"
              autoComplete="given-name"
              placeholder="First name"
              error={Boolean(errors.firstName)}
              aria-describedby={errors.firstName ? 'reg-fname-error' : undefined}
              {...register('firstName')}
            />
            {errors.firstName ? (
              <p id="reg-fname-error" className="text-xs font-medium text-danger-text">
                {errors.firstName.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lastName" required>
              Last Name
            </Label>
            <Input
              id="lastName"
              autoComplete="family-name"
              placeholder="Last name"
              error={Boolean(errors.lastName)}
              aria-describedby={errors.lastName ? 'reg-lname-error' : undefined}
              {...register('lastName')}
            />
            {errors.lastName ? (
              <p id="reg-lname-error" className="text-xs font-medium text-danger-text">
                {errors.lastName.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email" required>
            Administrator Work Email
          </Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="admin@company.com"
            error={Boolean(errors.email)}
            aria-describedby={errors.email ? 'reg-email-error' : undefined}
            {...register('email')}
          />
          {errors.email ? (
            <p id="reg-email-error" className="text-xs font-medium text-danger-text">
              {errors.email.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password" required>
            Password
          </Label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            error={Boolean(errors.password)}
            aria-describedby={
              errors.password
                ? 'reg-password-error register-password-rules'
                : 'register-password-rules'
            }
            {...register('password')}
          />
          {errors.password ? (
            <p id="reg-password-error" className="text-xs font-medium text-danger-text">
              {errors.password.message}
            </p>
          ) : null}
          <PasswordRequirementsList id="register-password-rules" password={passwordValue} />
        </div>
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting} isLoading={isSubmitting}>
        Create Organization Workspace
      </Button>

      <p className="text-center text-[11px] leading-relaxed text-muted">
        Provisioning creates an Organization Administrator workspace. Team Leaders and Field Agents
        are added inside your workspace after creation.
      </p>

      <div className="border-t border-border pt-3 text-center text-xs text-muted">
        Already have an account?{' '}
        <Link
          href="/login"
          className="inline-flex min-h-8 items-center rounded px-1 font-semibold text-primary transition-colors hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Sign in
        </Link>
      </div>
    </form>
  );
}
