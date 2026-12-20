'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowUp,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Square,
} from 'lucide-react';
import {
  AIMessageRecord,
  AIQueryFilterInput,
  SystemRole,
} from '@tracemind/shared-types';
import { useAuth } from '@/providers/auth-provider';
import { intelligenceService } from '@/services/intelligence.service';
import { ApiClientError } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { AskTraceMindWorkspaceSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { validateAiContextFilters } from './ask-tracemind-helpers';
import { ConversationSidebar } from './conversation-sidebar';
import { FilterContextBar } from './filter-context-bar';
import { MessageList } from './message-list';

const MAX_QUESTION_CHARS = 1000;

function formatAiErrorNotice(error: unknown): { title: string; description: string } {
  if (error instanceof ApiClientError) {
    if (error.statusCode === 429 || error.code === 'AI_RATE_LIMITED') {
      return {
        title: 'Rate limit or quota reached',
        description:
          error.message || 'AI request limit reached for now. Please wait a moment and try again.',
      };
    }
    if (error.code === 'AI_DISABLED' || error.code === 'AI_NOT_CONFIGURED') {
      return {
        title: 'AI service inactive',
        description: error.message,
      };
    }
    return {
      title: 'Ask TraceMind request failed',
      description: error.message,
    };
  }
  return {
    title: 'Ask TraceMind error',
    description: error instanceof Error ? error.message : 'Unable to reach Ask TraceMind.',
  };
}

export function AskTraceMindWorkspace({
  initialConversationId,
}: {
  initialConversationId?: string | null;
} = {}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);

  const [activeConversationId, setActiveConversationId] = React.useState<string | null>(
    initialConversationId ?? null,
  );
  const [search, setSearch] = React.useState('');
  const [limit, setLimit] = React.useState(20);

  const [streamMessages, setStreamMessages] = React.useState<AIMessageRecord[] | null>(null);
  const [filterOverrides, setFilterOverrides] = React.useState<Record<string, AIQueryFilterInput>>(
    {},
  );

  const [composerText, setComposerText] = React.useState('');
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [isStopping, setIsStopping] = React.useState(false);
  const [streamingContent, setStreamingContent] = React.useState('');
  const [activeTools, setActiveTools] = React.useState<Array<{ tool: string; completed: boolean }>>(
    [],
  );
  const [liveStatusAnnouncement, setLiveStatusAnnouncement] = React.useState('');

  const abortControllerRef = React.useRef<AbortController | null>(null);
  const activeRunTokenRef = React.useRef(0);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  const role = user?.role ?? SystemRole.ORGANIZATION_ADMIN;
  const userId = user?.id ?? '';
  const orgId = user?.organizationId ?? '';
  const orgTimezone = user?.organization?.timezone ?? 'UTC';
  const isAuthorizedWorkspace =
    Boolean(user) && role !== SystemRole.SUPER_ADMIN && role !== SystemRole.FIELD_AGENT;

  const resizeTextarea = React.useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(144, Math.max(44, el.scrollHeight))}px`;
  }, []);

  const statusQuery = useQuery({
    queryKey: ['intelligence', 'status', userId, role, orgId],
    queryFn: () => intelligenceService.getStatus(),
    enabled: isAuthorizedWorkspace,
  });

  const conversationsQuery = useQuery({
    queryKey: ['intelligence', 'conversations', userId, role, orgId, search, limit],
    queryFn: () => intelligenceService.listConversations({ page: 1, limit, search }),
    enabled: isAuthorizedWorkspace,
  });

  const detailQuery = useQuery({
    queryKey: ['intelligence', 'conversation', userId, role, orgId, activeConversationId],
    queryFn: () => intelligenceService.getConversation(activeConversationId!),
    enabled: Boolean(isAuthorizedWorkspace && activeConversationId),
    refetchInterval: (query) => {
      if (isStreaming) return false;
      const msgs = query.state.data?.messages ?? [];
      const hasInProgress = msgs.some((m) => m.status === 'PENDING' || m.status === 'STREAMING');
      return hasInProgress ? 2500 : false;
    },
  });

  const messages = React.useMemo(
    () =>
      streamMessages ??
      (activeConversationId ? (detailQuery.data?.messages ?? []) : []),
    [streamMessages, activeConversationId, detailQuery.data],
  );
  const accessWarning = activeConversationId ? (detailQuery.data?.accessWarning ?? null) : null;

  const activeFilters: AIQueryFilterInput = React.useMemo(() => {
    const key = activeConversationId ?? '__draft__';
    if (filterOverrides[key]) return filterOverrides[key]!;
    if (activeConversationId && detailQuery.data?.activeFilters) {
      return detailQuery.data.activeFilters;
    }
    return { preset: 'last_30_days' };
  }, [activeConversationId, detailQuery.data, filterOverrides]);

  const filterValidation = React.useMemo(
    () => validateAiContextFilters(activeFilters),
    [activeFilters],
  );

  const aiState = statusQuery.data?.state ?? 'disabled';
  const aiReady = aiState === 'ready';

  const handleSelectConversation = (id: string) => {
    if (isStreaming) return;
    setStreamMessages(null);
    setStreamingContent('');
    setActiveTools([]);
    setActiveConversationId(id);
    setMobileDrawerOpen(false);
  };

  const handleNewChat = () => {
    if (isStreaming) return;
    setActiveConversationId(null);
    setStreamMessages(null);
    setStreamingContent('');
    setActiveTools([]);
    setFilterOverrides((prev) => ({ ...prev, __draft__: { preset: 'last_30_days' } }));
    setMobileDrawerOpen(false);
  };

  const handleFilterChange = async (next: AIQueryFilterInput) => {
    const key = activeConversationId ?? '__draft__';
    setFilterOverrides((prev) => ({ ...prev, [key]: next }));
    const check = validateAiContextFilters(next);
    if (activeConversationId && !isStreaming && check.valid) {
      try {
        await intelligenceService.updateConversation(activeConversationId, { filters: next });
        void queryClient.invalidateQueries({
          queryKey: ['intelligence', 'conversations', userId, role, orgId],
        });
      } catch {
        // Turn request validates filters server-side as well
      }
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    try {
      await intelligenceService.updateConversation(id, { title });
      await queryClient.invalidateQueries({
        queryKey: ['intelligence', 'conversations', userId, role, orgId],
      });
      if (activeConversationId === id) {
        await queryClient.invalidateQueries({
          queryKey: ['intelligence', 'conversation', userId, role, orgId, id],
        });
      }
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Unable to rename conversation',
        description: error instanceof Error ? error.message : 'Unexpected error',
      });
    }
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await intelligenceService.deleteConversation(id);
      if (activeConversationId === id) {
        handleNewChat();
      }
      await queryClient.invalidateQueries({
        queryKey: ['intelligence', 'conversations', userId, role, orgId],
      });
      notify({ tone: 'success', title: 'Conversation deleted' });
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Unable to delete conversation',
        description: error instanceof Error ? error.message : 'Unexpected error',
      });
    }
  };

  const handlePopulateComposer = (prompt: string) => {
    setComposerText(prompt);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        resizeTextarea(textareaRef.current);
        textareaRef.current.focus();
      }
    });
  };

  const handleSend = async (overridePrompt?: string) => {
    const content = (overridePrompt ?? composerText).trim();
    if (!content || isStreaming || !aiReady) return;
    if (!filterValidation.valid) {
      notify({
        tone: 'error',
        title: 'Invalid context filters',
        description: filterValidation.message,
      });
      return;
    }
    if (content.length > MAX_QUESTION_CHARS) {
      notify({
        tone: 'error',
        title: 'Question too long',
        description: `Maximum ${MAX_QUESTION_CHARS} characters allowed per turn.`,
      });
      return;
    }

    const requestFilters: AIQueryFilterInput = { ...activeFilters };
    const runToken = ++activeRunTokenRef.current;

    if (!overridePrompt) {
      setComposerText('');
      requestAnimationFrame(() => resizeTextarea(textareaRef.current));
    }

    setIsStreaming(true);
    setIsStopping(false);
    setStreamingContent('');
    setActiveTools([]);
    setLiveStatusAnnouncement('Preparing Ask TraceMind response.');

    let targetConversationId = activeConversationId;
    const optimisticUserId = `temp-user-${Date.now()}`;
    const optimisticAssistantId = `temp-assistant-${Date.now()}`;
    const nowIso = new Date().toISOString();

    try {
      if (!targetConversationId) {
        const created = await intelligenceService.createConversation({ filters: requestFilters });
        targetConversationId = created.id;
        setActiveConversationId(created.id);
      }

      setStreamMessages([
        ...messages,
        {
          id: optimisticUserId,
          conversationId: targetConversationId!,
          role: 'USER',
          status: 'COMPLETED',
          content,
          appliedFilters: requestFilters,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: optimisticAssistantId,
          conversationId: targetConversationId!,
          role: 'ASSISTANT',
          status: 'STREAMING',
          content: '',
          appliedFilters: requestFilters,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ]);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;

      await intelligenceService.streamMessage({
        conversationId: targetConversationId,
        content,
        filters: requestFilters,
        idempotencyKey,
        signal: controller.signal,
        onEvent: (evt) => {
          if (activeRunTokenRef.current !== runToken) return;
          if (evt.event === 'message.started') {
            const realUser = evt.data.userMessage as AIMessageRecord | undefined;
            const realAssistantId = evt.data.assistantMessageId as string | undefined;
            if (realUser || realAssistantId) {
              setStreamMessages((prev) =>
                (prev ?? []).map((m) => {
                  if (m.id === optimisticUserId && realUser) return realUser;
                  if (m.id === optimisticAssistantId && realAssistantId) {
                    return { ...m, id: realAssistantId };
                  }
                  return m;
                }),
              );
            }
          } else if (evt.event === 'tool.started') {
            const tool = String(evt.data.tool ?? '');
            if (tool) {
              setActiveTools((prev) => [...prev, { tool, completed: false }]);
              setLiveStatusAnnouncement('Retrieving authorized operational data.');
            }
          } else if (evt.event === 'tool.completed') {
            const tool = String(evt.data.tool ?? '');
            setActiveTools((prev) =>
              prev.map((item) => (item.tool === tool ? { ...item, completed: true } : item)),
            );
          } else if (evt.event === 'response.delta') {
            const delta = typeof evt.data.delta === 'string' ? evt.data.delta : '';
            if (delta) {
              setStreamingContent((prev) => prev + delta);
            }
          } else if (
            evt.event === 'response.completed' ||
            evt.event === 'response.failed' ||
            evt.event === 'response.cancelled'
          ) {
            const finalMsg = evt.data.assistantMessage as AIMessageRecord | undefined;
            if (finalMsg) {
              setStreamMessages((prev) =>
                (prev ?? []).map((m) =>
                  m.id === finalMsg.id || m.id === optimisticAssistantId ? finalMsg : m,
                ),
              );
            }
            if (evt.event === 'response.completed') {
              setLiveStatusAnnouncement('Ask TraceMind response completed.');
            } else if (evt.event === 'response.cancelled') {
              setLiveStatusAnnouncement('Ask TraceMind response stopped.');
            } else {
              setLiveStatusAnnouncement('Ask TraceMind response failed.');
            }
          }
        },
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        setLiveStatusAnnouncement('Ask TraceMind generation stopped.');
      } else {
        const notice = formatAiErrorNotice(error);
        notify({ tone: 'error', title: notice.title, description: notice.description });
        setLiveStatusAnnouncement(notice.title);
        setStreamMessages((prev) =>
          (prev ?? []).map((m) =>
            m.id === optimisticAssistantId
              ? {
                  ...m,
                  status: 'FAILED',
                  content: notice.description,
                  errorCode:
                    error instanceof ApiClientError && error.code ? error.code : 'STREAM_ERROR',
                }
              : m,
          ),
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setIsStopping(false);
      setStreamingContent('');
      setActiveTools([]);
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'conversations', userId, role, orgId],
      });
      if (targetConversationId) {
        await queryClient.invalidateQueries({
          queryKey: ['intelligence', 'conversation', userId, role, orgId, targetConversationId],
        });
      }
      setStreamMessages(null);
    }
  };

  const handleStopGenerating = async () => {
    if (!isStreaming || isStopping) return;
    setIsStopping(true);
    activeRunTokenRef.current += 1;
    abortControllerRef.current?.abort();
    if (activeConversationId) {
      try {
        await intelligenceService.cancelGeneration(activeConversationId);
        setLiveStatusAnnouncement('Generation stopped.');
      } catch {
        // Ignore abort cleanup races
      }
    }
  };

  const handleRegenerate = async (messageId: string) => {
    if (!activeConversationId || isStreaming || !aiReady) return;
    if (!filterValidation.valid) {
      notify({
        tone: 'error',
        title: 'Invalid context filters',
        description: filterValidation.message,
      });
      return;
    }
    setIsStreaming(true);
    setLiveStatusAnnouncement('Regenerating Ask TraceMind response.');
    try {
      await intelligenceService.regenerateMessage(activeConversationId, messageId, {
        filters: { ...activeFilters },
      });
      await queryClient.invalidateQueries({
        queryKey: ['intelligence', 'conversation', userId, role, orgId, activeConversationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['intelligence', 'conversations', userId, role, orgId],
      });
      setLiveStatusAnnouncement('Response regenerated.');
    } catch (error) {
      const notice = formatAiErrorNotice(error);
      notify({ tone: 'error', title: notice.title, description: notice.description });
      setLiveStatusAnnouncement(notice.title);
    } finally {
      setIsStreaming(false);
    }
  };

  if (!user || !isAuthorizedWorkspace) {
    return null;
  }

  if (statusQuery.isLoading && !statusQuery.data) {
    return <AskTraceMindWorkspaceSkeleton />;
  }

  if (statusQuery.isError) {
    return (
      <ErrorState
        title="Unable to initialize Ask TraceMind"
        description={
          statusQuery.error instanceof Error
            ? statusQuery.error.message
            : 'Unable to check AI service status.'
        }
        onRetry={() => void statusQuery.refetch()}
      />
    );
  }

  const convList = conversationsQuery.data?.items ?? [];
  const totalConvs = conversationsQuery.data?.meta.total;
  const hasMoreConvs = Boolean(
    conversationsQuery.data &&
      conversationsQuery.data.meta.total > conversationsQuery.data.items.length,
  );

  const sidebarNode = (
    <ConversationSidebar
      conversations={convList}
      totalCount={totalConvs}
      timezone={orgTimezone}
      activeId={activeConversationId}
      search={search}
      onSearchChange={setSearch}
      onSelect={handleSelectConversation}
      onNewChat={handleNewChat}
      onRename={handleRenameConversation}
      onDelete={handleDeleteConversation}
      hasMore={hasMoreConvs}
      onLoadMore={() => setLimit((l) => l + 20)}
      isLoading={conversationsQuery.isLoading}
      isError={conversationsQuery.isError}
      onRetry={() => void conversationsQuery.refetch()}
      isBusy={isStreaming}
    />
  );

  return (
    <div className="flex h-[calc(100dvh-10.5rem)] min-h-[480px] overflow-hidden rounded-xl border border-border bg-surface shadow-xs lg:h-[calc(100dvh-8.5rem)] lg:min-h-[540px]">
      {!sidebarCollapsed ? (
        <aside
          aria-label="Conversation history sidebar"
          className="hidden w-72 shrink-0 border-r border-border lg:block"
        >
          {sidebarNode}
        </aside>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col bg-background/50">
        {/* Live Status Announcement (Lifecycle Only) */}
        <div role="status" aria-live="polite" className="sr-only">
          {liveStatusAnnouncement}
        </div>

        {/* Workspace Header */}
        <header className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
              aria-label={sidebarCollapsed ? 'Show history sidebar' : 'Hide history sidebar'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open conversation history"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <History className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              History
            </button>

            <h1 className="truncate text-sm font-semibold text-foreground">
              {detailQuery.data?.title ?? 'Ask TraceMind'}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge
              variant={aiReady ? 'success' : aiState === 'disabled' ? 'neutral' : 'warning'}
            >
              {aiReady ? 'AI Ready' : statusQuery.data?.state.replace(/_/g, ' ')}
            </Badge>
          </div>
        </header>

        {/* Availability banner when AI disabled/unavailable/not configured */}
        {!aiReady && statusQuery.data ? (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-warning/30 bg-warning-tint px-4 py-2 text-xs text-foreground"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-warning-text" aria-hidden="true" />
            <span>{statusQuery.data.message}</span>
          </div>
        ) : null}

        {/* Context Filter Bar */}
        <FilterContextBar
          role={role}
          timezone={orgTimezone}
          value={activeFilters}
          onChange={handleFilterChange}
          disabled={isStreaming}
        />

        {/* Messages or Landing Screen */}
        <MessageList
          role={role}
          organizationName={user.organization?.name}
          timezone={orgTimezone}
          messages={messages}
          totalMessages={detailQuery.data?.messageCount}
          isLoadingHistory={Boolean(activeConversationId && detailQuery.isLoading && !streamMessages)}
          historyError={
            activeConversationId && detailQuery.isError
              ? detailQuery.error instanceof Error
                ? detailQuery.error.message
                : 'Unable to load conversation messages.'
              : null
          }
          onRetryHistory={() => void detailQuery.refetch()}
          streamingContent={streamingContent}
          activeTools={activeTools}
          isStreaming={isStreaming}
          accessWarning={accessWarning}
          activeFilters={activeFilters}
          onPopulateComposer={handlePopulateComposer}
          onRegenerate={(msgId) => void handleRegenerate(msgId)}
          aiReady={aiReady}
        />

        {/* Sticky/Bottom Composer */}
        <div className="shrink-0 border-t border-border bg-surface p-2.5 sm:p-4">
          <div className="mx-auto max-w-4xl">
            <div className="flex items-end gap-2 rounded-xl border border-border-strong bg-surface p-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <textarea
                ref={textareaRef}
                aria-label="Ask TraceMind operational question"
                rows={1}
                value={composerText}
                onChange={(e) => {
                  setComposerText(e.target.value);
                  resizeTextarea(e.currentTarget);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                maxLength={MAX_QUESTION_CHARS}
                disabled={!aiReady || isStreaming}
                placeholder={
                  aiReady
                    ? 'Ask about attendance, customer visits, assignments, or team metrics...'
                    : 'AI assistant is currently unavailable.'
                }
                className="max-h-36 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-foreground placeholder:text-muted focus:outline-none disabled:cursor-not-allowed"
              />

              {isStreaming ? (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={isStopping}
                  disabled={isStopping}
                  onClick={() => void handleStopGenerating()}
                  aria-label="Stop generation"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Stop
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={!aiReady || !filterValidation.valid || composerText.trim().length === 0}
                  onClick={() => void handleSend()}
                  aria-label="Send message"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  Send
                </Button>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
              <span>Enter to send · Shift+Enter for a new line</span>
              <span className="font-mono tabular-nums">
                {composerText.length}/{MAX_QUESTION_CHARS}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile / Tablet Conversation History Drawer */}
      <Modal
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        title="Conversations"
        variant="drawer"
      >
        <div className="-mx-2 h-[calc(100dvh-7.5rem)]">{sidebarNode}</div>
      </Modal>
    </div>
  );
}
