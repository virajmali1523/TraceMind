'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { operationsService } from '@/services/operations.service';
import {
  COMMON_IANA_TIMEZONES,
  validateOrganizationSettingsForm,
} from './settings-helpers';

interface OrgSettingsFormState {
  name: string;
  industry: string;
  timezone: string;
  workdayStartHour: number;
  workdayEndHour: number;
}

export function OrganizationSettingsSection() {
  const { user, refresh } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [draft, setDraft] = React.useState<Partial<OrgSettingsFormState>>({});
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const orgQuery = useQuery({
    queryKey: ['organizations', 'current', user?.organizationId],
    queryFn: () => operationsService.getCurrentOrganization(),
    enabled: Boolean(user?.organizationId),
  });

  const current = orgQuery.data;
  const orgForm: OrgSettingsFormState = {
    name: draft.name ?? current?.name ?? '',
    industry: draft.industry ?? current?.industry ?? '',
    timezone: draft.timezone ?? current?.timezone ?? 'UTC',
    workdayStartHour: draft.workdayStartHour ?? current?.workdayStartHour ?? 9,
    workdayEndHour: draft.workdayEndHour ?? current?.workdayEndHour ?? 18,
  };

  const isDirty = Boolean(
    current &&
      (orgForm.name.trim() !== current.name ||
        orgForm.industry.trim() !== current.industry ||
        orgForm.timezone !== current.timezone ||
        orgForm.workdayStartHour !== current.workdayStartHour ||
        orgForm.workdayEndHour !== current.workdayEndHour),
  );

  const validation = validateOrganizationSettingsForm(orgForm);

  const timezoneOptions = React.useMemo(() => {
    const hasCurrent = COMMON_IANA_TIMEZONES.some((t) => t.value === orgForm.timezone);
    return hasCurrent
      ? COMMON_IANA_TIMEZONES
      : [{ value: orgForm.timezone, label: orgForm.timezone }, ...COMMON_IANA_TIMEZONES];
  }, [orgForm.timezone]);

  const saveMutation = useMutation({
    mutationFn: () =>
      operationsService.updateCurrentOrganization({
        name: orgForm.name.trim(),
        industry: orgForm.industry.trim(),
        timezone: orgForm.timezone,
        workdayStartHour: orgForm.workdayStartHour,
        workdayEndHour: orgForm.workdayEndHour,
      }),
    onSuccess: async () => {
      setConfirmOpen(false);
      setDraft({});
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['organizations', 'current'] }),
        refresh(),
      ]);
      notify({
        tone: 'success',
        title: 'Organization settings saved',
        description:
          'Changes apply to future operational evaluations without altering historical snapshots.',
      });
    },
    onError: (err) => {
      setConfirmOpen(false);
      notify({
        tone: 'error',
        title: 'Update failed',
        description:
          err instanceof ApiClientError ? err.message : 'Unable to save organization settings.',
      });
    },
  });

  if (orgQuery.isLoading && !current) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          Organization Profile & Operational Defaults
        </CardTitle>
        <CardDescription>
          Changes apply to your authenticated organization workspace only. Historical attendance, visits, and generated report snapshots remain unchanged.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isDirty || !validation.valid) return;
            setConfirmOpen(true);
          }}
        >
          {isDirty && !validation.valid && validation.error ? (
            <InlineErrorBanner message={validation.error} />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="setOrgName">Organization Name</Label>
              <Input
                id="setOrgName"
                required
                value={orgForm.name}
                onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                className="min-h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setIndustry">Industry</Label>
              <Input
                id="setIndustry"
                required
                value={orgForm.industry}
                onChange={(e) => setDraft((p) => ({ ...p, industry: e.target.value }))}
                className="min-h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setTz">Reporting Timezone</Label>
              <Select
                id="setTz"
                value={orgForm.timezone}
                onChange={(val) => setDraft((p) => ({ ...p, timezone: val }))}
                options={timezoneOptions}
                aria-label="Organization reporting timezone"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setStart">Workday Start Hour (0–23)</Label>
              <Input
                id="setStart"
                type="number"
                min={0}
                max={23}
                value={orgForm.workdayStartHour}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, workdayStartHour: Number(e.target.value) }))
                }
                className="min-h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setEnd">Workday End Hour (0–23)</Label>
              <Input
                id="setEnd"
                type="number"
                min={0}
                max={23}
                value={orgForm.workdayEndHour}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, workdayEndHour: Number(e.target.value) }))
                }
                className="min-h-9"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isDirty ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9"
                disabled={saveMutation.isPending}
                onClick={() => setDraft({})}
              >
                Discard
              </Button>
            ) : null}
            <Button
              type="submit"
              size="sm"
              variant="primary"
              className="min-h-9"
              isLoading={saveMutation.isPending}
              disabled={!isDirty || !validation.valid || saveMutation.isPending}
              data-testid="save-org-settings-btn"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save Organization Settings
            </Button>
          </div>
        </form>
      </CardContent>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Organization Settings Update"
        description="Updated timezone and workday hours apply to future operational evaluations and schedules. Historical records and frozen report snapshots are not retroactively modified."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            disabled={saveMutation.isPending}
            onClick={() => setConfirmOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="min-h-9"
            isLoading={saveMutation.isPending}
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            data-testid="confirm-save-org-settings-btn"
          >
            Confirm & Save
          </Button>
        </div>
      </Modal>
    </Card>
  );
}
