'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { FileBarChart2, FileText, Lightbulb, ShieldAlert, Sparkles } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IntelligenceWorkspaceSkeleton } from '@/components/ui/skeleton-presets';

const AskTraceMindWorkspace = dynamic(
  () => import('@/features/intelligence/ask-tracemind-workspace').then((m) => m.AskTraceMindWorkspace),
  { loading: () => <IntelligenceWorkspaceSkeleton mode="chat" /> },
);
const BriefingsWorkspace = dynamic(
  () => import('@/features/intelligence/briefings-workspace').then((m) => m.BriefingsWorkspace),
  { loading: () => <IntelligenceWorkspaceSkeleton mode="briefings" /> },
);
const AnomaliesWorkspace = dynamic(
  () => import('@/features/intelligence/anomalies-workspace').then((m) => m.AnomaliesWorkspace),
  { loading: () => <IntelligenceWorkspaceSkeleton mode="anomalies" /> },
);
const RecommendationsWorkspace = dynamic(
  () =>
    import('@/features/intelligence/recommendations-workspace').then(
      (m) => m.RecommendationsWorkspace,
    ),
  { loading: () => <IntelligenceWorkspaceSkeleton mode="recommendations" /> },
);
const ReportsWorkspace = dynamic(
  () => import('@/features/intelligence/reports-workspace').then((m) => m.ReportsWorkspace),
  { loading: () => <IntelligenceWorkspaceSkeleton mode="reports" /> },
);

type IntelligenceTab = 'chat' | 'briefings' | 'anomalies' | 'recommendations' | 'reports';

const TABS: Array<{ id: IntelligenceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chat', label: 'Ask TraceMind', icon: Sparkles },
  { id: 'briefings', label: 'Operational Briefings', icon: FileText },
  { id: 'anomalies', label: 'Anomaly Detection', icon: ShieldAlert },
  { id: 'recommendations', label: 'Smart Recommendations', icon: Lightbulb },
  { id: 'reports', label: 'AI Reports', icon: FileBarChart2 },
];

function IntelligenceHubInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get('tab');
  const briefingIdParam = searchParams.get('briefingId');
  const anomalyIdParam = searchParams.get('anomalyId');
  const recommendationIdParam = searchParams.get('recommendationId');
  const reportIdParam = searchParams.get('reportId');
  const conversationIdParam = searchParams.get('conversationId');

  const activeTab: IntelligenceTab =
    tabParam === 'reports' || (!tabParam && Boolean(reportIdParam))
      ? 'reports'
      : tabParam === 'recommendations' || (!tabParam && Boolean(recommendationIdParam))
        ? 'recommendations'
        : tabParam === 'anomalies' || (!tabParam && Boolean(anomalyIdParam))
          ? 'anomalies'
          : tabParam === 'briefings' || (!tabParam && Boolean(briefingIdParam))
            ? 'briefings'
            : 'chat';

  const switchTab = (tab: IntelligenceTab) => {
    router.replace(`/intelligence?tab=${tab}`);
  };

  const handleDiscuss = (conversationId: string) => {
    router.replace(`/intelligence?tab=chat&conversationId=${conversationId}`);
  };

  const onTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextTab: IntelligenceTab | null = null;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextTab = TABS[(idx + 1) % TABS.length]!.id;
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      nextTab = TABS[(idx - 1 + TABS.length) % TABS.length]!.id;
    }
    if (nextTab) {
      switchTab(nextTab);
      requestAnimationFrame(() => {
        document.getElementById(`intel-tab-${nextTab}`)?.focus();
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Intelligence workspaces"
          className="flex w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1 shadow-xs sm:w-auto"
        >
          {TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`intel-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`intel-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => switchTab(tab.id)}
                onKeyDown={(e) => onTabKeyDown(e, idx)}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  selected
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-muted hover:bg-surface-subtle hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`intel-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`intel-tab-${activeTab}`}
      >
        {activeTab === 'reports' ? (
          <ReportsWorkspace
            key={`reports-${reportIdParam ?? 'default'}`}
            initialReportId={reportIdParam}
            onDiscussConversation={handleDiscuss}
          />
        ) : activeTab === 'recommendations' ? (
          <RecommendationsWorkspace
            key={`recommendations-${recommendationIdParam ?? 'default'}`}
            initialRecommendationId={recommendationIdParam}
            onDiscussConversation={handleDiscuss}
          />
        ) : activeTab === 'anomalies' ? (
          <AnomaliesWorkspace
            key={`anomalies-${anomalyIdParam ?? 'default'}`}
            initialAnomalyId={anomalyIdParam}
            onDiscussConversation={handleDiscuss}
          />
        ) : activeTab === 'briefings' ? (
          <BriefingsWorkspace
            key={`briefings-${briefingIdParam ?? 'default'}`}
            initialBriefingId={briefingIdParam}
            onDiscussConversation={handleDiscuss}
          />
        ) : (
          <AskTraceMindWorkspace
            key={`chat-${conversationIdParam ?? 'default'}`}
            initialConversationId={conversationIdParam}
          />
        )}
      </div>
    </div>
  );
}

export default function IntelligencePage() {
  return (
    <React.Suspense fallback={<IntelligenceWorkspaceSkeleton mode="chat" />}>
      <IntelligenceHubInner />
    </React.Suspense>
  );
}
