'use client';

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createWorkforceUserSchema, type CreateWorkforceUserInput } from '@tracemind/validation';
import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { Select, type SelectOption } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { AuthAlert, PasswordRequirementsList } from '@/features/auth/auth-feedback';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService, type TeamRecord } from '@/services/operations.service';

const ROLE_OPTIONS: SelectOption[] = [
  {
    value: 'FIELD_AGENT',
    label: 'Field Employee (Mobile)',
    description: 'Uses mobile app for attendance, field visits, and assignments.',
  },
  {
    value: 'TEAM_LEADER',
    label: 'Team Leader (Web Portal)',
    description: 'Manages assigned team operations and records web self-attendance.',
  },
];

const DEFAULT_VALUES: CreateWorkforceUserInput = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  employeeCode: '',
  jobTitle: '',
  role: 'FIELD_AGENT',
  teamId: '',
  password: '',
};

export function EmployeeProvisioningModal({
  open,
  teams,
  onClose,
}: {
  open: boolean;
  teams: TeamRecord[];
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const alertRef = React.useRef<HTMLDivElement>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const formSchema = createWorkforceUserSchema.extend({
    teamId: z.string().uuid('Select a valid team').or(z.literal('')).optional(),
  });

  const {
    register,
    control,
    reset,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateWorkforceUserInput>({
    resolver: zodResolver(formSchema),
    defaultValues: DEFAULT_VALUES,
  });

  const selectedRole = useWatch({ control, name: 'role' });
  const passwordValue = useWatch({ control, name: 'password' }) ?? '';

  React.useEffect(() => {
    if (serverError) {
      alertRef.current?.focus();
    }
  }, [serverError]);

  const teamOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: 'Unassigned (assign later)' },
      ...teams.map((t) => ({
        value: t.id,
        label: t.name,
        description: t.leader
          ? `Current leader: ${t.leader.firstName} ${t.leader.lastName}`
          : t.region || 'No Team Leader assigned',
      })),
    ],
    [teams],
  );

  const createMutation = useMutation({
    mutationFn: operationsService.createUser,
    onSuccess: (created) => {
      notify({
        tone: 'success',
        title: 'Workforce account created',
        description: `${created.firstName} ${created.lastName} (${created.email}) has been provisioned.`,
      });
      reset(DEFAULT_VALUES);
      setServerError(null);
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['workforce', user?.organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['teams'] });
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to provision workforce account. Check inputs and retry.';
      setServerError(msg);
      notify({
        tone: 'error',
        title: 'Provisioning failed',
        description: msg,
      });
    },
  });

  const isBusy = isSubmitting || createMutation.isPending;

  const handleClose = () => {
    if (isBusy) return;
    setServerError(null);
    onClose();
  };

  const onSubmit = (values: CreateWorkforceUserInput) => {
    if (isBusy) return;
    setServerError(null);
    createMutation.mutate({
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: values.email.trim().toLowerCase(),
      role: values.role,
      password: values.password,
      phone: values.phone?.trim() ? values.phone.trim() : undefined,
      employeeCode: values.employeeCode?.trim() ? values.employeeCode.trim() : undefined,
      jobTitle: values.jobTitle?.trim() ? values.jobTitle.trim() : undefined,
      teamId: values.teamId?.trim() ? values.teamId.trim() : undefined,
    });
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Provision Workforce Account"
      description={`Create a Team Leader or Field Employee within ${user?.organization?.name ?? 'your organization'}.`}
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {serverError ? (
          <AuthAlert ref={alertRef} tone="danger">
            {serverError}
          </AuthAlert>
        ) : null}

        <section aria-labelledby="wf-section-personal" className="space-y-3">
          <h3
            id="wf-section-personal"
            className="border-b border-border pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted"
          >
            Personal Information
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="wf-first-name">
                First Name <span className="text-danger-text" aria-hidden="true">*</span>
              </Label>
              <Input
                id="wf-first-name"
                autoComplete="given-name"
                aria-invalid={Boolean(errors.firstName)}
                aria-describedby={errors.firstName ? 'wf-first-name-err' : undefined}
                placeholder="Maya"
                {...register('firstName')}
              />
              {errors.firstName ? (
                <p id="wf-first-name-err" role="alert" className="text-xs text-danger-text">
                  {errors.firstName.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-1">
              <Label htmlFor="wf-last-name">
                Last Name <span className="text-danger-text" aria-hidden="true">*</span>
              </Label>
              <Input
                id="wf-last-name"
                autoComplete="family-name"
                aria-invalid={Boolean(errors.lastName)}
                aria-describedby={errors.lastName ? 'wf-last-name-err' : undefined}
                placeholder="Patel"
                {...register('lastName')}
              />
              {errors.lastName ? (
                <p id="wf-last-name-err" role="alert" className="text-xs text-danger-text">
                  {errors.lastName.message}
                </p>
              ) : null}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="wf-phone">Phone Number (Optional)</Label>
            <Input
              id="wf-phone"
              type="tel"
              autoComplete="tel"
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={errors.phone ? 'wf-phone-err' : undefined}
              placeholder="+1 555 014 2200"
              {...register('phone')}
            />
            {errors.phone ? (
              <p id="wf-phone-err" role="alert" className="text-xs text-danger-text">
                {errors.phone.message}
              </p>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="wf-section-account" className="space-y-3">
          <h3
            id="wf-section-account"
            className="border-b border-border pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted"
          >
            Account Information
          </h3>
          <div className="space-y-1">
            <Label htmlFor="wf-email">
              Work Email <span className="text-danger-text" aria-hidden="true">*</span>
            </Label>
            <Input
              id="wf-email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'wf-email-err' : undefined}
              placeholder="maya.patel@company.com"
              {...register('email')}
            />
            {errors.email ? (
              <p id="wf-email-err" role="alert" className="text-xs text-danger-text">
                {errors.email.message}
              </p>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="wf-emp-code">Employee Code</Label>
              <Input
                id="wf-emp-code"
                placeholder="TM-EMP-101"
                aria-invalid={Boolean(errors.employeeCode)}
                {...register('employeeCode')}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wf-job-title">Job Title</Label>
              <Input
                id="wf-job-title"
                placeholder={selectedRole === 'TEAM_LEADER' ? 'Team Leader' : 'Field Executive'}
                aria-invalid={Boolean(errors.jobTitle)}
                {...register('jobTitle')}
              />
            </div>
          </div>
        </section>

        <section aria-labelledby="wf-section-role-team" className="space-y-3">
          <h3
            id="wf-section-role-team"
            className="border-b border-border pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted"
          >
            Role &amp; Team Assignment
          </h3>
          <Controller
            control={control}
            name="role"
            render={({ field }) => (
              <Select
                id="wf-role"
                label="Account Role"
                required
                value={field.value}
                onChange={(next) => field.onChange(next as 'TEAM_LEADER' | 'FIELD_AGENT')}
                options={ROLE_OPTIONS}
                error={errors.role?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="teamId"
            render={({ field }) => (
              <Select
                id="wf-team"
                label="Initial Team Assignment (Optional)"
                value={field.value ?? ''}
                onChange={field.onChange}
                options={teamOptions}
                error={errors.teamId?.message}
                hint={
                  selectedRole === 'TEAM_LEADER'
                    ? 'If selected, assigns this Team Leader to lead the selected team (replaces its existing Team Leader).'
                    : 'Field Employees assigned to a team appear under that Team Leader’s operational scope.'
                }
              />
            )}
          />
        </section>

        <section aria-labelledby="wf-section-auth" className="space-y-3">
          <h3
            id="wf-section-auth"
            className="border-b border-border pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted"
          >
            Authentication Information
          </h3>
          <div className="space-y-1.5">
            <Label htmlFor="wf-password">
              Initial Password <span className="text-danger-text" aria-hidden="true">*</span>
            </Label>
            <PasswordInput
              id="wf-password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'wf-password-err' : 'wf-password-rules'}
              placeholder="Min 10 characters with upper, lower, and number"
              {...register('password')}
            />
            {errors.password ? (
              <p id="wf-password-err" role="alert" className="text-xs text-danger-text">
                {errors.password.message}
              </p>
            ) : null}
            <div className="pt-1">
              <PasswordRequirementsList id="wf-password-rules" password={passwordValue} />
            </div>
          </div>
        </section>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={handleClose} disabled={isBusy}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isBusy} data-testid="submit-provision-user">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Create Account
          </Button>
        </div>
      </form>
    </Modal>
  );
}
