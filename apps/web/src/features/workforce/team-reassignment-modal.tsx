'use client';

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeftRight, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Select, type SelectOption } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast';
import { getInitials } from '@/features/platform/platform-helpers';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import {
  type HierarchyTeamNode,
  type HierarchyUserNode,
  operationsService,
} from '@/services/operations.service';

export interface ReassignmentTarget {
  employee: HierarchyUserNode;
  currentTeam: HierarchyTeamNode | null;
  availableTeams: HierarchyTeamNode[];
}

export function TeamReassignmentModal({
  target,
  onClose,
}: {
  target: ReassignmentTarget | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const eligibleDestinations = React.useMemo(() => {
    if (!target) return [];
    return target.currentTeam
      ? target.availableTeams.filter((t) => t.id !== target.currentTeam!.id)
      : target.availableTeams;
  }, [target]);

  const [userSelectedTeamId, setUserSelectedTeamId] = React.useState('');

  const selectedTeamId = React.useMemo(() => {
    if (!target || eligibleDestinations.length === 0) return '';
    return eligibleDestinations.some((t) => t.id === userSelectedTeamId)
      ? userSelectedTeamId
      : (eligibleDestinations[0]?.id ?? '');
  }, [target, eligibleDestinations, userSelectedTeamId]);

  const selectedDestination = React.useMemo(
    () => eligibleDestinations.find((t) => t.id === selectedTeamId) ?? null,
    [eligibleDestinations, selectedTeamId],
  );

  const destinationOptions: SelectOption[] = React.useMemo(
    () =>
      eligibleDestinations.map((team) => ({
        value: team.id,
        label: team.name,
        description: `${team.region ? `${team.region} · ` : ''}${
          team.leader ? `Leader: ${team.leader.firstName} ${team.leader.lastName}` : 'No Team Leader assigned'
        }`,
      })),
    [eligibleDestinations],
  );

  const reassignMutation = useMutation({
    mutationFn: (input: { userId: string; targetTeamId: string }) =>
      operationsService.reassignTeamMember(input),
    onSuccess: (res) => {
      notify({
        tone: 'success',
        title: target?.currentTeam ? 'Employee reassigned' : 'Employee assigned to team',
        description: `${target?.employee.firstName ?? 'Employee'} ${target?.employee.lastName ?? ''} is now assigned to ${res.teamName}.`,
      });
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['organization', 'hierarchy'] });
      void queryClient.invalidateQueries({ queryKey: ['workforce', user?.organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['teams'] });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Team assignment failed',
        description:
          err instanceof ApiClientError ? err.message : 'Unable to update team membership.',
      });
    },
  });

  const isAssigning = Boolean(target && !target.currentTeam);
  const hasEligibleTarget = eligibleDestinations.length > 0 && Boolean(selectedDestination);

  return (
    <Modal
      open={Boolean(target)}
      onClose={() => {
        if (!reassignMutation.isPending) onClose();
      }}
      title={isAssigning ? 'Assign Employee to Team' : 'Reassign Employee Team'}
      description={
        target
          ? `Update active team membership within ${user?.organization?.name ?? 'your organization'}.`
          : undefined
      }
    >
      {target ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-subtle/50 p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-semibold text-primary">
                {getInitials([target.employee.firstName, target.employee.lastName])}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  {target.employee.firstName} {target.employee.lastName}
                </p>
                <p className="truncate text-xs text-muted">{target.employee.email}</p>
                {target.employee.employeeCode ? (
                  <p className="mt-0.5 font-mono text-[11px] text-muted">
                    {target.employee.employeeCode}
                  </p>
                ) : null}
              </div>
            </div>
            <StatusBadge status={target.employee.status} />
          </div>

          <div className="grid gap-3 rounded-xl border border-border p-3.5 text-xs sm:grid-cols-2">
            <div>
              <p className="font-semibold uppercase tracking-wider text-muted">Current Team</p>
              <p className="mt-1 font-medium text-foreground">
                {target.currentTeam ? target.currentTeam.name : 'Unassigned'}
              </p>
              <p className="mt-0.5 text-muted">
                {target.currentTeam?.leader
                  ? `Leader: ${target.currentTeam.leader.firstName} ${target.currentTeam.leader.lastName}`
                  : target.currentTeam
                    ? 'No Team Leader assigned'
                    : 'Not currently placed in a team'}
              </p>
            </div>
            <div>
              <p className="font-semibold uppercase tracking-wider text-muted">Destination Team</p>
              <p className="mt-1 font-medium text-foreground">
                {selectedDestination ? selectedDestination.name : 'No eligible team'}
              </p>
              <p className="mt-0.5 text-muted">
                {selectedDestination?.leader
                  ? `Leader: ${selectedDestination.leader.firstName} ${selectedDestination.leader.lastName}`
                  : selectedDestination
                    ? 'No Team Leader assigned'
                    : 'Create another team first'}
              </p>
            </div>
          </div>

          <Select
            id="reassign-target-team"
            label="Eligible Destination Team"
            required
            value={selectedTeamId}
            onChange={setUserSelectedTeamId}
            options={destinationOptions}
            placeholder="Select destination team"
            emptyLabel="No eligible destination teams available"
            disabled={reassignMutation.isPending || eligibleDestinations.length === 0}
          />

          {target.employee.status !== 'ACTIVE' ? (
            <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning-tint px-3.5 py-2.5 text-xs text-warning-text">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                This employee account is currently <strong>{target.employee.status}</strong>. Team membership updates immediately, while sign-in remains disabled until the account is active.
              </p>
            </div>
          ) : null}

          <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info-tint/60 px-3.5 py-2.5 text-xs text-info-text">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              This replaces existing active team membership in the same organization. Historical attendance, visit, and assignment records are preserved; ongoing team-scoped queries follow the updated team assignment.
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={reassignMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              isLoading={reassignMutation.isPending}
              disabled={!hasEligibleTarget || reassignMutation.isPending}
              data-testid="confirm-reassign-button"
              onClick={() => {
                if (!selectedDestination) return;
                reassignMutation.mutate({
                  userId: target.employee.id,
                  targetTeamId: selectedDestination.id,
                });
              }}
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              {isAssigning ? 'Confirm Assignment' : 'Confirm Reassignment'}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
