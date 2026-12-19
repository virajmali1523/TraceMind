import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { SystemRole } from '@tracemind/shared-types';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '@/database/prisma.service';
import { JwtAccessPayload } from '@/modules/auth/strategies/jwt.strategy';

@WebSocketGateway({
  namespace: '/operations',
  cors: {
    origin: (origin, callback) => {
      const allowed = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
      if (!origin || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by WebSocket CORS policy'), false);
      }
    },
    credentials: true,
  },
})
@Injectable()
export class OperationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(OperationsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(@ConnectedSocket() client: Socket): Promise<void> {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ??
        client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.configService.get<string>('auth.accessSecret'),
      });

      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, deletedAt: null, status: 'ACTIVE' },
        select: {
          id: true,
          organizationId: true,
          role: { select: { systemRole: true } },
          organization: { select: { isActive: true, deletedAt: true } },
        },
      });
      if (!user) {
        client.disconnect(true);
        return;
      }
      if (
        user.role.systemRole !== SystemRole.SUPER_ADMIN &&
        (!user.organization || !user.organization.isActive || user.organization.deletedAt)
      ) {
        client.disconnect(true);
        return;
      }

      if (user.organizationId) {
        const orgRoom = `org:${user.organizationId}`;
        await client.join(orgRoom);
        this.logger.debug(`Socket ${client.id} joined tenant room ${orgRoom}`);
      }
      client.data.organizationId = user.organizationId;
      client.data.userId = user.id;
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(@ConnectedSocket() client: Socket): void {
    this.logger.debug(`Socket ${client.id} disconnected`);
  }

  emitToOrganization(organizationId: string, event: string, payload: unknown): void {
    this.server?.to(`org:${organizationId}`).emit(event, payload);
  }
}
