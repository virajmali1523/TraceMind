'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDown,
  Calendar,
  Check,
  Copy,
  Database,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  AIMessageRecord,
  AIQueryFilterInput,
  AIToolName,
  SystemRole,
} from '@tracemind/shared-types';
import { formatCount } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MessageHistorySkeleton } from '@/components/ui/skeleton-presets';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { formatContextScopeSummary, getSuggestedQuestionGroups } from './ask-tracemind-helpers';
import { SafeMarkdown } from './safe-markdown';
import { StructuredBlocksView } from './structured-blocks';

const TOOL_UI_META: Record<AIToolName, { label: string; href: string }> = {
  get_operational_overview: { label: 'Operational Overview', href: '/analytics' },
  get_attendance_analytics: { label: 'Attendance Analytics', href: '/attendance' },
  get_visit_analytics: { label: 'Visit Analytics', href: '/visits' },
  get_assignment_analytics: { label: 'Assignment Analytics', href: '/assignments' },
  get_workforce_performance: { label: 'Workforce Performance', href: '/workforce' },
  get_customer_analytics: { label: 'Customer Analytics', href: '/customers' },
  get_platform_analytics: { label: 'Platform Analytics', href: '/analytics' },
  get_available_filters: { label: 'Authorized Scope Filters', href: '/analytics' },
  get_operational_anomalies: { label: 'Operational Anomalies', href: '/intelligence?tab=anomalies' },
  get_operational_recommendations: {
    label: 'Smart Recommendations',
    href: '/intelligence?tab=recommendations',
  },
  get_intelligence_report_summary: {
    label: 'AI Reports',
    href: '/intelligence?tab=reports',
  },
};

function formatMessageTime(iso: string, timezone = 'UTC'): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

