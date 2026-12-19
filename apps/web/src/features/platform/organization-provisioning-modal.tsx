'use client';

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { passwordPolicySchema } from '@tracemind/validation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { useToast } from '@/components/ui/toast';
import { AuthAlert, PasswordRequirementsList } from '@/features/auth/auth-feedback';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService } from '@/services/operations.service';

const provisionOrganizationSchema = z.object({
  organizationName: z
    .string()
    .trim()
    .min(2, 'Organization name must be at least 2 characters')
    .max(120, 'Organization name must be at most 120 characters'),
  industry: z
    .string()
    .trim()
    .min(2, 'Industry is required')
    .max(80, 'Industry must be at most 80 characters'),
  timezone: z
    .string()
    .trim()
    .min(2, 'Timezone is required')
    .max(64, 'Timezone must be at most 64 characters'),
  adminFirstName: z
    .string()
    .trim()
    .min(2, 'First name must be at least 2 characters')
    .max(60, 'First name must be at most 60 characters'),
  adminLastName: z
    .string()
    .trim()
    .min(2, 'Last name must be at least 2 characters')
    .max(60, 'Last name must be at most 60 characters'),
  adminEmail: z
    .string()
    .trim()
    .email('Enter a valid administrator email address')
    .toLowerCase(),
  adminPassword: passwordPolicySchema,
});

type ProvisionFormValues = z.infer<typeof provisionOrganizationSchema>;

const DEFAULT_VALUES: ProvisionFormValues = {
  organizationName: '',
  industry: 'Real Estate Sales',
  timezone: 'Asia/Kolkata',
  adminFirstName: '',
  adminLastName: '',
  adminEmail: '',
  adminPassword: '',
};

