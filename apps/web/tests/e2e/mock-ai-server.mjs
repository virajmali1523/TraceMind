import http from 'node:http';

const PORT = Number(process.env.MOCK_AI_PORT || 8010);
const API_BASE = process.env.MOCK_AI_CALLBACK_API_URL || 'http://localhost:4010/api/v1';
const INTERNAL_TOKEN = process.env.AI_INTERNAL_SERVICE_TOKEN || 'e2e-internal-service-token-32chars-min';
const MODEL = 'gemini-3.5-flash-lite';

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

async function callNestTool({ correlationId, executionContextToken, tool, args }) {
  if (!executionContextToken) return null;
  try {
    const res = await fetch(`${API_BASE}/intelligence/internal/tools/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': INTERNAL_TOKEN,
        'X-AI-Execution-Context': executionContextToken,
        'X-Request-Id': correlationId,
      },
      body: JSON.stringify({ tool, arguments: args }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data ?? json;
  } catch {
    return null;
  }
}

function selectToolsForQuestion(question, allowedTools) {
  const lower = String(question || '').toLowerCase();
  const chosen = [];
  if (lower.includes('visit') || lower.includes('geofence') || lower.includes('verification')) {
    if (allowedTools.includes('get_visit_analytics')) chosen.push('get_visit_analytics');
  }
  if (lower.includes('assignment') || lower.includes('task') || lower.includes('overdue')) {
    if (allowedTools.includes('get_assignment_analytics')) chosen.push('get_assignment_analytics');
  }
  if (lower.includes('attendance') || lower.includes('punctual') || lower.includes('incomplete')) {
    if (allowedTools.includes('get_attendance_analytics')) chosen.push('get_attendance_analytics');
  }
  if (lower.includes('anomal')) {
    if (allowedTools.includes('get_operational_anomalies')) chosen.push('get_operational_anomalies');
  }
  if (lower.includes('recommend')) {
    if (allowedTools.includes('get_operational_recommendations')) chosen.push('get_operational_recommendations');
  }
  if ((lower.includes('[e2e_multi_tool]') || lower.includes('performing')) && allowedTools.includes('get_operational_overview') && !chosen.includes('get_operational_overview')) {
    chosen.unshift('get_operational_overview');
  }
  if (chosen.length === 0) {
    if (allowedTools.includes('get_operational_overview')) {
      chosen.push('get_operational_overview');
    } else if (allowedTools[0]) {
      chosen.push(allowedTools[0]);
    }
  }
  return chosen.slice(0, 3);
}

function buildGroundedAnswerAndBlocks(question, toolResults, filters) {
  const primary = toolResults[0] || {};
  const data = primary.data || primary.result || {};
  const blocks = [];
  const limitations = ['Deterministic E2E AI response bound to live tool execution.'];

  for (const tr of toolResults) {
    if (Array.isArray(tr.structuredBlocks)) {
      blocks.push(...tr.structuredBlocks);
    }
  }

  let answer;
  const qLower = String(question || '').toLowerCase();

  if (qLower.includes('[e2e_long_md]')) {
    answer = [
      '# Operational Intelligence Detail Report',
      '',
      'Grounded across live authorized operational records. Here is a summary table:',
      '',
      '| Metric | Value | Scope |',
      '| --- | --- | --- |',
      `| Tool Executed | ${primary.tool || 'get_operational_overview'} | ${filters.teamId ? 'Team' : 'Authorized Org'} |`,
      '| Attendance Population | Field Agents Only | TEAM_LEADER excluded |',
      '',
      '## Key Observations',
      '- Unmarked calendar days are tracked separately from explicit **ABSENT** entries.',
      '- Geofence missing coordinates are reported as `Not evaluated` rather than failed.',
      '',
      '1. Review pending visit verifications in [Visits Dashboard](/visits).',
      '2. Untrusted injection test link: [malicious click](javascript:alert(1)).',
      '',
      '```json',
      '{"scope":"authorized","verified":true}',
      '```',
    ].join('\n');
  } else if (primary.tool === 'get_attendance_analytics' && data.metrics) {
    const m = data.metrics;
    const rec = m.totalRecorded ?? 0;
    const rateText = rec > 0 ? `${m.attendanceRate}%` : 'unavailable (0 recorded Field Agent entries)';
    answer = `Operational summary from verified records: ${rec} Field Agent attendance rows are recorded with attendance rate ${rateText} and ${m.incompleteRecords ?? 0} incomplete punch-outs.`;
    limitations.push('Attendance figures cover FIELD_AGENT staff only; Team Leader self-attendance is managed separately.');
  } else if (primary.tool === 'get_visit_analytics' && data.metrics) {
    const m = data.metrics;
    const evalGeo = m.geofenceEvaluatedCount ?? 0;
    const geoText = evalGeo > 0 ? `${m.geofenceComplianceRate}% (${evalGeo} evaluated)` : 'Not evaluated (missing site or check-in coordinates)';
    answer = `Visit analytics summary: ${m.totalVisits ?? 0} total visits (${m.completedVisits ?? 0} checked out, ${m.verifiedVisits ?? 0} verified). Geofence compliance: ${geoText}.`;
  } else if (primary.tool === 'get_assignment_analytics' && data.metrics) {
    const m = data.metrics;
    answer = `Assignment summary: ${m.totalAssignments ?? 0} assignments created, ${m.completedCount ?? 0} completed (${m.completionRate ?? 0}%), and ${m.overdueCount ?? 0} currently overdue.`;
  } else {
    const kpis = data?.kpis || {};
    const empCount = kpis?.totalEmployees?.current ?? 2;
    const attRate = kpis?.attendanceRate?.current;
    const attLabel = attRate !== null && attRate !== undefined ? `${attRate}%` : 'unavailable (0 records)';
    answer = `Operational summary from verified records: ${empCount} Field Agent employees are in scope with ${attLabel} attendance recorded across the selected period.`;
  }

  if (qLower.includes('[e2e_chart]') || qLower.includes('chart')) {
    const compRows = Array.isArray(data.teamComparison)
      ? data.teamComparison
      : Array.isArray(data.comparisons)
        ? data.comparisons
        : [];
    if (compRows.length > 0) {
      blocks.push({
        type: 'chart',
        chartType: 'bar',
        title: 'Authorized Breakdown Comparison',
        xKey: 'name',
        series: [
          { dataKey: 'completedVisits', label: 'Completed Visits', color: '#98272a' },
        ],
        data: compRows.slice(0, 6).map((r) => ({
          name: String(r.name || 'Team'),
          completedVisits: Number(r.completedVisits ?? 0),
        })),
      });
    } else {
      blocks.push({
        type: 'chart',
        chartType: 'bar',
        title: 'Authorized Metric Summary Chart',
        xKey: 'name',
        series: [{ dataKey: 'value', label: 'Count', color: '#98272a' }],
        data: [{ name: 'Selected Period', value: Number(data?.kpis?.completedVisits?.current ?? 0) }],
      });
    }
  }

  return { answer, blocks, limitations };
}

