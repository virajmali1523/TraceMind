import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AIMessageRole, AIMessageStatus, Prisma } from '@prisma/client';
import {
  AIConversationDetail,
  AIConversationSummary,
  AIMessageRecord,
  AIQueryFilterInput,
  AIStructuredBlock,
  AuthenticatedUser,
  PaginatedResult,
  SystemRole,
} from '@tracemind/shared-types';
import { AuthorizationScopeService } from '@/common/auth/authorization-scope.service';
import { PrismaService } from '@/database/prisma.service';
import { withPrismaRls } from '@/database/rls.util';
import { AIExecutionContextService } from './ai-execution-context.service';
import { AIToolRegistryService } from './ai-tool-registry.service';
import { AIUsageQuotaService } from './ai-usage-quota.service';
import {
  CreateConversationDto,
  ListConversationsQueryDto,
  ListMessagesQueryDto,
  RegenerateMessageDto,
  SendConversationMessageDto,
  UpdateConversationDto,
} from './dto/conversation.dto';
import {
  type ConversationTurnPayload,
  IntelligenceClient,
  type InternalStreamEvent,
} from './intelligence.client';

const MAX_CONTEXT_MESSAGES = 8;
const MAX_CONTEXT_CHARS = 5000;

@Injectable()
export class AIConversationService {
  private readonly activeAbortControllers = new Map<string, AbortController>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: AuthorizationScopeService,
    private readonly executionContextService: AIExecutionContextService,
    private readonly toolRegistry: AIToolRegistryService,
    private readonly intelligenceClient: IntelligenceClient,
    @Optional() private readonly usageQuota?: AIUsageQuotaService,
  ) {}

  async createConversation(
    actor: AuthenticatedUser,
    dto: CreateConversationDto,
  ): Promise<AIConversationSummary> {
    this.ensureWebActor(actor);
    const filters = await this.validateAndScopeFilters(actor, dto.filters);
    const scopeMetadata = await this.captureScopeMetadata(actor);

    const created = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.create({
        data: {
          ownerUserId: actor.id,
          organizationId: actor.organizationId,
          title: this.sanitizeTitle(dto.title) || 'New Conversation',
          roleAtCreation: actor.role,
          scopeMetadata: scopeMetadata as Prisma.InputJsonValue,
          activeFilters: filters as Prisma.InputJsonValue,
        },
      }),
    );

    return this.toSummary(created, 0);
  }

  async listConversations(
    actor: AuthenticatedUser,
    query: ListConversationsQueryDto,
  ): Promise<PaginatedResult<AIConversationSummary>> {
    this.ensureWebActor(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.AIConversationWhereInput = {
      ownerUserId: actor.id,
      deletedAt: null,
      ...(actor.role !== SystemRole.SUPER_ADMIN
        ? { organizationId: actor.organizationId }
        : {}),
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [items, total] = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      Promise.all([
        db.aIConversation.findMany({
          where,
          orderBy: { lastMessageAt: 'desc' },
          skip,
          take: limit,
          include: { _count: { select: { messages: true } } },
        }),
        db.aIConversation.count({ where }),
      ]),
    );

    return {
      items: items.map((c) => this.toSummary(c, c._count.messages)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getConversation(
    actor: AuthenticatedUser,
    conversationId: string,
  ): Promise<AIConversationDetail> {
    const conv = await this.findAuthorizedConversation(actor, conversationId);
    const messages = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.findMany({
        where: { conversationId: conv.id },
        orderBy: { createdAt: 'asc' },
        take: 100,
      }),
    );
    const authCtx = await this.buildHistoricalAuthContext(actor, conv);

    return {
      ...this.toSummary(conv, messages.length),
      messages: messages.map((m) => this.toAuthorizedMessageRecord(m, conv, authCtx)),
      accessWarning: authCtx.accessWarning,
    };
  }

  async listMessages(
    actor: AuthenticatedUser,
    conversationId: string,
    query: ListMessagesQueryDto,
  ): Promise<PaginatedResult<AIMessageRecord>> {
    const conv = await this.findAuthorizedConversation(actor, conversationId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const [items, total, authCtx] = await Promise.all([
      withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIMessage.findMany({
          where: { conversationId: conv.id },
          orderBy: { createdAt: 'asc' },
          skip,
          take: limit,
        }),
      ),
      withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIMessage.count({ where: { conversationId: conv.id } }),
      ),
      this.buildHistoricalAuthContext(actor, conv),
    ]);

    return {
      items: items.map((m) => this.toAuthorizedMessageRecord(m, conv, authCtx)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async updateConversation(
    actor: AuthenticatedUser,
    conversationId: string,
    dto: UpdateConversationDto,
  ): Promise<AIConversationSummary> {
    const conv = await this.findAuthorizedConversation(actor, conversationId);
    const nextFilters = dto.filters
      ? await this.validateAndScopeFilters(actor, dto.filters)
      : undefined;

    const updated = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.update({
        where: { id: conv.id },
        data: {
          ...(dto.title ? { title: this.sanitizeTitle(dto.title) || conv.title } : {}),
          ...(nextFilters ? { activeFilters: nextFilters as Prisma.InputJsonValue } : {}),
        },
        include: { _count: { select: { messages: true } } },
      }),
    );

    return this.toSummary(updated, updated._count.messages);
  }

  async deleteConversation(actor: AuthenticatedUser, conversationId: string): Promise<{ deleted: true }> {
    const conv = await this.findAuthorizedConversation(actor, conversationId);
    await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.update({
        where: { id: conv.id },
        data: { deletedAt: new Date() },
      }),
    );
    return { deleted: true };
  }

  async cancelGeneration(actor: AuthenticatedUser, conversationId: string): Promise<{ cancelled: true }> {
    const conv = await this.findAuthorizedConversation(actor, conversationId);
    await this.executionContextService.markConversationCancelled(conv.id);

    const activeController = this.activeAbortControllers.get(conv.id);
    if (activeController && !activeController.signal.aborted) {
      activeController.abort();
    }

    await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.updateMany({
        where: {
          conversationId: conv.id,
          role: AIMessageRole.ASSISTANT,
          status: { in: [AIMessageStatus.PENDING, AIMessageStatus.STREAMING] },
        },
        data: {
          status: AIMessageStatus.CANCELLED,
        },
      }),
    );

    return { cancelled: true };
  }

  async sendMessage(params: {
    actor: AuthenticatedUser;
    conversationId: string;
    dto: SendConversationMessageDto;
    requestId: string;
  }): Promise<{
    conversation: AIConversationSummary;
    userMessage: AIMessageRecord;
    assistantMessage: AIMessageRecord;
  }> {
    const { actor, conversationId, dto, requestId } = params;
    const conv = await this.findAuthorizedConversation(actor, conversationId);
    const question = dto.content.trim();
    const idempotencyKey = dto.idempotencyKey?.trim() || undefined;

    if (idempotencyKey) {
      const existing = await this.findIdempotentPair(actor, conv.id, idempotencyKey);
      if (existing) {
        return {
          conversation: this.toSummary(conv),
          userMessage: this.toMessageRecord(existing.userMsg),
          assistantMessage: this.toMessageRecord(existing.assistantMsg),
        };
      }
    }

    const effectiveFilters = await this.resolveTurnFilters(actor, conv.activeFilters, dto.filters);
    const allowedTools = this.requireAllowedTools(actor);

    const releaseLock = await this.executionContextService.acquireConversationLock(conv.id, requestId);
    const releaseQuota = await this.executionContextService.acquireQueryQuota(
      actor.id,
      actor.organizationId,
    );

    if (typeof this.executionContextService.clearConversationCancellation === 'function') {
      await this.executionContextService.clearConversationCancellation(conv.id);
    }

    let assistantMsgId = '';
    try {
      await this.usageQuota?.enforceTokenQuota(actor.organizationId);
      const { userMsg, assistantMsg, nextTitle } = await this.persistInitialTurnMessages({
        actor,
        conversation: conv,
        question,
        effectiveFilters,
        requestId,
        idempotencyKey,
      });
      assistantMsgId = assistantMsg.id;

      const { history, summaryText } = await this.loadBoundedContext(actor, conv, userMsg.id);
      const { token } = this.executionContextService.createContextToken({
        requestId,
        userId: actor.id,
        organizationId: actor.organizationId,
        role: actor.role,
        allowedTools,
      });

      const result = await this.intelligenceClient.executeOperationsQuery({
        correlationId: requestId,
        question,
        allowedTools,
        defaultFilters: effectiveFilters,
        roleSummary: actor.role,
        hasOrganizationScope: actor.organizationId !== null,
        executionContextToken: token,
        conversationSummary: summaryText,
        history,
      });

      if (!result.ok || !result.data) {
        await this.usageQuota?.recordUsage({
          organizationId: actor.organizationId,
          userId: actor.id,
          requestId,
          feature: 'CONVERSATION_SYNC',
          provider: 'gemini',
          status: result.errorCode === 'AI_RATE_LIMITED' ? 'RATE_LIMITED' : 'FAILED',
          latencyMs: result.latencyMs,
          errorCode: result.errorCode || 'AI_SERVICE_UNAVAILABLE',
        });
        const failed = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
          db.aIMessage.update({
            where: { id: assistantMsg.id },
            data: {
              status: AIMessageStatus.FAILED,
              content: result.message || 'Unable to complete response.',
              errorCode: result.errorCode || 'AI_SERVICE_UNAVAILABLE',
              latencyMs: result.latencyMs,
            },
          }),
        );
        return {
          conversation: this.toSummary({ ...conv, title: nextTitle }),
          userMessage: this.toMessageRecord(userMsg),
          assistantMessage: this.toMessageRecord(failed),
        };
      }

      const data = result.data;
      await this.usageQuota?.recordUsage({
        organizationId: actor.organizationId,
        userId: actor.id,
        requestId,
        feature: 'CONVERSATION_SYNC',
        provider: data.provider ?? 'gemini',
        model: data.model ?? null,
        status: 'SUCCEEDED',
        inputTokens: data.usage?.promptTokens ?? null,
        outputTokens: data.usage?.completionTokens ?? null,
        totalTokens: data.usage?.totalTokens ?? null,
        latencyMs: data.latencyMs,
      });
      const completed = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIMessage.update({
          where: { id: assistantMsg.id },
          data: {
            status: AIMessageStatus.COMPLETED,
            content: data.answer,
            appliedFilters: data.appliedFilters as Prisma.InputJsonValue,
            relevantDateRange: data.relevantDateRange
              ? (data.relevantDateRange as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            dataSources: data.dataSources as unknown as Prisma.InputJsonValue,
            structuredBlocks: (data.structuredBlocks ?? []) as unknown as Prisma.InputJsonValue,
            limitations: data.limitations as unknown as Prisma.InputJsonValue,
            provider: data.provider ?? 'gemini',
            model: data.model ?? null,
            promptTokens: data.usage?.promptTokens ?? null,
            completionTokens: data.usage?.completionTokens ?? null,
            totalTokens: data.usage?.totalTokens ?? null,
            latencyMs: data.latencyMs,
          },
        }),
      );

      await this.refreshRollingSummary(actor, conv.id, conv.summaryText);

      return {
        conversation: this.toSummary({ ...conv, title: nextTitle, activeFilters: effectiveFilters as Prisma.JsonValue }),
        userMessage: this.toMessageRecord(userMsg),
        assistantMessage: this.toMessageRecord(completed),
      };
    } catch (error) {
      if (assistantMsgId) {
        await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
          db.aIMessage.update({
            where: { id: assistantMsgId },
            data: {
              status: AIMessageStatus.FAILED,
              content: 'Generation failed unexpectedly.',
              errorCode: 'AI_INTERNAL_ERROR',
            },
          }),
        );
      }
      throw error;
    } finally {
      await releaseQuota();
      await releaseLock();
    }
  }

  async streamMessage(params: {
    actor: AuthenticatedUser;
    conversationId: string;
    dto: SendConversationMessageDto;
    requestId: string;
    onEvent: (evt: InternalStreamEvent) => void;
    externalAbortSignal?: AbortSignal;
  }): Promise<void> {
    const { actor, conversationId, dto, requestId, onEvent, externalAbortSignal } = params;
    const conv = await this.findAuthorizedConversation(actor, conversationId);
    const question = dto.content.trim();
    const idempotencyKey = dto.idempotencyKey?.trim() || undefined;

    if (idempotencyKey) {
      const existing = await this.findIdempotentPair(actor, conv.id, idempotencyKey);
      if (existing) {
        onEvent({
          event: 'message.started',
          data: {
            requestId,
            conversationId: conv.id,
            userMessage: this.toMessageRecord(existing.userMsg),
            assistantMessageId: existing.assistantMsg.id,
            replayed: true,
          },
        });
        onEvent({
          event: 'response.completed',
          data: {
            assistantMessage: this.toMessageRecord(existing.assistantMsg),
            conversation: this.toSummary(conv),
          },
        });
        return;
      }
    }

    const effectiveFilters = await this.resolveTurnFilters(actor, conv.activeFilters, dto.filters);
    const allowedTools = this.requireAllowedTools(actor);

    const releaseLock = await this.executionContextService.acquireConversationLock(conv.id, requestId);
    const releaseQuota = await this.executionContextService.acquireQueryQuota(
      actor.id,
      actor.organizationId,
    );

    if (typeof this.executionContextService.clearConversationCancellation === 'function') {
      await this.executionContextService.clearConversationCancellation(conv.id);
    }

    const abortController = new AbortController();
    this.activeAbortControllers.set(conv.id, abortController);
    const onExternalAbort = () => abortController.abort();
    externalAbortSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let assistantMsgId = '';
    let partialContent = '';
    let terminalReached = false;

    try {
      await this.usageQuota?.enforceTokenQuota(actor.organizationId);
      const { userMsg, assistantMsg, nextTitle } = await this.persistInitialTurnMessages({
        actor,
        conversation: conv,
        question,
        effectiveFilters,
        requestId,
        idempotencyKey,
      });
      assistantMsgId = assistantMsg.id;

      await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIMessage.update({
          where: { id: assistantMsgId },
          data: { status: AIMessageStatus.STREAMING },
        }),
      );

      onEvent({
        event: 'message.started',
        data: {
          requestId,
          conversationId: conv.id,
          title: nextTitle,
          userMessage: this.toMessageRecord(userMsg),
          assistantMessageId: assistantMsgId,
        },
      });

      const { history, summaryText } = await this.loadBoundedContext(actor, conv, userMsg.id);
      const { token } = this.executionContextService.createContextToken({
        requestId,
        userId: actor.id,
        organizationId: actor.organizationId,
        role: actor.role,
        allowedTools,
      });

      const stream = this.intelligenceClient.streamOperationsQuery({
        correlationId: requestId,
        question,
        allowedTools,
        defaultFilters: effectiveFilters,
        roleSummary: actor.role,
        hasOrganizationScope: actor.organizationId !== null,
        executionContextToken: token,
        conversationSummary: summaryText,
        history,
        abortSignal: abortController.signal,
      });

      for await (const evt of stream) {
        if (await this.executionContextService.isConversationCancelled(conv.id)) {
          abortController.abort();
          break;
        }

        if (evt.event === 'tool.started' || evt.event === 'tool.completed') {
          onEvent(evt);
          continue;
        }

        if (evt.event === 'response.delta') {
          const delta = typeof evt.data.delta === 'string' ? evt.data.delta : '';
          partialContent += delta;
          onEvent({ event: 'response.delta', data: { delta, assistantMessageId: assistantMsgId } });
          continue;
        }

        if (evt.event === 'response.completed') {
          const d = evt.data;
          const answer = typeof d.answer === 'string' ? d.answer : partialContent;
          const usage = (d.usage as { promptTokens?: number; completionTokens?: number; totalTokens?: number } | null) ?? null;

          const saved = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
            db.aIMessage.update({
              where: { id: assistantMsgId },
              data: {
                status: AIMessageStatus.COMPLETED,
                content: answer,
                appliedFilters: (d.appliedFilters ?? effectiveFilters) as Prisma.InputJsonValue,
                relevantDateRange: d.relevantDateRange
                  ? (d.relevantDateRange as Prisma.InputJsonValue)
                  : Prisma.JsonNull,
                dataSources: (d.dataSources ?? []) as Prisma.InputJsonValue,
                structuredBlocks: (d.structuredBlocks ?? []) as Prisma.InputJsonValue,
                limitations: (d.limitations ?? []) as Prisma.InputJsonValue,
                provider: typeof d.provider === 'string' ? d.provider : 'gemini',
                model: typeof d.model === 'string' ? d.model : null,
                promptTokens: usage?.promptTokens ?? null,
                completionTokens: usage?.completionTokens ?? null,
                totalTokens: usage?.totalTokens ?? null,
                latencyMs: typeof d.latencyMs === 'number' ? d.latencyMs : null,
              },
            }),
          );
          await this.refreshRollingSummary(actor, conv.id, conv.summaryText);
          await this.usageQuota?.recordUsage({
            organizationId: actor.organizationId,
            userId: actor.id,
            requestId,
            feature: 'CONVERSATION_STREAM',
            provider: typeof d.provider === 'string' ? d.provider : 'gemini',
            model: typeof d.model === 'string' ? d.model : null,
            status: 'SUCCEEDED',
            inputTokens: usage?.promptTokens ?? null,
            outputTokens: usage?.completionTokens ?? null,
            totalTokens: usage?.totalTokens ?? null,
            latencyMs: typeof d.latencyMs === 'number' ? d.latencyMs : 0,
          });
          terminalReached = true;
          onEvent({
            event: 'response.completed',
            data: {
              assistantMessage: this.toMessageRecord(saved),
              conversation: this.toSummary({
                ...conv,
                title: nextTitle,
                activeFilters: effectiveFilters as Prisma.JsonValue,
              }),
            },
          });
          return;
        }

        if (evt.event === 'response.cancelled') {
          const finalPartial =
            typeof evt.data.partialContent === 'string' && evt.data.partialContent.length > partialContent.length
              ? evt.data.partialContent
              : partialContent;
          const cancelledMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
            db.aIMessage.update({
              where: { id: assistantMsgId },
              data: {
                status: AIMessageStatus.CANCELLED,
                content: finalPartial || 'Generation cancelled.',
              },
            }),
          );
          terminalReached = true;
          onEvent({
            event: 'response.cancelled',
            data: { assistantMessage: this.toMessageRecord(cancelledMsg) },
          });
          return;
        }

        if (evt.event === 'response.failed') {
          const errCode = typeof evt.data.errorCode === 'string' ? evt.data.errorCode : 'AI_INTERNAL_ERROR';
          const errMessage = typeof evt.data.message === 'string' ? evt.data.message : 'Generation failed.';
          const failedMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
            db.aIMessage.update({
              where: { id: assistantMsgId },
              data: {
                status: AIMessageStatus.FAILED,
                content: partialContent || errMessage,
                errorCode: errCode,
              },
            }),
          );
          terminalReached = true;
          await this.usageQuota?.recordUsage({
            organizationId: actor.organizationId,
            userId: actor.id,
            requestId,
            feature: 'CONVERSATION_STREAM',
            provider: 'gemini',
            status: errCode === 'AI_RATE_LIMITED' ? 'RATE_LIMITED' : 'FAILED',
            errorCode: errCode,
          });
          onEvent({
            event: 'response.failed',
            data: {
              errorCode: errCode,
              message: errMessage,
              assistantMessage: this.toMessageRecord(failedMsg),
            },
          });
          return;
        }
      }

      if (assistantMsgId && !terminalReached) {
        const wasCancelled =
          abortController.signal.aborted ||
          Boolean(externalAbortSignal?.aborted) ||
          (await this.executionContextService.isConversationCancelled(conv.id));

        if (wasCancelled) {
          const cancelledMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
            db.aIMessage.update({
              where: { id: assistantMsgId },
              data: {
                status: AIMessageStatus.CANCELLED,
                content: partialContent || 'Generation cancelled.',
              },
            }),
          );
          terminalReached = true;
          onEvent({
            event: 'response.cancelled',
            data: { assistantMessage: this.toMessageRecord(cancelledMsg) },
          });
        } else {
          const failedMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
            db.aIMessage.update({
              where: { id: assistantMsgId },
              data: {
                status: AIMessageStatus.FAILED,
                content: partialContent || 'Stream closed before completion.',
                errorCode: 'AI_INVALID_RESPONSE',
              },
            }),
          );
          terminalReached = true;
          onEvent({
            event: 'response.failed',
            data: {
              errorCode: 'AI_INVALID_RESPONSE',
              message: 'Stream ended before emitting a terminal response event.',
              assistantMessage: this.toMessageRecord(failedMsg),
            },
          });
        }
      }
    } catch (error) {
      if (assistantMsgId && !terminalReached) {
        const failedMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
          db.aIMessage.update({
            where: { id: assistantMsgId },
            data: {
              status: AIMessageStatus.FAILED,
              content: partialContent || (error instanceof Error ? error.message : 'Generation failed.'),
              errorCode: 'AI_INTERNAL_ERROR',
            },
          }),
        );
        terminalReached = true;
        onEvent({
          event: 'response.failed',
          data: {
            errorCode: 'AI_INTERNAL_ERROR',
            message: 'Unable to complete AI response.',
            assistantMessage: this.toMessageRecord(failedMsg),
          },
        });
      } else if (!assistantMsgId) {
        throw error;
      }
    } finally {
      if (assistantMsgId && !terminalReached) {
        await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
          db.aIMessage.updateMany({
            where: {
              id: assistantMsgId,
              status: { in: [AIMessageStatus.PENDING, AIMessageStatus.STREAMING] },
            },
            data: {
              status: AIMessageStatus.FAILED,
              content: partialContent || 'Generation interrupted unexpectedly.',
              errorCode: 'AI_INTERNAL_ERROR',
            },
          }),
        );
      }
      externalAbortSignal?.removeEventListener('abort', onExternalAbort);
      if (this.activeAbortControllers.get(conv.id) === abortController) {
        this.activeAbortControllers.delete(conv.id);
      }
      await releaseQuota();
      await releaseLock();
    }
  }

  async regenerateMessage(params: {
    actor: AuthenticatedUser;
    conversationId: string;
    messageId: string;
    dto: RegenerateMessageDto;
    requestId: string;
  }) {
    const { actor, conversationId, messageId, dto, requestId } = params;
    const conv = await this.findAuthorizedConversation(actor, conversationId);

    const target = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.findFirst({
        where: { id: messageId, conversationId: conv.id },
      }),
    );
    if (!target || target.role !== AIMessageRole.ASSISTANT) {
      throw new NotFoundException('Target assistant message not found');
    }

    const previousUserMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.findFirst({
        where: {
          conversationId: conv.id,
          role: AIMessageRole.USER,
          createdAt: { lte: target.createdAt },
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
    if (!previousUserMsg) {
      throw new BadRequestException('No user prompt found to regenerate');
    }

    const authCtx = await this.buildHistoricalAuthContext(actor, conv);
    if (this.isMessageUnauthorized(target, conv, authCtx)) {
      throw new ForbiddenException(
        'Cannot regenerate a historical response that belongs to an unauthorized role or team scope.',
      );
    }

    const effectiveFilters = await this.resolveTurnFilters(actor, conv.activeFilters, dto.filters);
    const allowedTools = this.requireAllowedTools(actor);

    const releaseLock = await this.executionContextService.acquireConversationLock(conv.id, requestId);
    const releaseQuota = await this.executionContextService.acquireQueryQuota(
      actor.id,
      actor.organizationId,
    );

    if (typeof this.executionContextService.clearConversationCancellation === 'function') {
      await this.executionContextService.clearConversationCancellation(conv.id);
    }

    let regenMsgId = '';
    try {
      const regenMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIMessage.create({
          data: {
            conversationId: conv.id,
            role: AIMessageRole.ASSISTANT,
            status: AIMessageStatus.PENDING,
            content: '',
            requestId,
          },
        }),
      );
      regenMsgId = regenMsg.id;

      const { history, summaryText } = await this.loadBoundedContext(actor, conv, previousUserMsg.id);
      const { token } = this.executionContextService.createContextToken({
        requestId,
        userId: actor.id,
        organizationId: actor.organizationId,
        role: actor.role,
        allowedTools,
      });

      const result = await this.intelligenceClient.executeOperationsQuery({
        correlationId: requestId,
        question: previousUserMsg.content,
        allowedTools,
        defaultFilters: effectiveFilters,
        roleSummary: actor.role,
        hasOrganizationScope: actor.organizationId !== null,
        executionContextToken: token,
        conversationSummary: summaryText,
        history,
      });

      if (!result.ok || !result.data) {
        await this.usageQuota?.recordUsage({
          organizationId: actor.organizationId,
          userId: actor.id,
          requestId,
          feature: 'CONVERSATION_SYNC',
          provider: 'gemini',
          status: result.errorCode === 'AI_RATE_LIMITED' ? 'RATE_LIMITED' : 'FAILED',
          latencyMs: result.latencyMs,
          errorCode: result.errorCode || 'AI_SERVICE_UNAVAILABLE',
        });
        const failed = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
          db.aIMessage.update({
            where: { id: regenMsg.id },
            data: {
              status: AIMessageStatus.FAILED,
              content: result.message || 'Regeneration failed.',
              errorCode: result.errorCode || 'AI_SERVICE_UNAVAILABLE',
            },
          }),
        );
        return { assistantMessage: this.toMessageRecord(failed) };
      }

      const data = result.data;
      await this.usageQuota?.recordUsage({
        organizationId: actor.organizationId,
        userId: actor.id,
        requestId,
        feature: 'CONVERSATION_SYNC',
        provider: data.provider ?? 'gemini',
        model: data.model ?? null,
        status: 'SUCCEEDED',
        inputTokens: data.usage?.promptTokens ?? null,
        outputTokens: data.usage?.completionTokens ?? null,
        totalTokens: data.usage?.totalTokens ?? null,
        latencyMs: data.latencyMs,
      });
      const completed = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIMessage.update({
          where: { id: regenMsg.id },
          data: {
            status: AIMessageStatus.COMPLETED,
            content: data.answer,
            appliedFilters: data.appliedFilters as Prisma.InputJsonValue,
            relevantDateRange: data.relevantDateRange
              ? (data.relevantDateRange as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            dataSources: data.dataSources as unknown as Prisma.InputJsonValue,
            structuredBlocks: (data.structuredBlocks ?? []) as unknown as Prisma.InputJsonValue,
            limitations: data.limitations as unknown as Prisma.InputJsonValue,
            provider: data.provider ?? 'gemini',
            model: data.model ?? null,
            promptTokens: data.usage?.promptTokens ?? null,
            completionTokens: data.usage?.completionTokens ?? null,
            totalTokens: data.usage?.totalTokens ?? null,
            latencyMs: data.latencyMs,
          },
        }),
      );

      await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIConversation.update({
          where: { id: conv.id },
          data: { lastMessageAt: new Date() },
        }),
      );

      return { assistantMessage: this.toMessageRecord(completed) };
    } catch (error) {
      if (regenMsgId) {
        await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
          db.aIMessage.update({
            where: { id: regenMsgId },
            data: {
              status: AIMessageStatus.FAILED,
              content: 'Regeneration failed unexpectedly.',
              errorCode: 'AI_INTERNAL_ERROR',
            },
          }),
        );
      }
      throw error;
    } finally {
      await releaseQuota();
      await releaseLock();
    }
  }

  private ensureWebActor(actor: AuthenticatedUser): void {
    if (
      actor.role === SystemRole.SUPER_ADMIN ||
      actor.role === SystemRole.FIELD_AGENT ||
      actor.platform !== 'web'
    ) {
      throw new ForbiddenException('Your role does not have access to Ask TraceMind.');
    }
  }

  private requireAllowedTools(actor: AuthenticatedUser) {
    const tools = this.toolRegistry.getAllowedToolNamesForUser(actor);
    if (tools.length === 0) {
      throw new ForbiddenException('Your role does not have permission to invoke AI analytics tools.');
    }
    return tools;
  }

  private rlsScope(actor: AuthenticatedUser) {
    return {
      userId: actor.id,
      organizationId: actor.organizationId ?? null,
      role: actor.role,
    };
  }

  private async findAuthorizedConversation(actor: AuthenticatedUser, conversationId: string) {
    this.ensureWebActor(actor);

    const conv = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIConversation.findFirst({
        where: {
          id: conversationId,
          deletedAt: null,
        },
      }),
    );

    if (!conv || conv.ownerUserId !== actor.id) {
      throw new NotFoundException('Conversation not found');
    }

    if (
      actor.role !== SystemRole.SUPER_ADMIN &&
      conv.organizationId !== (actor.organizationId ?? null)
    ) {
      throw new ForbiddenException(
        'This historical conversation belongs to an organization outside your current access scope.',
      );
    }

    return conv;
  }

  private async validateAndScopeFilters(
    actor: AuthenticatedUser,
    filters?: AIQueryFilterInput,
  ): Promise<AIQueryFilterInput> {
    const clean: AIQueryFilterInput = { ...(filters ?? {}) };
    if (
      actor.role !== SystemRole.SUPER_ADMIN &&
      clean.organizationId &&
      clean.organizationId !== actor.organizationId
    ) {
      throw new ForbiddenException('Cross-organization filter access is denied.');
    }
    if (actor.role !== SystemRole.SUPER_ADMIN) {
      clean.organizationId = actor.organizationId ?? undefined;
    }
    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      if (clean.teamId && !scope.teamIds.includes(clean.teamId)) {
        throw new ForbiddenException('Cross-team filter access is denied.');
      }
      if (clean.employeeId && !scope.employeeIds.includes(clean.employeeId)) {
        throw new ForbiddenException('Employee filter is outside your assigned teams.');
      }
    }
    if (clean.preset === 'custom') {
      if (!clean.startDate || !clean.endDate) {
        throw new BadRequestException('Both startDate and endDate are required when preset is custom');
      }
      const startKey = clean.startDate.slice(0, 10);
      const endKey = clean.endDate.slice(0, 10);
      if (startKey > endKey) {
        throw new BadRequestException('startDate cannot be later than endDate');
      }
      const spanDays =
        Math.floor(
          (Date.parse(`${endKey}T00:00:00Z`) - Date.parse(`${startKey}T00:00:00Z`)) / 86_400_000,
        ) + 1;
      if (spanDays > 366) {
        throw new BadRequestException('Custom date range cannot exceed 366 days');
      }
    }
    return clean;
  }

  private async resolveTurnFilters(
    actor: AuthenticatedUser,
    storedFilters: Prisma.JsonValue | null,
    overrideFilters?: AIQueryFilterInput,
  ): Promise<AIQueryFilterInput> {
    const base =
      storedFilters && typeof storedFilters === 'object' && !Array.isArray(storedFilters)
        ? { ...(storedFilters as AIQueryFilterInput) }
        : {};

    // Drop stale stored team/employee filters if user's scope narrowed so active turns stay valid
    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      if (base.teamId && !scope.teamIds.includes(base.teamId) && !overrideFilters?.teamId) {
        delete base.teamId;
      }
      if (
        base.employeeId &&
        !scope.employeeIds.includes(base.employeeId) &&
        !overrideFilters?.employeeId
      ) {
        delete base.employeeId;
      }
    }
    if (actor.role !== SystemRole.SUPER_ADMIN) {
      base.organizationId = actor.organizationId ?? undefined;
    }

    const merged: AIQueryFilterInput = {
      ...base,
      ...(overrideFilters ?? {}),
    };
    return this.validateAndScopeFilters(actor, merged);
  }

  private async captureScopeMetadata(actor: AuthenticatedUser): Promise<Record<string, unknown>> {
    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      return { role: actor.role, ledTeamIds: scope.teamIds };
    }
    return { role: actor.role, organizationId: actor.organizationId };
  }

  private async buildHistoricalAuthContext(
    actor: AuthenticatedUser,
    conv: { roleAtCreation: string; scopeMetadata: Prisma.JsonValue | null },
  ): Promise<{
    actor: AuthenticatedUser;
    allowedTools: Set<string>;
    currentTeamIds: string[];
    currentEmployeeIds: string[];
    roleNarrowed: boolean;
    teamsRemoved: boolean;
    accessWarning: string | null;
  }> {
    const allowedTools = new Set<string>(this.toolRegistry.getAllowedToolNamesForUser(actor));
    let currentTeamIds: string[] = [];
    let currentEmployeeIds: string[] = [];
    if (actor.role === SystemRole.TEAM_LEADER) {
      const scope = await this.scopeService.getTeamLeaderScope(actor);
      currentTeamIds = scope.teamIds;
      currentEmployeeIds = scope.employeeIds;
    }

    const rank: Record<string, number> = {
      [SystemRole.SUPER_ADMIN]: 3,
      [SystemRole.ORGANIZATION_ADMIN]: 2,
      [SystemRole.TEAM_LEADER]: 1,
      [SystemRole.FIELD_AGENT]: 0,
    };
    const roleNarrowed = (rank[actor.role] ?? 0) < (rank[conv.roleAtCreation] ?? 0);

    let teamsRemoved = false;
    if (
      actor.role === SystemRole.TEAM_LEADER &&
      conv.scopeMetadata &&
      typeof conv.scopeMetadata === 'object'
    ) {
      const oldTeams = Array.isArray((conv.scopeMetadata as Record<string, unknown>).ledTeamIds)
        ? ((conv.scopeMetadata as Record<string, unknown>).ledTeamIds as string[])
        : [];
      if (oldTeams.length > 0 && oldTeams.some((id) => !currentTeamIds.includes(id))) {
        teamsRemoved = true;
      }
    }

    let accessWarning: string | null = null;
    if (roleNarrowed) {
      accessWarning = `Your role changed from ${conv.roleAtCreation} to ${actor.role}. Out-of-scope historical messages were redacted and excluded from AI context.`;
    } else if (conv.roleAtCreation !== actor.role) {
      accessWarning = `Your role changed from ${conv.roleAtCreation} to ${actor.role}. New queries will use your current permissions.`;
    } else if (teamsRemoved) {
      accessWarning =
        'Your assigned teams have changed since this conversation started. Messages from unassigned teams were redacted and excluded from AI context.';
    }

    return {
      actor,
      allowedTools,
      currentTeamIds,
      currentEmployeeIds,
      roleNarrowed,
      teamsRemoved,
      accessWarning,
    };
  }

  private isMessageUnauthorized(
    msg: {
      role: AIMessageRole | string;
      appliedFilters: Prisma.JsonValue | null;
      dataSources: Prisma.JsonValue | null;
      structuredBlocks: Prisma.JsonValue | null;
    },
    _conv: { roleAtCreation: string },
    authCtx: Awaited<ReturnType<AIConversationService['buildHistoricalAuthContext']>>,
  ): boolean {
    if (msg.role !== AIMessageRole.ASSISTANT) {
      return false;
    }

    const sources = Array.isArray(msg.dataSources)
      ? (msg.dataSources as Array<{ tool?: string; appliedFilters?: AIQueryFilterInput }>)
      : [];

    for (const src of sources) {
      if (src.tool && !authCtx.allowedTools.has(src.tool)) {
        return true;
      }
      if (authCtx.actor.role !== SystemRole.SUPER_ADMIN && src.appliedFilters?.organizationId) {
        if (src.appliedFilters.organizationId !== authCtx.actor.organizationId) {
          return true;
        }
      }
      if (authCtx.actor.role === SystemRole.TEAM_LEADER) {
        if (
          src.appliedFilters?.teamId &&
          !authCtx.currentTeamIds.includes(src.appliedFilters.teamId)
        ) {
          return true;
        }
        if (
          src.appliedFilters?.employeeId &&
          !authCtx.currentEmployeeIds.includes(src.appliedFilters.employeeId)
        ) {
          return true;
        }
      }
    }

    const filters =
      msg.appliedFilters && typeof msg.appliedFilters === 'object' && !Array.isArray(msg.appliedFilters)
        ? (msg.appliedFilters as AIQueryFilterInput)
        : null;

    if (authCtx.actor.role !== SystemRole.SUPER_ADMIN && filters?.organizationId) {
      if (filters.organizationId !== authCtx.actor.organizationId) {
        return true;
      }
    }

    if (authCtx.actor.role === SystemRole.TEAM_LEADER) {
      if (filters?.teamId && !authCtx.currentTeamIds.includes(filters.teamId)) {
        return true;
      }
      if (filters?.employeeId && !authCtx.currentEmployeeIds.includes(filters.employeeId)) {
        return true;
      }
      if ((authCtx.roleNarrowed || authCtx.teamsRemoved) && (sources.length > 0 || filters)) {
        const scopedExplicitTeam = filters?.teamId && authCtx.currentTeamIds.includes(filters.teamId);
        if (!scopedExplicitTeam) {
          return true;
        }
      }
    } else if (authCtx.roleNarrowed && sources.length > 0) {
      // Previously SUPER_ADMIN data might mix multiple orgs when no explicit single org matches
      const hasSingleAuthorizedOrg =
        Boolean(filters?.organizationId) && filters?.organizationId === authCtx.actor.organizationId;
      if (!hasSingleAuthorizedOrg) {
        return true;
      }
    }

    return false;
  }

  private toAuthorizedMessageRecord(
    msg: Parameters<AIConversationService['toMessageRecord']>[0],
    conv: { roleAtCreation: string },
    authCtx: Awaited<ReturnType<AIConversationService['buildHistoricalAuthContext']>>,
  ): AIMessageRecord {
    if (this.isMessageUnauthorized(msg, conv, authCtx)) {
      return {
        id: msg.id,
        conversationId: msg.conversationId,
        role: msg.role as AIMessageRecord['role'],
        status: msg.status as AIMessageRecord['status'],
        content:
          '[Redacted: operational data from a role or team scope you are no longer authorized to view.]',
        requestId: msg.requestId,
        appliedFilters: null,
        relevantDateRange: null,
        dataSources: [],
        structuredBlocks: [],
        limitations: ['Historical operational content redacted due to updated role or team permissions.'],
        usage: null,
        latencyMs: msg.latencyMs,
        errorCode: msg.errorCode,
        redacted: true,
        createdAt: msg.createdAt.toISOString(),
        updatedAt: msg.updatedAt.toISOString(),
      };
    }

    return this.toMessageRecord(msg);
  }

  private async persistInitialTurnMessages(params: {
    actor: AuthenticatedUser;
    conversation: { id: string; title: string; deletedAt: Date | null };
    question: string;
    effectiveFilters: AIQueryFilterInput;
    requestId: string;
    idempotencyKey?: string;
  }) {
    const { actor, conversation, question, effectiveFilters, requestId, idempotencyKey } = params;
    const nextTitle =
      conversation.title === 'New Conversation'
        ? this.sanitizeTitle(question) || 'New Conversation'
        : conversation.title;

    return withPrismaRls(this.prisma, this.rlsScope(actor), async (tx) => {
      try {
        const userMsg = await tx.aIMessage.create({
          data: {
            conversationId: conversation.id,
            role: AIMessageRole.USER,
            status: AIMessageStatus.COMPLETED,
            content: question,
            requestId,
            ...(idempotencyKey ? { idempotencyKey } : {}),
            appliedFilters: effectiveFilters as Prisma.InputJsonValue,
          },
        });

        const assistantMsg = await tx.aIMessage.create({
          data: {
            conversationId: conversation.id,
            role: AIMessageRole.ASSISTANT,
            status: AIMessageStatus.PENDING,
            content: '',
            requestId,
            appliedFilters: effectiveFilters as Prisma.InputJsonValue,
          },
        });

        await tx.aIConversation.update({
          where: { id: conversation.id },
          data: {
            title: nextTitle,
            activeFilters: effectiveFilters as Prisma.InputJsonValue,
            lastMessageAt: new Date(),
          },
        });

        return { userMsg, assistantMsg, nextTitle };
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new ConflictException({
            code: 'DUPLICATE_MESSAGE_SUBMISSION',
            message: 'This message submission was already received.',
          });
        }
        throw err;
      }
    });
  }

  private async findIdempotentPair(
    actor: AuthenticatedUser,
    conversationId: string,
    idempotencyKey: string,
  ) {
    const userMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.findFirst({
        where: { conversationId, idempotencyKey, role: AIMessageRole.USER },
      }),
    );
    if (!userMsg) return null;

    const assistantMsg = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.findFirst({
        where: {
          conversationId,
          role: AIMessageRole.ASSISTANT,
          ...(userMsg.requestId ? { requestId: userMsg.requestId } : { createdAt: { gte: userMsg.createdAt } }),
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
    if (!assistantMsg) return null;
    return { userMsg, assistantMsg };
  }

  private async loadBoundedContext(
    actor: AuthenticatedUser,
    conv: { id: string; summaryText: string | null; roleAtCreation: string; scopeMetadata: Prisma.JsonValue | null },
    excludeAfterMessageId: string,
  ): Promise<{ history: ConversationTurnPayload[]; summaryText: string | null }> {
    const [allCompleted, authCtx] = await Promise.all([
      withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIMessage.findMany({
          where: {
            conversationId: conv.id,
            status: AIMessageStatus.COMPLETED,
            NOT: { id: excludeAfterMessageId },
          },
          orderBy: { createdAt: 'desc' },
          take: MAX_CONTEXT_MESSAGES * 2,
        }),
      ),
      this.buildHistoricalAuthContext(actor, conv),
    ]);

    const chronological = allCompleted.reverse();
    const unauthorizedSet = new Set<string>();
    let anyRedacted = false;
    for (const msg of chronological) {
      if (this.isMessageUnauthorized(msg, conv, authCtx)) {
        unauthorizedSet.add(msg.id);
        anyRedacted = true;
      }
    }

    const suppressSummary = anyRedacted || authCtx.roleNarrowed || authCtx.teamsRemoved;
    const effectiveSummary = suppressSummary ? null : conv.summaryText?.slice(0, 1200) ?? null;

    const history: ConversationTurnPayload[] = [];
    let usedChars = (effectiveSummary ?? '').length;

    const authorizedOnly = chronological.filter((m) => !unauthorizedSet.has(m.id)).slice(-MAX_CONTEXT_MESSAGES);

    for (const msg of authorizedOnly) {
      if (msg.id === excludeAfterMessageId) continue;
      const role: 'user' | 'model' = msg.role === AIMessageRole.USER ? 'user' : 'model';
      const trimmedContent = msg.content.slice(0, 1200);
      let hint: string | undefined;

      if (msg.role === AIMessageRole.ASSISTANT) {
        const sources = Array.isArray(msg.dataSources)
          ? (msg.dataSources as Array<{ tool?: string }>)
              .map((s) => s.tool)
              .filter(Boolean)
              .join(',')
          : '';
        const dr = msg.relevantDateRange as { startDate?: string; endDate?: string; timezone?: string } | null;
        if (sources || dr?.startDate) {
          hint = `[Prior turn metadata: tools=${sources || 'none'}, period=${dr?.startDate ?? '?'}..${dr?.endDate ?? '?'} (${dr?.timezone ?? 'UTC'})]`;
        }
      }

      const nextLen = trimmedContent.length + (hint?.length ?? 0);
      if (usedChars + nextLen > MAX_CONTEXT_CHARS) {
        break;
      }
      usedChars += nextLen;
      history.push({ role, content: trimmedContent, ...(hint ? { metadataHint: hint } : {}) });
    }

    return {
      history,
      summaryText: effectiveSummary,
    };
  }

  private async refreshRollingSummary(
    actor: AuthenticatedUser,
    conversationId: string,
    existingSummary: string | null,
  ): Promise<void> {
    const total = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.count({
        where: { conversationId, status: AIMessageStatus.COMPLETED },
      }),
    );
    if (total <= MAX_CONTEXT_MESSAGES) return;

    const olderMessages = await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
      db.aIMessage.findMany({
        where: { conversationId, status: AIMessageStatus.COMPLETED },
        orderBy: { createdAt: 'asc' },
        take: Math.max(0, total - MAX_CONTEXT_MESSAGES),
        select: { role: true, content: true, relevantDateRange: true },
      }),
    );

    const snippets = olderMessages
      .filter((m) => m.role === AIMessageRole.USER)
      .slice(-5)
      .map((m) => `- ${this.sanitizeTitle(m.content, 120)}`);

    if (snippets.length === 0) return;
    const summary = `Earlier topics covered in this conversation:\n${snippets.join('\n')}`.slice(0, 1200);
    if (summary !== existingSummary) {
      await withPrismaRls(this.prisma, this.rlsScope(actor), (db) =>
        db.aIConversation.update({
          where: { id: conversationId },
          data: { summaryText: summary },
        }),
      );
    }
  }

  private sanitizeTitle(raw?: string | null, maxLen = 120): string {
    if (!raw) return '';
    return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
  }

  private toSummary(
    conv: {
      id: string;
      title: string;
      organizationId: string | null;
      roleAtCreation: SystemRole | string;
      activeFilters: Prisma.JsonValue | null;
      lastMessageAt: Date;
      createdAt: Date;
      updatedAt: Date;
    },
    messageCount?: number,
  ): AIConversationSummary {
    return {
      id: conv.id,
      title: conv.title,
      organizationId: conv.organizationId,
      roleAtCreation: String(conv.roleAtCreation),
      activeFilters: (conv.activeFilters as AIQueryFilterInput | null) ?? null,
      lastMessageAt: conv.lastMessageAt.toISOString(),
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      ...(messageCount !== undefined ? { messageCount } : {}),
    };
  }

  private toMessageRecord(msg: {
    id: string;
    conversationId: string;
    role: AIMessageRole | string;
    status: AIMessageStatus | string;
    content: string;
    requestId: string | null;
    appliedFilters: Prisma.JsonValue | null;
    relevantDateRange: Prisma.JsonValue | null;
    dataSources: Prisma.JsonValue | null;
    structuredBlocks: Prisma.JsonValue | null;
    limitations: Prisma.JsonValue | null;
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
    latencyMs: number | null;
    errorCode: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): AIMessageRecord {
    return {
      id: msg.id,
      conversationId: msg.conversationId,
      role: msg.role as AIMessageRecord['role'],
      status: msg.status as AIMessageRecord['status'],
      content: msg.content,
      requestId: msg.requestId,
      appliedFilters: (msg.appliedFilters as AIQueryFilterInput | null) ?? null,
      relevantDateRange: (msg.relevantDateRange as AIMessageRecord['relevantDateRange']) ?? null,
      dataSources: (msg.dataSources as AIMessageRecord['dataSources']) ?? null,
      structuredBlocks: (msg.structuredBlocks as AIStructuredBlock[] | null) ?? null,
      limitations: (msg.limitations as string[] | null) ?? null,
      usage:
        msg.promptTokens !== null || msg.completionTokens !== null || msg.totalTokens !== null
          ? {
              promptTokens: msg.promptTokens,
              completionTokens: msg.completionTokens,
              totalTokens: msg.totalTokens,
            }
          : null,
      latencyMs: msg.latencyMs,
      errorCode: msg.errorCode,
      createdAt: msg.createdAt.toISOString(),
      updatedAt: msg.updatedAt.toISOString(),
    };
  }
}
