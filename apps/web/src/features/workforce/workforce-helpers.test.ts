import assert from 'node:assert/strict';
import test from 'node:test';
import type { OrganizationHierarchyNode } from '@/services/operations.service';
import {
  computeHierarchyMetrics,
  filterHierarchyOrganizations,
  formatCountWithNoun,
} from './workforce-helpers';

const SAMPLE_ORGS: OrganizationHierarchyNode[] = [
  {
    id: 'org-1',
    name: 'Apex Realty',
    slug: 'apex-realty',
    industry: 'Real Estate',
    isActive: true,
    orgAdmins: [
      {
        id: 'oa-1',
        email: 'admin@apex.test',
        firstName: 'Elena',
        lastName: 'Vance',
        status: 'ACTIVE',
      },
    ],
    teams: [
      {
        id: 'team-1',
        name: 'Alpha Team',
        region: 'North',
        leader: {
          id: 'tl-1',
          email: 'tl1@apex.test',
          firstName: 'Marcus',
          lastName: 'Chen',
          status: 'ACTIVE',
        },
        employees: [
          {
            id: 'emp-1',
            email: 'emp1@apex.test',
            firstName: 'Rohan',
            lastName: 'Patel',
            employeeCode: 'E-01',
            status: 'ACTIVE',
          },
        ],
      },
      {
        id: 'team-2',
        name: 'Beta Team',
        region: 'South',
        leader: {
          // Same TL leads two teams — must count once!
          id: 'tl-1',
          email: 'tl1@apex.test',
          firstName: 'Marcus',
          lastName: 'Chen',
          status: 'ACTIVE',
        },
        employees: [
          {
            id: 'emp-2',
            email: 'emp2@apex.test',
            firstName: 'Meera',
            lastName: 'Gokhale',
            employeeCode: 'E-02',
            status: 'INVITED',
          },
        ],
      },
    ],
    unassignedEmployees: [
      {
        id: 'emp-3',
        email: 'pool@apex.test',
        firstName: 'Tanmay',
        lastName: 'Deshmukh',
        status: 'SUSPENDED',
      },
    ],
  },
];

test('computeHierarchyMetrics deduplicates shared Team Leaders and tracks active/inactive accounts accurately', () => {
  const metrics = computeHierarchyMetrics(SAMPLE_ORGS);
  assert.equal(metrics.organizationCount, 1);
  assert.equal(metrics.teamCount, 2);
  assert.equal(metrics.teamLeaderCount, 1);
  assert.equal(metrics.fieldEmployeeCount, 3);
  assert.equal(metrics.assignedEmployeeCount, 2);
  assert.equal(metrics.unassignedEmployeeCount, 1);
  assert.equal(metrics.orgAdminCount, 1);
  assert.equal(metrics.registeredUserCount, 5);
  assert.equal(metrics.activeUserCount, 3);
  assert.equal(metrics.inactiveUserCount, 2);
});

test('filterHierarchyOrganizations preserves parent team context when a descendant employee matches search', () => {
  const filtered = filterHierarchyOrganizations(SAMPLE_ORGS, { search: 'Meera' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]!.orgAdmins.length, 0);
  assert.equal(filtered[0]!.teams.length, 1);
  assert.equal(filtered[0]!.teams[0]!.id, 'team-2');
  assert.equal(filtered[0]!.teams[0]!.employees.length, 1);
  assert.equal(filtered[0]!.teams[0]!.employees[0]!.id, 'emp-2');
});

test('formatCountWithNoun formats singular and plural labels cleanly', () => {
  assert.equal(formatCountWithNoun(0, 'team'), '0 teams');
  assert.equal(formatCountWithNoun(1, 'team'), '1 team');
  assert.equal(formatCountWithNoun(1, 'employee'), '1 employee');
  assert.equal(formatCountWithNoun(1250, 'employee'), '1,250 employees');
});
