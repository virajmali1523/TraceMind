'use client';

import * as React from 'react';
import { Check, MessageSquarePlus, Pencil, Search, Trash2, X } from 'lucide-react';
import { AIConversationSummary } from '@tracemind/shared-types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';

function groupByDate(items: AIConversationSummary[]) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;
  const weekStart = todayStart - 6 * 86_400_000;

  const groups: Array<{ label: string; items: AIConversationSummary[] }> = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Previous 7 Days', items: [] },
    { label: 'Earlier', items: [] },
  ];

  for (const item of items) {
    const ts = new Date(item.lastMessageAt).getTime();
    if (ts >= todayStart) groups[0]!.items.push(item);
    else if (ts >= yesterdayStart) groups[1]!.items.push(item);
    else if (ts >= weekStart) groups[2]!.items.push(item);
    else groups[3]!.items.push(item);
  }

  return groups.filter((g) => g.items.length > 0);
}

export function ConversationSidebar({
  conversations,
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
  isBusy,
}: {
  conversations: AIConversationSummary[];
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
  isBusy: boolean;
}) {
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editTitle, setEditTitle] = React.useState('');
  const [deleteTarget, setDeleteTarget] = React.useState<AIConversationSummary | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const grouped = React.useMemo(() => groupByDate(conversations), [conversations]);

  const submitRename = async (id: string) => {
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    await onRename(id, trimmed);
    setEditingId(null);
  };

  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="border-b border-border p-3 space-y-2.5">
        <Button
          type="button"
          className="w-full justify-start"
          size="sm"
          disabled={isBusy}
          onClick={onNewChat}
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Chat
        </Button>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search conversations"
            placeholder="Search conversations..."
            className="h-8 w-full rounded-md border border-border bg-surface-subtle pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-4">
        {isLoading && conversations.length === 0 ? (
          <div className="space-y-2 p-2">
            <div className="h-8 animate-pulse rounded bg-surface-subtle" />
            <div className="h-8 animate-pulse rounded bg-surface-subtle" />
            <div className="h-8 animate-pulse rounded bg-surface-subtle" />
          </div>
        ) : grouped.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted">
            No saved conversations yet. Start a new chat above.
          </p>
        ) : (
          grouped.map((group) => (
            <div key={group.label}>
              <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = item.id === activeId;
                  const isEditing = editingId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        'group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors',
                        isActive
                          ? 'bg-primary-tint font-medium text-primary'
                          : 'text-foreground hover:bg-surface-subtle',
                      )}
                    >
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-1">
                          <input
                            type="text"
                            aria-label="Conversation title"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void submitRename(item.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            maxLength={160}
                            className="h-6 flex-1 rounded border border-primary/40 bg-surface px-1.5 text-xs text-foreground focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void submitRename(item.id)}
                            aria-label="Save title"
                            className="rounded p-0.5 text-success hover:bg-surface"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="rounded p-0.5 text-muted hover:bg-surface"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelect(item.id)}
                            className="flex-1 truncate text-left"
                            title={item.title}
                          >
                            {item.title}
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditTitle(item.title);
                              }}
                              aria-label="Rename conversation"
                              className="rounded p-1 text-muted hover:bg-surface hover:text-foreground"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              aria-label="Delete conversation"
                              className="rounded p-1 text-muted hover:bg-surface hover:text-danger"
                            >
                              <Trash2 className="h-3 w-3" />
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
          <div className="pt-1">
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
        ) : null}
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => (!deleting ? setDeleteTarget(null) : undefined)}
        title="Delete Conversation"
        description="This removes the conversation from your Ask TraceMind history."
      >
        <div className="space-y-4">
          <p className="text-sm text-foreground">
            Are you sure you want to delete{' '}
            <span className="font-semibold">{deleteTarget?.title}</span>?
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
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