export function OrganizationProvisioningModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const errorAlertRef = React.useRef<HTMLDivElement>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    control,
    reset,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProvisionFormValues>({
    resolver: zodResolver(provisionOrganizationSchema),
    defaultValues: DEFAULT_VALUES,
  });

  const passwordValue = useWatch({ control, name: 'adminPassword' }) ?? '';

  React.useEffect(() => {
    if (serverError) {
      errorAlertRef.current?.focus();
    }
  }, [serverError]);

  const createMutation = useMutation({
    mutationFn: operationsService.createPlatformOrganization,
    onSuccess: (created) => {
      notify({
        tone: 'success',
        title: 'Organization provisioned',
        description: `${created.organization.name} workspace and initial Organization Admin account (${created.adminUser.email}) are active.`,
      });
      reset(DEFAULT_VALUES);
      setServerError(null);
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['platform', user?.id] });
      void queryClient.invalidateQueries({ queryKey: ['platform'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to provision client organization right now.';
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

  const onSubmit = (values: ProvisionFormValues) => {
    if (isBusy) return;
    setServerError(null);
    createMutation.mutate(values);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Provision Client Organization"
      description="Create a tenant organization workspace with an isolated initial Organization Administrator."
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {serverError ? (
          <AuthAlert ref={errorAlertRef} tone="danger">
            {serverError}
          </AuthAlert>
        ) : null}

        <section aria-labelledby="provision-org-details" className="space-y-3">
          <h3
            id="provision-org-details"
            className="border-b border-border pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted"
          >
            Organization Details
          </h3>

          <div className="space-y-1.5">
            <Label htmlFor="provision-org-name" required>
              Organization Name
            </Label>
            <Input
              id="provision-org-name"
              placeholder="Northstar Field Services"
              disabled={isBusy}
              error={Boolean(errors.organizationName)}
              aria-describedby={errors.organizationName ? 'provision-org-name-error' : undefined}
              {...register('organizationName')}
            />
            {errors.organizationName ? (
              <p id="provision-org-name-error" className="text-xs font-medium text-danger-text">
                {errors.organizationName.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="provision-org-industry" required>
              Industry
            </Label>
            <Input
              id="provision-org-industry"
              placeholder="Real Estate Sales"
              disabled={isBusy}
              error={Boolean(errors.industry)}
              aria-describedby={errors.industry ? 'provision-org-industry-error' : undefined}
              {...register('industry')}
            />
            {errors.industry ? (
              <p id="provision-org-industry-error" className="text-xs font-medium text-danger-text">
                {errors.industry.message}
              </p>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="provision-org-prefs" className="space-y-3">
          <h3
            id="provision-org-prefs"
            className="border-b border-border pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted"
          >
            Organization Preferences
          </h3>

          <div className="space-y-1.5">
            <Label htmlFor="provision-org-timezone" required>
              Operational Timezone
            </Label>
            <Input
              id="provision-org-timezone"
              placeholder="Asia/Kolkata"
              disabled={isBusy}
              error={Boolean(errors.timezone)}
              aria-describedby={
                errors.timezone ? 'provision-org-timezone-error' : 'provision-org-timezone-hint'
              }
              {...register('timezone')}
            />
            <p id="provision-org-timezone-hint" className="text-[11px] text-muted">
              IANA timezone identifier used for tenant reporting windows (for example, Asia/Kolkata or UTC).
            </p>
            {errors.timezone ? (
              <p id="provision-org-timezone-error" className="text-xs font-medium text-danger-text">
                {errors.timezone.message}
              </p>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="provision-org-admin" className="space-y-3">
          <h3
            id="provision-org-admin"
            className="border-b border-border pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted"
          >
            Initial Organization Administrator
          </h3>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="provision-admin-first" required>
                First Name
              </Label>
              <Input
                id="provision-admin-first"
                placeholder="Aarav"
                disabled={isBusy}
                error={Boolean(errors.adminFirstName)}
                aria-describedby={errors.adminFirstName ? 'provision-admin-first-error' : undefined}
                {...register('adminFirstName')}
              />
              {errors.adminFirstName ? (
                <p id="provision-admin-first-error" className="text-xs font-medium text-danger-text">
                  {errors.adminFirstName.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="provision-admin-last" required>
                Last Name
              </Label>
              <Input
                id="provision-admin-last"
                placeholder="Shah"
                disabled={isBusy}
                error={Boolean(errors.adminLastName)}
                aria-describedby={errors.adminLastName ? 'provision-admin-last-error' : undefined}
                {...register('adminLastName')}
              />
              {errors.adminLastName ? (
                <p id="provision-admin-last-error" className="text-xs font-medium text-danger-text">
                  {errors.adminLastName.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="provision-admin-email" required>
              Administrator Email
            </Label>
            <Input
              id="provision-admin-email"
              type="email"
              autoComplete="off"
              placeholder="admin@company.example"
              disabled={isBusy}
              error={Boolean(errors.adminEmail)}
              aria-describedby={errors.adminEmail ? 'provision-admin-email-error' : undefined}
              {...register('adminEmail')}
            />
            {errors.adminEmail ? (
              <p id="provision-admin-email-error" className="text-xs font-medium text-danger-text">
                {errors.adminEmail.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="provision-admin-password" required>
              Initial Password
            </Label>
            <PasswordInput
              id="provision-admin-password"
              autoComplete="new-password"
              placeholder="Create a strong temporary password"
              disabled={isBusy}
              error={Boolean(errors.adminPassword)}
              aria-describedby={
                errors.adminPassword
                  ? 'provision-admin-password-error provision-password-policy'
                  : 'provision-password-policy'
              }
              {...register('adminPassword')}
            />
            {errors.adminPassword ? (
              <p id="provision-admin-password-error" className="text-xs font-medium text-danger-text">
                {errors.adminPassword.message}
              </p>
            ) : null}
            <PasswordRequirementsList id="provision-password-policy" password={passwordValue} />
          </div>
        </section>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={handleClose} disabled={isBusy}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isBusy}>
            Create Organization
          </Button>
        </div>
      </form>
    </Modal>
  );
}
