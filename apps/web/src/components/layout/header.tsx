'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, ExternalLink, Menu, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { NotificationDropdownSkeleton } from '@/components/ui/skeleton-presets';
import { isSafeNotificationActionUrl } from '@/features/settings/settings-helpers';
import { useAuth } from '@/providers/auth-provider';
import { intelligenceService } from '@/services/intelligence.service';
import { Breadcrumbs } from './breadcrumbs';
import { OrganizationSwitcher } from './organization-switcher';
import { UserMenu } from './user-menu';

export function Header({
  mobileOpen,
  onOpenMobileNav,
  mobileTriggerRef,
}: {
  mobileOpen: boolean;
  onOpenMobileNav: () => void;
  mobileTriggerRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'header'],
    queryFn: () => intelligenceService.listNotifications({ page: 1, limit: 10 }),
    enabled: isAuthenticated,
    refetchInterval: 60_000,
  });

  React.useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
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

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const items = notificationsQuery.data?.items ?? [];

  const handleNotificationClick = async (
    id: string,
    actionUrl: string | null,
    isRead: boolean,
  ) => {
    if (!isRead) {
      try {
        await intelligenceService.markNotificationRead(id);
        await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      } catch {
        // non-blocking
      }
    }
    setOpen(false);
    if (isSafeNotificationActionUrl(actionUrl, user?.role)) {
      router.push(actionUrl);
    }
  };

  const handleMarkAll = async () => {
    try {
      await intelligenceService.markAllNotificationsRead();
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    } catch {
      // non-blocking
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface/95 px-2.5 backdrop-blur-xs sm:gap-3 sm:px-4 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          ref={mobileTriggerRef}
          type="button"
          onClick={onOpenMobileNav}
          aria-expanded={mobileOpen}
          aria-controls="mobile-navigation-drawer"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>
        <Breadcrumbs />
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        <OrganizationSwitcher />

        <div className="relative" ref={containerRef}>
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-controls={open ? 'notifications-popover' : undefined}
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
            title="Notifications"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-primary-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            ) : null}
          </button>

          {open ? (
            <div
              id="notifications-popover"
              role="dialog"
              aria-label="Notifications"
              className="fixed left-3 right-3 top-[4.25rem] z-40 overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--tm-shadow-md)] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-subtle/60 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-foreground">
                  Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                </span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleMarkAll()}
                    className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-primary transition-colors hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark all read
                  </button>
                ) : null}
              </div>

              <div className="max-h-80 divide-y divide-border/70 overflow-y-auto">
                {notificationsQuery.isLoading ? (
                  <div className="p-3">
                    <NotificationDropdownSkeleton rows={3} />
                  </div>
                ) : notificationsQuery.isError ? (
                  <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
                    <p className="text-xs text-danger-text">Unable to load notifications.</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void notificationsQuery.refetch()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry
                    </Button>
                  </div>
                ) : items.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-muted">
                    No operational notifications yet.
                  </p>
                ) : (
                  items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        void handleNotificationClick(item.id, item.actionUrl, item.isRead)
                      }
                      className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                        item.isRead ? 'bg-surface' : 'bg-primary-tint/30'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          item.isRead ? 'bg-border-strong' : 'bg-primary'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="break-words text-xs font-semibold text-foreground">
                            {item.title}
                          </p>
                          {isSafeNotificationActionUrl(item.actionUrl, user?.role) ? (
                            <ExternalLink
                              aria-hidden="true"
                              className="mt-0.5 h-3 w-3 shrink-0 text-muted"
                            />
                          ) : null}
                        </div>
                        <p className="mt-0.5 line-clamp-2 break-words text-[11px] text-muted">
                          {item.body}
                        </p>
                        <p className="mt-1 text-[10px] tabular-nums text-muted">
                          {new Date(item.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="border-t border-border bg-surface-subtle/40 px-3 py-2 text-center">
                <Link
                  href="/settings?tab=notifications"
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  View all notifications
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        <UserMenu />
      </div>
    </header>
  );
}
