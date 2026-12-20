import {
  AIConversationSummary,
  AIQueryFilterInput,
  AIStructuredBlock,
  SystemRole,
} from '@tracemind/shared-types';
import {
  formatAnalyticsPresetLabel,
  validateAnalyticsFilterRange,
} from '@/features/analytics/analytics-helpers';
import { formatDateKeyInTimezone } from '@/features/attendance/attendance-helpers';

export interface SuggestedQuestionGroup {
  category: string;
  prompts: Array<{ title: string; prompt: string }>;
}

function addDaysToKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Groups persisted conversations using the organization's configured timezone
 * instead of browser-local midnight.
 */
export function groupConversationsByDate(
  items: AIConversationSummary[],
  timezone = 'UTC',
  now: Date = new Date(),
): Array<{ label: 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older'; items: AIConversationSummary[] }> {
  const todayKey = formatDateKeyInTimezone(now, timezone);
  const yesterdayKey = addDaysToKey(todayKey, -1);
  const weekCutoffKey = addDaysToKey(todayKey, -6);

  const groups: Array<{
    label: 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';
    items: AIConversationSummary[];
  }> = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Previous 7 Days', items: [] },
    { label: 'Older', items: [] },
  ];

  for (const item of items) {
    const dt = new Date(item.lastMessageAt);
    const key = Number.isNaN(dt.getTime()) ? '' : formatDateKeyInTimezone(dt, timezone);
    if (!key) {
      groups[3]!.items.push(item);
    } else if (key >= todayKey) {
      groups[0]!.items.push(item);
    } else if (key === yesterdayKey) {
      groups[1]!.items.push(item);
    } else if (key >= weekCutoffKey) {
      groups[2]!.items.push(item);
    } else {
      groups[3]!.items.push(item);
    }
  }

  return groups.filter((g) => g.items.length > 0);
}

export function validateAiContextFilters(
  filters: AIQueryFilterInput,
): { valid: true } | { valid: false; message: string } {
  return validateAnalyticsFilterRange({
    preset: filters.preset ?? 'last_30_days',
    startDate: filters.startDate ?? '',
    endDate: filters.endDate ?? '',
  });
}

export function countActiveAiContextFilters(filters: AIQueryFilterInput): number {
  let count = 0;
  if (filters.preset && filters.preset !== 'last_30_days') count += 1;
  if (filters.teamId) count += 1;
  if (filters.employeeId) count += 1;
  if (filters.customerId) count += 1;
  return count;
}

