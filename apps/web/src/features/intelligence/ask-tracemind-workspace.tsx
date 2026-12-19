'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowUp,
  Cpu,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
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
import { IntelligenceWorkspaceSkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ConversationSidebar } from './conversation-sidebar';
import { FilterContextBar } from './filter-context-bar';
import { MessageList } from './message-list';

const MAX_QUESTION_CHARS = 1000;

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
  const [diagnosticsOpen, setDiagnosticsOpen] = React.useState(false);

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
  const [streamingContent, setStreamingContent] = React.useState('');
  const [activeTools, setActiveTools] = React.useState<Array<{ tool: string; completed: boolean }>>(
    [],
  );

  const abortControllerRef = React.useRef<AbortController | null>(null);

  const statusQuery = useQuery({
    queryKey: ['intelligence', 'status'],
    queryFn: () => intelligenceService.getStatus(),
  });

  const conversationsQuery = useQuery({
    queryKey: ['intelligence', 'conversations', search, limit],
    queryFn: () => intelligenceService.listConversations({ page: 1, limit, search }),
  });

  const detailQuery = useQuery({
    queryKey: ['intelligence', 'conversation', activeConversationId],
    queryFn: () => intelligenceService.getConversation(activeConversationId!),
    enabled: Boolean(activeConversationId),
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

  const smokeTestMutation = useMutation({
    mutationFn: () => intelligenceService.runSmokeTest(),
  });

  const role = user?.role ?? SystemRole.ORGANIZATION_ADMIN;
  const isSuperAdmin = role === SystemRole.SUPER_ADMIN;
  const aiState = statusQuery.data?.state ?? 'disabled';
  const aiReady = aiState === 'ready';

  const handleSelectConversation = (id: string) => {
    if (isStreaming) return;
    setActiveConversationId(id);
    setMobileDrawerOpen(false);
  };

  const handleNewChat = () => {
    if (isStreaming) return;
    setActiveConversationId(null);
    setStreamMessages(null);
    setFilterOverrides((prev) => ({ ...prev, __draft__: { preset: 'last_30_days' } }));
    setMobileDrawerOpen(false);
  };

  const handleFilterChange = async (next: AIQueryFilterInput) => {
    const key = activeConversationId ?? '__draft__';
    setFilterOverrides((prev) => ({ ...prev, [key]: next }));
    if (activeConversationId && !isStreaming) {
      try {
        await intelligenceService.updateConversation(activeConversationId, { filters: next });
        void queryClient.invalidateQueries({ queryKey: ['intelligence', 'conversations'] });
      } catch {
        // filter change will still validate server-side on next message send
      }
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    try {
      await intelligenceService.updateConversation(id, { title });
      await queryClient.invalidateQueries({ queryKey: ['intelligence', 'conversations'] });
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
      await queryClient.invalidateQueries({ queryKey: ['intelligence', 'conversations'] });
      notify({ tone: 'success', title: 'Conversation deleted' });
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Unable to delete conversation',
        description: error instanceof Error ? error.message : 'Unexpected error',
      });
    }
  };

  const handleSend = async (overridePrompt?: string) => {
    const content = (overridePrompt ?? composerText).trim();
    if (!content || isStreaming || !aiReady) return;
    if (content.length > MAX_QUESTION_CHARS) {
      notify({
        tone: 'error',
        title: 'Question too long',
        description: `Maximum ${MAX_QUESTION_CHARS} characters allowed per turn.`,
      });
      return;
    }

    if (!overridePrompt) setComposerText('');
    setIsStreaming(true);
    setStreamingContent('');
    setActiveTools([]);

    let targetConversationId = activeConversationId;
    const optimisticUserId = `temp-user-${Date.now()}`;
    const optimisticAssistantId = `temp-assistant-${Date.now()}`;
    const nowIso = new Date().toISOString();

    try {
      if (!targetConversationId) {
        const created = await intelligenceService.createConversation({ filters: activeFilters });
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
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: optimisticAssistantId,
          conversationId: targetConversationId!,
          role: 'ASSISTANT',
          status: 'STREAMING',
          content: '',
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
        filters: activeFilters,
        idempotencyKey,
        signal: controller.signal,
        onEvent: (evt) => {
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
          }
        },
      });
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        const message =
          error instanceof ApiClientError
            ? error.message
            : error instanceof Error
              ? error.message
              : 'Unable to reach Ask TraceMind.';
        notify({ tone: 'error', title: 'Ask TraceMind error', description: message });
        setStreamMessages((prev) =>
          (prev ?? []).map((m) =>
            m.id === optimisticAssistantId
              ? { ...m, status: 'FAILED', content: message, errorCode: 'STREAM_ERROR' }
              : m,
          ),
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setStreamingContent('');
      setActiveTools([]);
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'conversations'] });
      if (targetConversationId) {
        await queryClient.invalidateQueries({
          queryKey: ['intelligence', 'conversation', targetConversationId],
        });
      }
      setStreamMessages(null);
    }
  };

  const handleStopGenerating = async () => {
    abortControllerRef.current?.abort();
    if (activeConversationId) {
      try {
        await intelligenceService.cancelGeneration(activeConversationId);
      } catch {
        // ignore abort races
      }
    }
  };

  const handleRegenerate = async (messageId: string) => {
    if (!activeConversationId || isStreaming || !aiReady) return;
    setIsStreaming(true);
    try {
      const res = await intelligenceService.regenerateMessage(activeConversationId, messageId, {
        filters: activeFilters,
      });
      await queryClient.invalidateQueries({
        queryKey: ['intelligence', 'conversation', activeConversationId],
      });
      void queryClient.invalidateQueries({ queryKey: ['intelligence', 'conversations'] });
      void res;
    } catch (error) {
      notify({
        tone: 'error',
        title: 'Regeneration failed',
        description: error instanceof Error ? error.message : 'Unable to regenerate response.',
      });
    } finally {
      setIsStreaming(false);
    }
  };

  if (statusQuery.isLoading && !statusQuery.data) {
    return <IntelligenceWorkspaceSkeleton mode="chat" />;
  }

  if (statusQuery.isError) {
    return (
      <ErrorState
        title="Unable to initialize Ask TraceMind"
        description={statusQuery.error.message}
        onRetry={() => void statusQuery.refetch()}
      />
    );
  }

  const convList = conversationsQuery.data?.items ?? [];
  const hasMoreConvs = Boolean(
    conversationsQuery.data &&
      conversationsQuery.data.meta.total > conversationsQuery.data.items.length,
  );

  const sidebarNode = (
    <ConversationSidebar
      conversations={convList}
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
      isBusy={isStreaming}
    />
  );

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      {!sidebarCollapsed ? (
        <aside className="hidden w-72 shrink-0 border-r border-border lg:block">{sidebarNode}</aside>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col bg-background/50">
        {/* Workspace Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden rounded-md p-1.5 text-muted hover:bg-surface-subtle hover:text-foreground lg:inline-flex"
              aria-label="Toggle history sidebar"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-surface-subtle lg:hidden"
            >
              <History className="h-3.5 w-3.5 text-primary" />
              History
            </button>
            <h1 className="truncate text-sm font-semibold text-foreground">
              {detailQuery.data?.title ?? 'Ask TraceMind'}
            </h1>
            <Badge variant={aiReady ? 'success' : aiState === 'disabled' ? 'outline' : 'warning'}>
              {aiReady ? 'AI Ready' : statusQuery.data?.state.replace('_', ' ')}
            </Badge>
          </div>

          <div className="flex items-center gap-2">
            {isSuperAdmin ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={() => setDiagnosticsOpen(true)}
              >
                <Cpu className="h-3.5 w-3.5 text-primary" />
                Diagnostics
              </Button>
            ) : null}
          </div>
        </div>

        {/* Availability warning banner when AI disabled/unavailable */}
        {!aiReady && statusQuery.data ? (
          <div className="flex items-center gap-2 border-b border-warning/25 bg-warning/10 px-4 py-2 text-xs text-foreground">
            <AlertCircle className="h-4 w-4 shrink-0 text-warning" />
            <span>{statusQuery.data.message}</span>
          </div>
        ) : null}

        {/* Analytics Filters Bar */}
        <FilterContextBar
          role={role}
          value={activeFilters}
          onChange={handleFilterChange}
          disabled={isStreaming}
        />

        {/* Messages */}
        <MessageList
          role={role}
          messages={messages}
          isLoadingHistory={Boolean(activeConversationId && detailQuery.isLoading && !streamMessages)}
          streamingContent={streamingContent}
          activeTools={activeTools}
          isStreaming={isStreaming}
          accessWarning={accessWarning}
          activeFilters={activeFilters}
          onSelectSuggestion={(prompt) => void handleSend(prompt)}
          onRegenerate={(msgId) => void handleRegenerate(msgId)}
          aiReady={aiReady}
        />

        {/* Fixed Chat Composer */}
        <div className="border-t border-border bg-surface p-3 sm:p-4">
          <div className="mx-auto max-w-4xl">
            <div className="flex items-end gap-2 rounded-xl border border-border-strong bg-surface p-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <textarea
                aria-label="Ask TraceMind operational question"
                rows={2}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={(e) => {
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
                className="max-h-36 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1 text-sm text-foreground placeholder:text-muted focus:outline-none disabled:cursor-not-allowed"
              />

              {isStreaming ? (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => void handleStopGenerating()}
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={!aiReady || composerText.trim().length === 0}
                  onClick={() => void handleSend()}
                  aria-label="Send message"
                >
                  <ArrowUp className="h-4 w-4" />
                  Send
                </Button>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
              <span>Enter to send · Shift+Enter for a new line</span>
              <span>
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
        <div className="h-[calc(100vh-7rem)] -mx-2">{sidebarNode}</div>
      </Modal>

      {/* Super Admin Technical Diagnostics Modal */}
      {isSuperAdmin ? (
        <Modal
          open={diagnosticsOpen}
          onClose={() => setDiagnosticsOpen(false)}
          title="Platform AI Diagnostics"
          description="Technical metadata visible strictly to Super Admin."
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-border bg-surface-subtle p-2.5">
                <p className="text-muted">Provider</p>
                <p className="mt-0.5 font-semibold uppercase text-foreground">
                  {statusQuery.data?.diagnostics?.provider ?? 'gemini'}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle p-2.5">
                <p className="text-muted">Model</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {statusQuery.data?.diagnostics?.model ?? '—'}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle p-2.5">
                <p className="text-muted">Service Version</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {statusQuery.data?.diagnostics?.serviceVersion ?? 'Offline'}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface-subtle p-2.5">
                <p className="text-muted">Latency</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {statusQuery.data?.diagnostics?.latencyMs !== null &&
                  statusQuery.data?.diagnostics?.latencyMs !== undefined
                    ? `${statusQuery.data.diagnostics.latencyMs} ms`
                    : '—'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-border pt-3">
              <span className="text-muted">Run fixed-prompt Gemini readiness probe</span>
              <Button
                type="button"
                size="sm"
                disabled={!aiReady || !statusQuery.data?.diagnostics?.smokeTestEnabled}
                isLoading={smokeTestMutation.isPending}
                onClick={() => smokeTestMutation.mutate()}
              >
                <Play className="h-3.5 w-3.5" />
                Run Smoke Test
              </Button>
            </div>

            {smokeTestMutation.isSuccess ? (
              <div className="rounded-lg border border-success/30 bg-success/5 p-2.5 text-success">
                OK ({smokeTestMutation.data.latencyMs} ms): {smokeTestMutation.data.content}
              </div>
            ) : null}

            {smokeTestMutation.isError ? (
              <div className="rounded-lg border border-danger/30 bg-danger/5 p-2.5 text-danger">
                Failed: {smokeTestMutation.error.message}
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
