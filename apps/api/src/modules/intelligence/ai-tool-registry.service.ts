import {
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AIQueryFilterInput,
  AIToolName,
  AuthenticatedUser,
  PERMISSIONS,
  PermissionCode,
  SystemRole,
} from '@tracemind/shared-types';
import { z } from 'zod';
import { AnalyticsService } from '../analytics/analytics.service';
import { ANALYTICS_PRESETS, AnalyticsQueryDto } from '../analytics/dto/analytics-query.dto';
import { AIAnomalyService } from './ai-anomaly.service';
import { AIRecommendationService } from './ai-recommendation.service';
import { AIReportService } from './ai-report.service';
import {
  buildStructuredBlocksFromToolResult,
  type AIToolDetailLevel,
  sanitizeToolOutput,
} from './ai-tool-sanitizer';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}(T.*)?$/;

const baseAnalyticsArgsSchema = z
  .object({
    preset: z.enum(ANALYTICS_PRESETS as [string, ...string[]]).optional(),
    startDate: z.string().regex(DATE_KEY_RE, 'startDate must be YYYY-MM-DD').optional(),
    endDate: z.string().regex(DATE_KEY_RE, 'endDate must be YYYY-MM-DD').optional(),
    organizationId: z.string().uuid('organizationId must be a valid UUID').optional(),
    teamId: z.string().uuid('teamId must be a valid UUID').optional(),
    employeeId: z.string().uuid('employeeId must be a valid UUID').optional(),
    customerId: z.string().uuid('customerId must be a valid UUID').optional(),
    detailLevel: z.enum(['summary', 'detailed']).optional(),
  })
  .strict();

const availableFiltersArgsSchema = baseAnalyticsArgsSchema
  .extend({
    search: z.string().trim().max(80).optional(),
    limit: z.coerce.number().int().min(1).max(25).optional(),
  })
  .strict();

export interface AIToolDefinition {
  name: AIToolName;
  description: string;
  allowedRoles: readonly SystemRole[];
  requiredPermissions: readonly PermissionCode[];
  argsSchema: z.ZodTypeAny;
  maxResponseBytes: number;
  timeoutMs: number;
}

export interface AIToolExecutionResult {
  tool: AIToolName;
  appliedFilters: AIQueryFilterInput;
  data: Record<string, unknown>;
  structuredBlocks?: unknown[];
  truncated: boolean;
  latencyMs: number;
}

