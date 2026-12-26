import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataTable, type DataTableColumn } from './data-table';
import { Skeleton, TextSkeleton } from './skeleton';
import {
  AIReportsWorkspaceSkeleton,
  AnalyticsSectionSkeleton,
  AnomaliesWorkspaceSkeleton,
  AnomalyDetailSkeleton,
  AnomalyListSkeleton,
  AskTraceMindWorkspaceSkeleton,
  AssignmentsPageSkeleton,
  AttendancePageSkeleton,
  BriefingDetailSkeleton,
  BriefingHistorySkeleton,
  BriefingScheduleSkeleton,
  CustomersPageSkeleton,
  DashboardSkeleton,
  DetailDrawerSkeleton,
  HierarchySkeleton,
  IntelligenceWorkspaceSkeleton,
  NotificationCenterSkeleton,
  NotificationDropdownSkeleton,
  OperationalBriefingsWorkspaceSkeleton,
  PlatformAnalyticsSkeleton,
  PlatformDirectorySkeleton,
  RecommendationDetailSkeleton,
  RecommendationListSkeleton,
  ReportDetailSkeleton,
  ReportHistorySkeleton,
  SettingsSkeleton,
  SmartRecommendationsWorkspaceSkeleton,
  VisitEvidenceSkeleton,
  VisitsPageSkeleton,
  WorkforceDirectorySkeleton,
} from './skeleton-presets';
import { EmptyState, ErrorState } from './states';

test('Skeleton primitive applies shimmer, static reduced-animation option, and aria-hidden', () => {
  const animatedHtml = renderToStaticMarkup(<Skeleton width={120} height={24} variant="rect" />);
  assert.match(animatedHtml, /tm-shimmer/);
  assert.match(animatedHtml, /aria-hidden="true"/);
  assert.match(animatedHtml, /width:120px/);
  assert.match(animatedHtml, /height:24px/);

  const staticHtml = renderToStaticMarkup(<Skeleton animate={false} variant="circle" />);
  assert.match(staticHtml, /tm-shimmer-static/);
  assert.match(staticHtml, /rounded-full/);

  const textHtml = renderToStaticMarkup(<TextSkeleton lines={2} />);
  assert.match(textHtml, /aria-hidden="true"/);
});

test('Layout-matched skeleton presets mark loading regions with aria-busy without fake focusable controls', () => {
  for (const node of [
    <DashboardSkeleton key="dash" />,
    <HierarchySkeleton key="hier" />,
    <DetailDrawerSkeleton key="drawer" showMap />,
    <AnalyticsSectionSkeleton key="analytics" hasTable />,
    <PlatformAnalyticsSkeleton key="platform-analytics" />,
    <IntelligenceWorkspaceSkeleton key="chat" mode="chat" />,
    <AskTraceMindWorkspaceSkeleton key="ask-chat" />,
    <IntelligenceWorkspaceSkeleton key="briefings" mode="briefings" />,
    <OperationalBriefingsWorkspaceSkeleton key="briefings-ws" />,
    <BriefingHistorySkeleton key="briefing-hist" />,
    <BriefingDetailSkeleton key="briefing-det" />,
    <BriefingScheduleSkeleton key="briefing-sched" />,
    <IntelligenceWorkspaceSkeleton key="anomalies" mode="anomalies" />,
    <AnomaliesWorkspaceSkeleton key="anomalies-ws" />,
    <AnomalyListSkeleton key="anomalies-list" />,
    <AnomalyDetailSkeleton key="anomalies-det" />,
    <IntelligenceWorkspaceSkeleton key="recommendations" mode="recommendations" />,
    <SmartRecommendationsWorkspaceSkeleton key="recommendations-ws" />,
    <RecommendationListSkeleton key="recommendations-list" />,
    <RecommendationDetailSkeleton key="recommendations-det" />,
    <IntelligenceWorkspaceSkeleton key="reports" mode="reports" />,
    <AIReportsWorkspaceSkeleton key="reports-ws" />,
    <ReportHistorySkeleton key="reports-hist" />,
    <ReportDetailSkeleton key="reports-det" />,
    <SettingsSkeleton key="settings" isAdmin />,
    <NotificationCenterSkeleton key="notif-center" />,
    <NotificationDropdownSkeleton key="notif-drop" />,
    <PlatformDirectorySkeleton
      key="platform-orgs"
      withAction
      headers={['Organization', 'Administered Scale', 'Tier', 'Created & TZ', 'Status', 'Actions']}
    />,
    <WorkforceDirectorySkeleton key="workforce" rows={6} showActions />,
    <CustomersPageSkeleton key="customers" rows={6} />,
    <AssignmentsPageSkeleton key="assignments" rows={6} />,
    <AttendancePageSkeleton key="attendance" rows={6} showTabs showPersonalCard />,
    <VisitsPageSkeleton key="visits" rows={6} />,
    <VisitEvidenceSkeleton key="visit-evidence" />,
  ]) {
    const html = renderToStaticMarkup(node);
    assert.match(html, /aria-busy="true"/);
    assert.doesNotMatch(html, /<button\b|<input\b|<a\b/);
  }

  const platformHtml = renderToStaticMarkup(
    <PlatformDirectorySkeleton
      key="platform-orgs-static"
      withAction
      headers={['Organization', 'Administered Scale', 'Tier', 'Created & TZ', 'Status', 'Actions']}
    />,
  );
  assert.equal((platformHtml.match(/role="status"/g) ?? []).length, 1);
  assert.match(platformHtml, /<th[^>]*scope="col"[^>]*>Administered Scale<\/th>/);
});

test('DataTable cleanly separates initial loading, background refetch, empty, and loaded states', () => {
  const columns: DataTableColumn<{ id: string; name: string }>[] = [
    { key: 'name', header: 'Employee Name', render: (r) => r.name },
    { key: 'id', header: 'Code', render: (r) => r.id },
  ];

  // Initial loading renders TableSkeleton with semantic headers
  const loadingHtml = renderToStaticMarkup(
    <DataTable columns={columns} data={[]} rowKey={(r) => r.id} isLoading />,
  );
  assert.match(loadingHtml, /aria-busy="true"/);
  assert.match(loadingHtml, /<th[^>]*scope="col"[^>]*>Employee Name<\/th>/);
  assert.doesNotMatch(loadingHtml, /No records found/);

  // Empty state renders cleanly when neither loading nor fetching
  const emptyHtml = renderToStaticMarkup(
    <DataTable columns={columns} data={[]} rowKey={(r) => r.id} isLoading={false} isFetching={false} />,
  );
  assert.match(emptyHtml, /No records found/);

  // Background fetching keeps valid rows mounted with aria-busy and shimmer bar
  const refetchHtml = renderToStaticMarkup(
    <DataTable
      columns={columns}
      data={[{ id: 'EMP-1', name: 'Sample Agent' }]}
      rowKey={(r) => r.id}
      isLoading={false}
      isFetching
    />,
  );
  assert.match(refetchHtml, /aria-busy="true"/);
  assert.match(refetchHtml, /Sample Agent/);
  assert.match(refetchHtml, /tm-shimmer/);

  // Error and Empty states remain decoupled
  const errHtml = renderToStaticMarkup(<ErrorState description="Request timed out" />);
  assert.match(errHtml, /Request timed out/);
  const explicitEmpty = renderToStaticMarkup(
    <EmptyState title="Nothing here" description="Try adjusting filters" />,
  );
  assert.match(explicitEmpty, /Nothing here/);
});
