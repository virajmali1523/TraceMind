import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthenticatedUser, PERMISSIONS, SystemRole } from '@tracemind/shared-types';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { RequirePermissions } from '@/common/decorators/permissions.decorator';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AIAnomalyService } from './ai-anomaly.service';
import { AIBriefingService } from './ai-briefing.service';
import { AIConversationService } from './ai-conversation.service';
import { AIRecommendationService } from './ai-recommendation.service';
import { AIReportService } from './ai-report.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';
import {
  AnomalyOverviewQueryDto,
  ExplainAnomalyDto,
  ListAnomaliesQueryDto,
  ListAnomalyRulesQueryDto,
  TriggerAnomalyDetectionDto,
  UpdateAnomalyRuleDto,
  UpdateAnomalyStatusDto,
} from './dto/anomalies.dto';
import {
  CreateBriefingScheduleDto,
  GenerateBriefingDto,
  ListBriefingsQueryDto,
  UpdateBriefingScheduleDto,
} from './dto/briefings.dto';
import {
  CreateConversationDto,
  ListConversationsQueryDto,
  ListMessagesQueryDto,
  RegenerateMessageDto,
  SendConversationMessageDto,
  UpdateConversationDto,
} from './dto/conversation.dto';
import {
  EnhanceRecommendationDto,
  ListRecommendationsQueryDto,
  RecommendationOverviewQueryDto,
  TriggerRecommendationGenerationDto,
  UpdateRecommendationStatusDto,
} from './dto/recommendations.dto';
import {
  CreateReportScheduleDto,
  ExportReportDto,
  GenerateReportDto,
  ListReportsQueryDto,
  UpdateReportScheduleDto,
} from './dto/reports.dto';
import { IntelligenceQueryDto } from './dto/intelligence-query.dto';
import { IntelligenceService } from './intelligence.service';

@ApiTags('Intelligence')
@ApiBearerAuth()
@AllowPlatforms('web')
@Controller({ path: 'intelligence', version: '1' })
export class IntelligenceController {
  constructor(
    private readonly intelligenceService: IntelligenceService,
    private readonly conversationService: AIConversationService,
    private readonly briefingService: AIBriefingService,
    private readonly anomalyService: AIAnomalyService,
    private readonly recommendationService: AIRecommendationService,
    private readonly reportService: AIReportService,
    private readonly usageQuotaService: AIUsageQuotaService,
  ) {}

