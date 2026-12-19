import { PrismaClient } from '@prisma/client';
import { EnterpriseSeedConfig } from './seed-config';
import { OrganizationBlueprint } from './seed-organizations';
import {
  deterministicUuid,
  SeededRandom,
  SYNTHETIC_FIRST_NAMES,
  SYNTHETIC_LAST_NAMES,
} from './seed-random';
import { SeededTeamBlueprint } from './seed-teams';

export type CustomerEngagementArchetype =
  | 'FREQUENT_ACTIVE'
  | 'OCCASIONAL'
  | 'ACTIVITY_DECLINE'
  | 'UNATTENDED'
  | 'COLD_START'
  | 'ARCHIVED';

export interface SeededCustomerBlueprint {
  id: string;
  organizationId: string;
  primaryTeamId: string;
  name: string;
  companyName: string;
  email: string;
  phone: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  latitude: number;
  longitude: number;
  geofenceRadiusM: number;
  notes: string;
  archetype: CustomerEngagementArchetype;
  createdAt: Date;
  deletedAt: Date | null;
}

const INDUSTRY_PREFIXES: Record<string, string[]> = {
  'Real Estate': [
    'Horizon Towers',
    'Meridian Residency',
    'Crestwood Villas',
    'Harbourview Estates',
    'Greenfield Greens',
    'Veridian Commercial Park',
    'Sovereign Enclave',
    'Solitaire Heights',
  ],
  'Pharmaceutical Sales': [
    'Sahyadri Medical Center',
    'Deccan Multispecialty Clinic',
    'Arogya Pharmacy Chain',
    'Lotus Diagnostics & Care',
    'Sanjeevani Heart Institute',
    'CareWell Medicos',
    'Apex PolyClinic',
    'LifeSpring Wellness Hub',
  ],
  'FMCG Distribution': [
    'Mahalaxmi Supermart',
    'Kaveri Wholesale Depot',
    'MetroFresh Hypermarket',
    'Sahakari Consumer Mart',
    'Prabhat Provision Stores',
    'BazaarLine Cash & Carry',
    'CityChoice Retailers',
    'GoldenHarvest Traders',
  ],
  'Solar and Energy Services': [
    'Kalyani Precision Works',
    'Godavari Cold Storage',
    'Pragati Textile Mill',
    'Surya Logistics Park',
    'Deccan Auto Ancillaries',
    'Samruddhi Agro Processing',
    'Vindhya Packaging Pvt Ltd',
    'Evergreen Co-op Society',
  ],
  'Field Services': [
    'OrangeCity Business Hub',
    'Vidarbha Tech Campus',
    'MIHAN Data Annex',
    'MetroWest Warehousing',
    'CentralPoint Mall Ops',
    'Kaveri Hospitality Group',
    'Pinnacle Corporate Suites',
    'CivicCare Facility Wing',
  ],
};

const CITY_METADATA: Record<string, { city: string; postalPrefix: string }> = {
  urbannest: { city: 'Mumbai', postalPrefix: '4000' },
  medora: { city: 'Pune', postalPrefix: '4110' },
  nexora: { city: 'Thane', postalPrefix: '4006' },
  voltedge: { city: 'Nashik', postalPrefix: '4220' },
  crestline: { city: 'Nagpur', postalPrefix: '4400' },
  aegisbuild: { city: 'Aurangabad', postalPrefix: '4310' },
  verveagri: { city: 'Kolhapur', postalPrefix: '4160' },
  kinetixmed: { city: 'Ahmedabad', postalPrefix: '3800' },
  solarisgrid: { city: 'Surat', postalPrefix: '3950' },
  blueharbor: { city: 'Navi Mumbai', postalPrefix: '4007' },
};

const STREET_NAMES = [
  'MG Road',
  'Station Approach Road',
  'MIDC Sector 4',
  'Link Road',
  'Ring Road Boulevard',
  'Industrial Estate Lane',
  'Civic Centre Marg',
  'Highland Avenue',
];