export function sanitizeMarkdownHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^[\u0000-\u001F\s]*(javascript|data|vbscript):/i.test(trimmed)) {
    return null;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export interface ValidatedChartBlock {
  title: string;
  chartType: 'bar' | 'line';
  xKey: string;
  series: Array<{ dataKey: string; label: string; color: string }>;
  data: Array<Record<string, string | number>>;
}

const DEFAULT_CHART_PALETTE = ['#98272a', '#334155', '#26966a', '#2563eb'];

export function validateChartStructuredBlock(
  block: Extract<AIStructuredBlock, { type: 'chart' }>,
): ValidatedChartBlock | null {
  if (!block || !block.xKey || !Array.isArray(block.series) || !Array.isArray(block.data)) {
    return null;
  }
  const cleanSeries = block.series
    .filter((s) => typeof s.dataKey === 'string' && s.dataKey.trim().length > 0)
    .slice(0, 4)
    .map((s, idx) => ({
      dataKey: s.dataKey,
      label: typeof s.label === 'string' && s.label.trim() ? s.label : s.dataKey,
      color:
        typeof s.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(s.color)
          ? s.color
          : DEFAULT_CHART_PALETTE[idx % DEFAULT_CHART_PALETTE.length]!,
    }));

  if (cleanSeries.length === 0 || block.data.length === 0) {
    return null;
  }

  const cleanData: Array<Record<string, string | number>> = [];
  for (const row of block.data.slice(0, 60)) {
    if (!row || typeof row !== 'object') continue;
    const xVal = row[block.xKey];
    if (typeof xVal !== 'string' && typeof xVal !== 'number') continue;
    const cleanRow: Record<string, string | number> = { [block.xKey]: String(xVal) };
    let hasNumeric = false;
    for (const s of cleanSeries) {
      const n = Number(row[s.dataKey]);
      if (Number.isFinite(n)) {
        cleanRow[s.dataKey] = n;
        hasNumeric = true;
      }
    }
    if (hasNumeric) cleanData.push(cleanRow);
  }

  if (cleanData.length === 0) return null;

  return {
    title: typeof block.title === 'string' && block.title.trim() ? block.title : 'Metric Chart',
    chartType: block.chartType === 'line' ? 'line' : 'bar',
    xKey: block.xKey,
    series: cleanSeries,
    data: cleanData,
  };
}

export function formatContextScopeSummary(params: {
  role: SystemRole;
  filters?: AIQueryFilterInput | null;
  teams?: Array<{ id: string; name: string }>;
  employees?: Array<{ id: string; firstName: string; lastName: string }>;
  customers?: Array<{ id: string; name: string }>;
}): string[] {
  const { role, filters, teams = [], employees = [], customers = [] } = params;
  const parts: string[] = [
    role === SystemRole.TEAM_LEADER ? 'Authorized Team Scope' : 'Organization Scope',
  ];
  const preset = filters?.preset ?? 'last_30_days';
  if (preset === 'custom' && filters?.startDate && filters?.endDate) {
    parts.push(`${filters.startDate} → ${filters.endDate}`);
  } else {
    parts.push(formatAnalyticsPresetLabel(preset));
  }
  if (filters?.teamId) {
    const t = teams.find((item) => item.id === filters.teamId);
    parts.push(t ? `Team: ${t.name}` : 'Filtered Team');
  }
  if (filters?.employeeId) {
    const emp = employees.find((item) => item.id === filters.employeeId);
    parts.push(emp ? `Agent: ${emp.firstName} ${emp.lastName}` : 'Filtered Agent');
  }
  if (filters?.customerId) {
    const cust = customers.find((item) => item.id === filters.customerId);
    parts.push(cust ? `Customer: ${cust.name}` : 'Filtered Customer');
  }
  return parts;
}

export function getSuggestedQuestionGroups(role: SystemRole): SuggestedQuestionGroup[] {
  if (role === SystemRole.TEAM_LEADER) {
    return [
      {
        category: 'Team Execution',
        prompts: [
          {
            title: 'Team Operational Overview',
            prompt: 'How is my team performing overall in attendance, visits, and assignments?',
          },
          {
            title: 'Team Assignment Backlog',
            prompt: 'Summarize my team’s pending, in-progress, and overdue assignments.',
          },
        ],
      },
      {
        category: 'Attendance & Visits',
        prompts: [
          {
            title: 'Incomplete Attendance Logs',
            prompt: 'Which Field Agents on my team have incomplete punch-outs or late attendance?',
          },
          {
            title: 'Visit Verification & Geofence',
            prompt: 'Summarize my team’s visit completion, verification status, and geofence coverage.',
          },
        ],
      },
      {
        category: 'Exceptions & Follow-Ups',
        prompts: [
          {
            title: 'Customer Visit Engagement',
            prompt: 'Which customers had recent visits or open work from my team?',
          },
          {
            title: 'Anomalies & Recommendations',
            prompt: 'Are there open anomalies or recommendations flagged for my team?',
          },
        ],
      },
    ];
  }

  return [
    {
      category: 'Operations & Workforce',
      prompts: [
        {
          title: 'Organization Overview',
          prompt: 'How are Field Agent attendance, visits, and assignments performing overall?',
        },
        {
          title: 'Team Performance Comparison',
          prompt: 'Compare Field Agent attendance rates and visit completion across teams.',
        },
      ],
    },
    {
      category: 'Attendance, Visits & Tasks',
      prompts: [
        {
          title: 'Attendance & Punctuality',
          prompt: 'Summarize Field Agent attendance rate, late arrivals, and incomplete records.',
        },
        {
          title: 'Visit Verification & Geofence',
          prompt: 'Summarize customer visits, verification outcomes, and geofence evaluation coverage.',
        },
        {
          title: 'Assignment Progress',
          prompt: 'Which assignments are overdue or stalled across active teams?',
        },
      ],
    },
    {
      category: 'Customers & Intelligence',
      prompts: [
        {
          title: 'Customer Engagement',
          prompt: 'Which customer sites had the highest visit activity in this period?',
        },
        {
          title: 'Anomalies & Recommendations',
          prompt: 'What open operational anomalies and priority recommendations require review?',
        },
      ],
    },
  ];
}
