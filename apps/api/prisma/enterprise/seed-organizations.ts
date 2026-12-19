import { PrismaClient } from '@prisma/client';
import { EnterpriseSeedConfig } from './seed-config';
import { deterministicUuid, SeededRandom } from './seed-random';

export interface OrganizationBlueprint {
  key: string;
  id: string;
  name: string;
  slug: string;
  industry: string;
  timezone: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  workdayStartHour: number;
  workdayEndHour: number;
  defaultGeofenceM: number;
  hqLat: number;
  hqLng: number;
  regionLabel: string;
  teamCount: number;
  teamEmployeeCounts: number[];
  customerCount: number;
  teamNames: string[];
  teamRegions: string[];
  createdAt: Date;
}

interface RawOrgTemplate {
  key: string;
  name: string;
  slug: string;
  industry: string;
  subscriptionTier: string;
  workdayStartHour: number;
  workdayEndHour: number;
  defaultGeofenceM: number;
  hqLat: number;
  hqLng: number;
  regionLabel: string;
  teamCounts: number[];
  customerCount: number;
  teamNames: string[];
  teamRegions: string[];
  historyStartOffsetDays: number;
}

const ORG_TEMPLATES: RawOrgTemplate[] = [
  {
    key: 'urbannest',
    name: 'UrbanNest Realty',
    slug: 'urbannest-realty-ent',
    industry: 'Real Estate',
    subscriptionTier: 'ENTERPRISE',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 150,
    hqLat: 19.076,
    hqLng: 72.8777,
    regionLabel: 'Mumbai and Navi Mumbai',
    teamCounts: [7, 8, 9, 8], // 32 employees across 4 teams
    customerCount: 165,
    teamNames: [
      'South & Central Mumbai Sales',
      'Western Suburbs Residential',
      'Navi Mumbai Corridor',
      'Harbour & Commercial Leasing',
    ],
    teamRegions: ['Mumbai South', 'Mumbai West', 'Navi Mumbai', 'Panvel-Harbour'],
    historyStartOffsetDays: 210,
  },
  {
    key: 'medora',
    name: 'Medora Healthcare',
    slug: 'medora-healthcare-ent',
    industry: 'Pharmaceutical Sales',
    subscriptionTier: 'ENTERPRISE',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 175,
    hqLat: 18.5204,
    hqLng: 73.8567,
    regionLabel: 'Pune',
    teamCounts: [7, 8, 9], // 24 employees across 3 teams
    customerCount: 125,
    teamNames: [
      'Pune East Hospital Network',
      'Pimpri-Chinchwad Pharma Desk',
      'Pune Central & Baner Clinics',
    ],
    teamRegions: ['Pune East', 'PCMC', 'Pune Central'],
    historyStartOffsetDays: 205,
  },
  {
    key: 'nexora',
    name: 'Nexora Distribution',
    slug: 'nexora-distribution-ent',
    industry: 'FMCG Distribution',
    subscriptionTier: 'ENTERPRISE',
    workdayStartHour: 8,
    workdayEndHour: 17,
    defaultGeofenceM: 200,
    hqLat: 19.2183,
    hqLng: 72.9781,
    regionLabel: 'Thane and Mumbai',
    teamCounts: [7, 8, 8, 9, 8], // 40 employees across 5 teams
    customerCount: 210,
    teamNames: [
      'Thane Wholesale Cluster',
      'Bhiwandi Logistics & Trade',
      'Mulund-Ghatkopar Modern Trade',
      'Borivali-Mira Retail Route',
      'Kalyan-Dombivli Key Accounts',
    ],
    teamRegions: ['Thane West', 'Bhiwandi', 'Central Suburbs', 'North Suburbs', 'Kalyan-KDMC'],
    historyStartOffsetDays: 200,
  },
  {
    key: 'voltedge',
    name: 'VoltEdge Solutions',
    slug: 'voltedge-solutions-ent',
    industry: 'Solar and Energy Services',
    subscriptionTier: 'GROWTH',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 220,
    hqLat: 19.9975,
    hqLng: 73.7898,
    regionLabel: 'Nashik',
    teamCounts: [8, 8, 8], // 24 employees across 3 teams
    customerCount: 125,
    teamNames: [
      'Nashik Industrial Solar',
      'Satpur-Ambad Rooftop Ops',
      'Sinnar & Igatpuri Grid Audits',
    ],
    teamRegions: ['Nashik Central', 'MIDC Satpur', 'Sinnar Belt'],
    historyStartOffsetDays: 195,
  },
  {
    key: 'crestline',
    name: 'Crestline Services',
    slug: 'crestline-services-ent',
    industry: 'Field Services',
    subscriptionTier: 'GROWTH',
    workdayStartHour: 10,
    workdayEndHour: 19,
    defaultGeofenceM: 180,
    hqLat: 21.1458,
    hqLng: 79.0882,
    regionLabel: 'Nagpur',
    teamCounts: [7, 9, 8], // 24 employees across 3 teams
    customerCount: 125,
    teamNames: [
      'Nagpur Metro Maintenance',
      'MIHAN & Hingna Enterprise Ops',
      'East Vidarbha Service Desk',
    ],
    teamRegions: ['Nagpur Metro', 'MIHAN-Hingna', 'Nagpur East'],
    historyStartOffsetDays: 190,
  },
  {
    key: 'aegisbuild',
    name: 'AegisBuild Materials',
    slug: 'aegisbuild-materials-ent',
    industry: 'Construction Supply',
    subscriptionTier: 'ENTERPRISE',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 200,
    hqLat: 19.8762,
    hqLng: 75.3433,
    regionLabel: 'Aurangabad',
    teamCounts: [10, 10, 10, 10, 10],
    customerCount: 300,
    teamNames: [
      'Waluj Industrial Supply',
      'Chikalthana Commercial',
      'Shendra Smart City Desk',
      'Paithan Road Dealers',
      'Jalna Corridor Accounts',
    ],
    teamRegions: ['Waluj', 'Chikalthana', 'Shendra', 'Paithan Road', 'Jalna'],
    historyStartOffsetDays: 380,
  },
  {
    key: 'verveagri',
    name: 'VerveAgri Inputs',
    slug: 'verveagri-inputs-ent',
    industry: 'Agri-Tech Distribution',
    subscriptionTier: 'ENTERPRISE',
    workdayStartHour: 8,
    workdayEndHour: 17,
    defaultGeofenceM: 250,
    hqLat: 16.705,
    hqLng: 74.2433,
    regionLabel: 'Kolhapur',
    teamCounts: [10, 10, 10, 10, 10],
    customerCount: 300,
    teamNames: [
      'Kolhapur Agri Co-ops',
      'Sangli Sugar Belt',
      'Ichalkaranji Channel',
      'Karad Field Advisory',
      'Satara Rural Network',
    ],
    teamRegions: ['Kolhapur', 'Sangli', 'Ichalkaranji', 'Karad', 'Satara'],
    historyStartOffsetDays: 380,
  },
  {
    key: 'kinetixmed',
    name: 'Kinetix Diagnostics',
    slug: 'kinetix-diagnostics-ent',
    industry: 'Medical Diagnostics',
    subscriptionTier: 'ENTERPRISE',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 150,
    hqLat: 23.0225,
    hqLng: 72.5714,
    regionLabel: 'Ahmedabad',
    teamCounts: [10, 10, 10, 10, 10],
    customerCount: 300,
    teamNames: [
      'SG Highway Labs',
      'Gandhinagar Institutional',
      'Vadodara Hospital Circuit',
      'Navrangpura Clinics',
      'Sanand Industrial Care',
    ],
    teamRegions: ['SG Highway', 'Gandhinagar', 'Vadodara', 'Navrangpura', 'Sanand'],
    historyStartOffsetDays: 380,
  },
  {
    key: 'solarisgrid',
    name: 'SolarisGrid Engineering',
    slug: 'solarisgrid-engineering-ent',
    industry: 'Renewable Engineering',
    subscriptionTier: 'GROWTH',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 220,
    hqLat: 21.1702,
    hqLng: 72.8311,
    regionLabel: 'Surat',
    teamCounts: [10, 10, 10, 10, 10],
    customerCount: 300,
    teamNames: [
      'Hazira Energy Parks',
      'Vesu Commercial Solar',
      'Ankleshwar GIDC Audits',
      'Bharuch Plant Ops',
      'Navsari Rooftop Team',
    ],
    teamRegions: ['Hazira', 'Vesu', 'Ankleshwar', 'Bharuch', 'Navsari'],
    historyStartOffsetDays: 380,
  },
  {
    key: 'blueharbor',
    name: 'BlueHarbor Logistics',
    slug: 'blueharbor-logistics-ent',
    industry: 'Commercial Fleet & Cargo',
    subscriptionTier: 'ENTERPRISE',
    workdayStartHour: 9,
    workdayEndHour: 18,
    defaultGeofenceM: 200,
    hqLat: 18.969,
    hqLng: 72.8205,
    regionLabel: 'JNPT & South Mumbai',
    teamCounts: [10, 10, 10, 10, 10],
    customerCount: 300,
    teamNames: [
      'JNPT Port Clearance',
      'Uran CFS Accounts',
      'Taloja Warehousing',
      'Andheri Air Cargo',
      'Vashi Cold Chain',
    ],
    teamRegions: ['JNPT', 'Uran', 'Taloja', 'Andheri', 'Vashi'],
    historyStartOffsetDays: 380,
  },
];

