import assert from 'node:assert/strict';
import test from 'node:test';
import { SystemRole } from '@tracemind/shared-types';
import {
  countActiveAiContextFilters,
  formatContextScopeSummary,
  getSuggestedQuestionGroups,
  groupConversationsByDate,
  sanitizeMarkdownHref,
  validateAiContextFilters,
  validateChartStructuredBlock,
} from './ask-tracemind-helpers';

test('groupConversationsByDate groups in organization timezone across Today, Yesterday, Previous 7 Days, Older', () => {
  const now = new Date('2026-12-20T04:30:00.000Z'); // Still 2026-12-19 23:30 in America/New_York!
  const conv = (id: string, iso: string) => ({
    id,
    title: id,
    organizationId: 'org-1',
    roleAtCreation: 'ORGANIZATION_ADMIN',
    activeFilters: null,
    lastMessageAt: iso,
    createdAt: iso,
    updatedAt: iso,
  });

  const groups = groupConversationsByDate(
    [
      conv('today-ny', '2026-12-19T18:00:00.000Z'), // 2026-12-19 in NY
      conv('yesterday-ny', '2026-12-18T18:00:00.000Z'), // 2026-12-18 in NY
      conv('week-ny', '2026-12-15T18:00:00.000Z'), // 2026-12-15 in NY
      conv('older-ny', '2026-12-01T18:00:00.000Z'), // 2026-12-01 in NY
    ],
    'America/New_York',
    now,
  );

  assert.deepEqual(
    groups.map((g) => [g.label, g.items.map((i) => i.id)]),
    [
      ['Today', ['today-ny']],
      ['Yesterday', ['yesterday-ny']],
      ['Previous 7 Days', ['week-ny']],
      ['Older', ['older-ny']],
    ],
  );
});

test('sanitizeMarkdownHref blocks javascript:, data:, vbscript:, protocol-relative, and allows safe paths', () => {
  assert.equal(sanitizeMarkdownHref('javascript:alert(1)'), null);
  assert.equal(sanitizeMarkdownHref('  JaVaScRiPt:alert(1)'), null);
  assert.equal(sanitizeMarkdownHref('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeMarkdownHref('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeMarkdownHref('//evil.example/steal'), null);
  assert.equal(sanitizeMarkdownHref('/visits?status=FLAGGED'), '/visits?status=FLAGGED');
  assert.equal(sanitizeMarkdownHref('https://example.com/docs'), 'https://example.com/docs');
});

test('validateAiContextFilters rejects missing, inverted, and >366 day spans', () => {
  assert.equal(validateAiContextFilters({ preset: 'last_30_days' }).valid, true);
  assert.equal(
    validateAiContextFilters({ preset: 'custom', startDate: '2026-12-20', endDate: '2026-12-01' })
      .valid,
    false,
  );
  assert.equal(
    validateAiContextFilters({ preset: 'custom', startDate: '2025-01-01', endDate: '2026-12-20' })
      .valid,
    false,
  );
  assert.equal(countActiveAiContextFilters({ preset: 'today', teamId: 't1' }), 2);
});

test('validateChartStructuredBlock drops malformed or empty charts cleanly', () => {
  const empty = validateChartStructuredBlock({
    type: 'chart',
    chartType: 'bar',
    title: 'Empty Chart',
    xKey: 'name',
    series: [{ dataKey: 'v', label: 'Count' }],
    data: [],
  });
  assert.equal(empty, null);

  const valid = validateChartStructuredBlock({
    type: 'chart',
    chartType: 'bar',
    title: 'Visits by Team',
    xKey: 'name',
    series: [{ dataKey: 'completed', label: 'Completed' }],
    data: [
      { name: 'Team Alpha', completed: 12 },
      { name: 'Team Beta', completed: 8 },
    ],
  });
  assert.ok(valid);
  assert.equal(valid.data.length, 2);
  assert.equal(valid.series[0]?.color, '#98272a');
});

test('getSuggestedQuestionGroups excludes unsupported roles and GPS/financial scoring prompts', () => {
  const oaGroups = getSuggestedQuestionGroups(SystemRole.ORGANIZATION_ADMIN);
  const tlGroups = getSuggestedQuestionGroups(SystemRole.TEAM_LEADER);
  assert.ok(oaGroups.length >= 3);
  assert.ok(tlGroups.length >= 3);
  const allPrompts = [...oaGroups, ...tlGroups].flatMap((g) => g.prompts.map((p) => p.prompt));
  for (const prompt of allPrompts) {
    assert.doesNotMatch(prompt, /payroll|salary|gps route|score employee/i);
  }
  const summary = formatContextScopeSummary({
    role: SystemRole.TEAM_LEADER,
    filters: { preset: 'last_7_days', teamId: 't1' },
    teams: [{ id: 't1', name: 'Alpha Team' }],
  });
  assert.deepEqual(summary, ['Authorized Team Scope', 'Last 7 Days', 'Team: Alpha Team']);
});
