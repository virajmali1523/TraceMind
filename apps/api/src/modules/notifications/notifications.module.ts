import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { ApiPropertyOptional, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser, NotificationChannel, SystemRole } from '@tracemind/shared-types';
import { AllowPlatforms } from '@/common/decorators/platform.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { PrismaService } from '@/database/prisma.service';

export interface CreateInAppNotificationInput {
  userId: string;
  organizationId: string | null;
  title: string;
  body: string;
  actionUrl?: string | null;
  dedupeKey?: string | null;
  metadata?: Record<string, unknown>;
}

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['all', 'unread', 'read'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'unread', 'read'])
  status?: 'all' | 'unread' | 'read';
}

function hasUnsafeUrlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127 || value[i] === '\\') return true;
  }
  return false;
}

function sanitizeNotificationActionUrl(
  url: string | null | undefined,
  role?: SystemRole,
): string | null {
  if (!url || typeof url !== 'string') return null;
  if (url !== url.trim() || hasUnsafeUrlChars(url)) return null;
  if (!url.startsWith('/') || url.startsWith('//') || /^\/%(?:2f|5c)/i.test(url)) return null;
  try {
    const parsed = new URL(url, 'https://tracemind.local');
    if (parsed.origin !== 'https://tracemind.local') return null;
    const normalizedPath = parsed.pathname.toLowerCase();
    if (
      role === SystemRole.SUPER_ADMIN &&
      ['/intelligence', '/visits', '/attendance', '/assignments', '/customers', '/workforce', '/live-tracking'].some(
        (prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`),
      )
    ) {
      return null;
    }
    if (
      role &&
      role !== SystemRole.SUPER_ADMIN &&
      (normalizedPath === '/platform' || normalizedPath.startsWith('/platform/'))
    ) {
      return null;
    }
    return url.slice(0, 255);
  } catch {
    return null;
  }
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  private buildActorFilter(
    actor: Pick<AuthenticatedUser, 'id' | 'organizationId' | 'role'>,
  ): Prisma.NotificationWhereInput {
    if (actor.role === SystemRole.SUPER_ADMIN) {
      return {
        userId: actor.id,
        organizationId: null,
        AND: [
          {
            OR: [
              { actionUrl: null },
              {
                AND: [
                  { NOT: { actionUrl: { startsWith: '/intelligence' } } },
                  { NOT: { actionUrl: { startsWith: '/visits' } } },
                  { NOT: { actionUrl: { startsWith: '/attendance' } } },
                  { NOT: { actionUrl: { startsWith: '/assignments' } } },
                  { NOT: { actionUrl: { startsWith: '/customers' } } },
                  { NOT: { actionUrl: { startsWith: '/workforce' } } },
                  { NOT: { actionUrl: { startsWith: '/live-tracking' } } },
                ],
              },
            ],
          },
        ],
      };
    }

    return {
      userId: actor.id,
      ...(actor.organizationId ? { organizationId: actor.organizationId } : {}),
    };
  }

  async findForUser(
    actor: Pick<AuthenticatedUser, 'id' | 'organizationId' | 'role'>,
    query: ListNotificationsQueryDto,
  ) {
    const skip = (query.page - 1) * query.limit;
    const baseWhere = this.buildActorFilter(actor);
    const andClauses: Prisma.NotificationWhereInput[] = [];

    if (query.status === 'unread') {
      andClauses.push({ isRead: false });
    } else if (query.status === 'read') {
      andClauses.push({ isRead: true });
    }

    const search = query.search?.trim();
    if (search) {
      andClauses.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { body: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    const filteredWhere: Prisma.NotificationWhereInput =
      andClauses.length > 0 ? { AND: [baseWhere, ...andClauses] } : baseWhere;

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: filteredWhere,
        skip,
        take: query.limit,
        orderBy: { createdAt: query.sortOrder },
      }),
      this.prisma.notification.count({ where: filteredWhere }),
      this.prisma.notification.count({ where: { ...baseWhere, isRead: false } }),
    ]);

    return {
      items: items.map((item) => ({
        ...item,
        actionUrl: sanitizeNotificationActionUrl(item.actionUrl, actor.role),
      })),
      unreadCount,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  async getUnreadCount(
    actor: Pick<AuthenticatedUser, 'id' | 'organizationId' | 'role'>,
  ): Promise<{ unreadCount: number }> {
    const baseWhere = this.buildActorFilter(actor);
    const unreadCount = await this.prisma.notification.count({
      where: { ...baseWhere, isRead: false },
    });
    return { unreadCount };
  }

  async createInAppNotification(input: CreateInAppNotificationInput): Promise<{ created: boolean }> {
    try {
      await this.prisma.notification.create({
        data: {
          userId: input.userId,
          organizationId: input.organizationId,
          channel: NotificationChannel.IN_APP,
          title: input.title.slice(0, 160),
          body: input.body,
          actionUrl: sanitizeNotificationActionUrl(input.actionUrl),
          dedupeKey: input.dedupeKey?.slice(0, 160) ?? null,
          metadata: (input.metadata as Prisma.InputJsonValue | undefined) ?? Prisma.JsonNull,
        },
      });
      return { created: true };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { created: false };
      }
      throw err;
    }
  }

  async markAsRead(
    actor: Pick<AuthenticatedUser, 'id' | 'organizationId' | 'role'>,
    notificationId: string,
  ) {
    const existing = await this.prisma.notification.findFirst({
      where: {
        ...this.buildActorFilter(actor),
        id: notificationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Notification not found');
    }
    if (existing.isRead) {
      return existing;
    }
    return this.prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllAsRead(actor: Pick<AuthenticatedUser, 'id' | 'organizationId'>) {
    if (!actor.id) {
      throw new BadRequestException('Authenticated user is required');
    }
    const result = await this.prisma.notification.updateMany({
      where: {
        userId: actor.id,
        isRead: false,
        ...(actor.organizationId ? { organizationId: actor.organizationId } : {}),
      },
      data: { isRead: true, readAt: new Date() },
    });
    return { updatedCount: result.count };
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@AllowPlatforms('web', 'mobile')
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications for the authenticated user' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: ListNotificationsQueryDto) {
    return this.notificationsService.findForUser(user, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get total unread notification count for the authenticated user' })
  getUnreadCount(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.getUnreadCount(user);
  }

  @Patch('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all unread notifications as read for current user' })
  markAllAsRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(user);
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a notification as read' })
  markAsRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.notificationsService.markAsRead(user, id);
  }
}

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
