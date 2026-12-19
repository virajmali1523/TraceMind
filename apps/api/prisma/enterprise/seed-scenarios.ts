import { SystemRole, UserStatus } from '@prisma/client';
import { EnterpriseSeedConfig } from './seed-config';
import { SeededCustomerBlueprint } from './seed-customers';
import { ScenarioExpectation } from './seed-manifest';
import { OrganizationBlueprint } from './seed-organizations';
import { SeededTeamBlueprint } from './seed-teams';
import { SeededUserBlueprint } from './seed-users';

export type TeamBehaviorProfile =
  | 'STABLE_OPERATIONS'
  | 'IMPROVING_OPERATIONS'
  | 'DECLINING_OPERATIONS'
  | 'WORKLOAD_IMBALANCE';

export type EmployeeScenarioTag =
  | 'NORMAL'
  | 'IMPROVING'
  | 'DECLINING_MEMBER'
  | 'REPEATED_LATE_TRIGGER'
  | 'REPEATED_LATE_CONTROL'
  | 'MISSING_PUNCH_OUT_TRIGGER'
  | 'ACTIVE_SHIFT_CONTROL'
  | 'SHORT_DURATION_TRIGGER'
  | 'HALF_DAY_CONTROL'
  | 'MISSING_ATTENDANCE_TRIGGER'
  | 'REJECTED_VISITS_TRIGGER'
  | 'REJECTED_VISITS_CONTROL'
  | 'MISSED_VISITS_TRIGGER'
  | 'GEOFENCE_FAILURE_TRIGGER'
  | 'INCOMPLETE_VISIT_TRIGGER'
  | 'RECENT_CHECKIN_CONTROL'
  | 'OVERDUE_ASSIGNMENTS_TRIGGER'
  | 'HIGH_WORKLOAD_TARGET'
  | 'LOW_WORKLOAD_PEER'
  | 'COLD_START';

export interface OperationalScenarioPlan {
  teamProfiles: Map<string, TeamBehaviorProfile>;
  employeeTags: Map<string, EmployeeScenarioTag>;
  expectations: ScenarioExpectation[];
}