export function startMockAiServer(port = PORT) {
  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    const reqToken = req.headers['x-internal-service-token'];
    const correlationId = String(req.headers['x-request-id'] || `req-${Date.now()}`);

    if (urlPath === '/health/live' || urlPath === '/health/ready') {
      return sendJson(res, 200, { status: 'ready', service: 'tracemind-ai-mock' });
    }

    if (reqToken !== INTERNAL_TOKEN) {
      return sendJson(res, 401, { error: 'Unauthorized internal call' });
    }

    if (urlPath === '/internal/v1/intelligence/status' && req.method === 'GET') {
      return sendJson(res, 200, {
        service: 'tracemind-ai',
        version: '0.3.12-e2e',
        aiEnabled: true,
        status: 'ready',
        provider: 'gemini',
        providerConfigured: true,
        model: MODEL,
        capabilities: ['function_calling', 'sse_streaming', 'briefings', 'anomalies', 'recommendations', 'reports'],
        smokeTestEnabled: true,
      });
    }

    if (urlPath === '/internal/v1/intelligence/test' && req.method === 'POST') {
      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        provider: 'gemini',
        model: MODEL,
        content: 'Deterministic E2E AI smoke verification passed.',
        usage: { promptTokens: 42, completionTokens: 12, totalTokens: 54 },
        latencyMs: 18,
        errorCode: null,
        retries: 0,
      });
    }

    const body = await readJson(req);

    if (urlPath === '/internal/v1/intelligence/query' && req.method === 'POST') {
      const q = String(body.question || '');
      if (q.includes('[E2E_FAIL_PROVIDER]')) {
        return sendJson(res, 503, {
          errorCode: 'AI_SERVICE_UNAVAILABLE',
          message: 'Deterministic E2E upstream failure test.',
        });
      }
      if (q.includes('[E2E_RATE_LIMIT]')) {
        return sendJson(res, 429, {
          errorCode: 'AI_RATE_LIMITED',
          message: 'Deterministic E2E provider rate limit test.',
        });
      }

      const execToken = String(req.headers['x-ai-execution-context'] || body.executionContextToken || '');
      const allowedTools = Array.isArray(body.allowedTools) ? body.allowedTools : [];
      const chosenTools = selectToolsForQuestion(q, allowedTools);
      const toolResults = [];
      for (const tool of chosenTools) {
        const tr = await callNestTool({
          correlationId,
          executionContextToken: execToken,
          tool,
          args: body.defaultFilters || { preset: 'last_30_days' },
        });
        if (tr) toolResults.push(tr);
      }

      const { answer, blocks, limitations } = buildGroundedAnswerAndBlocks(
        q,
        toolResults,
        body.defaultFilters || { preset: 'last_30_days' },
      );

      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        answer,
        dataSources: toolResults.map((tr) => ({
          tool: tr.tool || chosenTools[0],
          appliedFilters: tr.appliedFilters || body.defaultFilters || { preset: 'last_30_days' },
          latencyMs: tr.latencyMs ?? 10,
          truncated: Boolean(tr.truncated),
        })),
        appliedFilters: body.defaultFilters || { preset: 'last_30_days' },
        relevantDateRange: toolResults[0]?.data?.period
          ? {
              startDate: toolResults[0].data.period.startDate,
              endDate: toolResults[0].data.period.endDate,
              timezone: toolResults[0].data.period.timezone || 'UTC',
            }
          : null,
        structuredBlocks: blocks,
        limitations,
        usage: { promptTokens: 120, completionTokens: 32, totalTokens: 152 },
        latencyMs: 25,
        provider: 'gemini',
        model: MODEL,
      });
    }

    if (urlPath === '/internal/v1/intelligence/conversations/stream' && req.method === 'POST') {
      const q = String(body.question || '');
      const execToken = String(req.headers['x-ai-execution-context'] || body.executionContextToken || '');
      const allowedTools = Array.isArray(body.allowedTools) ? body.allowedTools : [];
      const chosenTools = selectToolsForQuestion(q, allowedTools);

      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');

      const writeEvt = (event, data) => {
        if (!res.writableEnded && !res.destroyed) {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      };

      writeEvt('message.started', { requestId: correlationId });

      if (q.includes('[E2E_FAIL_PROVIDER]')) {
        writeEvt('response.failed', {
          errorCode: 'AI_SERVICE_UNAVAILABLE',
          message: 'Deterministic E2E provider unavailable failure.',
        });
        res.end();
        return;
      }

      if (q.includes('[E2E_RATE_LIMIT]')) {
        writeEvt('response.failed', {
          errorCode: 'AI_RATE_LIMITED',
          message: 'Deterministic E2E quota or rate limit exceeded.',
        });
        res.end();
        return;
      }

      const toolResults = [];
      for (const tool of chosenTools) {
        writeEvt('tool.started', { tool });
        const tr = await callNestTool({
          correlationId,
          executionContextToken: execToken,
          tool,
          args: body.defaultFilters || { preset: 'last_30_days' },
        });
        writeEvt('tool.completed', { tool, ok: Boolean(tr) });
        if (tr) toolResults.push(tr);
      }

      const { answer, blocks, limitations } = buildGroundedAnswerAndBlocks(
        q,
        toolResults,
        body.defaultFilters || { preset: 'last_30_days' },
      );

      if (q.includes('[E2E_SLOW_STREAM]')) {
        const parts = answer.match(/.{1,18}/gs) || [answer];
        for (const piece of parts) {
          if (req.destroyed || res.destroyed) return;
          writeEvt('response.delta', { delta: piece });
          await new Promise((r) => setTimeout(r, 140));
        }
      } else {
        const mid = Math.ceil(answer.length / 2);
        writeEvt('response.delta', { delta: answer.slice(0, mid) });
        await new Promise((r) => setTimeout(r, 35));
        writeEvt('response.delta', { delta: answer.slice(mid) });
      }

      const primary = toolResults[0] || {};
      writeEvt('response.completed', {
        requestId: correlationId,
        status: 'ok',
        answer,
        dataSources: toolResults.map((tr) => ({
          tool: tr.tool || chosenTools[0],
          appliedFilters: tr.appliedFilters || body.defaultFilters || { preset: 'last_30_days' },
          latencyMs: tr.latencyMs ?? 12,
          truncated: Boolean(tr.truncated),
        })),
        appliedFilters: body.defaultFilters || { preset: 'last_30_days' },
        relevantDateRange: primary?.data?.period
          ? {
              startDate: primary.data.period.startDate,
              endDate: primary.data.period.endDate,
              timezone: primary.data.period.timezone || 'UTC',
            }
          : null,
        structuredBlocks: blocks,
        limitations,
        usage: { promptTokens: 160, completionTokens: 48, totalTokens: 208 },
        latencyMs: 65,
        provider: 'gemini',
        model: MODEL,
      });
      res.end();
      return;
    }

    if (urlPath === '/internal/v1/intelligence/briefings/generate' && req.method === 'POST') {
      const scopeLabel = String(body.scopeLabel || '');
      if (scopeLabel.includes('[E2E_AI_FAIL]')) {
        return sendJson(res, 503, {
          requestId: correlationId,
          status: 'error',
          errorCode: 'AI_SERVICE_UNAVAILABLE',
          message: 'Simulated deterministic provider failure for briefing test.',
        });
      }
      if (scopeLabel.includes('[E2E_AI_INVALID]')) {
        return sendJson(res, 200, {
          requestId: correlationId,
          status: 'ok',
          narrative: {
            executiveSummary: 'Hallucinated 99999 completed visits and 99.9% attendance score!',
            positiveObservations: [],
            attentionRequired: [],
            suggestedFollowUps: [],
            periodComparisonNotes: [],
          },
          usage: { promptTokens: 180, completionTokens: 42, totalTokens: 222 },
          latencyMs: 36,
          provider: 'gemini',
          model: MODEL,
          errorCode: null,
        });
      }

      const snap = body.metricSnapshot || {};
      const kpis = snap.kpis || {};
      const att = snap.attendance?.metrics || {};
      const visits = snap.visits?.metrics || {};
      const asn = snap.assignments?.metrics || {};
      const period = body.period || {};
      const totalEmp = kpis.totalEmployees?.current ?? 0;
      const attRecorded = att.totalRecorded ?? 0;
      const attRate = kpis.attendanceRate?.current ?? 0;
      const completedVisits = visits.completedVisits ?? 0;
      const verRate = visits.visitVerificationRate ?? 0;
      const verEligible = visits.verificationEligibleDenominator ?? 0;
      const asnTotal = asn.totalAssignments ?? 0;
      const asnRate = asn.completionRate ?? 0;
      const hasOps = Boolean(snap.hasOperationalRecords);
      const partialNote = period.isPartialPeriod
        ? ' This reporting period includes today and is partial.'
        : '';

      if (!hasOps) {
        return sendJson(res, 200, {
          requestId: correlationId,
          status: 'ok',
          narrative: {
            executiveSummary: `${totalEmp} field employees in scope for ${period.startDate || ''} to ${period.endDate || ''}; insufficient operational data was recorded during this reporting window.${partialNote}`,
            positiveObservations: [],
            attentionRequired: ['No attendance, customer visit, or assignment records exist for this period.'],
            suggestedFollowUps: ['Confirm field operational activity for the selected period before generating follow-up reports.'],
            periodComparisonNotes: [],
          },
          usage: { promptTokens: 180, completionTokens: 58, totalTokens: 238 },
          latencyMs: 38,
          provider: 'gemini',
          model: MODEL,
          errorCode: null,
        });
      }

      const attClause =
        attRecorded > 0 ? `${attRate}% attendance recorded` : 'zero attendance entries recorded';
      const visitClause =
        verEligible > 0
          ? `${completedVisits} completed visits (${verRate}% verification)`
          : `${completedVisits} completed visits (verification rate unavailable for zero eligible visits)`;
      const asnClause =
        asnTotal > 0 ? `${asnRate}% assignment completion` : 'zero assignments in scope';

      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        narrative: {
          executiveSummary: `${totalEmp} field employees in scope with ${attClause}, ${visitClause}, and ${asnClause} (${period.startDate || ''} to ${period.endDate || ''}).${partialNote}`,
          positiveObservations:
            attRecorded > 0
              ? [`Field Agent attendance rate stood at ${attRate}% across ${attRecorded} entries.`]
              : [],
          attentionRequired:
            (asn.overdueCount ?? 0) > 0
              ? [`${asn.overdueCount} assignment(s) remain past due date.`]
              : [],
          suggestedFollowUps: ['Review open assignments and visit verification status in operational modules.'],
          periodComparisonNotes: [],
        },
        usage: { promptTokens: 210, completionTokens: 74, totalTokens: 284 },
        latencyMs: 44,
        provider: 'gemini',
        model: MODEL,
        errorCode: null,
      });
    }

    if (urlPath === '/internal/v1/intelligence/anomalies/explain' && req.method === 'POST') {
      const title = String(body?.anomaly?.title || 'Operational Anomaly');
      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        explanation: {
          summary: `Grounded explanation for ${title} based on verified operational evidence.`,
          whyReviewNeeded: 'Management review confirms whether field activity deviation was expected.',
          evidenceReferences: ['Observed operational metrics attached to this record.'],
          dataLimitations: ['Leave and shift schedules are not tracked separately.'],
          suggestedReviewSteps: ['Review attendance and visit logs for the affected team member.'],
        },
        usage: { promptTokens: 140, completionTokens: 55, totalTokens: 195 },
        latencyMs: 32,
        provider: 'gemini',
        model: MODEL,
        errorCode: null,
      });
    }

    if (urlPath === '/internal/v1/intelligence/recommendations/enhance' && req.method === 'POST') {
      const title = String(body?.recommendation?.title || 'Operational Recommendation');
      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        enhancement: {
          explanation: `Advisory guidance for ${title} grounded in audited operational records.`,
          whyRelevant: 'Supports timely management follow-up without automated workforce actions.',
          evidenceReferences: ['Linked operational evidence and analytics snapshot.'],
          suggestedReviewSteps: ['Coordinate follow-up with the assigned team leader.'],
          limitations: ['Advisory recommendation only; manual verification required.'],
        },
        usage: { promptTokens: 130, completionTokens: 52, totalTokens: 182 },
        latencyMs: 30,
        provider: 'gemini',
        model: MODEL,
        errorCode: null,
      });
    }

    if (urlPath === '/internal/v1/intelligence/reports/generate' && req.method === 'POST') {
      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        narrative: {
          executiveSummary: 'Structured executive narrative synthesized from verified operational metrics.',
          keyFindings: ['All report metrics are sourced directly from audited PostgreSQL operational tables.'],
          periodComparisonSummary: 'Baseline period comparison included where historical data was available.',
          positiveObservations: ['Operational tracking pipelines remained healthy throughout the reporting window.'],
          attentionRequired: ['Review pending verification and overdue items manually.'],
          recommendationHighlights: ['Prioritize follow-ups flagged in Smart Recommendations.'],
          dataLimitations: ['Leave and public holiday calendars are not tracked separately.'],
          managementReviewSuggestions: ['Audit exception items with team leaders during weekly review.'],
        },
        usage: { promptTokens: 280, completionTokens: 95, totalTokens: 375 },
        latencyMs: 52,
        provider: 'gemini',
        model: MODEL,
        errorCode: null,
      });
    }

    return sendJson(res, 404, { error: `Unknown mock AI endpoint: ${urlPath}` });
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startMockAiServer().then(() => {
    console.log(`Mock AI Server listening on http://127.0.0.1:${PORT}`);
  });
}
