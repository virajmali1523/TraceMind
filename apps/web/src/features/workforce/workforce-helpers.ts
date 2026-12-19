import type {
  HierarchyUserNode,
  OrganizationHierarchyNode,
} from '@/services/operations.service';
import { formatCount } from '@/lib/format';
import { pluralize } from '@/features/platform/platform-helpers';

export interface HierarchyAggregateMetrics {
  organizationCount: number;
  teamCount: number;
  teamLeaderCount: number;
  fieldEmployeeCount: number;
  assignedEmployeeCount: number;
  unassignedEmployeeCount: number;
  orgAdminCount: number;
  registeredUserCount: number;
  activeUserCount: number;
  inactiveUserCount: number;
}

export function formatCountWithNoun(count: number, singular: string, plural?: string): string {
  return `${formatCount(count)} ${pluralize(count, singular, plural)}`;
}

function addUserStatus(
  seen: Map<string, string>,
  user: Pick<HierarchyUserNode, 'id' | 'status'> | null | undefined,
) {
  if (!user) return;
  if (!seen.has(user.id)) {
    seen.set(user.id, user.status ?? 'ACTIVE');
  }
}

/**
 * Computes deduplicated organization hierarchy metrics.
 * Avoids double-counting if a Team Leader leads multiple teams or if memberships overlap.
 */
export function computeHierarchyMetrics(
  organizations: readonly OrganizationHierarchyNode[],
): HierarchyAggregateMetrics {
  const uniqueTeams = new Set<string>();
  const uniqueTeamLeaders = new Set<string>();
  const uniqueAssignedEmployees = new Set<string>();
  const uniqueUnassignedEmployees = new Set<string>();
  const uniqueOrgAdmins = new Set<string>();
  const allUsersById = new Map<string, string>();

  for (const org of organizations) {
    for (const admin of org.orgAdmins) {
      uniqueOrgAdmins.add(admin.id);
      addUserStatus(allUsersById, admin);
    }

    for (const team of org.teams) {
      uniqueTeams.add(team.id);
      if (team.leader) {
        uniqueTeamLeaders.add(team.leader.id);
        addUserStatus(allUsersById, team.leader);
      }
      for (const emp of team.employees) {
        uniqueAssignedEmployees.add(emp.id);
        addUserStatus(allUsersById, emp);
      }
    }

    for (const emp of org.unassignedEmployees) {
      uniqueUnassignedEmployees.add(emp.id);
      addUserStatus(allUsersById, emp);
    }
  }

  const allFieldEmployees = new Set<string>([
    ...uniqueAssignedEmployees,
    ...uniqueUnassignedEmployees,
  ]);

  let activeUserCount = 0;
  let inactiveUserCount = 0;
  for (const status of allUsersById.values()) {
    if (status === 'ACTIVE') activeUserCount += 1;
    else inactiveUserCount += 1;
  }

  return {
    organizationCount: organizations.length,
    teamCount: uniqueTeams.size,
    teamLeaderCount: uniqueTeamLeaders.size,
    fieldEmployeeCount: allFieldEmployees.size,
    assignedEmployeeCount: uniqueAssignedEmployees.size,
    unassignedEmployeeCount: uniqueUnassignedEmployees.size,
    orgAdminCount: uniqueOrgAdmins.size,
    registeredUserCount: allUsersById.size,
    activeUserCount,
    inactiveUserCount,
  };
}

function matchesSearchText(user: HierarchyUserNode, query: string): boolean {
  const fullName = `${user.firstName} ${user.lastName}`.toLowerCase();
  return (
    fullName.includes(query) ||
    user.email.toLowerCase().includes(query) ||
    (user.employeeCode ?? '').toLowerCase().includes(query) ||
    (user.jobTitle ?? '').toLowerCase().includes(query)
  );
}

function matchesStatus(status: string | undefined, filterStatus: string): boolean {
  if (!filterStatus) return true;
  if (filterStatus === 'INACTIVE') return status !== 'ACTIVE';
  return (status ?? '').toUpperCase() === filterStatus;
}

export interface HierarchyFilterInput {
  organizationId?: string;
  search?: string;
  status?: string;
}

/**
 * Filters hierarchy nodes while preserving parent Team & Organization context for matching members.
 */
export function filterHierarchyOrganizations(
  organizations: readonly OrganizationHierarchyNode[],
  filters: HierarchyFilterInput,
): OrganizationHierarchyNode[] {
  const query = (filters.search ?? '').trim().toLowerCase();
  const statusFilter = (filters.status ?? '').trim().toUpperCase();

  return organizations
    .filter((org) => !filters.organizationId || org.id === filters.organizationId)
    .map((org) => {
      const orgMatchesName =
        Boolean(query) &&
        (org.name.toLowerCase().includes(query) ||
          org.industry.toLowerCase().includes(query) ||
          org.slug.toLowerCase().includes(query));

      const filteredAdmins = org.orgAdmins.filter(
        (admin) =>
          matchesStatus(admin.status, statusFilter) &&
          (!query || orgMatchesName || matchesSearchText(admin, query)),
      );

      const filteredUnassigned = org.unassignedEmployees.filter(
        (emp) =>
          matchesStatus(emp.status, statusFilter) &&
          (!query || orgMatchesName || matchesSearchText(emp, query)),
      );

      const filteredTeams = org.teams
        .map((team) => {
          const teamMatchesHeader =
            Boolean(query) &&
            (orgMatchesName ||
              team.name.toLowerCase().includes(query) ||
              (team.region ?? '').toLowerCase().includes(query));

          const leaderMatches =
            Boolean(team.leader) &&
            matchesStatus(team.leader!.status, statusFilter) &&
            (!query || teamMatchesHeader || matchesSearchText(team.leader!, query));

          const matchingEmployees = team.employees.filter(
            (emp) =>
              matchesStatus(emp.status, statusFilter) &&
              (!query || teamMatchesHeader || matchesSearchText(emp, query)),
          );

          const hasAnyFilter = Boolean(query || statusFilter);
          if (!hasAnyFilter) {
            return team;
          }
          if (teamMatchesHeader && !statusFilter) {
            return team;
          }
          if (leaderMatches || matchingEmployees.length > 0) {
            return {
              ...team,
              employees: matchingEmployees,
            };
          }
          return null;
        })
        .filter((t): t is OrganizationHierarchyNode['teams'][number] => Boolean(t));

      if (!query && !statusFilter) {
        return org;
      }

      if (
        (orgMatchesName && !statusFilter) ||
        filteredAdmins.length > 0 ||
        filteredTeams.length > 0 ||
        filteredUnassigned.length > 0
      ) {
        return {
          ...org,
          orgAdmins: filteredAdmins,
          teams: filteredTeams,
          unassignedEmployees: filteredUnassigned,
        };
      }

      return null;
    })
    .filter((o): o is OrganizationHierarchyNode => Boolean(o));
}
