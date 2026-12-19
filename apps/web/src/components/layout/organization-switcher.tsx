'use client';

import * as React from 'react';
import { Building2, Check, ChevronDown, Globe } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/providers/auth-provider';

export function OrganizationSwitcher() {
  const { user } = useAuth();
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const isSuperAdmin = user.role === SystemRole.SUPER_ADMIN;
  const isTeamLeader = user.role === SystemRole.TEAM_LEADER;
  const displayName = user.organization?.name ?? 'All Client Organizations';
  const scopeHeading = isSuperAdmin
    ? 'Platform Scope'
    : isTeamLeader
      ? 'Authorized Team Scope'
      : 'Active Tenant Workspace';

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-left text-sm transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2.5 sm:px-3"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? 'workspace-scope-popover' : undefined}
        aria-label={`Current workspace scope: ${displayName}`}
      >
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary-tint text-primary">
          {isSuperAdmin ? (
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </div>
        <div className="hidden min-w-0 sm:block">
          <p className="max-w-[180px] truncate text-xs font-semibold text-foreground lg:max-w-[220px]">
            {displayName}
          </p>
        </div>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id="workspace-scope-popover"
          role="dialog"
          aria-label={scopeHeading}
          className="fixed left-3 right-3 top-[4.25rem] z-40 rounded-xl border border-border bg-surface p-2 shadow-[var(--tm-shadow-md)] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80"
        >
          <div className="px-2.5 py-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {scopeHeading}
            </p>
          </div>
          <div className="mt-1 flex items-start justify-between gap-2 rounded-lg bg-surface-subtle/70 p-2.5">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold text-foreground">
                {user.organization ? user.organization.name : 'TraceMind Platform'}
              </p>
              <p className="mt-0.5 break-words text-xs text-muted">
                {user.organization
                  ? `${user.organization.industry} • ${user.organization.timezone}`
                  : 'Cross-organization Super Admin visibility'}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge variant="default">
                  {user.organization ? user.organization.subscriptionTier : 'PLATFORM_OWNER'}
                </Badge>
                {user.organization ? (
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {user.organization.slug}
                  </Badge>
                ) : null}
                {isTeamLeader ? <Badge variant="info">Team-Scoped</Badge> : null}
              </div>
            </div>
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-text" aria-hidden="true" />
          </div>
          <p className="mt-2 px-2.5 pb-1 text-[11px] text-muted">
            Access scope is enforced server-side from your authenticated session.
          </p>
        </div>
      ) : null}
    </div>
  );
}
