'use client';

import * as React from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, LogOut, Save, ShieldCheck, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { authService } from '@/services/auth.service';
import { validatePasswordChangeForm } from './settings-helpers';

export function MyProfileSection() {
  const { user, refresh } = useAuth();
  const { notify } = useToast();

  const [draft, setDraft] = React.useState<{
    firstName?: string;
    lastName?: string;
    phone?: string;
  }>({});

  const firstName = draft.firstName ?? user?.firstName ?? '';
  const lastName = draft.lastName ?? user?.lastName ?? '';
  const phone = draft.phone ?? user?.phone ?? '';

  const isDirty =
    firstName.trim() !== (user?.firstName ?? '') ||
    lastName.trim() !== (user?.lastName ?? '') ||
    phone.trim() !== (user?.phone ?? '');

  const isValid = firstName.trim().length >= 2 && lastName.trim().length >= 2;

  const updateMutation = useMutation({
    mutationFn: () =>
      authService.updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim() ? phone.trim() : null,
      }),
    onSuccess: async () => {
      setDraft({});
      await refresh();
      notify({
        tone: 'success',
        title: 'Profile updated',
        description: 'Your personal profile details have been synchronized.',
      });
    },
    onError: (err) => {
      notify({
        tone: 'error',
        title: 'Profile update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to update profile.',
      });
    },
  });

  if (!user) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          My Profile
        </CardTitle>
        <CardDescription>
          Manage your personal contact information. Role, email, and organization assignments are read-only.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isDirty || !isValid || updateMutation.isPending) return;
            updateMutation.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-first-name">
                First Name <span className="text-danger-text">*</span>
              </Label>
              <Input
                id="profile-first-name"
                required
                minLength={2}
                maxLength={60}
                value={firstName}
                onChange={(e) => setDraft((p) => ({ ...p, firstName: e.target.value }))}
                className="min-h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-last-name">
                Last Name <span className="text-danger-text">*</span>
              </Label>
              <Input
                id="profile-last-name"
                required
                minLength={2}
                maxLength={60}
                value={lastName}
                onChange={(e) => setDraft((p) => ({ ...p, lastName: e.target.value }))}
                className="min-h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-phone">Phone Number</Label>
              <Input
                id="profile-phone"
                type="tel"
                maxLength={24}
                placeholder="+91 98200 11223"
                value={phone}
                onChange={(e) => setDraft((p) => ({ ...p, phone: e.target.value }))}
                className="min-h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-email">Email Address (Read-only)</Label>
              <Input
                id="profile-email"
                value={user.email}
                disabled
                readOnly
                className="min-h-9 bg-surface-subtle/60 text-muted"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-subtle/35 px-3.5 py-2.5 text-xs">
            <div>
              <span className="text-muted">Assigned Role: </span>
              <Badge variant="secondary">{user.role.replaceAll('_', ' ')}</Badge>
            </div>
            <div>
              <span className="text-muted">Organization: </span>
              <span className="font-medium text-foreground">
                {user.organization ? user.organization.name : 'TraceMind Platform'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isDirty ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-9"
                disabled={updateMutation.isPending}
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
              isLoading={updateMutation.isPending}
              disabled={!isDirty || !isValid || updateMutation.isPending}
              data-testid="save-profile-btn"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save Profile
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function AccountSecuritySection() {
  const { notify } = useToast();

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);
  const [revokeConfirmOpen, setRevokeConfirmOpen] = React.useState(false);

  const changePasswordMutation = useMutation({
    mutationFn: () =>
      authService.changePassword({
        currentPassword,
        newPassword,
      }),
    onSuccess: (res) => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFormError(null);
      notify({
        tone: 'success',
        title: 'Password updated',
        description:
          res.revokedOtherSessions > 0
            ? `Password changed and ${res.revokedOtherSessions} other active session(s) signed out.`
            : 'Your account password has been updated.',
      });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to update password.';
      setFormError(msg);
      notify({
        tone: 'error',
        title: 'Password change failed',
        description: msg,
      });
    },
  });

  const revokeOthersMutation = useMutation({
    mutationFn: () => authService.logoutOtherSessions(),
    onSuccess: (res) => {
      setRevokeConfirmOpen(false);
      notify({
        tone: 'success',
        title: 'Other sessions signed out',
        description: `Revoked ${res.revokedCount} other active refresh session(s).`,
      });
    },
    onError: (err) => {
      setRevokeConfirmOpen(false);
      notify({
        tone: 'error',
        title: 'Session revocation failed',
        description:
          err instanceof ApiClientError ? err.message : 'Unable to revoke other sessions.',
      });
    },
  });

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePasswordChangeForm({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!check.valid) {
      setFormError(check.error);
      return;
    }
    setFormError(null);
    changePasswordMutation.mutate();
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
            Change Password
          </CardTitle>
          <CardDescription>
            Passwords require at least 10 characters with uppercase, lowercase, and numeric characters. Changing your password revokes other active sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handlePasswordSubmit}>
            {formError ? <InlineErrorBanner message={formError} /> : null}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="sec-current-password">Current Password</Label>
                <PasswordInput
                  id="sec-current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sec-new-password">New Password</Label>
                <PasswordInput
                  id="sec-new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sec-confirm-password">Confirm New Password</Label>
                <PasswordInput
                  id="sec-confirm-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                variant="primary"
                className="min-h-9"
                isLoading={changePasswordMutation.isPending}
                disabled={
                  !currentPassword ||
                  !newPassword ||
                  !confirmPassword ||
                  changePasswordMutation.isPending
                }
                data-testid="change-password-btn"
              >
                Update Password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            Session Security
          </CardTitle>
          <CardDescription>
            Web sessions use HttpOnly refresh cookies with rotating tokens and short-lived in-memory access tokens.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted">
            Sign out all other browsers or devices if you suspect an unattended session.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9 border-danger/40 text-danger-text hover:bg-danger-soft/40"
            onClick={() => setRevokeConfirmOpen(true)}
            data-testid="logout-other-sessions-btn"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out Other Sessions
          </Button>
        </CardContent>
      </Card>

      <Modal
        open={revokeConfirmOpen}
        onClose={() => setRevokeConfirmOpen(false)}
        title="Sign Out Other Sessions"
        description="All other active refresh tokens for your account will be revoked immediately. Your current browser session will remain signed in."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            disabled={revokeOthersMutation.isPending}
            onClick={() => setRevokeConfirmOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="danger"
            className="min-h-9"
            isLoading={revokeOthersMutation.isPending}
            disabled={revokeOthersMutation.isPending}
            onClick={() => revokeOthersMutation.mutate()}
            data-testid="confirm-logout-other-sessions-btn"
          >
            Sign Out Other Devices
          </Button>
        </div>
      </Modal>
    </div>
  );
}