export function MessageList({
  role,
  organizationName,
  timezone = 'UTC',
  messages,
  totalMessages,
  hasOlderMessages = false,
  loadingOlderMessages = false,
  onLoadOlderMessages,
  isLoadingHistory = false,
  historyError = null,
  onRetryHistory,
  streamingContent,
  activeTools,
  isStreaming,
  accessWarning,
  activeFilters,
  onPopulateComposer,
  onRegenerate,
  aiReady,
}: {
  role: SystemRole;
  organizationName?: string | null;
  timezone?: string;
  messages: AIMessageRecord[];
  totalMessages?: number;
  hasOlderMessages?: boolean;
  loadingOlderMessages?: boolean;
  onLoadOlderMessages?: () => void;
  isLoadingHistory?: boolean;
  historyError?: string | null;
  onRetryHistory?: () => void;
  streamingContent: string;
  activeTools: Array<{ tool: string; completed: boolean }>;
  isStreaming: boolean;
  accessWarning?: string | null;
  activeFilters: AIQueryFilterInput;
  onPopulateComposer: (prompt: string) => void;
  onRegenerate: (messageId: string) => void;
  aiReady: boolean;
}) {
  const { notify } = useToast();
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [userScrolledUp, setUserScrolledUp] = React.useState(false);

  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const bottomRef = React.useRef<HTMLDivElement | null>(null);
  const autoFollowRef = React.useRef(true);
  const prevHistoryHeadRef = React.useRef<string | null>(null);
  const prevLastUserIdRef = React.useRef<string | null>(null);

  const scrollToLatest = React.useCallback((smooth = true) => {
    autoFollowRef.current = true;
    setUserScrolledUp(false);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    bottomRef.current?.scrollIntoView({
      behavior: !smooth || prefersReduced ? 'auto' : 'smooth',
      block: 'end',
    });
  }, []);

  const handleScroll = React.useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 72;
    autoFollowRef.current = nearBottom;
    setUserScrolledUp(!nearBottom);
  }, []);

  React.useEffect(() => {
    const headId = messages[0]?.id ?? null;
    const firstTurnPrepended =
      prevHistoryHeadRef.current && headId && prevHistoryHeadRef.current !== headId && messages.length > 0;
    prevHistoryHeadRef.current = headId;

    const latestUserId = [...messages].reverse().find((m) => m.role === 'USER')?.id ?? null;
    const newUserTurnSubmitted =
      Boolean(latestUserId && latestUserId !== prevLastUserIdRef.current && isStreaming);
    prevLastUserIdRef.current = latestUserId;

    if (newUserTurnSubmitted) {
      autoFollowRef.current = true;
    }

    if (firstTurnPrepended && !isStreaming && !newUserTurnSubmitted) {
      return;
    }

    if (autoFollowRef.current) {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      bottomRef.current?.scrollIntoView({
        behavior: isStreaming || prefersReduced ? 'auto' : 'smooth',
        block: 'end',
      });
    }
  }, [messages, streamingContent, activeTools.length, isStreaming]);

  const copyContent = async (id: string, text: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      notify({
        tone: 'error',
        title: 'Clipboard unavailable',
        description: 'Browser clipboard access is unavailable in this context.',
      });
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify({
        tone: 'error',
        title: 'Copy failed',
        description: 'Clipboard permission was denied by the browser.',
      });
    }
  };

  if (isLoadingHistory && messages.length === 0) {
    return <MessageHistorySkeleton turns={2} />;
  }

  if (historyError && messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <ErrorState
          title="Unable to load conversation"
          description={historyError}
          onRetry={onRetryHistory}
        />
      </div>
    );
  }

  if (messages.length === 0 && !isStreaming) {
    const groups = getSuggestedQuestionGroups(role);
    const scopeSummary = formatContextScopeSummary({ role, filters: activeFilters });

    return (
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-primary/20 bg-primary-tint text-primary">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-foreground">Ask TraceMind</h2>
            <p className="mt-1.5 max-w-xl text-sm text-muted">
              Ask operational questions grounded directly in authorized analytics, Field Agent
              attendance, customer visits, assignments, anomalies, and advisory recommendations.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {organizationName ? (
                <Badge variant="outline" className="text-[11px]">
                  {organizationName}
                </Badge>
              ) : null}
              {scopeSummary.map((label) => (
                <Badge key={label} variant="neutral" className="text-[11px]">
                  {label}
                </Badge>
              ))}
              <Badge variant="outline" className="text-[11px]">
                Attendance: Field Agents Only
              </Badge>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-muted">
              <span className="font-semibold uppercase tracking-wider">Suggested Questions</span>
              <span>Select a question to review or edit before sending</span>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {groups.map((group) => (
                <div
                  key={group.category}
                  className="space-y-2 rounded-xl border border-border bg-surface p-3"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {group.category}
                  </p>
                  <div className="space-y-1.5">
                    {group.prompts.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => onPopulateComposer(item.prompt)}
                        className="w-full rounded-lg border border-border/80 bg-surface-subtle/40 px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-primary-tint/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <p className="text-xs font-semibold text-foreground">{item.title}</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-muted">{item.prompt}</p>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4 pb-8 sm:px-6 sm:py-5"
      >
        {hasOlderMessages && onLoadOlderMessages ? (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              isLoading={loadingOlderMessages}
              onClick={onLoadOlderMessages}
            >
              Load older messages
              {totalMessages ? ` (${formatCount(messages.length)} of ${formatCount(totalMessages)})` : ''}
            </Button>
          </div>
        ) : null}

        {accessWarning ? (
          <div className="mx-auto flex max-w-4xl items-center gap-2 rounded-lg border border-warning/30 bg-warning-tint px-3 py-2 text-xs text-foreground">
            <ShieldAlert className="h-4 w-4 shrink-0 text-warning-text" aria-hidden="true" />
            <span>{accessWarning}</span>
          </div>
        ) : null}

        <div className="mx-auto max-w-4xl space-y-6">
          {messages.map((msg) => {
            if (msg.role === 'USER') {
              return (
                <div key={msg.id} className="flex flex-col items-end gap-1">
                  <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm leading-relaxed text-white shadow-xs sm:max-w-[78%]">
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  </div>
                  <span className="pr-1 text-[10px] tabular-nums text-muted">
                    {formatMessageTime(msg.createdAt, timezone)}
                  </span>
                </div>
              );
            }

            const isActivelyStreamingRow =
              isStreaming && (msg.status === 'PENDING' || msg.status === 'STREAMING');
            const isRecoveringBackgroundRow =
              !isStreaming && (msg.status === 'PENDING' || msg.status === 'STREAMING');

            const displayText = isActivelyStreamingRow ? streamingContent : msg.content;
            const sources = (msg.dataSources ?? []).filter(
              (src, idx, arr) => arr.findIndex((other) => other.tool === src.tool) === idx,
            );
            const canShowSources = sources.length > 0 || Boolean(msg.relevantDateRange);
            const msgScopeSummary = formatContextScopeSummary({
              role,
              filters: msg.appliedFilters,
            });

            const statusLabel =
              activeTools.length > 0 && activeTools.some((t) => !t.completed)
                ? 'Retrieving authorized operational data...'
                : displayText
                  ? 'Generating answer...'
                  : 'Preparing response...';

            return (
              <article
                key={msg.id}
                aria-label="Assistant response"
                className="min-w-0 space-y-3 border-b border-border/60 pb-5 last:border-b-0"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-primary-tint text-primary">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="font-semibold text-foreground">TraceMind AI</span>
                  <span className="tabular-nums text-[11px]">
                    {formatMessageTime(msg.updatedAt || msg.createdAt, timezone)}
                  </span>
                  {isActivelyStreamingRow ? (
                    <Badge variant="info" className="text-[10px]">
                      {statusLabel}
                    </Badge>
                  ) : null}
                </div>

                {isActivelyStreamingRow && activeTools.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {activeTools.map((t, idx) => {
                      const meta = TOOL_UI_META[t.tool as AIToolName];
                      return (
                        <span
                          key={`${t.tool}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] text-foreground"
                        >
                          {t.completed ? (
                            <Check className="h-3 w-3 text-success-text" aria-hidden="true" />
                          ) : (
                            <Loader2
                              className="h-3 w-3 animate-spin text-primary"
                              aria-hidden="true"
                            />
                          )}
                          {meta?.label ?? t.tool}
                        </span>
                      );
                    })}
                  </div>
                ) : null}

                {isActivelyStreamingRow && !displayText ? (
                  <div className="flex items-center gap-2 py-1 text-xs text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                    <span>{statusLabel}</span>
                  </div>
                ) : isRecoveringBackgroundRow && !displayText ? (
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                    <span>Response is completing in the background. Checking latest status…</span>
                  </div>
                ) : (
                  <div className="min-w-0">
                    <SafeMarkdown content={displayText} />
                  </div>
                )}

                {!isActivelyStreamingRow && !msg.redacted ? (
                  <StructuredBlocksView blocks={msg.structuredBlocks} />
                ) : null}

                {msg.status === 'FAILED' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger-tint px-3 py-2 text-xs text-danger-text">
                    <span className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Generation failed{msg.errorCode ? ` (${msg.errorCode})` : ''}.
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!aiReady || isStreaming}
                      onClick={() => onRegenerate(msg.id)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry
                    </Button>
                  </div>
                ) : null}

                {msg.status === 'CANCELLED' ? (
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-muted">
                    Stopped before completion
                  </div>
                ) : null}

                {!isActivelyStreamingRow && canShowSources ? (
                  <div className="space-y-1.5 rounded-lg border border-border bg-surface px-3 py-2.5 text-[11px] text-muted">
                    {sources.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                          <Database className="h-3 w-3 text-primary" aria-hidden="true" />
                          Sources:
                        </span>
                        {sources.map((src) => {
                          const meta = TOOL_UI_META[src.tool];
                          return (
                            <Link
                              key={src.tool}
                              href={meta?.href ?? '/analytics'}
                              className="inline-flex items-center rounded-md border border-border bg-surface-subtle/60 px-2 py-0.5 text-[11px] font-medium text-foreground hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {meta?.label ?? src.tool}
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {msg.relevantDateRange ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <Calendar className="h-3 w-3 text-primary" aria-hidden="true" />
                          {msg.relevantDateRange.startDate} → {msg.relevantDateRange.endDate} (
                          {msg.relevantDateRange.timezone})
                        </span>
                      ) : null}
                      <span>Context: {msgScopeSummary.join(' · ')}</span>
                    </div>
                  </div>
                ) : null}

                {!isActivelyStreamingRow && msg.limitations && msg.limitations.length > 0 ? (
                  <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-tint px-3 py-2 text-[11px] leading-relaxed text-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text" aria-hidden="true" />
                    <span>{msg.limitations.join(' ')}</span>
                  </div>
                ) : null}

                {!isActivelyStreamingRow && !isRecoveringBackgroundRow && (msg.content || msg.status === 'CANCELLED') ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      {msg.content && !msg.redacted ? (
                        <button
                          type="button"
                          onClick={() => void copyContent(msg.id, msg.content)}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-muted hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              Copy
                            </>
                          )}
                        </button>
                      ) : null}

                      {!msg.redacted && msg.status !== 'FAILED' ? (
                        <button
                          type="button"
                          disabled={!aiReady || isStreaming}
                          onClick={() => onRegenerate(msg.id)}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-muted hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Regenerate
                        </button>
                      ) : null}
                    </div>

                    {msg.usage?.totalTokens ? (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {formatCount(msg.usage.totalTokens)} tokens
                        {msg.latencyMs ? ` · ${msg.latencyMs} ms` : ''}
                      </Badge>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>

      {userScrolledUp ? (
        <div className="pointer-events-none absolute bottom-3 left-0 right-0 flex justify-center">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="pointer-events-auto shadow-md"
            onClick={() => scrollToLatest(true)}
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            Scroll to latest
          </Button>
        </div>
      ) : null}
    </div>
  );
}
