'use client';

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createTeamSchema, type CreateTeamInput } from '@tracemind/validation';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, type SelectOption } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { AuthAlert } from '@/features/auth/auth-feedback';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService, type WorkforceUserRecord } from '@/services/operations.service';

const DEFAULT_VALUES: CreateTeamInput = {
  name: '',
  region: '',
  description: '',
  leaderId: '',
};

export function TeamCreateModal({
  open,
  teamLeaders,
  isLeadersLoading,
  onClose,
}: {
  open: boolean;
  teamLeaders: WorkforceUserRecord[];
  isLeadersLoading: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const formSchema = createTeamSchema.extend({
    leaderId: z.string().uuid('Select a valid Team Leader').or(z.literal('')).optional(),
  });

  const {
    register,
    control,
    reset,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateTeamInput>({
    resolver: zodResolver(formSchema),
    defaultValues: DEFAULT_VALUES,
  });

  const leaderOptions: SelectOption[] = React.useMemo(
    () => [
      { value: '', label: 'Assign Team Leader later' },
      ...teamLeaders.map((tl) => ({
        value: tl.id,
        label: `${tl.firstName} ${tl.lastName}`,
        description: `${tl.email} · ${tl.status}`,
      })),
    ],
    [teamLeaders],
  );

  const createMutation = useMutation({
    mutationFn: operationsService.createTeam,
    onSuccess: (created) => {
      notify({
        tone: 'success',
        title: 'Team created',
        description: `${created.name} was added to ${user?.organization?.name ?? 'your organization'}.`,
      });
      reset(DEFAULT_VALUES);
      setServerError(null);
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['workforce', user?.organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['teams'] });
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to create organization team.';
      setServerError(msg);
      notify({
        tone: 'error',
        title: 'Team creation failed',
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

  const onSubmit = (values: CreateTeamInput) => {
    if (isBusy) return;
    setServerError(null);
    createMutation.mutate({
      name: values.name.trim(),
      region: values.region?.trim() ? values.region.trim() : undefined,
      description: values.description?.trim() ? values.description.trim() : undefined,
      leaderId: values.leaderId?.trim() ? values.leaderId.trim() : undefined,
    });
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Create Organization Team"
      description={`Organize Field Employees under a Team Leader within ${user?.organization?.name ?? 'your organization'}.`}
    >
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        {serverError ? <AuthAlert tone="danger">{serverError}</AuthAlert> : null}

        <div className="space-y-1">
          <Label htmlFor="team-name">
            Team Name <span className="text-danger-text" aria-hidden="true">*</span>
          </Label>
          <Input
            id="team-name"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'team-name-err' : undefined}
            placeholder="South Metro Operations Team"
            {...register('name')}
          />
          {errors.name ? (
            <p id="team-name-err" role="alert" className="text-xs text-danger-text">
              {errors.name.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <Label htmlFor="team-region">Region / Territory (Optional)</Label>
          <Input
            id="team-region"
            aria-invalid={Boolean(errors.region)}
            placeholder="South Metro Zone"
            {...register('region')}
          />
          {errors.region ? (
            <p role="alert" className="text-xs text-danger-text">
              {errors.region.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1">
          <Label htmlFor="team-description">Description (Optional)</Label>
          <Input
            id="team-description"
            aria-invalid={Boolean(errors.description)}
            placeholder="Primary commercial inspection & account coverage unit"
            {...register('description')}
          />
        </div>

        <Controller
          control={control}
          name="leaderId"
          render={({ field }) => (
            <Select
              id="team-leader"
              label="Assigned Team Leader (Optional)"
              value={field.value ?? ''}
              onChange={field.onChange}
              options={leaderOptions}
              loading={isLeadersLoading}
              emptyLabel="No Team Leaders available in organization"
              hint="Only Team Leader accounts belonging to your organization are eligible."
              error={errors.leaderId?.message}
            />
          )}
        />

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={handleClose} disabled={isBusy}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isBusy} data-testid="submit-create-team">
            <Users className="h-4 w-4" aria-hidden="true" />
            Create Team
          </Button>
        </div>
      </form>
    </Modal>
  );
}
