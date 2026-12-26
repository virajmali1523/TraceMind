'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  ExternalLink,
  Info,
  Search,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NotificationCenterSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { formatCount } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { intelligenceService } from '@/services/intelligence.service';
import { isSafeNotificationActionUrl } from './settings-helpers';

const PAGE_SIZE = 15;

export function NotificationCenterSection() {
  const router = useRouter();
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = React.useState<'all' | 'unread' | 'read'>('all');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'center', page, statusFilter, debouncedSearch],
    queryFn: () =>
      intelligenceService.listNotifications({
        page,
        limit: PAGE_SIZE,
        status: statusFilter,
        search: debouncedSearch || undefined,
      }),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => intelligenceService.markNotificationRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: () => {
      notify({ tone: 'error', title: 'Unable to mark notification as read' });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => intelligenceService.markAllNotificationsRead(),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      notify({
        tone: 'success',
        title: 'All notifications marked read',
        description: `${formatCount(res.updatedCount)} notification(s) updated.`,
      });
    },
    onError: () => {
      notify({ tone: 'error', title: 'Unable to mark all notifications as read' });
    },
  });

  if (notificationsQuery.isLoading && !notificationsQuery.data) {
    return <NotificationCenterSkeleton rows={5} />;
  }

  if (notificationsQuery.isError && !notificationsQuery.data) {
    return (
      <ErrorState
        title="Unable to load Notification Center"
        description="Could not retrieve your in-app notifications."
        onRetry={() => void notificationsQuery.refetch()}
      />
    );
  }

  const items = notificationsQuery.data?.items ?? [];
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const meta = notificationsQuery.data?.meta;

  const handleOpenEntity = async (id: string, isRead: boolean, actionUrl: string | null) => {
    if (!isRead) {
      await markReadMutation.mutateAsync(id).catch(() => undefined);
    }
    if (isSafeNotificationActionUrl(actionUrl, user?.role)) {
      router.push(actionUrl);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
              Notification Center
              {unreadCount > 0 ? (
                <Badge variant="default">{formatCount(unreadCount)} unread</Badge>
              ) : (
                <Badge variant="neutral">All caught up</Badge>
              )}
            </CardTitle>
            <CardDescription>
              Authoritative in-app operational alerts synchronized with the header notification bell.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9"
            isLoading={markAllMutation.isPending}
            disabled={unreadCount === 0 || markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
            data-testid="mark-all-notifications-read-btn"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Mark All Read
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Notification status filter"
              className="inline-flex rounded-lg border border-border bg-surface-subtle/50 p-0.5"
            >
              {(
                [
                  ['all', 'All'],
                  ['unread', 'Unread'],
                  ['read', 'Read'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(key);
                    setPage(1);
                  }}
                  className={`min-h-8 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    statusFilter === key
                      ? 'bg-surface text-foreground shadow-xs'
                      : 'text-muted hover:text-foreground'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search notification title or body..."
                aria-label="Search notifications"
                className="min-h-9 pl-8"
              />
            </div>
          </div>

          {/* Notification List */}
          {items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center space-y-1">
              <p className="text-sm font-medium text-foreground">
                {debouncedSearch || statusFilter !== 'all'
                  ? 'No notifications match your filter'
                  : 'No operational notifications yet'}
              </p>
              <p className="text-xs text-muted">
                {debouncedSearch || statusFilter !== 'all'
                  ? 'Try switching to All notifications or clearing your search.'
                  : 'Operational briefings, report completions, and anomaly alerts will appear here.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border">
              {items.map((item) => {
                const hasSafeUrl = isSafeNotificationActionUrl(item.actionUrl, user?.role);
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col gap-2 p-3.5 sm:flex-row sm:items-start sm:justify-between ${
                      item.isRead ? 'bg-surface' : 'bg-primary-tint/20'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.isRead ? (
                          <Badge variant="default" className="inline-flex items-center gap-1">
                            <CircleDot className="h-3 w-3" aria-hidden="true" />
                            Unread
                          </Badge>
                        ) : (
                          <Badge variant="neutral">Read</Badge>
                        )}
                        <span className="text-xs font-semibold text-foreground">{item.title}</span>
                      </div>
                      <p className="text-xs text-muted">{item.body}</p>
                      <p className="text-[11px] text-muted">
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {!item.isRead ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-9"
                          disabled={markReadMutation.isPending}
                          onClick={() => markReadMutation.mutate(item.id)}
                        >
                          Mark Read
                        </Button>
                      ) : null}
                      {hasSafeUrl ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="min-h-9"
                          onClick={() =>
                            void handleOpenEntity(item.id, item.isRead, item.actionUrl)
                          }
                        >
                          <span>Open</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {meta && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-muted">
                Page {meta.page} of {meta.totalPages} ({formatCount(meta.total)} total)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-9"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Prev
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-9"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Honest Delivery Channel Disclosure */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Info className="h-4 w-4 text-muted" aria-hidden="true" />
            Delivery Channels
          </CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-muted space-y-1">
          <p>
            <strong className="text-foreground">Active Channel:</strong> In-App Notifications
            (persisted in PostgreSQL and synchronized with the header bell).
          </p>
          <p>
            External email, SMS, and mobile push delivery channels are not configured in this
            deployment.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
