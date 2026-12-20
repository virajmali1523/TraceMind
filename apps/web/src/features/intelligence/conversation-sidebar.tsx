'use client';

import * as React from 'react';
import { Check, MessageSquare, MessageSquarePlus, Pencil, Search, Trash2, X } from 'lucide-react';
import { AIConversationSummary } from '@tracemind/shared-types';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ConversationListSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import { groupConversationsByDate } from './ask-tracemind-helpers';

export function ConversationSidebar({
  conversations,
  totalCount,
  timezone = 'UTC',
  activeId,
  search,
  onSearchChange,
  onSelect,
  onNewChat,
  onRename,
  onDelete,
  hasMore,
  onLoadMore,
  isLoading,
  isError,
  onRetry,
  isBusy,
}: {
  conversations: AIConversationSummary[];
  totalCount?: number;
  timezone?: string;
  activeId: string | null;
  search: string;
  onSearchChange: (val: string) => void;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  hasMore: boolean;
  onLoadMore: () => void;
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  isBusy: boolean;
}) {
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editTitle, setEditTitle] = React.useState('');
  const [renamePending, setRenamePending] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<AIConversationSummary | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const grouped = React.useMemo(
    () => groupConversationsByDate(conversations, timezone),
    [conversations, timezone],
  );

  const submitRename = async (id: string, originalTitle: string) => {
    if (renamePending) return;
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    if (trimmed === originalTitle) {
      setEditingId(null);
      return;
    }
    setRenamePending(true);
    try {
      await onRename(id, trimmed.slice(0, 160));
      setEditingId(null);
    } finally {
      setRenamePending(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="space-y-2.5 border-b border-border p-3">
        <Button
          type="button"
          className="w-full justify-start"
          size="sm"
          disabled={isBusy}
          onClick={onNewChat}
        >
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          New Chat
        </Button>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search conversations"
            placeholder="Search conversations..."
            className="h-9 bg-surface-subtle/60 pl-8 pr-3 text-xs"
          />
        </div>
      </div>

      <nav
        aria-label="Saved Ask TraceMind conversations"
        className="flex-1 space-y-4 overflow-y-auto p-2"
      >
        {isError ? (
          <InlineErrorBanner
            message="Unable to load conversation history."
            onRetry={onRetry}
          />
        ) : isLoading && conversations.length === 0 ? (
          <ConversationListSkeleton count={5} />
        ) : grouped.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-3 py-8 text-center">
            <MessageSquare className="mb-2 h-5 w-5 text-muted" aria-hidden="true" />
            <p className="text-xs font-medium text-foreground">
              {search.trim() ? 'No matching conversations' : 'No saved conversations yet'}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {search.trim()
                ? 'Try a different keyword or clear search.'
                : 'Start a new conversation or select a suggested question.'}
            </p>
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.label}>
              <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                {group.label}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const isActive = item.id === activeId;
                  const isEditing = editingId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        'group flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors',
                        isActive
                          ? 'bg-primary-tint font-medium text-primary'
                          : 'text-foreground hover:bg-surface-subtle',
                      )}
                    >
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-1 py-0.5">
                          <input
                            type="text"
                            aria-label="Conversation title"
                            value={editTitle}
                            disabled={renamePending}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void submitRename(item.id, item.title);
                              }
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingId(null);
                              }
                            }}
                            autoFocus
                            maxLength={160}
                            className="h-8 flex-1 rounded-md border border-primary/50 bg-surface px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                          />
                          <button
                            type="button"
                            disabled={renamePending}
                            onClick={() => void submitRename(item.id, item.title)}
                            aria-label="Save title"
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-success-text hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={renamePending}
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onSelect(item.id)}
                            aria-current={isActive ? 'page' : undefined}
                            className="min-h-8 min-w-0 flex-1 truncate rounded px-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                            title={item.title}
                          >
                            {item.title}
                          </button>
                          <div
                            className={cn(
                              'flex shrink-0 items-center gap-0.5 transition-opacity',
                              isActive
                                ? 'opacity-100'
                                : 'opacity-80 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100',
                            )}
                          >
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingId(item.id);
                                setEditTitle(item.title);
                              }}
                              aria-label="Rename conversation"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeleteTarget(item)}
                              aria-label="Delete conversation"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-surface hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}

        {hasMore ? (
          <div className="space-y-1.5 pt-1 text-center">
            {totalCount !== undefined ? (
              <p className="text-[11px] text-muted">
                Showing {formatCount(conversations.length)} of {formatCount(totalCount)} conversations
              </p>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full text-xs text-muted"
              onClick={onLoadMore}
            >
              Load older conversations
            </Button>
          </div>
        ) : conversations.length > 0 && totalCount !== undefined ? (
          <p className="px-2 pt-1 text-center text-[11px] text-muted">
            Showing all {formatCount(conversations.length)} conversations
          </p>
        ) : null}
      </nav>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => (!deleting ? setDeleteTarget(null) : undefined)}
        title="Delete Conversation"
        description="Soft-deletes this conversation from your Ask TraceMind history."
      >
        <div className="space-y-4">
          <p className="text-sm text-foreground">
            Are you sure you want to delete{' '}
            <span className="font-semibold">{deleteTarget?.title}</span>? Soft-deleted threads are
            removed from active workspace history and cannot be restored from the web UI.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              isLoading={deleting}
              onClick={async () => {
                if (!deleteTarget) return;
                setDeleting(true);
                try {
                  await onDelete(deleteTarget.id);
                  setDeleteTarget(null);
                } finally {
                  setDeleting(false);
                }
              }}
            >
              Delete Conversation
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
