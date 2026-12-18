'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { DASHBOARD_NAV_ITEMS } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { BrandLogo } from './brand-logo';

function SidebarContent({
  collapsed,
  onToggleCollapse,
  onNavigate,
}: {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { user } = useAuth();
  const role = user?.role ?? SystemRole.TEAM_LEADER;

  const sections: Array<'Platform' | 'Operations' | 'Intelligence & Admin'> = [
    'Platform',
    'Operations',
    'Intelligence & Admin',
  ];

  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex h-16 items-center justify-between border-b border-border px-4">
        <BrandLogo href="/dashboard" compact={collapsed} />
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden h-7 w-7 items-center justify-center rounded-md border border-border text-muted hover:bg-surface-subtle hover:text-foreground lg:inline-flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        {sections.map((section) => {
          const items = DASHBOARD_NAV_ITEMS.filter(
            (item) => item.section === section && item.roles.includes(role),
          );
          if (items.length === 0) return null;

          return (
            <div key={section} className="mb-6 last:mb-0">
              {!collapsed ? (
                <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  {section}
                </p>
              ) : null}
              <ul className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const baseHref = item.href.split('#')[0] ?? item.href;
                  const isActive =
                    pathname === baseHref ||
                    (baseHref !== '/dashboard' && pathname?.startsWith(`${baseHref}/`));
                  const displayLabel =
                    role === SystemRole.TEAM_LEADER && item.teamLeaderLabel
                      ? item.teamLeaderLabel
                      : item.label;

                  return (
                    <li key={item.label}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        title={collapsed ? displayLabel : undefined}
                        className={cn(
                          'flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-primary text-white shadow-xs'
                            : 'text-foreground/85 hover:bg-primary-tint/60 hover:text-primary',
                          collapsed && 'justify-center px-2',
                        )}
                      >
                        <Icon
                          className={cn('h-4 w-4 shrink-0', isActive ? 'text-white' : 'text-muted')}
                        />
                        {!collapsed ? <span className="truncate">{displayLabel}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      {!collapsed ? (
        <div className="border-t border-border p-3">
          <div className="rounded-lg bg-surface-subtle p-3">
            <p className="text-xs font-semibold text-foreground">Role Scope</p>
            <p className="mt-0.5 text-[11px] text-muted">{role.replaceAll('_', ' ')}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  return (
    <>
      <aside
        className={cn(
          'hidden shrink-0 border-r border-border bg-surface transition-all duration-200 lg:block',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <SidebarContent collapsed={collapsed} onToggleCollapse={onToggleCollapse} />
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-primary/40 lg:hidden"
          onClick={onCloseMobile}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <aside
            className="relative h-full w-72 border-r border-border bg-surface shadow-[var(--tm-shadow-md)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onCloseMobile}
              className="absolute right-3 top-4 rounded-md p-1.5 text-muted hover:bg-surface-subtle hover:text-foreground"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent collapsed={false} onNavigate={onCloseMobile} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
