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
        version: '0.3.7-e2e',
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
      const execToken = String(req.headers['x-ai-execution-context'] || body.executionContextToken || '');
      const allowedTools = Array.isArray(body.allowedTools) ? body.allowedTools : [];
      const chosenTool = allowedTools.includes('get_operational_overview')
        ? 'get_operational_overview'
        : allowedTools[0] || 'get_operational_overview';
      const toolResult = await callNestTool({
        correlationId,
        executionContextToken: execToken,
        tool: chosenTool,
        args: body.defaultFilters || { preset: 'last_30_days' },
      });
      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        answer: 'Operational summary grounded in live tool execution.',
        dataSources: [
          {
            tool: chosenTool,
            appliedFilters: body.defaultFilters || { preset: 'last_30_days' },
            latencyMs: toolResult?.latencyMs ?? 10,
            truncated: false,
          },
        ],
        appliedFilters: body.defaultFilters || { preset: 'last_30_days' },
        relevantDateRange: toolResult?.dateRange ?? null,
        structuredBlocks: [],
        limitations: [],
        usage: { promptTokens: 120, completionTokens: 32, totalTokens: 152 },
        latencyMs: 25,
        provider: 'gemini',
        model: MODEL,
      });
    }

    if (urlPath === '/internal/v1/intelligence/conversations/stream' && req.method === 'POST') {
      const execToken = String(req.headers['x-ai-execution-context'] || body.executionContextToken || '');
      const allowedTools = Array.isArray(body.allowedTools) ? body.allowedTools : [];
      const chosenTool = allowedTools.includes('get_operational_overview')
        ? 'get_operational_overview'
        : allowedTools[0] || 'get_operational_overview';

      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');

      const writeEvt = (event, data) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      writeEvt('message.started', { requestId: correlationId });
      writeEvt('tool.started', { tool: chosenTool });

      const toolResult = await callNestTool({
        correlationId,
        executionContextToken: execToken,
        tool: chosenTool,
        args: body.defaultFilters || { preset: 'last_30_days' },
      });

      writeEvt('tool.completed', { tool: chosenTool, ok: Boolean(toolResult) });

      const kpis = toolResult?.result?.kpis || toolResult?.kpis || {};
      const empCount = kpis?.totalEmployees?.current ?? 2;
      const attRate = kpis?.attendanceRate?.current ?? 100;
      const chunk1 = `Operational summary from verified records: ${empCount} employees are in scope `;
      const chunk2 = `with ${attRate}% attendance recorded across the selected period.`;

      writeEvt('response.delta', { delta: chunk1 });
      await new Promise((r) => setTimeout(r, 40));
      writeEvt('response.delta', { delta: chunk2 });

      writeEvt('response.completed', {
        requestId: correlationId,
        status: 'ok',
        answer: `${chunk1}${chunk2}`,
        dataSources: [
          {
            tool: chosenTool,
            appliedFilters: body.defaultFilters || { preset: 'last_30_days' },
            latencyMs: toolResult?.latencyMs ?? 12,
            truncated: false,
          },
        ],
        appliedFilters: body.defaultFilters || { preset: 'last_30_days' },
        relevantDateRange: toolResult?.dateRange ?? null,
        structuredBlocks: [],
        limitations: ['Deterministic E2E AI response bound to live tool execution.'],
        usage: { promptTokens: 160, completionTokens: 48, totalTokens: 208 },
        latencyMs: 65,
        provider: 'gemini',
        model: MODEL,
      });
      res.end();
      return;
    }

    if (urlPath === '/internal/v1/intelligence/briefings/generate' && req.method === 'POST') {
      const snap = body.metricSnapshot || {};
      const kpis = snap.kpis || {};
      const totalEmp = kpis.totalEmployees?.current ?? 0;
      const attRate = kpis.attendanceRate?.current ?? 0;
      return sendJson(res, 200, {
        requestId: correlationId,
        status: 'ok',
        narrative: {
          executiveSummary: `${totalEmp} field employees in scope with ${attRate}% attendance recorded.`,
          positiveObservations: [`Attendance stood at ${attRate}% for active team members.`],
          attentionRequired: [],
          suggestedFollowUps: ['Review open assignments and visit verification status.'],
          periodComparisonNotes: [],
        },
        usage: { promptTokens: 210, completionTokens: 70, totalTokens: 280 },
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
