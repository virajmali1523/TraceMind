'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  Database,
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MessageHistorySkeleton } from '@/components/ui/skeleton-presets';
import { SafeMarkdown } from './safe-markdown';
import { StructuredBlocksView } from './structured-blocks';

const TOOL_UI_META: Record<AIToolName, { label: string; href: string }> = {
  get_operational_overview: { label: 'Operational Overview', href: '/analytics' },
  get_attendance_analytics: { label: 'Attendance Analytics', href: '/attendance' },
  get_visit_analytics: { label: 'Visit Analytics', href: '/visits' },
  get_assignment_analytics: { label: 'Assignment Analytics', href: '/assignments' },
  get_workforce_performance: { label: 'Workforce Performance', href: '/workforce' },
  get_customer_analytics: { label: 'Customer Analytics', href: '/customers' },
  get_platform_analytics: { label: 'Platform Analytics', href: '/platform/organizations' },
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

const SUGGESTED_QUESTIONS: Record<SystemRole, string[]> = {
  [SystemRole.SUPER_ADMIN]: [
    'Compare operational performance across client organizations.',
    'Which organizations have the most overdue assignments?',
    'Summarize platform-wide visit activity over the last 30 days.',
  ],
  [SystemRole.ORGANIZATION_ADMIN]: [
    'Compare attendance across my teams.',
    'Summarize this month’s customer visits.',
    'Which assignments require attention right now?',
  ],
  [SystemRole.TEAM_LEADER]: [
    'How is my team performing this week?',
    'Which employees have incomplete attendance records?',
    'Summarize my team’s pending assignments.',
  ],
  [SystemRole.FIELD_AGENT]: [],
};

export function MessageList({
  role,
  messages,
  isLoadingHistory = false,
  streamingContent,
  activeTools,
  isStreaming,
  accessWarning,
  activeFilters,
  onSelectSuggestion,
  onRegenerate,
  aiReady,
}: {
  role: SystemRole;
  messages: AIMessageRecord[];
  isLoadingHistory?: boolean;
  streamingContent: string;
  activeTools: Array<{ tool: string; completed: boolean }>;
  isStreaming: boolean;
  accessWarning?: string | null;
  activeFilters: AIQueryFilterInput;
  onSelectSuggestion: (prompt: string) => void;
  onRegenerate: (messageId: string) => void;
  aiReady: boolean;
}) {
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const bottomRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    bottomRef.current?.scrollIntoView({
      behavior: isStreaming || prefersReduced ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, streamingContent, activeTools.length, isStreaming]);

  const copyContent = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (isLoadingHistory && messages.length === 0) {
    return <MessageHistorySkeleton turns={2} />;
  }

  if (messages.length === 0 && !isStreaming) {
    const suggestions = SUGGESTED_QUESTIONS[role] ?? [];
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-tint text-primary">
          <Sparkles className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">Ask TraceMind</h2>
        <p className="mt-1.5 max-w-lg text-sm text-muted">
          Query your authorized field attendance, customer visits, assignments, and workforce
          performance using live, verified TraceMind analytics tools.
        </p>

        {suggestions.length > 0 ? (
          <div className="mt-6 grid w-full max-w-2xl gap-2.5 sm:grid-cols-3">
            {suggestions.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={!aiReady}
                onClick={() => onSelectSuggestion(prompt)}
                className="rounded-xl border border-border bg-surface p-3.5 text-left text-xs font-medium text-foreground shadow-xs transition-colors hover:border-primary/40 hover:bg-primary-tint/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
      {accessWarning ? (
        <div className="mx-auto flex max-w-4xl items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground">
          <ShieldAlert className="h-4 w-4 shrink-0 text-warning" />
          <span>{accessWarning}</span>
        </div>
      ) : null}

      <div className="mx-auto max-w-4xl space-y-5">
        {messages.map((msg) => {
          if (msg.role === 'USER') {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-white shadow-xs">
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
            );
          }

          const isActivelyStreamingRow =
            isStreaming && (msg.status === 'PENDING' || msg.status === 'STREAMING');
          const displayText = isActivelyStreamingRow ? streamingContent : msg.content;
          const sources = (msg.dataSources ?? []).filter(
            (src, idx, arr) => arr.findIndex((other) => other.tool === src.tool) === idx,
          );
          const canShowSources = sources.length > 0 || Boolean(msg.relevantDateRange);

          return (
            <div key={msg.id} className="flex justify-start">
              <div className="w-full max-w-[92%] rounded-2xl rounded-bl-sm border border-border bg-surface p-4 shadow-xs">
                {isActivelyStreamingRow && activeTools.length > 0 ? (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {activeTools.map((t, idx) => {
                      const meta = TOOL_UI_META[t.tool as AIToolName];
                      return (
                        <span
                          key={`${t.tool}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-[11px] text-foreground"
                        >
                          {t.completed ? (
                            <Check className="h-3 w-3 text-success" />
                          ) : (
                            <Loader2 className="h-3 w-3 animate-spin text-primary" />
                          )}
                          {meta?.label ?? t.tool}
                        </span>
                      );
                    })}
                  </div>
                ) : null}

                {isActivelyStreamingRow && !displayText ? (
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    Analyzing authorized TraceMind metrics...
                  </div>
                ) : (
                  <SafeMarkdown content={displayText} />
                )}

                {!isActivelyStreamingRow ? (
                  <StructuredBlocksView blocks={msg.structuredBlocks} />
                ) : null}

                {msg.status === 'FAILED' ? (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-xs text-danger">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Generation failed{msg.errorCode ? ` (${msg.errorCode})` : ''}.
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => onRegenerate(msg.id)}
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </Button>
                  </div>
                ) : null}

                {msg.status === 'CANCELLED' ? (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-2 py-0.5 text-[11px] text-muted">
                    Response stopped before completion
                  </div>
                ) : null}

                {!isActivelyStreamingRow && canShowSources ? (
                  <div className="mt-3 border-t border-border pt-2.5 text-[11px] text-muted space-y-1.5">
                    {sources.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Database className="h-3 w-3 text-primary" />
                          Sources:
                        </span>
                        {sources.map((src) => {
                          const meta = TOOL_UI_META[src.tool];
                          const href = meta?.href ?? '/analytics';
                          return (
                            <Link
                              key={src.tool}
                              href={href}
                              className="inline-flex items-center rounded-md border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-foreground hover:border-primary/40 hover:text-primary"
                            >
                              {meta?.label ?? src.tool}
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-3">
                      {msg.relevantDateRange ? (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Period: {msg.relevantDateRange.startDate} to{' '}
                          {msg.relevantDateRange.endDate} ({msg.relevantDateRange.timezone})
                        </span>
                      ) : null}
                      <span>
                        Scope:{' '}
                        {role === SystemRole.SUPER_ADMIN
                          ? activeFilters.organizationId
                            ? 'Selected Organization'
                            : 'Platform-Wide'
                          : role === SystemRole.ORGANIZATION_ADMIN
                            ? 'Organization Scope'
                            : 'Authorized Team Scope'}
                      </span>
                    </div>
                  </div>
                ) : null}

                {!isActivelyStreamingRow && msg.limitations && msg.limitations.length > 0 ? (
                  <div className="mt-2 rounded-md border border-warning/25 bg-warning/5 px-2.5 py-1.5 text-[11px] text-foreground">
                    {msg.limitations.join(' ')}
                  </div>
                ) : null}

                {!isActivelyStreamingRow && msg.content ? (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void copyContent(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-muted hover:bg-surface-subtle hover:text-foreground"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-success" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!aiReady || isStreaming}
                        onClick={() => onRegenerate(msg.id)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-muted hover:bg-surface-subtle hover:text-foreground disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Regenerate
                      </button>
                    </div>

                    {msg.usage?.totalTokens ? (
                      <Badge variant="outline" className="text-[10px]">
                        {msg.usage.totalTokens} tokens
                        {msg.latencyMs ? ` · ${msg.latencyMs} ms` : ''}
                      </Badge>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