export function buildOrganizationBlueprints(config: EnterpriseSeedConfig): OrganizationBlueprint[] {
  const refMs = config.referenceDate.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const count = Math.min(config.organizationCount, ORG_TEMPLATES.length);

  return ORG_TEMPLATES.slice(0, count).map((tpl, idx) => {
    let teamCount = config.teamsOverride ?? tpl.teamCounts.length;
    let teamEmployeeCounts: number[];

    if (config.profile === 'SMALL' && !config.teamsOverride && !config.employeesPerTeamOverride) {
      teamCount = 2;
      teamEmployeeCounts = [6, 6];
    } else if (config.employeesPerTeamOverride) {
      teamEmployeeCounts = Array.from({ length: teamCount }, () => config.employeesPerTeamOverride!);
    } else if (teamCount <= tpl.teamCounts.length) {
      teamEmployeeCounts = tpl.teamCounts.slice(0, teamCount);
    } else {
      teamEmployeeCounts = Array.from(
        { length: teamCount },
        (_, i) => tpl.teamCounts[i % tpl.teamCounts.length]!,
      );
    }

    const customerCount =
      config.customersPerOrgOverride ??
      (config.profile === 'SMALL' && idx === 0 ? 50 : tpl.customerCount);

    const teamNames = Array.from({ length: teamCount }, (_, i) =>
      i < tpl.teamNames.length ? tpl.teamNames[i]! : `${tpl.regionLabel} Zone ${i + 1}`,
    );
    const teamRegions = Array.from({ length: teamCount }, (_, i) =>
      i < tpl.teamRegions.length ? tpl.teamRegions[i]! : `Zone ${i + 1}`,
    );

    const createdAt = new Date(
      refMs - Math.max(config.historyDays + 20, tpl.historyStartOffsetDays) * dayMs,
    );

    return {
      key: tpl.key,
      id: deterministicUuid('org', `${config.datasetVersion}:${tpl.slug}`),
      name: tpl.name,
      slug: tpl.slug,
      industry: tpl.industry,
      timezone: 'Asia/Kolkata',
      subscriptionTier: tpl.subscriptionTier,
      subscriptionStatus: 'ACTIVE',
      workdayStartHour: tpl.workdayStartHour,
      workdayEndHour: tpl.workdayEndHour,
      defaultGeofenceM: tpl.defaultGeofenceM,
      hqLat: tpl.hqLat,
      hqLng: tpl.hqLng,
      regionLabel: tpl.regionLabel,
      teamCount,
      teamEmployeeCounts,
      customerCount,
      teamNames,
      teamRegions,
      createdAt,
    };
  });
}

export async function seedOrganizations(
  prisma: PrismaClient,
  blueprints: OrganizationBlueprint[],
  _rng: SeededRandom,
): Promise<string[]> {
  const createdIds: string[] = [];

  for (const bp of blueprints) {
    await prisma.organization.upsert({
      where: { slug: bp.slug },
      update: {},
      create: {
        id: bp.id,
        name: bp.name,
        slug: bp.slug,
        industry: bp.industry,
        timezone: bp.timezone,
        subscriptionTier: bp.subscriptionTier,
        subscriptionStatus: bp.subscriptionStatus,
        workdayStartHour: bp.workdayStartHour,
        workdayEndHour: bp.workdayEndHour,
        defaultGeofenceM: bp.defaultGeofenceM,
        isActive: true,
        createdAt: bp.createdAt,
      },
    });

    await prisma.$executeRawUnsafe(
      `UPDATE organizations SET hq_location = ST_SetSRID(ST_MakePoint($1::double precision, $2::double precision), 4326)::geography WHERE id = $3::uuid`,
      bp.hqLng,
      bp.hqLat,
      bp.id,
    );

    createdIds.push(bp.id);
  }

  return createdIds;
}
