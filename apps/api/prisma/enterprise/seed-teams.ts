import { PrismaClient, SystemRole } from '@prisma/client';
import { EnterpriseSeedConfig } from './seed-config';
import { OrganizationBlueprint } from './seed-organizations';
import { deterministicUuid } from './seed-random';
import { SeededUserBlueprint } from './seed-users';

export interface SeededTeamBlueprint {
  id: string;
  organizationId: string;
  orgKey: string;
  teamIndex: number;
  name: string;
  region: string;
  description: string;
  leaderId: string;
  memberUserIds: string[];
  agentUserIds: string[];
  centerLat: number;
  centerLng: number;
  createdAt: Date;
}

export function planTeams(
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  users: SeededUserBlueprint[],
): SeededTeamBlueprint[] {
  const dayMs = 24 * 60 * 60 * 1000;
  const teams: SeededTeamBlueprint[] = [];

  for (const org of orgs) {
    for (let tIdx = 0; tIdx < org.teamCount; tIdx++) {
      const teamId = deterministicUuid('team', `${config.datasetVersion}:${org.slug}:t${tIdx + 1}`);
      const leader = users.find(
        (u) =>
          u.organizationId === org.id &&
          u.systemRole === SystemRole.TEAM_LEADER &&
          u.teamIndex === tIdx,
      );
      if (!leader) {
        throw new Error(`Missing planned team leader for ${org.slug} team ${tIdx + 1}`);
      }

      const agents = users.filter(
        (u) =>
          u.organizationId === org.id &&
          u.systemRole === SystemRole.FIELD_AGENT &&
          u.teamIndex === tIdx,
      );

      // Spread team zone centers within ~8km around HQ
      const angle = (tIdx / Math.max(1, org.teamCount)) * 2 * Math.PI;
      const offsetDeg = 0.045;
      const centerLat = Number((org.hqLat + Math.cos(angle) * offsetDeg).toFixed(6));
      const centerLng = Number((org.hqLng + Math.sin(angle) * offsetDeg).toFixed(6));

      teams.push({
        id: teamId,
        organizationId: org.id,
        orgKey: org.key,
        teamIndex: tIdx,
        name: org.teamNames[tIdx] ?? `${org.regionLabel} Team ${tIdx + 1}`,
        region: org.teamRegions[tIdx] ?? org.regionLabel,
        description: `${org.industry} field unit covering ${org.teamRegions[tIdx] ?? org.regionLabel}`,
        leaderId: leader.id,
        memberUserIds: [leader.id, ...agents.map((a) => a.id)],
        agentUserIds: agents.map((a) => a.id),
        centerLat,
        centerLng,
        createdAt: new Date(org.createdAt.getTime() + 2 * dayMs),
      });
    }
  }

  return teams;
}

export async function seedTeamsAndMembers(
  prisma: PrismaClient,
  teams: SeededTeamBlueprint[],
): Promise<{ createdTeamIds: string[]; createdTeamMemberIds: string[] }> {
  const createdTeamIds: string[] = [];
  const createdTeamMemberIds: string[] = [];

  for (const team of teams) {
    await prisma.team.upsert({
      where: {
        organizationId_name: {
          organizationId: team.organizationId,
          name: team.name,
        },
      },
      update: {},
      create: {
        id: team.id,
        organizationId: team.organizationId,
        leaderId: team.leaderId,
        name: team.name,
        region: team.region,
        description: team.description,
        createdAt: team.createdAt,
      },
    });
    createdTeamIds.push(team.id);

    for (const userId of team.memberUserIds) {
      const memberId = deterministicUuid('team-member', `${team.id}:${userId}`);
      await prisma.teamMember.upsert({
        where: {
          teamId_userId: {
            teamId: team.id,
            userId,
          },
        },
        update: {},
        create: {
          id: memberId,
          organizationId: team.organizationId,
          teamId: team.id,
          userId,
          joinedAt: team.createdAt,
        },
      });
      createdTeamMemberIds.push(memberId);
    }
  }

  return { createdTeamIds, createdTeamMemberIds };
}