export function planOperationalScenarios(
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  teams: SeededTeamBlueprint[],
  users: SeededUserBlueprint[],
  customers: SeededCustomerBlueprint[],
): OperationalScenarioPlan {
  const teamProfiles = new Map<string, TeamBehaviorProfile>();
  const employeeTags = new Map<string, EmployeeScenarioTag>();
  const expectations: ScenarioExpectation[] = [];

  for (const org of orgs) {
    const orgTeams = teams.filter((t) => t.organizationId === org.id);

    // Assign team-level profiles
    for (let tIdx = 0; tIdx < orgTeams.length; tIdx++) {
      const team = orgTeams[tIdx]!;
      let profile: TeamBehaviorProfile = 'STABLE_OPERATIONS';

      if (orgTeams.length === 2) {
        profile = tIdx === 1 ? 'DECLINING_OPERATIONS' : 'STABLE_OPERATIONS';
      } else {
        if (tIdx === 0) profile = 'STABLE_OPERATIONS';
        else if (tIdx === 1) profile = 'DECLINING_OPERATIONS';
        else if (tIdx === 2) profile = 'WORKLOAD_IMBALANCE';
        else if (tIdx === 3) profile = 'IMPROVING_OPERATIONS';
        else profile = 'STABLE_OPERATIONS';
      }

      teamProfiles.set(team.id, profile);

      if (profile === 'DECLINING_OPERATIONS') {
        expectations.push({
          entityType: 'TEAM',
          entityId: team.id,
          organizationId: org.id,
          profile,
          expectedTriggeredRules: [
            'ATTENDANCE_RATE_DECLINE',
            'VISIT_COMPLETION_DECLINE',
            'ASSIGNMENT_COMPLETION_DECLINE',
            'HIGH_OVERDUE_ASSIGNMENT_RATE',
            'HIGH_VISIT_REJECTION_RATE',
            'HIGH_MISSED_VISIT_RATE',
            'HIGH_PRIORITY_ASSIGNMENT_OVERDUE',
          ],
          expectedNegativeControlRules: ['WORKLOAD_IMBALANCE'],
          notes: `Declining operational unit (${team.name}) over recent 7-14d vs 3-week baseline.`,
        });
      } else if (profile === 'WORKLOAD_IMBALANCE') {
        expectations.push({
          entityType: 'TEAM',
          entityId: team.id,
          organizationId: org.id,
          profile,
          expectedTriggeredRules: ['WORKLOAD_IMBALANCE'],
          expectedNegativeControlRules: ['ATTENDANCE_RATE_DECLINE', 'HIGH_VISIT_REJECTION_RATE'],
          notes: `Skewed active assignment load on one agent vs peers (${team.name}).`,
        });
      } else if (profile === 'STABLE_OPERATIONS') {
        expectations.push({
          entityType: 'TEAM',
          entityId: team.id,
          organizationId: org.id,
          profile,
          expectedTriggeredRules: [],
          expectedNegativeControlRules: [
            'ATTENDANCE_RATE_DECLINE',
            'VISIT_COMPLETION_DECLINE',
            'ASSIGNMENT_COMPLETION_DECLINE',
            'WORKLOAD_IMBALANCE',
            'HIGH_VISIT_REJECTION_RATE',
            'HIGH_MISSED_VISIT_RATE',
          ],
          notes: `Healthy benchmark team (${team.name}) negative control.`,
        });
      }
    }

    // Active agents in this org ordered by team
    const orgAgents = users.filter(
      (u) =>
        u.organizationId === org.id &&
        u.systemRole === SystemRole.FIELD_AGENT &&
        u.status === UserStatus.ACTIVE,
    );

    const eligibleAgents = orgAgents.filter((a) => !a.isColdStart);

    // Cold-start agents first
    for (const agent of orgAgents) {
      if (agent.isColdStart) {
        employeeTags.set(agent.id, 'COLD_START');
        expectations.push({
          entityType: 'USER',
          entityId: agent.id,
          organizationId: org.id,
          profile: 'COLD_START',
          expectedTriggeredRules: [],
          expectedNegativeControlRules: ['MISSING_ATTENDANCE_RECORDS'],
          notes: 'Created 5 days ago; must not trigger missing attendance before account start.',
        });
      } else {
        const teamProfile = agent.teamId ? teamProfiles.get(agent.teamId) : undefined;
        if (teamProfile === 'DECLINING_OPERATIONS') {
          employeeTags.set(agent.id, 'DECLINING_MEMBER');
        } else if (teamProfile === 'IMPROVING_OPERATIONS') {
          employeeTags.set(agent.id, 'IMPROVING');
        } else {
          employeeTags.set(agent.id, 'NORMAL');
        }
      }
    }

    // Tag workload imbalance agents inside WORKLOAD_IMBALANCE teams
    for (const team of orgTeams) {
      if (teamProfiles.get(team.id) === 'WORKLOAD_IMBALANCE') {
        const teamAgents = eligibleAgents.filter((a) => a.teamId === team.id);
        if (teamAgents.length >= 3) {
          employeeTags.set(teamAgents[0]!.id, 'HIGH_WORKLOAD_TARGET');
          employeeTags.set(teamAgents[1]!.id, 'LOW_WORKLOAD_PEER');
          employeeTags.set(teamAgents[2]!.id, 'LOW_WORKLOAD_PEER');
        }
      }
    }

    // Assign explicit single-agent rule triggers + negative controls on non-cold-start agents
    // Avoid overwriting HIGH_WORKLOAD_TARGET/LOW_WORKLOAD_PEER/DECLINING_MEMBER if possible
    const pool = eligibleAgents.filter((a) => {
      const tag = employeeTags.get(a.id);
      return tag === 'NORMAL' || tag === 'IMPROVING';
    });

    const assignScenario = (
      idx: number,
      tag: EmployeeScenarioTag,
      triggered: string[],
      controls: string[],
      notes: string,
    ) => {
      const agent = pool[idx];
      if (!agent) return;
      employeeTags.set(agent.id, tag);
      expectations.push({
        entityType: 'USER',
        entityId: agent.id,
        organizationId: org.id,
        profile: tag,
        expectedTriggeredRules: triggered,
        expectedNegativeControlRules: controls,
        notes,
      });
    };

    if (config.scenarioIntensity >= 0.5) {
      assignScenario(
        0,
        'REPEATED_LATE_TRIGGER',
        ['REPEATED_LATE_ATTENDANCE'],
        ['MISSING_PUNCH_OUT'],
        '5 LATE entries in last 14 days.',
      );
      assignScenario(
        1,
        'REPEATED_LATE_CONTROL',
        [],
        ['REPEATED_LATE_ATTENDANCE'],
        'Only 1 LATE entry in last 14 days (below threshold).',
      );
      assignScenario(
        2,
        'MISSING_PUNCH_OUT_TRIGGER',
        ['MISSING_PUNCH_OUT'],
        ['REPEATED_LATE_ATTENDANCE'],
        '3 past days missing punch-out beyond grace window.',
      );
      assignScenario(
        3,
        'ACTIVE_SHIFT_CONTROL',
        [],
        ['MISSING_PUNCH_OUT'],
        'Only today in-progress shift missing punch-out; past days complete.',
      );
      assignScenario(
        4,
        'SHORT_DURATION_TRIGGER',
        ['SHORT_RECORDED_WORK_DURATION'],
        [],
        '3 PRESENT records under 180 minutes in last 14 days.',
      );
      assignScenario(
        5,
        'HALF_DAY_CONTROL',
        [],
        ['SHORT_RECORDED_WORK_DURATION'],
        'HALF_DAY records ~210 mins; ignored by short-duration rule.',
      );
      assignScenario(
        6,
        'MISSING_ATTENDANCE_TRIGGER',
        ['MISSING_ATTENDANCE_RECORDS'],
        [],
        '4 unrecorded weekdays in last 7 days.',
      );
      assignScenario(
        7,
        'REJECTED_VISITS_TRIGGER',
        ['REPEATED_REJECTED_VISITS'],
        [],
        '4 rejected visits out of 7 in last 14 days.',
      );
      assignScenario(
        8,
        'REJECTED_VISITS_CONTROL',
        [],
        ['REPEATED_REJECTED_VISITS'],
        '1 rejected visit out of 10 in last 14 days (10%).',
      );
      assignScenario(
        9,
        'MISSED_VISITS_TRIGGER',
        [],
        [],
        '3 missed visits out of 8 scheduled in last 14 days (contributes to team HIGH_MISSED_VISIT_RATE where applicable).',
      );
      assignScenario(
        10,
        'GEOFENCE_FAILURE_TRIGGER',
        ['REPEATED_GEOFENCE_VERIFICATION_FAILURE'],
        [],
        '4 check-ins outside site geofence (550m-1100m away).',
      );
      assignScenario(
        11,
        'INCOMPLETE_VISIT_TRIGGER',
        ['INCOMPLETE_VISIT_CHECKOUT'],
        [],
        '2 visits checked in >18h ago without checkout.',
      );
      assignScenario(
        12,
        'RECENT_CHECKIN_CONTROL',
        [],
        ['INCOMPLETE_VISIT_CHECKOUT'],
        '1 visit checked in 90 mins ago (<12h grace).',
      );
      assignScenario(
        13,
        'OVERDUE_ASSIGNMENTS_TRIGGER',
        ['REPEATED_OVERDUE_ASSIGNMENTS'],
        [],
        '5 overdue open assignments including HIGH priority.',
      );
    }

    // Customer expectations
    const orgCustomers = customers.filter((c) => c.organizationId === org.id);
    for (const c of orgCustomers) {
      if (c.archetype === 'ACTIVITY_DECLINE') {
        expectations.push({
          entityType: 'CUSTOMER',
          entityId: c.id,
          organizationId: org.id,
          profile: 'ACTIVITY_DECLINE',
          expectedTriggeredRules: ['CUSTOMER_ACTIVITY_DECLINE'],
          expectedNegativeControlRules: [],
          notes: '6+ historical baseline visits, 0 in last 30 days.',
        });
      } else if (c.archetype === 'FREQUENT_ACTIVE') {
        expectations.push({
          entityType: 'CUSTOMER',
          entityId: c.id,
          organizationId: org.id,
          profile: 'FREQUENT_ACTIVE',
          expectedTriggeredRules: [],
          expectedNegativeControlRules: ['CUSTOMER_ACTIVITY_DECLINE'],
          notes: 'Consistent active visits in both baseline and recent 30 days.',
        });
      }
    }
  }

  return {
    teamProfiles,
    employeeTags,
    expectations,
  };
}
