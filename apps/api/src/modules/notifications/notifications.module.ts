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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
    query: PaginationQueryDto,
  ) {
    const skip = (query.page - 1) * query.limit;
    const where = this.buildActorFilter(actor);

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: query.sortOrder },
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...where, isRead: false } }),
    ]);

    return {
      items,
      unreadCount,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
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
          actionUrl: input.actionUrl?.slice(0, 255) ?? null,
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
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() query: PaginationQueryDto) {
    return this.notificationsService.findForUser(user, query);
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