@Injectable()
export class AIToolRegistryService {
  private readonly logger = new Logger(AIToolRegistryService.name);
  private readonly tools: ReadonlyMap<AIToolName, AIToolDefinition>;

  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly configService: ConfigService,
    @Optional() private readonly anomalyService?: AIAnomalyService,
    @Optional() private readonly recommendationService?: AIRecommendationService,
    @Optional() private readonly reportService?: AIReportService,
  ) {
    const defaultMaxBytes = this.configService.get<number>(
      'intelligence.maxToolResponseBytes',
      16384,
    );
    const defaultTimeoutMs = this.configService.get<number>('intelligence.toolTimeoutMs', 8000);

    const webManagerRoles = [
      SystemRole.SUPER_ADMIN,
      SystemRole.ORGANIZATION_ADMIN,
      SystemRole.TEAM_LEADER,
    ] as const;

    const definitions: AIToolDefinition[] = [
      {
        name: 'get_operational_overview',
        description:
          'Retrieve authorized executive overview KPIs, trends, verification distribution, and period comparisons.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_attendance_analytics',
        description:
          'Retrieve attendance counts, attendance rates, punctuality, recorded working duration, incomplete records, and authorized team or employee breakdowns.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [
          PERMISSIONS.INTELLIGENCE_READ,
          PERMISSIONS.ANALYTICS_READ,
          PERMISSIONS.ATTENDANCE_READ,
        ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_visit_analytics',
        description:
          'Retrieve customer visit counts, completion rates, verification statuses, geofence compliance, visit duration, and authorized breakdowns.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [
          PERMISSIONS.INTELLIGENCE_READ,
          PERMISSIONS.ANALYTICS_READ,
          PERMISSIONS.VISITS_READ,
        ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_assignment_analytics',
        description:
          'Retrieve assignment status distribution, completion rates, overdue counts, priority distribution, and authorized breakdowns.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [
          PERMISSIONS.INTELLIGENCE_READ,
          PERMISSIONS.ANALYTICS_READ,
          PERMISSIONS.ASSIGNMENTS_READ,
        ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_workforce_performance',
        description:
          'Retrieve measurable employee and team operational performance indicators without fabricated scores.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [
          PERMISSIONS.INTELLIGENCE_READ,
          PERMISSIONS.ANALYTICS_READ,
          PERMISSIONS.USERS_READ,
        ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_customer_analytics',
        description:
          'Retrieve authorized customer engagement, visit frequency, and assignment completion metrics.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [
          PERMISSIONS.INTELLIGENCE_READ,
          PERMISSIONS.ANALYTICS_READ,
          PERMISSIONS.CUSTOMERS_READ,
        ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_platform_analytics',
        description:
          'Retrieve platform-wide organization counts, growth, and cross-organization comparisons (Super Admin only).',
        allowedRoles: [SystemRole.SUPER_ADMIN],
        requiredPermissions: [PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.PLATFORM_ANALYTICS_READ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_available_filters',
        description:
          'Retrieve bounded authorized organization, team, employee, and customer filter options to resolve names to IDs.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ],
        argsSchema: availableFiltersArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_operational_anomalies',
        description:
          'Retrieve read-only detected operational anomalies, severity counts, review statuses, and non-sensitive evidence summaries within authorized scope.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_operational_recommendations',
        description:
          'Retrieve read-only advisory management recommendations, deterministic priorities, bound metric evidence references, and review statuses within authorized scope.',
        allowedRoles: webManagerRoles,
        requiredPermissions: [PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
      {
        name: 'get_intelligence_report_summary',
        description:
          'Retrieve read-only summaries, KPI comparisons, and findings from recently generated authorized operational reports (never raw export files).',
        allowedRoles: webManagerRoles,
        requiredPermissions: [PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ],
        argsSchema: baseAnalyticsArgsSchema,
        maxResponseBytes: defaultMaxBytes,
        timeoutMs: defaultTimeoutMs,
      },
    ];

    this.tools = new Map(definitions.map((tool) => [tool.name, tool]));
  }

  getAllowedToolNamesForUser(actor: AuthenticatedUser): AIToolName[] {
    if (actor.role === SystemRole.FIELD_AGENT || actor.platform !== 'web') {
      return [];
    }

    const allowed: AIToolName[] = [];
    for (const tool of this.tools.values()) {
      if (this.canActorAccessTool(actor, tool)) {
        allowed.push(tool.name);
      }
    }
    return allowed;
  }

  async executeTool(params: {
    actor: AuthenticatedUser;
    toolName: string;
    rawArguments: Record<string, unknown>;
    defaultFilters?: AIQueryFilterInput;
    requestId: string;
  }): Promise<AIToolExecutionResult> {
    const startedAt = Date.now();
    const { actor, toolName, rawArguments, defaultFilters, requestId } = params;

    const tool = this.tools.get(toolName as AIToolName);
    if (!tool) {
      throw new BadRequestException({
        code: 'AI_UNKNOWN_TOOL',
        message: `Tool '${toolName}' is not registered in the allowlist.`,
      });
    }

    if (actor.role === SystemRole.FIELD_AGENT) {
      throw new ForbiddenException('Employees do not have access to AI operational tools.');
    }

    if (!this.canActorAccessTool(actor, tool)) {
      throw new ForbiddenException(
        `Role '${actor.role}' is not authorized to invoke tool '${tool.name}'.`,
      );
    }

    const parsedArgs = tool.argsSchema.safeParse(rawArguments ?? {});
    if (!parsedArgs.success) {
      throw new BadRequestException({
        code: 'AI_INVALID_TOOL_ARGUMENTS',
        message: `Invalid arguments for tool '${tool.name}'.`,
        details: parsedArgs.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      });
    }

    const args = parsedArgs.data as Record<string, unknown>;
    const mergedQuery = this.buildScopedAnalyticsQuery(actor, args, defaultFilters);

    const rawResult = await this.runWithTimeout(
      () => this.dispatchTool(tool.name, actor, mergedQuery, args),
      tool.timeoutMs,
      tool.name,
    );

    const sanitized = sanitizeToolOutput({
      tool: tool.name,
      actorRole: actor.role,
      raw: rawResult,
      maxBytes: tool.maxResponseBytes,
      detailLevel:
        args.detailLevel === 'detailed' ? ('detailed' as AIToolDetailLevel) : 'summary',
    });
    const structuredBlocks = buildStructuredBlocksFromToolResult(tool.name, sanitized.data);

    const latencyMs = Date.now() - startedAt;
    this.logger.log({
      msg: 'Executed authorized AI analytics tool',
      requestId,
      tool: tool.name,
      role: actor.role,
      latencyMs,
      truncated: sanitized.truncated,
    });

    return {
      tool: tool.name,
      appliedFilters: {
        preset: mergedQuery.preset,
        ...(mergedQuery.startDate ? { startDate: mergedQuery.startDate } : {}),
        ...(mergedQuery.endDate ? { endDate: mergedQuery.endDate } : {}),
        ...(mergedQuery.organizationId ? { organizationId: mergedQuery.organizationId } : {}),
        ...(mergedQuery.teamId ? { teamId: mergedQuery.teamId } : {}),
        ...(mergedQuery.employeeId ? { employeeId: mergedQuery.employeeId } : {}),
        ...(mergedQuery.customerId ? { customerId: mergedQuery.customerId } : {}),
      },
      data: sanitized.data,
      structuredBlocks,
      truncated: sanitized.truncated,
      latencyMs,
    };
  }

  private canActorAccessTool(actor: AuthenticatedUser, tool: AIToolDefinition): boolean {
    if (!tool.allowedRoles.includes(actor.role)) {
      return false;
    }
    if (actor.role === SystemRole.SUPER_ADMIN) {
      return true;
    }
    return tool.requiredPermissions.every((perm) => actor.permissions.includes(perm));
  }

  private buildScopedAnalyticsQuery(
    actor: AuthenticatedUser,
    args: Record<string, unknown>,
    defaultFilters?: AIQueryFilterInput,
  ): AnalyticsQueryDto {
    const requestedOrgId =
      (args.organizationId as string | undefined) ?? defaultFilters?.organizationId;

    if (
      actor.role !== SystemRole.SUPER_ADMIN &&
      requestedOrgId &&
      requestedOrgId !== actor.organizationId
    ) {
      throw new ForbiddenException('Cross-organization AI analytics access is denied');
    }

    const scopedOrganizationId =
      actor.role === SystemRole.SUPER_ADMIN
        ? requestedOrgId
        : (actor.organizationId ?? undefined);

    const preset =
      (args.preset as AnalyticsQueryDto['preset'] | undefined) ??
      defaultFilters?.preset ??
      'last_30_days';

    return {
      preset,
      startDate: (args.startDate as string | undefined) ?? defaultFilters?.startDate,
      endDate: (args.endDate as string | undefined) ?? defaultFilters?.endDate,
      organizationId: scopedOrganizationId,
      teamId: (args.teamId as string | undefined) ?? defaultFilters?.teamId,
      employeeId: (args.employeeId as string | undefined) ?? defaultFilters?.employeeId,
      customerId: (args.customerId as string | undefined) ?? defaultFilters?.customerId,
    };
  }

  private async dispatchTool(
    tool: AIToolName,
    actor: AuthenticatedUser,
    query: AnalyticsQueryDto,
    rawArgs: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    switch (tool) {
      case 'get_operational_overview':
        return (await this.analyticsService.getExecutiveOverview(actor, query)) as unknown as Record<
          string,
          unknown
        >;
      case 'get_attendance_analytics':
        return (await this.analyticsService.getAttendanceAnalytics(
          actor,
          query,
        )) as unknown as Record<string, unknown>;
      case 'get_visit_analytics':
        return (await this.analyticsService.getVisitAnalytics(actor, query)) as unknown as Record<
          string,
          unknown
        >;
      case 'get_assignment_analytics':
        return (await this.analyticsService.getAssignmentAnalytics(
          actor,
          query,
        )) as unknown as Record<string, unknown>;
      case 'get_workforce_performance':
        return (await this.analyticsService.getWorkforcePerformance(
          actor,
          query,
        )) as unknown as Record<string, unknown>;
      case 'get_customer_analytics':
        return (await this.analyticsService.getCustomerAnalytics(actor, query)) as unknown as Record<
          string,
          unknown
        >;
      case 'get_platform_analytics':
        return (await this.analyticsService.getPlatformAnalytics(actor, query)) as unknown as Record<
          string,
          unknown
        >;
      case 'get_available_filters':
        return this.executeBoundedFilters(actor, query, rawArgs);
      case 'get_operational_anomalies': {
        if (!this.anomalyService) {
          return {
            overview: { totalAnomalies: 0, openCount: 0, highSeverityOpenCount: 0 },
            items: [],
            total: 0,
          };
        }
        const [overview, list] = await Promise.all([
          this.anomalyService.getOverview(actor, {
            organizationId: query.organizationId,
            teamId: query.teamId,
            days: 30,
          }),
          this.anomalyService.listAnomalies(actor, {
            page: 1,
            limit: 12,
            organizationId: query.organizationId,
            teamId: query.teamId,
            employeeId: query.employeeId,
            startDate: query.startDate,
            endDate: query.endDate,
            sortBy: 'lastDetectedAt',
            sortOrder: 'desc',
          }),
        ]);
        return {
          overview,
          items: list.items,
          total: list.meta.total,
        };
      }
      case 'get_operational_recommendations': {
        if (!this.recommendationService) {
          return {
            overview: { totalRecommendations: 0, openCount: 0, highPriorityOpenCount: 0 },
            items: [],
            total: 0,
          };
        }
        const [overview, list] = await Promise.all([
          this.recommendationService.getOverview(actor, {
            organizationId: query.organizationId,
            teamId: query.teamId,
          }),
          this.recommendationService.listRecommendations(actor, {
            page: 1,
            limit: 12,
            organizationId: query.organizationId,
            teamId: query.teamId,
            startDate: query.startDate,
            endDate: query.endDate,
            sortBy: 'lastEvaluatedAt',
            sortOrder: 'desc',
          }),
        ]);
        return {
          overview,
          items: list.items,
          total: list.meta.total,
        };
      }
      case 'get_intelligence_report_summary': {
        if (!this.reportService) {
          return { items: [], total: 0 };
        }
        const list = await this.reportService.listReportNarrativeSummaries(actor, {
          page: 1,
          limit: 5,
          generationStatus: 'COMPLETED',
          organizationId: query.organizationId,
          teamId: query.teamId,
        });
        return {
          items: list.items.map((rep) => ({
            id: rep.id,
            reportType: rep.reportType,
            scopeType: rep.scopeType,
            title: rep.title,
            periodStartKey: rep.periodStartKey,
            periodEndKey: rep.periodEndKey,
            timezone: rep.timezone,
            generationStatus: rep.generationStatus,
            generatedAt: rep.generatedAt,
            executiveSummary: rep.narrativeContent?.executiveSummary ?? null,
            keyFindings: rep.narrativeContent?.keyFindings ?? [],
            kpis: (rep.reportSnapshot?.kpis as Record<string, unknown> | undefined) ?? null,
            limitations: rep.limitations,
          })),
          total: list.meta.total,
        };
      }
    }
  }

  private async executeBoundedFilters(
    actor: AuthenticatedUser,
    query: AnalyticsQueryDto,
    rawArgs: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const raw = await this.analyticsService.getFilterOptions(actor, query);
    const search = typeof rawArgs.search === 'string' ? rawArgs.search.toLowerCase().trim() : '';
    const limit = typeof rawArgs.limit === 'number' ? rawArgs.limit : 15;

    const filterBySearch = <T extends Record<string, unknown>>(items: T[], keys: string[]): T[] => {
      if (!search) return items;
      return items.filter((item) =>
        keys.some((k) => {
          const val = item[k];
          return typeof val === 'string' && val.toLowerCase().includes(search);
        }),
      );
    };

    const orgsAll = filterBySearch(
      raw.organizations.map((o) => ({ id: o.id, name: o.name, isActive: o.isActive })),
      ['name'],
    );
    const teamsAll = filterBySearch(
      raw.teams.map((t) => ({ id: t.id, organizationId: t.organizationId, name: t.name })),
      ['name'],
    );
    const employeesAll = filterBySearch(
      raw.employees.map((e) => ({
        id: e.id,
        organizationId: e.organizationId,
        name: `${e.firstName} ${e.lastName}`.trim(),
        employeeCode: e.employeeCode ?? null,
      })),
      ['name', 'employeeCode'],
    );
    const customersAll = filterBySearch(
      raw.customers.map((c) => ({
        id: c.id,
        organizationId: c.organizationId,
        name: c.name,
        city: c.city ?? null,
      })),
      ['name', 'city'],
    );

    const organizations = orgsAll.slice(0, limit);
    const teams = teamsAll.slice(0, limit);
    const employees = employeesAll.slice(0, limit);
    const customers = customersAll.slice(0, limit);

    return {
      organizations,
      teams,
      employees,
      customers,
      counts: {
        organizations: orgsAll.length,
        teams: teamsAll.length,
        employees: employeesAll.length,
        customers: customersAll.length,
      },
      truncated:
        orgsAll.length > limit ||
        teamsAll.length > limit ||
        employeesAll.length > limit ||
        customersAll.length > limit,
    };
  }

  private async runWithTimeout<T>(
    fn: () => Promise<T>,
    timeoutMs: number,
    toolName: AIToolName,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        fn(),
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new GatewayTimeoutException({
                code: 'AI_TOOL_TIMEOUT',
                message: `Tool '${toolName}' exceeded execution timeout of ${timeoutMs}ms.`,
              }),
            );
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