export function planCustomers(
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  teams: SeededTeamBlueprint[],
  rng: SeededRandom,
): SeededCustomerBlueprint[] {
  const refMs = config.referenceDate.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const customers: SeededCustomerBlueprint[] = [];

  for (const org of orgs) {
    const orgTeams = teams.filter((t) => t.organizationId === org.id);
    const prefixes = INDUSTRY_PREFIXES[org.industry] ?? INDUSTRY_PREFIXES['Field Services']!;
    const cityMeta = CITY_METADATA[org.key] ?? { city: org.regionLabel, postalPrefix: '4000' };

    for (let i = 0; i < org.customerCount; i++) {
      const assignedTeam = orgTeams[i % orgTeams.length]!;
      const basePrefix = prefixes[i % prefixes.length]!;
      const siteTag = String(Math.floor(i / prefixes.length) + 1).padStart(2, '0');
      const companyName = `${basePrefix} - ${assignedTeam.region} ${siteTag}`;
      const contactFirst = rng.pick(SYNTHETIC_FIRST_NAMES);
      const contactLast = rng.pick(SYNTHETIC_LAST_NAMES);

      // Balanced customer archetypes including anomaly test targets & negative controls
      let archetype: CustomerEngagementArchetype;
      if (i < 4) {
        archetype = 'ACTIVITY_DECLINE'; // High historical engagement, zero recent activity -> CUSTOMER_ACTIVITY_DECLINE
      } else if (i >= 4 && i < 8) {
        archetype = 'FREQUENT_ACTIVE'; // Negative control for decline rules
      } else if (i >= 8 && i < 12) {
        archetype = 'UNATTENDED'; // Open assignments or low/zero visits
      } else if (i >= 12 && i < 16) {
        archetype = 'COLD_START'; // Created 4 days ago (< 14d baseline)
      } else if (i >= org.customerCount - Math.max(2, Math.round(org.customerCount * 0.02))) {
        archetype = 'ARCHIVED';
      } else {
        archetype = rng.weighted([
          { value: 'FREQUENT_ACTIVE', weight: 32 },
          { value: 'OCCASIONAL', weight: 53 },
          { value: 'UNATTENDED', weight: 15 },
        ]);
      }

      const coords = rng.offsetCoordinates(
        assignedTeam.centerLat,
        assignedTeam.centerLng,
        800,
        14000,
      );

      const createdAt =
        archetype === 'COLD_START'
          ? new Date(refMs - 4 * dayMs)
          : new Date(org.createdAt.getTime() + rng.int(1, 14) * dayMs);

      const deletedAt =
        archetype === 'ARCHIVED' ? new Date(refMs - rng.int(3, 25) * dayMs) : null;

      const phoneTail = String(100000 + ((i * 7919) % 899999)).padStart(6, '0');
      const id = deterministicUuid('customer', `${config.datasetVersion}:${org.slug}:c${i + 1}`);

      customers.push({
        id,
        organizationId: org.id,
        primaryTeamId: assignedTeam.id,
        name: `${contactFirst} ${contactLast}`,
        companyName,
        email: `site.${org.key}.${i + 1}@example.com`,
        phone: `+91-90001-${phoneTail}`,
        addressLine1: `Plot ${rng.int(12, 480)}, ${rng.pick(STREET_NAMES)}`,
        city: cityMeta.city,
        state: org.key === 'kinetixmed' || org.key === 'solarisgrid' ? 'Gujarat' : 'Maharashtra',
        postalCode: `${cityMeta.postalPrefix}${String(10 + (i % 89)).padStart(2, '0')}`,
        country: 'India',
        latitude: coords.lat,
        longitude: coords.lng,
        geofenceRadiusM: rng.pick([120, 150, 180, 200, 250]),
        notes: `${org.industry} account under ${assignedTeam.region} (${archetype.toLowerCase()}).`,
        archetype,
        createdAt,
        deletedAt,
      });
    }
  }

  return customers;
}

export async function seedCustomers(
  prisma: PrismaClient,
  customers: SeededCustomerBlueprint[],
): Promise<string[]> {
  const BATCH_SIZE = 250;
  for (let i = 0; i < customers.length; i += BATCH_SIZE) {
    const chunk = customers.slice(i, i + BATCH_SIZE);
    await prisma.customer.createMany({
      data: chunk.map((c) => ({
        id: c.id,
        organizationId: c.organizationId,
        name: c.name,
        companyName: c.companyName,
        email: c.email,
        phone: c.phone,
        addressLine1: c.addressLine1,
        city: c.city,
        state: c.state,
        postalCode: c.postalCode,
        country: c.country,
        latitude: c.latitude,
        longitude: c.longitude,
        geofenceRadiusM: c.geofenceRadiusM,
        notes: c.notes,
        createdAt: c.createdAt,
        deletedAt: c.deletedAt,
      })),
      skipDuplicates: true,
    });

    // Populate PostGIS geography(Point, 4326) column cleanly in one batched statement
    const ids = chunk.map((c) => c.id);
    const lons = chunk.map((c) => c.longitude);
    const lats = chunk.map((c) => c.latitude);
    await prisma.$executeRawUnsafe(
      `UPDATE customers AS cust
       SET location = ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326)::geography
       FROM unnest($1::uuid[], $2::double precision[], $3::double precision[]) AS v(id, lng, lat)
       WHERE cust.id = v.id`,
      ids,
      lons,
      lats,
    );
  }

  return customers.map((c) => c.id);
}
