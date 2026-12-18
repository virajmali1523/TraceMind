import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuthenticatedUser, SystemRole } from '@tracemind/shared-types';
import { PrismaService } from '@/database/prisma.service';

export interface TeamLeaderScope {
  teamIds: string[];
  employeeIds: string[];
}

@Injectable()
export class AuthorizationScopeService {
  constructor(private readonly prisma: PrismaService) {}

  requireOrganizationId(user: AuthenticatedUser): string {
    if (!user.organizationId) {
      throw new ForbiddenException(
        'An organization context is required for this tenant-scoped operation',
      );
    }
    return user.organizationId;
  }

  async getTeamLeaderScope(user: AuthenticatedUser): Promise<TeamLeaderScope> {
    const organizationId = this.requireOrganizationId(user);

    const ledTeams = await this.prisma.team.findMany({
      where: {
        organizationId,
        leaderId: user.id,
        deletedAt: null,
      },
      select: {
        id: true,
        members: {
          where: {
            user: {
              deletedAt: null,
              role: {
                systemRole: SystemRole.FIELD_AGENT,
              },
            },
          },
          select: {
            userId: true,
          },
        },
      },
    });

    const teamIds = ledTeams.map((t) => t.id);
    const employeeIdSet = new Set<string>();
    for (const team of ledTeams) {
      for (const member of team.members) {
        employeeIdSet.add(member.userId);
      }
    }

    return {
      teamIds,
      employeeIds: Array.from(employeeIdSet),
    };
  }
}