  @Get('admin/overview')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ)
  @ApiOperation({
    summary: 'Get platform or organization AI availability, usage quotas, fallbacks, and queue health',
  })
  getAdminOverview(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('organizationId', new ParseUUIDPipe({ optional: true })) organizationId?: string,
    @Query('days') daysRaw?: string,
  ) {
    const days = daysRaw ? Number(daysRaw) : undefined;
    return this.usageQuotaService.getAdminOverview({
      actor,
      organizationId,
      ...(days && Number.isFinite(days) ? { days } : {}),
    });
  }

  @Get('status')
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ)
  @ApiOperation({
    summary: 'Inspect AI Intelligence infrastructure status',
    description:
      'Returns tenant-safe availability status. Technical diagnostics are included only for SUPER_ADMIN.',
  })
  async getStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request & { id?: string },
  ) {
    const requestId = this.resolveRequestId(request);
    return this.intelligenceService.getStatus({
      organizationId: user.organizationId,
      role: user.role,
      requestId,
    });
  }

  @Post('query')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiBody({ type: IntelligenceQueryDto })
  @ApiOperation({
    summary: 'Run a read-only, tool-grounded operational analytics query',
    description:
      'Routes single-turn operational questions through Gemini function calling backed strictly by authorized role-scoped analytics tools.',
  })
  async queryOperations(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: IntelligenceQueryDto,
    @Req() request: Request & { id?: string },
  ) {
    const requestId = this.resolveRequestId(request);
    return this.intelligenceService.queryOperations({
      actor,
      dto: body,
      requestId,
    });
  }

  @Post('smoke-test')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ)
  @ApiOperation({
    summary: 'Execute controlled AI infrastructure smoke test (SUPER_ADMIN only)',
  })
  async runSmokeTest(@Req() request: Request & { id?: string }) {
    return this.intelligenceService.runSmokeTest(this.resolveRequestId(request));
  }

  // ============================================================================
  // ASK TRACEMIND CONVERSATIONS
  // ============================================================================

  @Post('conversations')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Create a private role-scoped Ask TraceMind conversation' })
  createConversation(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: CreateConversationDto,
  ) {
    return this.conversationService.createConversation(actor, body);
  }

  @Get('conversations')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List owned conversations with search and pagination' })
  listConversations(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListConversationsQueryDto,
  ) {
    return this.conversationService.listConversations(actor, query);
  }

  @Get('conversations/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get owned conversation detail and messages' })
  getConversation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.conversationService.getConversation(actor, id);
  }

  @Patch('conversations/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Rename or update active analytics filters for an owned conversation' })
  updateConversation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateConversationDto,
  ) {
    return this.conversationService.updateConversation(actor, id, body);
  }

  @Delete('conversations/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Soft-delete an owned conversation' })
  deleteConversation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.conversationService.deleteConversation(actor, id);
  }

  @Get('conversations/:id/messages')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List paginated messages for an owned conversation' })
  listMessages(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: ListMessagesQueryDto,
  ) {
    return this.conversationService.listMessages(actor, id, query);
  }

  @Post('conversations/:id/messages')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Send a message and wait for complete grounded assistant response' })
  sendMessage(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SendConversationMessageDto,
    @Req() request: Request & { id?: string },
  ) {
    return this.conversationService.sendMessage({
      actor,
      conversationId: id,
      dto: body,
      requestId: this.resolveRequestId(request),
    });
  }

  @Post('conversations/:id/messages/stream')
  @HttpCode(HttpStatus.OK)
  @ApiProduces('text/event-stream')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Send a message and stream tool progress and grounded response via SSE' })
  async streamMessage(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SendConversationMessageDto,
    @Req() request: Request & { id?: string },
    @Res() res: Response,
  ): Promise<void> {
    const requestId = this.resolveRequestId(request);
    const disconnectController = new AbortController();
    let streamInitialized = false;

    const ensureHeaders = () => {
      if (!streamInitialized) {
        streamInitialized = true;
        res.status(HttpStatus.OK);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
      }
    };

    const onClose = () => {
      if (!res.writableEnded) {
        disconnectController.abort();
      }
    };
    res.on('close', onClose);

    try {
      await this.conversationService.streamMessage({
        actor,
        conversationId: id,
        dto: body,
        requestId,
        externalAbortSignal: disconnectController.signal,
        onEvent: (evt) => {
          if (res.writableEnded || res.destroyed) return;
          ensureHeaders();
          res.write(`event: ${evt.event}\ndata: ${JSON.stringify(evt.data)}\n\n`);
        },
      });
      if (streamInitialized && !res.writableEnded) {
        res.end();
      }
    } catch (error) {
      if (!streamInitialized) {
        throw error;
      }
      if (!res.writableEnded) {
        res.write(
          `event: response.failed\ndata: ${JSON.stringify({
            errorCode: 'AI_INTERNAL_ERROR',
            message: 'Unable to complete response stream.',
          })}\n\n`,
        );
        res.end();
      }
    } finally {
      res.off('close', onClose);
    }
  }

  @Post('conversations/:id/messages/:messageId/regenerate')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Regenerate an assistant response using fresh authorized tool queries' })
  regenerateMessage(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('messageId', new ParseUUIDPipe()) messageId: string,
    @Body() body: RegenerateMessageDto,
    @Req() request: Request & { id?: string },
  ) {
    return this.conversationService.regenerateMessage({
      actor,
      conversationId: id,
      messageId,
      dto: body,
      requestId: this.resolveRequestId(request),
    });
  }

  @Post('conversations/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Cancel active AI generation for an owned conversation' })
  cancelGeneration(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.conversationService.cancelGeneration(actor, id);
  }

  // ============================================================================
  // AUTOMATED OPERATIONAL BRIEFINGS & SCHEDULES
  // ============================================================================

  @Get('briefings')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List role-scoped operational briefings with filters and pagination' })
  listBriefings(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListBriefingsQueryDto,
  ) {
    return this.briefingService.listBriefings(actor, query);
  }

  @Post('briefings/generate')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Enqueue an on-demand operational briefing or return cached equivalent briefing',
  })
  generateBriefing(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: GenerateBriefingDto,
    @Req() request: Request & { id?: string },
  ) {
    return this.briefingService.generateOnDemand({
      actor,
      dto: body,
      requestId: this.resolveRequestId(request),
    });
  }

  @Get('briefings/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get authorized operational briefing details and structured metrics' })
  getBriefing(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.briefingService.getBriefing(actor, id);
  }

  @Get('briefings/:id/status')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Poll generation status of an operational briefing' })
  getBriefingStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.briefingService.getBriefingStatus(actor, id);
  }

  @Post('briefings/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Retry a failed operational briefing generation job' })
  retryBriefing(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: Request & { id?: string },
  ) {
    return this.briefingService.retryBriefing(actor, id, this.resolveRequestId(request));
  }

  @Delete('briefings/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Soft-delete an authorized operational briefing' })
  deleteBriefing(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.briefingService.deleteBriefing(actor, id);
  }

  @Post('briefings/:id/discuss')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Open or create an Ask TraceMind conversation scoped to a completed briefing',
  })
  discussBriefing(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.briefingService.createBriefingDiscussionConversation(actor, id);
  }

  @Get('briefing-schedules')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List owned automated operational briefing schedules' })
  listBriefingSchedules(@CurrentUser() actor: AuthenticatedUser) {
    return this.briefingService.listSchedules(actor);
  }

  @Post('briefing-schedules')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Create an automated operational briefing schedule (disabled by default)' })
  createBriefingSchedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: CreateBriefingScheduleDto,
  ) {
    return this.briefingService.createSchedule(actor, body);
  }

  @Patch('briefing-schedules/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Update cadence, local time, or enable/pause a briefing schedule' })
  updateBriefingSchedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateBriefingScheduleDto,
  ) {
    return this.briefingService.updateSchedule(actor, id, body);
  }

  @Delete('briefing-schedules/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Delete an owned operational briefing schedule' })
  deleteBriefingSchedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.briefingService.deleteSchedule(actor, id);
  }

  // ============================================================================
  // INTELLIGENT OPERATIONAL ANOMALY DETECTION ENGINE
  // ============================================================================

  @Get('anomalies/overview')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get role-scoped operational anomaly counts, categories, and trends' })
  getAnomaliesOverview(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: AnomalyOverviewQueryDto,
  ) {
    return this.anomalyService.getOverview(actor, query);
  }

  @Get('anomalies')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List detected operational anomalies with search, filters, and pagination' })
  listAnomalies(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListAnomaliesQueryDto,
  ) {
    return this.anomalyService.listAnomalies(actor, query);
  }

  @Get('anomalies/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Inspect authorized operational anomaly details and evidence' })
  getAnomaly(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.anomalyService.getAnomaly(actor, id);
  }

  @Get('anomalies/:id/history')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get immutable review and recurrence timeline for an anomaly' })
  getAnomalyHistory(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.anomalyService.getAnomalyHistory(actor, id);
  }

  @Patch('anomalies/:id/status')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Transition anomaly review status and record audit review notes' })
  updateAnomalyStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateAnomalyStatusDto,
  ) {
    return this.anomalyService.updateAnomalyStatus({ actor, anomalyId: id, dto: body });
  }

  @Post('anomalies/:id/explain')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Generate or return cached AI explanation for a detected anomaly' })
  explainAnomaly(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ExplainAnomalyDto,
    @Req() request: Request & { id?: string },
  ) {
    return this.anomalyService.explainAnomaly({
      actor,
      anomalyId: id,
      dto: body,
      requestId: this.resolveRequestId(request),
    });
  }

  @Post('anomalies/:id/discuss')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Open or reuse Ask TraceMind conversation scoped to this anomaly' })
  discussAnomaly(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.anomalyService.createDiscussionConversation(actor, id);
  }

  @Post('anomaly-detection/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Queue manual operational anomaly evaluation (Admin only)' })
  triggerAnomalyDetection(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: TriggerAnomalyDetectionDto,
  ) {
    return this.anomalyService.triggerDetectionRun({ actor, dto: body });
  }

  @Get('anomaly-detection/runs')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Inspect recent operational anomaly detection evaluation runs' })
  listAnomalyRuns(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('organizationId', new ParseUUIDPipe({ optional: true })) organizationId?: string,
  ) {
    return this.anomalyService.listDetectionRuns(actor, organizationId);
  }

  @Get('anomaly-rules')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List anomaly detection rule registry and effective org thresholds' })
  listAnomalyRules(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListAnomalyRulesQueryDto,
  ) {
    return this.anomalyService.listRuleConfigurations(actor, query);
  }

  @Patch('anomaly-rules/:ruleCode')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.SETTINGS_WRITE)
  @ApiOperation({ summary: 'Configure or reset organization anomaly rule thresholds (Admin only)' })
  updateAnomalyRule(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('ruleCode') ruleCode: string,
    @Body() body: UpdateAnomalyRuleDto,
  ) {
    return this.anomalyService.updateRuleConfiguration({ actor, ruleCode, dto: body });
  }

  // ============================================================================
  // SMART RECOMMENDATIONS ENGINE
  // ============================================================================

  @Get('recommendations/overview')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get role-scoped Smart Recommendations KPI overview' })
  getRecommendationsOverview(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: RecommendationOverviewQueryDto,
  ) {
    return this.recommendationService.getOverview(actor, query);
  }

  @Get('recommendations')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List authorized Smart Recommendations with filters and pagination' })
  listRecommendations(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListRecommendationsQueryDto,
  ) {
    return this.recommendationService.listRecommendations(actor, query);
  }

  @Post('recommendations/generate')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Queue manual recommendation evaluation run (Admin only)' })
  triggerRecommendationGeneration(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: TriggerRecommendationGenerationDto,
  ) {
    return this.recommendationService.triggerManualGeneration({ actor, dto: body });
  }

  @Get('recommendations/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get authorized recommendation details and supporting evidence' })
  getRecommendation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.recommendationService.getRecommendation(actor, id);
  }

  @Get('recommendations/:id/history')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get audit timeline for an operational recommendation' })
  getRecommendationHistory(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.recommendationService.getRecommendationHistory(actor, id);
  }

  @Patch('recommendations/:id/status')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Update advisory recommendation review status' })
  updateRecommendationStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateRecommendationStatusDto,
  ) {
    return this.recommendationService.updateRecommendationStatus({
      actor,
      recommendationId: id,
      dto: body,
    });
  }

  @Post('recommendations/:id/enhance')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Generate or return cached AI explanation for a recommendation' })
  enhanceRecommendation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: EnhanceRecommendationDto,
    @Req() request: Request & { id?: string },
  ) {
    return this.recommendationService.enhanceRecommendation({
      actor,
      recommendationId: id,
      dto: body,
      requestId: this.resolveRequestId(request),
    });
  }

  @Post('recommendations/:id/discuss')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Open or reuse Ask TraceMind conversation scoped to recommendation' })
  discussRecommendation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.recommendationService.createDiscussionConversation(actor, id);
  }

  @Get('recommendation-runs')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List recent recommendation generation runs' })
  listRecommendationRuns(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('organizationId', new ParseUUIDPipe({ optional: true })) organizationId?: string,
  ) {
    return this.recommendationService.listGenerationRuns(actor, organizationId);
  }

  // ============================================================================
  // AI REPORT GENERATION & DOWNLOADABLE EXPORTS
  // ============================================================================

  @Get('reports')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List role-scoped generated intelligence reports' })
  listReports(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListReportsQueryDto,
  ) {
    return this.reportService.listReports(actor, query);
  }

  @Post('reports/generate')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Queue asynchronous report snapshot, narrative, and export generation' })
  generateReport(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: GenerateReportDto,
    @Req() request: Request & { id?: string },
  ) {
    return this.reportService.generateOnDemand({
      actor,
      dto: body,
      requestId: this.resolveRequestId(request),
    });
  }

  @Get('reports/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get authorized report snapshot, narrative, and export file metadata' })
  getReport(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reportService.getReport(actor, id);
  }

  @Get('reports/:id/status')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Poll asynchronous report generation status and ready files' })
  getReportStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reportService.getReportStatus(actor, id);
  }

  @Post('reports/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Retry a failed or cancelled intelligence report' })
  retryReport(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: Request & { id?: string },
  ) {
    return this.reportService.retryReport(actor, id, this.resolveRequestId(request));
  }

  @Post('reports/:id/export')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Render PDF, XLSX, or CSV from persisted report snapshot without re-calling Gemini' })
  exportReportFormat(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ExportReportDto,
  ) {
    return this.reportService.exportReportFormat({ actor, reportId: id, format: body.format });
  }

  @Get('reports/:id/files/:fileId/download')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Download authorized PDF, XLSX, or CSV report file with audit logging' })
  async downloadReportFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('fileId', new ParseUUIDPipe()) fileId: string,
    @Res({ passthrough: false }) res: Response,
  ) {
    const file = await this.reportService.downloadReportFile({ actor, reportId: id, fileId });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.buffer);
  }

  @Delete('reports/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Soft-delete an authorized intelligence report and purge its stored files' })
  deleteReport(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reportService.deleteReport(actor, id);
  }

  @Post('reports/:id/discuss')
  @HttpCode(HttpStatus.OK)
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Open or reuse Ask TraceMind conversation scoped to this report' })
  discussReport(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reportService.createDiscussionConversation(actor, id);
  }

  @Get('report-schedules')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List scheduled automated reports for the authenticated user' })
  listReportSchedules(@CurrentUser() actor: AuthenticatedUser) {
    return this.reportService.listSchedules(actor);
  }

  @Post('report-schedules')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Create a recurring AI report schedule (disabled by default)' })
  createReportSchedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: CreateReportScheduleDto,
  ) {
    return this.reportService.createSchedule(actor, body);
  }

  @Patch('report-schedules/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Update or enable/disable an existing report schedule' })
  updateReportSchedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateReportScheduleDto,
  ) {
    return this.reportService.updateSchedule(actor, id, body);
  }

  @Delete('report-schedules/:id')
  @Roles(SystemRole.SUPER_ADMIN, SystemRole.ORGANIZATION_ADMIN, SystemRole.TEAM_LEADER)
  @RequirePermissions(PERMISSIONS.INTELLIGENCE_READ, PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Delete an existing report schedule' })
  deleteReportSchedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reportService.deleteSchedule(actor, id);
  }

  private resolveRequestId(request: Request & { id?: string }): string {
    if (request.id) return String(request.id);
    const headerRequestId = request.headers['x-request-id'];
    if (typeof headerRequestId === 'string' && headerRequestId.trim()) {
      return headerRequestId.trim();
    }
    return randomUUID();
  }
}
