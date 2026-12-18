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

  React.useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (!user) return null;

  const isSuperAdmin = user.role === SystemRole.SUPER_ADMIN;
  const displayName = user.organization?.name ?? 'All Client Organizations';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-left text-sm transition-colors hover:bg-surface-subtle"
        aria-expanded={open}
        aria-label="Current workspace scope"
      >
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
          {isSuperAdmin ? <Globe className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
        </div>
        <div className="hidden sm:block">
          <p className="max-w-[180px] truncate text-xs font-semibold text-foreground">
            {displayName}
          </p>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-muted" />
      </button>

      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-border bg-surface p-2 shadow-[var(--tm-shadow-md)]">
          <div className="px-2.5 py-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {isSuperAdmin ? 'Platform Scope' : 'Active Tenant Workspace'}
            </p>
          </div>
          <div className="mt-1 flex items-start justify-between gap-2 rounded-lg bg-surface-subtle/70 p-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {user.organization ? user.organization.name : 'TraceMind Platform'}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted">
                {user.organization
                  ? `${user.organization.industry} • ${user.organization.timezone}`
                  : 'Cross-organization Super Admin visibility'}
              </p>
              <div className="mt-2 flex items-center gap-1.5">
                <Badge variant="default">
                  {user.organization ? user.organization.subscriptionTier : 'PLATFORM_OWNER'}
                </Badge>
                {user.organization ? (
                  <Badge variant="outline">{user.organization.slug}</Badge>
                ) : null}
              </div>
            </div>
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          </div>
          <p className="mt-2 px-2.5 pb-1 text-[11px] text-muted">
            Access scope is enforced server-side from your authenticated session.
          </p>
        </div>
      ) : null}
    </div>
  );
}
