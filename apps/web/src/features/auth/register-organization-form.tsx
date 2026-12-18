'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerOrganizationSchema } from '@tracemind/validation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';

type RegisterFormValues = z.input<typeof registerOrganizationSchema>;

export function RegisterOrganizationForm() {
  const { registerOrganization } = useAuth();
  const { notify } = useToast();
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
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

  const onSubmit = async (values: RegisterFormValues) => {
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
      const message =
        error instanceof ApiClientError
          ? error.message
          : 'Unable to register organization right now';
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
        <Label htmlFor="organizationName">Organization Name</Label>
        <Input
          id="organizationName"
          placeholder="Apex Realty Group"
          {...register('organizationName')}
        />
        {errors.organizationName ? (
          <p className="text-xs text-danger">{errors.organizationName.message}</p>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="industry">Industry</Label>
          <Input id="industry" placeholder="Real Estate Sales" {...register('industry')} />
          {errors.industry ? (
            <p className="text-xs text-danger">{errors.industry.message}</p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="timezone">Timezone</Label>
          <Input id="timezone" placeholder="America/New_York" {...register('timezone')} />
          {errors.timezone ? (
            <p className="text-xs text-danger">{errors.timezone.message}</p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="firstName">First Name</Label>
          <Input id="firstName" placeholder="Elena" {...register('firstName')} />
          {errors.firstName ? (
            <p className="text-xs text-danger">{errors.firstName.message}</p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lastName">Last Name</Label>
          <Input id="lastName" placeholder="Vance" {...register('lastName')} />
          {errors.lastName ? (
            <p className="text-xs text-danger">{errors.lastName.message}</p>
          ) : null}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="email">Administrator Work Email</Label>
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
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          placeholder="Min 10 chars, upper, lower, number"
          {...register('password')}
        />
        {errors.password ? (
          <p className="text-xs text-danger">{errors.password.message}</p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" isLoading={isSubmitting}>
        Create Organization Workspace
      </Button>

      <p className="pt-2 text-center text-xs text-muted">
        Already have an account?{' '}
        <Link href="/login" className="font-semibold text-secondary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
