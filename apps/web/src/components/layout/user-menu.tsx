'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, LogOut, Settings, ShieldCheck } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/providers/auth-provider';

export function UserMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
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

  const initials = `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase() || 'TM';
  const canAccessSettings =
    user.role === SystemRole.SUPER_ADMIN || user.role === SystemRole.ORGANIZATION_ADMIN;
  const settingsLabel =
    user.role === SystemRole.SUPER_ADMIN ? 'Platform Settings' : 'Organization Settings';

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    router.replace('/login');
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 items-center gap-2 rounded-lg border border-transparent px-1.5 text-left transition-colors hover:border-border hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2.5 sm:px-2"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? 'user-profile-menu' : undefined}
        aria-label="User profile menu"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {initials}
        </div>
        <div className="hidden min-w-0 md:block">
          <p className="max-w-[140px] truncate text-xs font-semibold text-foreground">
            {user.firstName} {user.lastName}
          </p>
          <p className="truncate text-[11px] text-muted">{user.role.replaceAll('_', ' ')}</p>
        </div>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id="user-profile-menu"
          role="menu"
          aria-label="User profile menu"
          className="fixed left-3 right-3 top-[4.25rem] z-40 rounded-xl border border-border bg-surface p-2 shadow-[var(--tm-shadow-md)] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-64"
        >
          <div className="border-b border-border px-3 py-2.5">
            <p className="text-sm font-semibold text-foreground">
              {user.firstName} {user.lastName}
            </p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <p className="mt-1 truncate text-[11px] text-muted">
              {user.organization ? user.organization.name : 'TraceMind Platform Owner'}
            </p>
            <div className="mt-2">
              <Badge variant="secondary" className="gap-1">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {user.role.replaceAll('_', ' ')}
              </Badge>
            </div>
          </div>

          <div className="py-1">
            {canAccessSettings ? (
              <Link
                href="/settings"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Settings className="h-4 w-4 text-muted" aria-hidden="true" />
                {settingsLabel}
              </Link>
            ) : null}
            <button
              type="button"
              role="menuitem"
              onClick={handleLogout}
              className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-danger-text transition-colors hover:bg-danger-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
