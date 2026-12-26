'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { SystemRole } from '@tracemind/shared-types';
import { useLocationHash } from '@/hooks/use-breadcrumbs';
import { getAuthorizedNavGroups, isNavItemActive } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { BrandLogo } from './brand-logo';

interface TooltipState {
  label: string;
  top: number;
}

function SidebarContent({
  collapsed,
  onToggleCollapse,
  onNavigate,
  onCloseMobile,
}: {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  onCloseMobile?: () => void;
}) {
  const pathname = usePathname();
  const hash = useLocationHash();
  const { user } = useAuth();
  const role = user?.role ?? SystemRole.TEAM_LEADER;
  const groups = React.useMemo(() => getAuthorizedNavGroups(role), [role]);
  const [tooltip, setTooltip] = React.useState<TooltipState | null>(null);

  const showCollapsedTooltip = (event: React.SyntheticEvent<HTMLAnchorElement>, label: string) => {
    if (!collapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
    });
  };

  const hideCollapsedTooltip = () => {
    setTooltip(null);
  };

  const handleLinkClick = (href: string) => {
    hideCollapsedTooltip();
    if (typeof window !== 'undefined') {
      const [targetPath, targetHash] = href.split('#');
      const nextHash = targetHash ? `#${targetHash}` : '';
      if (targetPath === pathname && !targetHash && window.location.hash) {
        window.history.replaceState(null, '', targetPath);
      }
      window.dispatchEvent(new CustomEvent('tm:hashchange', { detail: { hash: nextHash } }));
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('tm:hashchange', {
            detail: { hash: window.location.hash || '' },
          }),
        );
      }, 60);
    }
    onNavigate?.();
  };

  const contextTitle =
    role === SystemRole.SUPER_ADMIN
      ? 'Platform Owner'
      : (user?.organization?.name ?? 'Organization Scope');
  const contextSubtitle =
    role === SystemRole.TEAM_LEADER
      ? 'Team Leader Scope'
      : role.replaceAll('_', ' ');

  return (
    <div className="relative flex h-full flex-col bg-surface">
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-border',
          collapsed ? 'justify-center px-2' : 'justify-between px-4',
        )}
      >
        <BrandLogo href="/dashboard" compact={collapsed} />
        {onToggleCollapse && !collapsed ? (
          <button
            type="button"
            onClick={() => {
              hideCollapsedTooltip();
              onToggleCollapse();
            }}
            aria-expanded={!collapsed}
            aria-controls="sidebar-navigation"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {onToggleCollapse && collapsed ? (
        <div className="hidden shrink-0 justify-center border-b border-border px-2 py-2 lg:flex">
          <button
            type="button"
            onClick={() => {
              hideCollapsedTooltip();
              onToggleCollapse();
            }}
            aria-expanded={false}
            aria-controls="sidebar-navigation"
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="inline-flex h-9 w-10 items-center justify-center rounded-md border border-border text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <nav
        id="sidebar-navigation"
        aria-label="Primary navigation"
        onScroll={hideCollapsedTooltip}
        className="flex-1 overflow-y-auto px-3 py-4"
      >
        {groups.map((group) => (
          <div key={group.section} className="mb-5 last:mb-0">
            {!collapsed ? (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                {group.section}
              </p>
            ) : (
              <div className="mx-auto my-2 h-px w-6 bg-border first:hidden" aria-hidden="true" />
            )}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = isNavItemActive(item.href, pathname, hash, role);
                const displayLabel =
                  role === SystemRole.TEAM_LEADER && item.teamLeaderLabel
                    ? item.teamLeaderLabel
                    : item.label;
                const fullAccessibleLabel = item.badgeText
                  ? `${displayLabel} (${item.badgeText})`
                  : displayLabel;

                return (
                  <li key={`${group.section}-${item.label}`}>
                    <Link
                      href={item.href}
                      onClick={() => handleLinkClick(item.href)}
                      onMouseEnter={(e) => showCollapsedTooltip(e, fullAccessibleLabel)}
                      onMouseLeave={hideCollapsedTooltip}
                      onFocus={(e) => showCollapsedTooltip(e, fullAccessibleLabel)}
                      onBlur={hideCollapsedTooltip}
                      aria-label={collapsed ? fullAccessibleLabel : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'text-foreground/85 hover:bg-primary-tint/60 hover:text-primary',
                        collapsed && 'justify-center px-0',
                      )}
                    >
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-primary-foreground' : 'text-muted',
                        )}
                      />
                      {!collapsed ? (
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <span className="truncate">{displayLabel}</span>
                          {item.badgeText ? (
                            <span
                              className={cn(
                                'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                                isActive
                                  ? 'bg-white/20 text-primary-foreground'
                                  : 'bg-info-tint text-info-text',
                              )}
                            >
                              {item.badgeText}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {collapsed && tooltip ? (
        <div
          role="tooltip"
          style={{ top: `${tooltip.top}px` }}
          className="pointer-events-none fixed left-[78px] z-50 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-foreground px-2.5 py-1 text-xs font-medium text-surface shadow-[var(--tm-shadow-md)] lg:block"
        >
          {tooltip.label}
        </div>
      ) : null}

      <div className="shrink-0 border-t border-border p-3">
        {collapsed ? (
          <div
            className="flex h-9 items-center justify-center rounded-lg bg-surface-subtle text-[11px] font-semibold uppercase text-foreground"
            title={`${contextTitle} • ${contextSubtitle}`}
          >
            {role === SystemRole.SUPER_ADMIN
              ? 'SA'
              : role === SystemRole.ORGANIZATION_ADMIN
                ? 'OA'
                : 'TL'}
          </div>
        ) : (
          <div className="rounded-lg bg-surface-subtle px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-foreground">{contextTitle}</p>
            <p className="mt-0.5 truncate text-[11px] text-muted">{contextSubtitle}</p>
          </div>
        )}
      </div>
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
  const drawerRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      const firstFocusable = drawerRef.current?.querySelector<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      firstFocusable?.focus();
    }, 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseMobile();
        return;
      }

      if (event.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const onViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        onCloseMobile();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    mediaQuery.addEventListener('change', onViewportChange);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      mediaQuery.removeEventListener('change', onViewportChange);
    };
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        className={cn(
          'hidden shrink-0 border-r border-border bg-surface transition-[width] duration-200 motion-reduce:transition-none lg:sticky lg:top-0 lg:block lg:h-screen',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <SidebarContent collapsed={collapsed} onToggleCollapse={onToggleCollapse} />
      </aside>

      {mobileOpen ? (
        <div
          id="mobile-navigation-drawer"
          className="fixed inset-0 z-[60] flex bg-foreground/45 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <aside
            ref={drawerRef}
            className="relative h-full w-72 max-w-[85vw] border-r border-border bg-surface shadow-[var(--tm-shadow-md)]"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarContent
              collapsed={false}
              onNavigate={onCloseMobile}
              onCloseMobile={onCloseMobile}
            />
          </aside>
        </div>
      ) : null}
    </>
  );
}
