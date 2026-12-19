import {
  AssignmentPriority,
  AssignmentStatus,
  PrismaClient,
  SystemRole,
  UserStatus,
} from '@prisma/client';
import { EnterpriseSeedConfig } from './seed-config';
import { SeededCustomerBlueprint } from './seed-customers';
import { OrganizationBlueprint } from './seed-organizations';
import { deterministicUuid, SeededRandom } from './seed-random';
import { OperationalScenarioPlan } from './seed-scenarios';
import { SeededTeamBlueprint } from './seed-teams';
import { SeededUserBlueprint } from './seed-users';

export interface AssignmentPlan {
  id: string;
  organizationId: string;
  customerId: string;
  assigneeId: string | null;
  teamId: string | null;
  createdById: string;
  title: string;
  description: string;
  status: AssignmentStatus;
  priority: AssignmentPriority;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  dueAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

const INDUSTRY_TASK_TITLES: Record<string, string[]> = {
  'Real Estate': [
    'On-site villa walkthrough & floorplan review',
    'Commercial lease renewal & documentation check',
    'Channel partner brokerage settlement audit',
    'Site booking KYC collection & unit handover',
    'Builder inventory audit & possession check',
  ],
  'Pharmaceutical Sales': [
    'Quarterly stockist audit & SKU availability check',
    'Hospital formulary briefing & sample drop',
    'Cold-chain storage compliance inspection',
    'Clinic physician detailing & prescription review',
    'Distributor credit reconciliation visit',
  ],
  'FMCG Distribution': [
    'Weekly retail shelf replenishment audit',
    'New product display & trade scheme onboarding',
    'Distributor warehouse stock count',
    'Key account outstanding invoice collection',
    'Festival assortment pre-booking round',
  ],
  'Solar and Energy Services': [
    'Rooftop inverter telemetry & string check',
    'Industrial net-metering inspection & handover',
    'Pre-installation shadow analysis site survey',
    'Preventive panel cleaning & thermal audit',
    'Commercial PPA documentation & sign-off',
  ],
  'Field Services': [
    'Quarterly HVAC & MEP preventive service',
    'Emergency equipment breakdown diagnostics',
    'Annual maintenance contract compliance inspection',
    'Spare part replacement & customer sign-off',
    'Facility safety & power backup audit',
  ],
};

export function planAssignments(
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  teams: SeededTeamBlueprint[],
  users: SeededUserBlueprint[],
  customers: SeededCustomerBlueprint[],
  scenarios: OperationalScenarioPlan,
  rng: SeededRandom,
): AssignmentPlan[] {
  const assignments: AssignmentPlan[] = [];
  const dayMs = 24 * 60 * 60 * 1000;
  const hourMs = 60 * 60 * 1000;
  const refMs = config.referenceDate.getTime();

  // Scale target per active employee to yield ~12,000 rows in STANDARD (~140 agents * 85 = 11,900)
  const scaleFactor = Math.max(0.25, config.historyDays / 180);

  for (const org of orgs) {
    const orgTeams = teams.filter((t) => t.organizationId === org.id);
    const orgAdmin = users.find(
      (u) => u.organizationId === org.id && u.systemRole === SystemRole.ORGANIZATION_ADMIN,
    )!;
    const activeCustomers = customers.filter(
      (c) => c.organizationId === org.id && c.deletedAt === null && c.archetype !== 'UNATTENDED',
    );
    const titles = INDUSTRY_TASK_TITLES[org.industry] ?? INDUSTRY_TASK_TITLES['Field Services']!;

    let seq = 1;

    for (const team of orgTeams) {
      const teamProfile = scenarios.teamProfiles.get(team.id) ?? 'STABLE_OPERATIONS';
      const teamAgents = users.filter(
        (u) =>
          u.organizationId === org.id &&
          u.teamId === team.id &&
          u.systemRole === SystemRole.FIELD_AGENT &&
          u.status === UserStatus.ACTIVE,
      );
      const teamCustomers = activeCustomers.filter((c) => c.primaryTeamId === team.id);
      const customerPool = teamCustomers.length > 0 ? teamCustomers : activeCustomers;
      if (customerPool.length === 0) continue;

      for (const agent of teamAgents) {
        const tag = scenarios.employeeTags.get(agent.id) ?? 'NORMAL';
        const creatorId = rng.bool(0.75) ? team.leaderId : orgAdmin.id;

        const baseCount = tag === 'COLD_START' ? 4 : Math.max(12, Math.round(84 * scaleFactor));

        // Ensure explicit scenario counts in last 14 days
        const explicitOverdueNeeded =
          tag === 'OVERDUE_ASSIGNMENTS_TRIGGER'
            ? 5
            : teamProfile === 'DECLINING_OPERATIONS'
              ? 3
              : 0;

        // Workload imbalance explicit open queue counts in last 14 days
        const explicitOpenWorkload =
          tag === 'HIGH_WORKLOAD_TARGET' ? 9 : tag === 'LOW_WORKLOAD_PEER' ? 1 : 0;

        for (let i = 0; i < baseCount; i++) {
          const customer = rng.pick(customerPool);
          const maxDaysBack = tag === 'COLD_START' ? 4 : Math.max(7, config.historyDays - 2);
          let daysAgo = rng.int(1, maxDaysBack);

          // Ensure declining team has consistent completions in baseline weeks -2..-5 (i=6..44) and sharp drop in last 7 days
          if (teamProfile === 'DECLINING_OPERATIONS' && i < 6) {
            daysAgo = rng.int(1, 6);
          } else if (teamProfile === 'DECLINING_OPERATIONS' && i >= 6 && i < 45) {
            const weekSlot = (i - 6) % 5;
            daysAgo = rng.int(8 + weekSlot * 7, 14 + weekSlot * 7);
          }

          let status: AssignmentStatus;
          let priority: AssignmentPriority;
          let dueAt: Date;
          let createdAt: Date;
          let completedAt: Date | null = null;

          if (i < explicitOverdueNeeded) {
            status = i % 2 === 0 ? AssignmentStatus.ASSIGNED : AssignmentStatus.IN_PROGRESS;
            priority = i < 2 ? AssignmentPriority.HIGH : AssignmentPriority.MEDIUM;
            const overdueDaysAgo = rng.int(2, 10);
            createdAt = new Date(refMs - (overdueDaysAgo + 3) * dayMs);
            dueAt = new Date(refMs - overdueDaysAgo * dayMs);
          } else if (teamProfile === 'DECLINING_OPERATIONS' && i >= 45 && i < Math.round(baseCount * 0.88)) {
            // Keep daysAgo 8..42 reserved for baseline completions (i=6..44), put overdue backlog in older/other indices
            status = i % 2 === 0 ? AssignmentStatus.IN_PROGRESS : AssignmentStatus.ASSIGNED;
            priority = i % 6 === 0 ? AssignmentPriority.HIGH : AssignmentPriority.MEDIUM;
            const overdueDaysAgo = rng.int(1, 14);
            createdAt = new Date(refMs - (overdueDaysAgo + 4) * dayMs);
            dueAt = new Date(refMs - overdueDaysAgo * dayMs);
          } else if (explicitOpenWorkload > 0 && i < explicitOpenWorkload) {
            status = i % 2 === 0 ? AssignmentStatus.ASSIGNED : AssignmentStatus.IN_PROGRESS;
            priority = rng.pick([AssignmentPriority.MEDIUM, AssignmentPriority.HIGH]);
            createdAt = new Date(refMs - rng.int(1, 10) * dayMs);
            dueAt = new Date(refMs + rng.int(1, 6) * dayMs);
          } else {
            createdAt = new Date(refMs - daysAgo * dayMs);
            if (createdAt < customer.createdAt) {
              createdAt = new Date(customer.createdAt.getTime() + 2 * hourMs);
            }
            if (createdAt < agent.createdAt) {
              createdAt = new Date(agent.createdAt.getTime() + 2 * hourMs);
            }

            dueAt = new Date(createdAt.getTime() + rng.int(1, 5) * dayMs);

            if (teamProfile === 'DECLINING_OPERATIONS' && daysAgo <= 7) {
              status = i < 2 ? AssignmentStatus.COMPLETED : AssignmentStatus.IN_PROGRESS;
            } else if (teamProfile === 'DECLINING_OPERATIONS' && daysAgo > 7 && daysAgo <= 43) {
              status = AssignmentStatus.COMPLETED;
            } else if (teamProfile === 'WORKLOAD_IMBALANCE') {
              // Keep non-target members' older assignments completed so open workload stays realistic (<=2/agent) vs HIGH_WORKLOAD_TARGET (10+)
              if (daysAgo > 5) {
                status = rng.bool(0.95) ? AssignmentStatus.COMPLETED : AssignmentStatus.CANCELLED;
              } else {
                status = AssignmentStatus.COMPLETED;
              }
            } else if (teamProfile === 'STABLE_OPERATIONS') {
              // Keep open pipeline evenly balanced across agents (~2-3 open per agent) to avoid spurious WORKLOAD_IMBALANCE
              status = i < 3 ? (i % 2 === 0 ? AssignmentStatus.IN_PROGRESS : AssignmentStatus.ASSIGNED) : AssignmentStatus.COMPLETED;
              if (i < 3) {
                dueAt = new Date(refMs + rng.int(1, 5) * dayMs);
              }
            } else if (daysAgo <= 10) {
              // Recent active pipeline (~upcoming/in-progress)
              status = rng.weighted([
                { value: AssignmentStatus.COMPLETED, weight: 48 },
                { value: AssignmentStatus.IN_PROGRESS, weight: 22 },
                { value: AssignmentStatus.ASSIGNED, weight: 16 },
                { value: AssignmentStatus.PENDING, weight: 11 },
                { value: AssignmentStatus.CANCELLED, weight: 3 },
              ]);
            } else {
              // Older historical tasks mostly finalized (~90% completed, ~4% cancelled, ~6% remaining open/follow-up)
              status = rng.weighted([
                { value: AssignmentStatus.COMPLETED, weight: 88 },
                { value: AssignmentStatus.CANCELLED, weight: 5 },
                { value: AssignmentStatus.IN_PROGRESS, weight: 4 },
                { value: AssignmentStatus.ASSIGNED, weight: 2 },
                { value: AssignmentStatus.PENDING, weight: 1 },
              ]);
            }

            // Cap non-overdue open assignments on LOW_WORKLOAD_PEER in recent 14 days
            if (tag === 'LOW_WORKLOAD_PEER' && daysAgo <= 14) {
              status = AssignmentStatus.COMPLETED;
            }

            priority = rng.weighted([
              { value: AssignmentPriority.LOW, weight: 20 },
              { value: AssignmentPriority.MEDIUM, weight: 48 },
              { value: AssignmentPriority.HIGH, weight: 24 },
              { value: AssignmentPriority.URGENT, weight: 8 },
            ]);

            if (status === AssignmentStatus.COMPLETED) {
              const finishOffset = rng.int(4, Math.max(8, Math.round((dueAt.getTime() - createdAt.getTime()) / hourMs)));
              const candidateEnd = new Date(createdAt.getTime() + finishOffset * hourMs);
              completedAt = candidateEnd > config.referenceDate
                ? new Date(config.referenceDate.getTime() - rng.int(1, 6) * hourMs)
                : candidateEnd;
            } else if (
              tag === 'NORMAL' &&
              priority === AssignmentPriority.HIGH &&
              dueAt.getTime() < refMs
            ) {
              // Keep HIGH priority overdue concentrated in scenario targets rather than noisy background
              priority = AssignmentPriority.MEDIUM;
            }
          }

          const scheduledStart = new Date(createdAt.getTime() + 1 * hourMs);
          const scheduledEnd = dueAt;

          assignments.push({
            id: deterministicUuid('assignment', `${org.id}:${seq}`),
            organizationId: org.id,
            customerId: customer.id,
            assigneeId: status === AssignmentStatus.PENDING ? null : agent.id,
            teamId: team.id,
            createdById: creatorId,
            title: `${rng.pick(titles)} — ${customer.companyName.split(' - ')[0]}`,
            description: `Field operation scheduled for ${customer.companyName} (${team.region}).`,
            status,
            priority,
            scheduledStart,
            scheduledEnd,
            dueAt,
            completedAt,
            createdAt,
          });
          seq++;
        }
      }
    }
  }

  return assignments;
}

export async function seedAssignments(
  prisma: PrismaClient,
  assignments: AssignmentPlan[],
): Promise<string[]> {
  const BATCH_SIZE = 500;
  for (let i = 0; i < assignments.length; i += BATCH_SIZE) {
    const chunk = assignments.slice(i, i + BATCH_SIZE);
    await prisma.assignment.createMany({
      data: chunk.map((a) => ({
        id: a.id,
        organizationId: a.organizationId,
        customerId: a.customerId,
        assigneeId: a.assigneeId,
        teamId: a.teamId,
        createdById: a.createdById,
        title: a.title,
        description: a.description,
        status: a.status,
        priority: a.priority,
        scheduledStart: a.scheduledStart,
        scheduledEnd: a.scheduledEnd,
        dueAt: a.dueAt,
        completedAt: a.completedAt,
        createdAt: a.createdAt,
      })),
      skipDuplicates: true,
    });
  }

  return assignments.map((a) => a.id);
}
