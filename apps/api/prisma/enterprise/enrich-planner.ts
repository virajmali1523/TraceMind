import {
  AIBriefingScopeType,
  AIBriefingType,
  AnomalyStatus,
  AssignmentPriority,
  AssignmentStatus,
  AttendanceStatus,
  IntelligenceReportFormat,
  IntelligenceReportType,
  Prisma,
  PrismaClient,
  RecommendationStatus,
  SystemRole,
  UserStatus,
  VisitStatus,
  VisitVerificationStatus,
} from '@prisma/client';
import { ANOMALY_RULE_DEFINITIONS } from '../../src/modules/intelligence/anomaly-rule-registry';
import { SupportedEvidenceMime } from './enrich-evidence';
import { deterministicUuid, SeededRandom } from './seed-random';

export const ENRICHMENT_VERSION = '2C.3.5A-v1';
export const ENRICHMENT_PROVENANCE = 'PHASE_2C3_5A_SYNTHETIC_ENRICHMENT';
export const ENRICHMENT_SEED = 20261220;

export interface PlannedUser {
  id: string;
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  roleId: string;
  systemRole: SystemRole;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  employeeCode: string;
  jobTitle: string;
  status: UserStatus;
  assignToTeamId?: string;
}

export interface PlannedCustomer {
  id: string;
  organizationId: string;
  name: string;
  companyName: string;
  email: string;
  phone: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  geofenceRadiusM: number;
  notes: string;
  createdAt: Date;
  deletedAt: Date | null;
}

export interface PlannedAttendance {
  id: string;
  organizationId: string;
  userId: string;
  attendanceDate: Date;
  status: AttendanceStatus;
  punchInAt: Date | null;
  punchOutAt: Date | null;
  totalMinutes: number | null;
  notes: string | null;
}

export interface PlannedAssignment {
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

export interface PlannedVisit {
  id: string;
  organizationId: string;
  assignmentId: string | null;
  customerId: string;
  agentId: string;
  verifiedById: string | null;
  status: VisitStatus;
  verificationStatus: VisitVerificationStatus;
  scheduledAt: Date | null;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  isWithinGeofence: false;
  summary: string | null;
  reviewNotes: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
}

export interface PlannedEvidence {
  id: string;
  organizationId: string;
  organizationName: string;
  visitId: string;
  customerName: string;
  agentName: string;
  uploadedById: string;
  fileKey: string;
  fileName: string;
  mimeType: SupportedEvidenceMime;
  caption: string;
  capturedAt: Date;
}

export interface PlannedAnomalyRuleConfig {
  id: string;
  organizationId: string;
  ruleCode: string;
  category: (typeof ANOMALY_RULE_DEFINITIONS)[number]['category'];
  enabled: boolean;
  thresholdConfiguration: Record<string, number>;
  observationWindowDays: number;
  minimumSampleSize: number;
  updatedByUserId: string;
}

export interface PlannedBriefingSchedule {
  id: string;
  ownerUserId: string;
  organizationId: string;
  teamId: string | null;
  scopeType: Exclude<AIBriefingScopeType, 'PLATFORM'>;
  briefingType: Exclude<AIBriefingType, 'CUSTOM'>;
  timezone: string;
  scheduledLocalTime: string;
  scheduledWeekday: number | null;
  scheduledMonthDay: number | null;
  enabled: false;
}

export interface PlannedReportSchedule {
  id: string;
  ownerUserId: string;
  organizationId: string;
  teamId: string | null;
  scopeType: Exclude<AIBriefingScopeType, 'PLATFORM'>;
  reportType: IntelligenceReportType;
  frequency: Exclude<AIBriefingType, 'CUSTOM'>;
  formats: IntelligenceReportFormat[];
  timezone: string;
  scheduledLocalTime: string;
  scheduledWeekday: number | null;
  scheduledMonthDay: number | null;
  enabled: false;
}

export interface PlannedNotification {
  id: string;
  organizationId: string | null;
  userId: string;
  title: string;
  body: string;
  isRead: boolean;
  readAt: Date | null;
  dedupeKey: string;
  actionUrl: string;
  metadata: Prisma.InputJsonValue;
  createdAt: Date;
}

export interface PlannedActivityEvent {
  id: string;
  organizationId: string;
  actorId: string;
  eventType: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Prisma.InputJsonValue;
  occurredAt: Date;
}

export interface PlannedAuditLog {
  id: string;
  organizationId: string | null;
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  afterState: Prisma.InputJsonValue;
  createdAt: Date;
}

export interface PlannedConversation {
  id: string;
  ownerUserId: string;
  organizationId: string;
  teamId: string | null;
  title: string;
  roleAtCreation: SystemRole;
  scopeMetadata: Prisma.InputJsonValue;
  activeFilters: Prisma.InputJsonValue;
  summaryText: string;
  lastMessageAt: Date;
  messages: Array<{
    id: string;
    role: 'USER' | 'ASSISTANT';
    content: string;
    requestId: string;
    idempotencyKey: string;
    dataSources: string[];
    limitations: string[];
    structuredBlocks: Prisma.InputJsonValue | null;
    createdAt: Date;
  }>;
}

export interface PlannedAnomalyReview {
  reviewEventId: string;
  anomalyId: string;
  organizationId: string;
  actorUserId: string;
  previousStatus: AnomalyStatus;
  newStatus: AnomalyStatus;
  reviewNotes: string;
  createdAt: Date;
}

export interface PlannedRecommendationReview {
  reviewEventId: string;
  recommendationId: string;
  organizationId: string;
  actorUserId: string;
  previousStatus: RecommendationStatus;
  newStatus: RecommendationStatus;
  notes: string;
  createdAt: Date;
}

export interface EnrichmentPlan {
  seed: number;
  referenceDate: Date;
  baselineCounts: Record<string, number>;
  users: PlannedUser[];
  teamMembers: Array<{ id: string; organizationId: string; teamId: string; userId: string }>;
  customers: PlannedCustomer[];
  attendance: PlannedAttendance[];
  assignments: PlannedAssignment[];
  visits: PlannedVisit[];
  visitEvidences: PlannedEvidence[];
  anomalyRuleConfigs: PlannedAnomalyRuleConfig[];
  briefingSchedules: PlannedBriefingSchedule[];
  reportSchedules: PlannedReportSchedule[];
  notifications: PlannedNotification[];
  activityEvents: PlannedActivityEvent[];
  auditLogs: PlannedAuditLog[];
  conversations: PlannedConversation[];
  anomalyReviews: PlannedAnomalyReview[];
  recommendationReviews: PlannedRecommendationReview[];
  engineTargets: {
    anomalyOrgIds: string[];
    recommendationOrgIds: string[];
    briefingTargets: Array<{
      organizationId: string;
      scopeType: 'ORGANIZATION' | 'TEAM';
      briefingType: AIBriefingType;
      teamId?: string;
      actorUserId: string;
      label: string;
    }>;
    reportTargets: Array<{
      organizationId: string;
      scopeType: 'ORGANIZATION' | 'TEAM';
      reportType: IntelligenceReportType;
      teamId?: string;
      formats: IntelligenceReportFormat[];
      actorUserId: string;
      label: string;
    }>;
    estimatedEngineAdditions: {
      anomalyDetectionRuns: number;
      operationalAnomalies: number;
      recommendationGenerationRuns: number;
      operationalRecommendations: number;
      aiBriefings: number;
      intelligenceReports: number;
      intelligenceReportFiles: number;
      aiUsageRecords: number;
    };
  };
  plannedAdditionsByTable: Record<string, number>;
  projectedFinalByTable: Record<string, number>;
}

const US_REALTY_CUSTOMERS = [
  ['Hudson Vista Condos', 'Kensington Urban Homes', '412 Mercer Street', 'Newark', 'NJ', '07102'],
  ['Midtown Lofts Parcel 4', 'Manhattan Square Realty', '880 Lexington Ave', 'New York', 'NY', '10065'],
  ['Harborfront Commercial Row', 'Liberty Harbor Holdings', '190 Greene Street', 'Jersey City', 'NJ', '07302'],
  ['Stamford Commons Tower', 'Fairfield Commercial Group', '245 Atlantic Street', 'Stamford', 'CT', '06901'],
  ['Brooklyn Navy Retail Hub', 'East River Properties', '62 Flushing Ave', 'Brooklyn', 'NY', '11205'],
  ['White Plains Corporate Park', 'Westchester Estates LLC', '310 Mamaroneck Ave', 'White Plains', 'NY', '10605'],
  ['Astoria Crescent Residences', 'Queens Corridor Realty', '28-14 Steinway St', 'Queens', 'NY', '11103'],
  ['Hoboken Pierfront Offices', 'Mile Square Developments', '115 Sinatra Drive', 'Hoboken', 'NJ', '07030'],
  ['Morristown Heritage Plaza', 'Morris County Partners', '74 South Street', 'Morristown', 'NJ', '07960'],
  ['Yonkers Waterfront Terraces', 'Hudson Valley Homes', '18 Dock Street', 'Yonkers', 'NY', '10701'],
  ['Montclair Garden Villas', 'Essex Premier Realty', '142 Bloomfield Ave', 'Montclair', 'NJ', '07042'],
  ['Greenwich Harbor Suites', 'Soundview Realty Partners', '55 Railroad Ave', 'Greenwich', 'CT', '06830'],
  ['SoHo Heritage Brownstones', 'Crosstown Brokerage Group', '204 Broome Street', 'New York', 'NY', '10013'],
  ['Paramus Oakridge Retail', 'Bergen Commercial Trust', '490 Route 17 North', 'Paramus', 'NJ', '07652'],
  ['New Rochelle Marina Tower', 'Long Island Sound Realty', '92 Pelham Road', 'New Rochelle', 'NY', '10805'],
  ['Princeton Junction Estates', 'Mercer Land & Homes', '38 Witherspoon St', 'Princeton', 'NJ', '08542'],
  ['Long Island City Atrium', 'Vernon Boulevard Partners', '44-02 Vernon Blvd', 'Queens', 'NY', '11101'],
  ['Fort Lee Cliffside Homes', 'Palisades Residential', '1610 Lemoine Ave', 'Fort Lee', 'NJ', '07024'],
  ['Scarsdale Parkside Manor', 'Bronx River Properties', '22 Chase Road', 'Scarsdale', 'NY', '10583'],
  ['Red Bank Riverfront', 'Monmouth Bay Realty', '84 Broad Street', 'Red Bank', 'NJ', '07701'],
  ['Chelsea Gallery Annex', 'Westside Asset Group', '334 W 26th Street', 'New York', 'NY', '10001'],
  ['Edison Innovation Park', 'Middlesex Industrial Realty', '710 Oak Tree Road', 'Edison', 'NJ', '08820'],
  ['Tarrytown Crest Residences', 'Sleepy Hollow Holdings', '65 Main Street', 'Tarrytown', 'NY', '10591'],
  ['Norwalk SoNo Square', 'Coastal Fairfield Homes', '128 Washington St', 'Norwalk', 'CT', '06854'],
  ['Summit Ridge Archived Lot', 'Demo Inactive Estates', '999 Beechwood Rd', 'Summit', 'NJ', '07901'],
] as const;

const INDIA_INSPECTION_CUSTOMERS = [
  ['BKC Commercial Annex Tower', 'Western Corridor Inspections', 'Plot C-42, Bandra Kurla Complex', 'Mumbai', 'Maharashtra', '400051'],
  ['Andheri MIDC Logistics Bay', 'Konkan Industrial Auditors', '18 Central Road, MIDC Andheri East', 'Mumbai', 'Maharashtra', '400093'],
  ['Hinjewadi Phase 2 Block D', 'Deccan Tech Parks Ltd', '214 Rajiv Gandhi Infotech Park', 'Pune', 'Maharashtra', '411057'],
  ['Thane Ghodbunder Depot', 'Kasarvadavali Warehousing', '77 Ghodbunder Road', 'Thane', 'Maharashtra', '400615'],
  ['Vashi Sector 19 Plaza', 'Navi Mumbai Trade Centers', '118 Palm Beach Road', 'Navi Mumbai', 'Maharashtra', '400703'],
  ['Chakan Industrial Shed 9', 'Sahyadri Manufacturing Audit', 'Plot E-19, Chakan MIDC', 'Pune', 'Maharashtra', '410501'],
  ['Lower Parel Heritage Mill', 'Peninsula Asset Surveyors', '54 Senapati Bapat Marg', 'Mumbai', 'Maharashtra', '400013'],
  ['Baner High Street Retail', 'Pashan Road Developments', '308 Balewadi High Street', 'Pune', 'Maharashtra', '411045'],
  ['Powai Lakeview Enclave', 'Hiranandani Audit Partners', '19 Adi Shankaracharya Marg', 'Mumbai', 'Maharashtra', '400076'],
  ['Taloja Cold Storage Unit', 'Raigad Supply Assurance', 'Plot G-14, Taloja MIDC', 'Navi Mumbai', 'Maharashtra', '410208'],
  ['Kharadi EON Tower East', 'Indrayani Commercial Properties', '88 Kharadi Bypass Road', 'Pune', 'Maharashtra', '411014'],
  ['Colaba Former Warehouse', 'South Mumbai Archived Site', '91 Shahid Bhagat Singh Rd', 'Mumbai', 'Maharashtra', '400001'],
] as const;

function utcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 86_400_000);
}

function utcTimestampForOrgHour(
  dateOnly: Date,
  timezone: string,
  hour: number,
  minute: number,
): Date {
  // Approximate UTC offset cleanly for deterministic local business schedules without runtime tz bugs
  const offsetMinutes = timezone === 'America/New_York' ? -5 * 60 : 5 * 60 + 30;
  const localMidnightUtc = Date.UTC(
    dateOnly.getUTCFullYear(),
    dateOnly.getUTCMonth(),
    dateOnly.getUTCDate(),
    hour,
    minute,
    0,
  );
  return new Date(localMidnightUtc - offsetMinutes * 60_000);
}

export async function buildEnrichmentPlan(
  prisma: PrismaClient,
  referenceDate = new Date(),
): Promise<EnrichmentPlan> {
  const rng = new SeededRandom(ENRICHMENT_SEED);

  const [
    orgs,
    roles,
    teams,
    users,
    customers,
    attendanceCount,
    assignmentsCount,
    visitsCount,
    visitEvidencesCount,
    existingCheckedOutVisits,
    activityEventsCount,
    notificationsCount,
    auditLogsCount,
    aiConversationsCount,
    aiMessagesCount,
    aiBriefingSchedulesCount,
    aiBriefingsCount,
    anomalyRuleConfigsCount,
    anomalyRunsCount,
    openAnomalies,
    totalAnomaliesCount,
    anomalyReviewEventsCount,
    recRunsCount,
    openRecs,
    totalRecsCount,
    recReviewEventsCount,
    reportSchedulesCount,
    reportsCount,
    reportFilesCount,
    aiUsageCount,
    refreshTokensCount,
    passwordResetTokensCount,
    gpsPointsCount,
    rolePermissionsCount,
    permissionsCount,
  ] = await Promise.all([
    prisma.organization.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.role.findMany(),
    prisma.team.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.user.findMany({
      include: { role: { select: { systemRole: true } }, teamMemberships: { select: { teamId: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.customer.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.attendance.count(),
    prisma.assignment.count(),
    prisma.visit.count(),
    prisma.visitEvidence.count(),
    prisma.visit.findMany({
      where: {
        status: VisitStatus.CHECKED_OUT,
        deletedAt: null,
        evidences: { none: {} },
      },
      include: {
        customer: { select: { name: true } },
        agent: { select: { firstName: true, lastName: true } },
        organization: { select: { id: true, name: true, slug: true } },
      },
      orderBy: [{ checkedOutAt: 'desc' }, { id: 'asc' }],
      take: 80,
    }),
    prisma.activityEvent.count(),
    prisma.notification.count(),
    prisma.auditLog.count(),
    prisma.aIConversation.count(),
    prisma.aIMessage.count(),
    prisma.aIBriefingSchedule.count(),
    prisma.aIBriefing.count(),
    prisma.anomalyRuleConfiguration.count(),
    prisma.anomalyDetectionRun.count(),
    prisma.operationalAnomaly.findMany({
      where: { status: AnomalyStatus.OPEN },
      orderBy: [{ lastDetectedAt: 'desc' }, { id: 'asc' }],
      take: 28,
    }),
    prisma.operationalAnomaly.count(),
    prisma.anomalyReviewEvent.count(),
    prisma.recommendationGenerationRun.count(),
    prisma.operationalRecommendation.findMany({
      where: { status: RecommendationStatus.OPEN },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 20,
    }),
    prisma.operationalRecommendation.count(),
    prisma.recommendationReviewEvent.count(),
    prisma.intelligenceReportSchedule.count(),
    prisma.intelligenceReport.count(),
    prisma.intelligenceReportFile.count(),
    prisma.aIUsageRecord.count(),
    prisma.refreshToken.count(),
    prisma.passwordResetToken.count(),
    prisma.gPSPoint.count(),
    prisma.rolePermission.count(),
    prisma.permission.count(),
  ]);

  const teamMembersCount = await prisma.teamMember.count();
  const [migrationsRes, sridRes] = await Promise.all([
    prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(`SELECT COUNT(*) AS cnt FROM _prisma_migrations`),
    prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(`SELECT COUNT(*) AS cnt FROM spatial_ref_sys`),
  ]);
  const orgById = new Map(orgs.map((o) => [o.id, o]));

  const activeTeamLeaders = users.filter(
    (u) =>
      u.role.systemRole === SystemRole.TEAM_LEADER &&
      u.status === UserStatus.ACTIVE &&
      u.deletedAt === null &&
      u.organizationId !== null,
  );
  const existingTlAttendance =
    activeTeamLeaders.length > 0
      ? await prisma.attendance.findMany({
          where: { userId: { in: activeTeamLeaders.map((tl) => tl.id) } },
          select: { organizationId: true, userId: true, attendanceDate: true },
        })
      : [];
  const existingTlAttKeys = new Set(
    existingTlAttendance.map(
      (a) => `${a.organizationId}::${a.userId}::${a.attendanceDate.toISOString().slice(0, 10)}`,
    ),
  );

  const baselineCounts: Record<string, number> = {
    organizations: orgs.length,
    roles: roles.length,
    permissions: permissionsCount,
    role_permissions: rolePermissionsCount,
    users: users.length,
    teams: teams.length,
    team_members: teamMembersCount,
    customers: customers.length,
    attendance: attendanceCount,
    assignments: assignmentsCount,
    visits: visitsCount,
    visit_evidences: visitEvidencesCount,
    gps_points: gpsPointsCount,
    activity_events: activityEventsCount,
    notifications: notificationsCount,
    audit_logs: auditLogsCount,
    refresh_tokens: refreshTokensCount,
    password_reset_tokens: passwordResetTokensCount,
    ai_conversations: aiConversationsCount,
    ai_messages: aiMessagesCount,
    ai_briefing_schedules: aiBriefingSchedulesCount,
    ai_briefings: aiBriefingsCount,
    anomaly_rule_configurations: anomalyRuleConfigsCount,
    anomaly_detection_runs: anomalyRunsCount,
    operational_anomalies: totalAnomaliesCount,
    anomaly_review_events: anomalyReviewEventsCount,
    recommendation_generation_runs: recRunsCount,
    operational_recommendations: totalRecsCount,
    recommendation_review_events: recReviewEventsCount,
    intelligence_report_schedules: reportSchedulesCount,
    intelligence_reports: reportsCount,
    intelligence_report_files: reportFilesCount,
    ai_usage_records: aiUsageCount,
    spatial_ref_sys: Number(sridRes[0]?.cnt ?? 8500),
    _prisma_migrations: Number(migrationsRes[0]?.cnt ?? 11),
  };

  const orgBySlug = new Map(orgs.map((o) => [o.slug, o]));
  const roleByOrgAndSystem = new Map(
    roles.map((r) => [`${r.organizationId ?? 'PLATFORM'}::${r.systemRole}`, r]),
  );

  const superAdmins = users.filter((u) => u.role.systemRole === SystemRole.SUPER_ADMIN);
  const superAdminPrimary =
    superAdmins.find((u) => u.email.toLowerCase() === 'viraj@gmail.com') ?? superAdmins[0]!;

  // ---------------------------------------------------------------------------
  // 1. Workforce Additions (+6 users, +1 team_members)
  // ---------------------------------------------------------------------------
  const urbanNest = orgBySlug.get('urbannest-realty-ent') ?? orgs[0]!;
  const medora = orgBySlug.get('medora-healthcare-ent') ?? orgs[1]!;
  const nexora = orgBySlug.get('nexora-distribution-ent') ?? orgs[2]!;
  const apex = orgBySlug.get('apex-realty-demo');
  const summit = orgBySlug.get('summit-inspections-demo');

  const apexTeams = apex ? teams.filter((t) => t.organizationId === apex.id) : [];
  const plannedUsers: PlannedUser[] = [];
  const plannedTeamMembers: Array<{ id: string; organizationId: string; teamId: string; userId: string }> = [];

  const userSpecs: Array<{
    key: string;
    org: typeof urbanNest;
    role: SystemRole;
    status: UserStatus;
    emailLocal: string;
    firstName: string;
    lastName: string;
    jobTitle: string;
    employeeCode: string;
    assignToTeamId?: string;
  }> = [
    {
      key: 'urbannest-secondary-oa',
      org: urbanNest,
      role: SystemRole.ORGANIZATION_ADMIN,
      status: UserStatus.ACTIVE,
      emailLocal: 'co.admin.urbannest@synthetic.tracemind.local',
      firstName: 'Siddharth',
      lastName: 'Kulkarni',
      jobTitle: 'Regional Operations Director',
      employeeCode: 'UN-OA-002',
    },
    {
      key: 'urbannest-unassigned-fa',
      org: urbanNest,
      role: SystemRole.FIELD_AGENT,
      status: UserStatus.ACTIVE,
      emailLocal: 'unassigned.agent.urbannest@synthetic.tracemind.local',
      firstName: 'Tanmay',
      lastName: 'Gokhale',
      jobTitle: 'Reserve Field Representative',
      employeeCode: 'UN-FA-901',
    },
    {
      key: 'nexora-unassigned-fa',
      org: nexora,
      role: SystemRole.FIELD_AGENT,
      status: UserStatus.ACTIVE,
      emailLocal: 'unassigned.agent.nexora@synthetic.tracemind.local',
      firstName: 'Pranav',
      lastName: 'Deshmukh',
      jobTitle: 'Pool Territory Executive',
      employeeCode: 'NX-FA-902',
    },
    {
      key: 'nexora-invited-tl',
      org: nexora,
      role: SystemRole.TEAM_LEADER,
      status: UserStatus.INVITED,
      emailLocal: 'invited.tl.nexora@synthetic.tracemind.local',
      firstName: 'Meera',
      lastName: 'Chaudhari',
      jobTitle: 'Onboarding Team Lead',
      employeeCode: 'NX-TL-903',
    },
    {
      key: 'medora-invited-fa',
      org: medora,
      role: SystemRole.FIELD_AGENT,
      status: UserStatus.INVITED,
      emailLocal: 'invited.agent.medora@synthetic.tracemind.local',
      firstName: 'Radhika',
      lastName: 'Panse',
      jobTitle: 'Incoming Medical Representative',
      employeeCode: 'MD-FA-904',
    },
  ];

  if (apex && apexTeams[0]) {
    userSpecs.push({
      key: 'apex-low-activity-fa',
      org: apex,
      role: SystemRole.FIELD_AGENT,
      status: UserStatus.ACTIVE,
      emailLocal: 'reserve.agent.apex@synthetic.tracemind.local',
      firstName: 'Jordan',
      lastName: 'Mercer',
      jobTitle: 'Junior Showing Specialist',
      employeeCode: 'APX-FA-905',
      assignToTeamId: apexTeams[0].id,
    });
  }

  for (let i = 0; i < userSpecs.length; i++) {
    const spec = userSpecs[i]!;
    const roleRow = roleByOrgAndSystem.get(`${spec.org.id}::${spec.role}`);
    if (!roleRow) {
      throw new Error(`Missing role ${spec.role} for organization ${spec.org.slug}`);
    }
    const uid = deterministicUuid('tracemind-enrich-v1', `user::${spec.key}`);
    plannedUsers.push({
      id: uid,
      organizationId: spec.org.id,
      organizationSlug: spec.org.slug,
      organizationName: spec.org.name,
      roleId: roleRow.id,
      systemRole: spec.role,
      email: spec.emailLocal,
      firstName: spec.firstName,
      lastName: spec.lastName,
      phone: `+1555019${String(100 + i).padStart(3, '0')}`,
      employeeCode: spec.employeeCode,
      jobTitle: spec.jobTitle,
      status: spec.status,
      assignToTeamId: spec.assignToTeamId,
    });
    if (spec.assignToTeamId) {
      plannedTeamMembers.push({
        id: deterministicUuid('tracemind-enrich-v1', `team-member::${spec.key}`),
        organizationId: spec.org.id,
        teamId: spec.assignToTeamId,
        userId: uid,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Demo Organization Customers (+25 Apex, +12 Summit; ALL null lat/lng)
  // ---------------------------------------------------------------------------
  const plannedCustomers: PlannedCustomer[] = [];
  const todayUtc = utcDateOnly(referenceDate);

  if (apex) {
    US_REALTY_CUSTOMERS.forEach(([name, companyName, addressLine1, city, state, postalCode], idx) => {
      const isDeleted = idx === US_REALTY_CUSTOMERS.length - 1;
      plannedCustomers.push({
        id: deterministicUuid('tracemind-enrich-v1', `cust::apex::${idx}`),
        organizationId: apex.id,
        name,
        companyName,
        email: `site.${idx + 1}.apex@synthetic.tracemind.local`,
        phone: `+1555011${String(100 + idx).padStart(3, '0')}`,
        addressLine1,
        city,
        state,
        postalCode,
        country: 'USA',
        geofenceRadiusM: 150,
        notes: isDeleted
          ? `[${ENRICHMENT_PROVENANCE}] Decommissioned parcel retained for archive/filter coverage.`
          : `[${ENRICHMENT_PROVENANCE}] Synthetic enterprise commercial real-estate account (no location coordinates).`,
        createdAt: addDays(todayUtc, -170 + idx * 4),
        deletedAt: isDeleted ? addDays(todayUtc, -18) : null,
      });
    });
  }

  if (summit) {
    INDIA_INSPECTION_CUSTOMERS.forEach(([name, companyName, addressLine1, city, state, postalCode], idx) => {
      const isDeleted = idx === INDIA_INSPECTION_CUSTOMERS.length - 1;
      plannedCustomers.push({
        id: deterministicUuid('tracemind-enrich-v1', `cust::summit::${idx}`),
        organizationId: summit.id,
        name,
        companyName,
        email: `site.${idx + 1}.summit@synthetic.tracemind.local`,
        phone: `+91022000${String(100 + idx).padStart(3, '0')}`,
        addressLine1,
        city,
        state,
        postalCode,
        country: 'India',
        geofenceRadiusM: 150,
        notes: isDeleted
          ? `[${ENRICHMENT_PROVENANCE}] Archived facility retained for soft-delete coverage.`
          : `[${ENRICHMENT_PROVENANCE}] Synthetic property inspection facility account (no location coordinates).`,
        createdAt: addDays(todayUtc, -165 + idx * 8),
        deletedAt: isDeleted ? addDays(todayUtc, -12) : null,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Attendance, Assignments & Visits for Apex & Summit (ZERO coordinates!)
  // ---------------------------------------------------------------------------
  const plannedAttendance: PlannedAttendance[] = [];
  const plannedAssignments: PlannedAssignment[] = [];
  const plannedVisits: PlannedVisit[] = [];

  const demoTargets = [apex, summit].filter((o): o is NonNullable<typeof o> => Boolean(o));

  for (const org of demoTargets) {
    const isApex = org.slug === 'apex-realty-demo';
    const existingOrgAgents = users.filter(
      (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.FIELD_AGENT && u.status === UserStatus.ACTIVE,
    );
    const addedOrgAgents = plannedUsers.filter(
      (u) => u.organizationId === org.id && u.systemRole === SystemRole.FIELD_AGENT && u.status === UserStatus.ACTIVE,
    );
    const allOrgAgents = [
      ...existingOrgAgents.map((u) => ({
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        teamId: u.teamMemberships[0]?.teamId ?? teams.find((t) => t.organizationId === org.id)?.id ?? null,
        lowActivity: false,
      })),
      ...addedOrgAgents.map((u) => ({
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        teamId: u.assignToTeamId ?? null,
        lowActivity: true,
      })),
    ];

    const orgAdmin = users.find(
      (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
    );
    const orgTeamLead = users.find(
      (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.TEAM_LEADER,
    );
    const reviewerId = orgAdmin?.id ?? orgTeamLead?.id ?? superAdminPrimary.id;
    const creatorId = orgTeamLead?.id ?? orgAdmin?.id ?? superAdminPrimary.id;
    const activeCustomers = plannedCustomers.filter((c) => c.organizationId === org.id && c.deletedAt === null);

    // Build 180-day workday attendance across Apex/Summit agents (explicitly covering last 7 days + yesterday + today)
    for (let dayOffset = -179; dayOffset <= 0; dayOffset += 1) {
      const attDate = addDays(todayUtc, dayOffset);
      const dow = attDate.getUTCDay();
      if (dow === 0) continue; // Sunday non-working day
      const isSaturday = dow === 6;

      for (let aIdx = 0; aIdx < allOrgAgents.length; aIdx += 1) {
        const agent = allOrgAgents[aIdx]!;
        // Keep reserve low-activity agent absent/silent during last 10 days to preserve no-recent-activity profile
        if (agent.lowActivity && dayOffset > -10) continue;
        if (agent.lowActivity && dayOffset < -90) continue;
        if (isSaturday && (aIdx + Math.abs(dayOffset)) % 3 !== 0) continue;

        let status: AttendanceStatus = AttendanceStatus.PRESENT;
        let punchInAt: Date | null = null;
        let punchOutAt: Date | null = null;
        let totalMinutes: number | null = null;
        let notes: string | null = null;

        // Deterministic late / missing punch-out scenario inside recent 14 days on first agent
        const isFirstAgent = aIdx === 0;
        const isSecondAgent = aIdx === 1;

        if (isFirstAgent && dayOffset >= -12 && dayOffset <= -3 && dayOffset % 2 === 0) {
          status = AttendanceStatus.LATE;
          punchInAt = utcTimestampForOrgHour(attDate, org.timezone, org.workdayStartHour + 1, 25 + (aIdx * 3) % 20);
          punchOutAt = utcTimestampForOrgHour(attDate, org.timezone, org.workdayEndHour, 20);
          totalMinutes = Math.round((punchOutAt.getTime() - punchInAt.getTime()) / 60_000);
          notes = `[${ENRICHMENT_PROVENANCE}] Late shift arrival recorded without GPS payload.`;
        } else if (isSecondAgent && (dayOffset === -2 || dayOffset === -4)) {
          status = AttendanceStatus.PRESENT;
          punchInAt = utcTimestampForOrgHour(attDate, org.timezone, org.workdayStartHour, 8);
          punchOutAt = null;
          totalMinutes = null;
          notes = `[${ENRICHMENT_PROVENANCE}] Shift punch-out pending verification.`;
        } else if (dayOffset < 0 && rng.bool(0.06)) {
          status = AttendanceStatus.ABSENT;
          notes = `[${ENRICHMENT_PROVENANCE}] Unplanned leave / absent day.`;
        } else if (dayOffset < 0 && rng.bool(0.07)) {
          status = AttendanceStatus.HALF_DAY;
          punchInAt = utcTimestampForOrgHour(attDate, org.timezone, org.workdayStartHour, 10);
          punchOutAt = utcTimestampForOrgHour(attDate, org.timezone, org.workdayStartHour + 4, 30);
          totalMinutes = Math.round((punchOutAt.getTime() - punchInAt.getTime()) / 60_000);
          notes = `[${ENRICHMENT_PROVENANCE}] Approved half-day shift.`;
        } else {
          const isLate = rng.bool(0.11);
          status = isLate ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;
          const startMin = isLate ? rng.int(35, 75) : rng.int(0, 12);
          punchInAt = utcTimestampForOrgHour(
            attDate,
            org.timezone,
            org.workdayStartHour + Math.floor(startMin / 60),
            startMin % 60,
          );
          if (dayOffset === 0) {
            // Today's active shift still in progress or recently checked out
            punchOutAt = rng.bool(0.4)
              ? utcTimestampForOrgHour(attDate, org.timezone, org.workdayEndHour, rng.int(0, 20))
              : null;
          } else {
            punchOutAt = utcTimestampForOrgHour(attDate, org.timezone, org.workdayEndHour, rng.int(5, 35));
          }
          totalMinutes = punchOutAt
            ? Math.round((punchOutAt.getTime() - punchInAt.getTime()) / 60_000)
            : null;
          notes = `[${ENRICHMENT_PROVENANCE}] Office/site attendance record (location excluded).`;
        }

        plannedAttendance.push({
          id: deterministicUuid('tracemind-enrich-v1', `att::${org.slug}::${agent.id}::${dayOffset}`),
          organizationId: org.id,
          userId: agent.id,
          attendanceDate: attDate,
          status,
          punchInAt,
          punchOutAt,
          totalMinutes,
          notes,
        });
      }
    }

    // Build Assignments (covering all 5 statuses & 4 priorities) + Visits (all 5 statuses x 4 verification statuses)
    const assignmentCountTarget = isApex ? 90 : 48;
    const priorityCycle: AssignmentPriority[] = ['MEDIUM', 'HIGH', 'LOW', 'URGENT'];
    for (let i = 0; i < assignmentCountTarget; i += 1) {
      const cust = activeCustomers[i % activeCustomers.length]!;
      // Keep reserve agent mostly inactive; distribute normal tasks across primary team agents
      const primaryAgents = allOrgAgents.filter((a) => !a.lowActivity);
      const agent = primaryAgents[i % primaryAgents.length]!;
      const priority = priorityCycle[i % priorityCycle.length]!;

      let status: AssignmentStatus;
      let createdOffset = -rng.int(6, 155);
      let dueOffset = createdOffset + rng.int(2, 6);
      let completedAt: Date | null = null;

      if (i % 18 === 0) {
        status = AssignmentStatus.PENDING;
        createdOffset = -rng.int(1, 3);
        dueOffset = rng.int(2, 6);
      } else if (i % 18 === 1) {
        status = AssignmentStatus.CANCELLED;
        createdOffset = -rng.int(15, 95);
        dueOffset = createdOffset + 4;
      } else if (i % 18 === 2 || i % 18 === 3) {
        // Explicit overdue open assignments (ASSIGNED or IN_PROGRESS with dueAt in the past)
        status = i % 18 === 2 ? AssignmentStatus.ASSIGNED : AssignmentStatus.IN_PROGRESS;
        createdOffset = -rng.int(8, 16);
        dueOffset = -rng.int(2, 6);
      } else if (i % 18 === 4 || i % 18 === 5) {
        // Upcoming active assignments
        status = i % 18 === 4 ? AssignmentStatus.ASSIGNED : AssignmentStatus.IN_PROGRESS;
        createdOffset = -rng.int(1, 4);
        dueOffset = rng.int(1, 7);
      } else {
        status = AssignmentStatus.COMPLETED;
        const doneOffset = Math.min(-1, dueOffset - rng.int(0, 2));
        completedAt = utcTimestampForOrgHour(addDays(todayUtc, doneOffset), org.timezone, 16, rng.int(0, 50));
      }

      const createdAt = utcTimestampForOrgHour(addDays(todayUtc, createdOffset), org.timezone, 9, 15);
      const scheduledStart = utcTimestampForOrgHour(addDays(todayUtc, Math.max(createdOffset, dueOffset - 1)), org.timezone, 10, 0);
      const scheduledEnd = utcTimestampForOrgHour(addDays(todayUtc, Math.max(createdOffset, dueOffset - 1)), org.timezone, 17, 0);
      const dueAt = utcTimestampForOrgHour(addDays(todayUtc, dueOffset), org.timezone, 18, 0);

      const assignId = deterministicUuid('tracemind-enrich-v1', `assign::${org.slug}::${i}`);
      plannedAssignments.push({
        id: assignId,
        organizationId: org.id,
        customerId: cust.id,
        assigneeId: status === AssignmentStatus.PENDING ? null : agent.id,
        teamId: agent.teamId,
        createdById: creatorId,
        title: isApex
          ? `Commercial Property Inspection — ${cust.name}`
          : `Site Compliance Audit — ${cust.name}`,
        description: `[${ENRICHMENT_PROVENANCE}] Enterprise operational work order covering client inspection & documentation.`,
        status,
        priority,
        scheduledStart,
        scheduledEnd,
        dueAt,
        completedAt,
        createdAt,
      });

      // Paired + standalone visits (strictly null lat/lng, isWithinGeofence = false)
      const visitsForThisAssignment = i < 40 ? 2 : 1;
      for (let vIdx = 0; vIdx < visitsForThisAssignment; vIdx += 1) {
        const visitSeq = `${i}::${vIdx}`;
        let vStatus: VisitStatus;
        let verStatus: VisitVerificationStatus = VisitVerificationStatus.PENDING;
        const visitDayOffset =
          status === AssignmentStatus.COMPLETED
            ? Math.min(-1, dueOffset - vIdx)
            : i % 10 === 0
              ? 1
              : -rng.int(1, 30);

        const scheduledAt = utcTimestampForOrgHour(addDays(todayUtc, visitDayOffset), org.timezone, 11 + vIdx * 2, 0);
        let checkedInAt: Date | null = null;
        let checkedOutAt: Date | null = null;
        let verifiedById: string | null = null;
        let verifiedAt: Date | null = null;
        let reviewNotes: string | null = null;
        let summary: string | null = null;

        if (status === AssignmentStatus.PENDING || (visitDayOffset > 0 && vIdx === 0)) {
          vStatus = VisitStatus.SCHEDULED;
          verStatus = VisitVerificationStatus.PENDING;
        } else if (status === AssignmentStatus.CANCELLED) {
          vStatus = VisitStatus.CANCELLED;
          verStatus = VisitVerificationStatus.PENDING;
        } else if (vIdx === 0 && i % 11 === 1) {
          vStatus = VisitStatus.MISSED;
          verStatus = VisitVerificationStatus.PENDING;
          summary = 'Client unavailable at scheduled window; reschedule queued.';
        } else if (vIdx === 0 && i % 17 === 2 && status === AssignmentStatus.IN_PROGRESS) {
          vStatus = VisitStatus.CHECKED_IN;
          verStatus = VisitVerificationStatus.PENDING;
          checkedInAt = utcTimestampForOrgHour(addDays(todayUtc, 0), org.timezone, org.workdayStartHour + 1, 15);
          summary = 'Ongoing inspection meeting in progress.';
        } else {
          vStatus = VisitStatus.CHECKED_OUT;
          const durationMin = rng.int(22, 68);
          checkedInAt = utcTimestampForOrgHour(addDays(todayUtc, Math.min(-1, visitDayOffset)), org.timezone, 11 + vIdx * 2, 10);
          checkedOutAt = new Date(checkedInAt.getTime() + durationMin * 60_000);
          summary = isApex
            ? 'Completed client walk-through, tenancy checklist, and pricing review.'
            : 'Completed structural walkthrough and safety compliance verification.';

          const verRoll = (i + vIdx) % 10;
          if (verRoll <= 5) {
            verStatus = VisitVerificationStatus.VERIFIED;
            verifiedById = reviewerId;
            verifiedAt = new Date(checkedOutAt.getTime() + 4 * 3_600_000);
            reviewNotes = `[${ENRICHMENT_PROVENANCE}] Verified from inspection summary & documentation (non-GPS flow).`;
          } else if (verRoll <= 7) {
            verStatus = VisitVerificationStatus.PENDING;
          } else if (verRoll === 8) {
            verStatus = VisitVerificationStatus.FLAGGED;
            verifiedById = reviewerId;
            verifiedAt = new Date(checkedOutAt.getTime() + 5 * 3_600_000);
            reviewNotes = `[${ENRICHMENT_PROVENANCE}] Flagged for follow-up supervisor review of client sign-off.`;
          } else {
            verStatus = VisitVerificationStatus.REJECTED;
            verifiedById = reviewerId;
            verifiedAt = new Date(checkedOutAt.getTime() + 6 * 3_600_000);
            reviewNotes = `[${ENRICHMENT_PROVENANCE}] Rejected due to incomplete checklist notes; revisit requested.`;
          }
        }

        plannedVisits.push({
          id: deterministicUuid('tracemind-enrich-v1', `visit::${org.slug}::${visitSeq}`),
          organizationId: org.id,
          assignmentId: assignId,
          customerId: cust.id,
          agentId: agent.id,
          verifiedById,
          status: vStatus,
          verificationStatus: verStatus,
          scheduledAt,
          checkedInAt,
          checkedOutAt,
          isWithinGeofence: false,
          summary,
          reviewNotes,
          verifiedAt,
          createdAt: new Date(scheduledAt.getTime() - 86_400_000),
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3B. Historical Attendance for Eligible Active TEAM_LEADER Accounts
  //     Strictly non-location (null coordinates & null accuracy);
  //     respects org timezone, user.createdAt, active status, and leaves today open.
  // ---------------------------------------------------------------------------
  const windowStartDate = addDays(todayUtc, -179);
  for (let tlIdx = 0; tlIdx < activeTeamLeaders.length; tlIdx += 1) {
    const tl = activeTeamLeaders[tlIdx]!;
    const org = tl.organizationId ? orgById.get(tl.organizationId) : undefined;
    if (!org || !org.isActive) continue;

    const tlCreatedDate = utcDateOnly(tl.createdAt);
    const effectiveStart =
      tlCreatedDate.getTime() > windowStartDate.getTime() ? tlCreatedDate : windowStartDate;

    for (let cursor = new Date(effectiveStart); cursor.getTime() < todayUtc.getTime(); cursor = addDays(cursor, 1)) {
      const dow = cursor.getUTCDay();
      if (dow === 0) continue; // Sunday non-working day
      const isSaturday = dow === 6;
      if (isSaturday && (tlIdx + cursor.getUTCDate()) % 3 !== 0) continue;

      const dateKey = cursor.toISOString().slice(0, 10);
      const dedupeKey = `${org.id}::${tl.id}::${dateKey}`;
      if (existingTlAttKeys.has(dedupeKey)) continue;

      // Valid missing-record scenario (~5% unlogged historical weekdays on mature accounts)
      const isDemoYesterday = dateKey === addDays(todayUtc, -1).toISOString().slice(0, 10);
      if (!isDemoYesterday && rng.bool(0.05)) continue;

      let status: AttendanceStatus = AttendanceStatus.PRESENT;
      let punchInAt: Date | null = null;
      let punchOutAt: Date | null = null;
      let totalMinutes: number | null = null;
      let notes: string | null = null;

      const dayDelta = Math.round((todayUtc.getTime() - cursor.getTime()) / 86_400_000);
      if (isDemoYesterday && tlIdx % 4 === 1) {
        status = AttendanceStatus.LATE;
        punchInAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayStartHour + 1, 18);
        punchOutAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayEndHour, 15);
        totalMinutes = Math.round((punchOutAt.getTime() - punchInAt.getTime()) / 60_000);
        notes = `[${ENRICHMENT_PROVENANCE}] Historical Team Leader late arrival (non-location backfill).`;
      } else if (!isDemoYesterday && dayDelta % 37 === 5 && tlIdx % 3 === 0) {
        // Explicit missing punch-out scenario
        status = AttendanceStatus.PRESENT;
        punchInAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayStartHour, 6);
        punchOutAt = null;
        totalMinutes = null;
        notes = `[${ENRICHMENT_PROVENANCE}] Historical Team Leader missing punch-out record.`;
      } else if (!isDemoYesterday && rng.bool(0.05)) {
        status = AttendanceStatus.ABSENT;
        notes = `[${ENRICHMENT_PROVENANCE}] Historical Team Leader recorded absence.`;
      } else if (!isDemoYesterday && rng.bool(0.06)) {
        status = AttendanceStatus.HALF_DAY;
        punchInAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayStartHour, 8);
        punchOutAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayStartHour + 4, 25);
        totalMinutes = Math.round((punchOutAt.getTime() - punchInAt.getTime()) / 60_000);
        notes = `[${ENRICHMENT_PROVENANCE}] Historical Team Leader half-day attendance.`;
      } else if (!isDemoYesterday && rng.bool(0.11)) {
        status = AttendanceStatus.LATE;
        punchInAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayStartHour + 1, rng.int(10, 48));
        punchOutAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayEndHour, rng.int(5, 30));
        totalMinutes = Math.round((punchOutAt.getTime() - punchInAt.getTime()) / 60_000);
        notes = `[${ENRICHMENT_PROVENANCE}] Historical Team Leader late shift entry (non-location backfill).`;
      } else {
        status = AttendanceStatus.PRESENT;
        punchInAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayStartHour, rng.int(0, 14));
        punchOutAt = utcTimestampForOrgHour(cursor, org.timezone, org.workdayEndHour, rng.int(0, 25));
        totalMinutes = Math.round((punchOutAt.getTime() - punchInAt.getTime()) / 60_000);
        notes = `[${ENRICHMENT_PROVENANCE}] Historical Team Leader operational shift (non-location backfill).`;
      }

      existingTlAttKeys.add(dedupeKey);
      plannedAttendance.push({
        id: deterministicUuid('tracemind-enrich-v1', `att::tl::${tl.id}::${dateKey}`),
        organizationId: org.id,
        userId: tl.id,
        attendanceDate: utcDateOnly(cursor),
        status,
        punchInAt,
        punchOutAt,
        totalMinutes,
        notes,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Multi-Format Visit Evidences (+18: 6 PDF, 6 JPEG, 4 WebP, 2 PNG; EXIF-free)
  // ---------------------------------------------------------------------------
  const evidenceFormats: SupportedEvidenceMime[] = [
    'application/pdf',
    'application/pdf',
    'application/pdf',
    'application/pdf',
    'application/pdf',
    'application/pdf',
    'image/jpeg',
    'image/jpeg',
    'image/jpeg',
    'image/jpeg',
    'image/jpeg',
    'image/jpeg',
    'image/webp',
    'image/webp',
    'image/webp',
    'image/webp',
    'image/png',
    'image/png',
  ];

  // Combine existing checked-out visits across UrbanNest/Medora/Nexora + planned checked-out visits in Apex/Summit
  const candidateExistingVisits = existingCheckedOutVisits.slice(0, 12);
  const candidateApexSummitVisits = plannedVisits
    .filter((v) => v.status === VisitStatus.CHECKED_OUT && v.checkedOutAt)
    .slice(0, 6);

  const plannedEvidences: PlannedEvidence[] = [];
  for (let i = 0; i < evidenceFormats.length; i += 1) {
    const mimeType = evidenceFormats[i]!;
    const ext =
      mimeType === 'application/pdf'
        ? 'pdf'
        : mimeType === 'image/jpeg'
          ? 'jpg'
          : mimeType === 'image/webp'
            ? 'webp'
            : 'png';

    const useNewDemoVisit = i >= 12 && candidateApexSummitVisits[i - 12];
    if (useNewDemoVisit) {
      const pv = candidateApexSummitVisits[i - 12]!;
      const org = demoTargets.find((o) => o.id === pv.organizationId)!;
      const cust = plannedCustomers.find((c) => c.id === pv.customerId)!;
      const evId = deterministicUuid('tracemind-enrich-v1', `evidence::${i}`);
      const fileName = `visit-evidence-enrich-${i + 1}.${ext}`;
      plannedEvidences.push({
        id: evId,
        organizationId: pv.organizationId,
        organizationName: org.name,
        visitId: pv.id,
        customerName: cust.name,
        agentName: 'Field Representative',
        uploadedById: pv.agentId,
        fileKey: `${pv.organizationId}/evidence/${evId}-${fileName}`,
        fileName,
        mimeType,
        caption: `Synthetic inspection documentation (${mimeType})`,
        capturedAt: pv.checkedOutAt ?? referenceDate,
      });
    } else if (candidateExistingVisits[i % candidateExistingVisits.length]) {
      const evSource = candidateExistingVisits[i % candidateExistingVisits.length]!;
      const evId = deterministicUuid('tracemind-enrich-v1', `evidence::${i}`);
      const fileName = `visit-evidence-enrich-${i + 1}.${ext}`;
      plannedEvidences.push({
        id: evId,
        organizationId: evSource.organizationId,
        organizationName: evSource.organization.name,
        visitId: evSource.id,
        customerName: evSource.customer.name,
        agentName: `${evSource.agent.firstName} ${evSource.agent.lastName}`,
        uploadedById: evSource.agentId,
        fileKey: `${evSource.organizationId}/evidence/${evId}-${fileName}`,
        fileName,
        mimeType,
        caption: `Synthetic inspection record (${mimeType}, metadata-scrubbed)`,
        capturedAt: evSource.checkedOutAt ?? referenceDate,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Anomaly Rule Configurations (66 rows: customized + geofence disabled for non-location demo orgs)
  // ---------------------------------------------------------------------------
  const plannedRuleConfigs: PlannedAnomalyRuleConfig[] = [];
  const configOrgTargets = [urbanNest, medora, ...demoTargets].filter(
    (v, idx, arr) => arr.findIndex((x) => x.id === v.id) === idx,
  );

  for (const org of configOrgTargets) {
    const isDemoNonLocationOrg =
      org.slug === 'apex-realty-demo' || org.slug === 'summit-inspections-demo';
    const admin =
      users.find(
        (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
      ) ?? superAdminPrimary;

    for (const def of ANOMALY_RULE_DEFINITIONS) {
      const isGeofenceRule = def.ruleCode === 'REPEATED_GEOFENCE_VERIFICATION_FAILURE';
      if (!isDemoNonLocationOrg && isGeofenceRule) {
        // Leave seeded org geofence rule untouched rather than writing new geofence rule configs
        continue;
      }

      const customThresholds = { ...def.defaultThresholds };
      if (org.id === urbanNest.id && def.ruleCode === 'REPEATED_LATE_ATTENDANCE') {
        customThresholds.minLateCount = 3;
        customThresholds.highSeverityCount = 4;
      } else if (org.id === medora.id && def.ruleCode === 'HIGH_OVERDUE_ASSIGNMENT_RATE') {
        customThresholds.minOverduePct = 18;
      }

      plannedRuleConfigs.push({
        id: deterministicUuid('tracemind-enrich-v1', `rule-cfg::${org.slug}::${def.ruleCode}`),
        organizationId: org.id,
        ruleCode: def.ruleCode,
        category: def.category,
        enabled: isGeofenceRule ? false : def.defaultEnabled,
        thresholdConfiguration: customThresholds,
        observationWindowDays: def.defaultObservationWindowDays,
        minimumSampleSize: def.defaultMinimumSampleSize,
        updatedByUserId: admin.id,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Briefing & Report Schedules (ALL enabled=false, non-PLATFORM only!)
  // ---------------------------------------------------------------------------
  const plannedBriefingSchedules: PlannedBriefingSchedule[] = [];
  const plannedReportSchedules: PlannedReportSchedule[] = [];

  for (let i = 0; i < orgs.length; i += 1) {
    const org = orgs[i]!;
    const admin = users.find(
      (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
    );
    const tl = users.find(
      (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.TEAM_LEADER,
    );
    const tlTeam = teams.find((t) => t.organizationId === org.id && t.leaderId === tl?.id) ?? teams.find((t) => t.organizationId === org.id);

    if (admin) {
      const freq: Exclude<AIBriefingType, 'CUSTOM'> =
        i % 3 === 0 ? 'DAILY' : i % 3 === 1 ? 'WEEKLY' : 'MONTHLY';
      plannedBriefingSchedules.push({
        id: deterministicUuid('tracemind-enrich-v1', `bsched::org::${org.slug}`),
        ownerUserId: admin.id,
        organizationId: org.id,
        teamId: null,
        scopeType: 'ORGANIZATION',
        briefingType: freq,
        timezone: org.timezone,
        scheduledLocalTime: '07:30',
        scheduledWeekday: freq === 'WEEKLY' ? 1 : null,
        scheduledMonthDay: freq === 'MONTHLY' ? 1 : null,
        enabled: false,
      });

      const repTypes: IntelligenceReportType[] = [
        'EXECUTIVE_PERFORMANCE',
        'ATTENDANCE',
        'VISIT_PERFORMANCE',
        'ASSIGNMENT_PERFORMANCE',
        'WORKFORCE_OPERATIONS',
        'CUSTOMER_ENGAGEMENT',
        'ANOMALY_REVIEW',
      ];
      plannedReportSchedules.push({
        id: deterministicUuid('tracemind-enrich-v1', `rsched::org::${org.slug}`),
        ownerUserId: admin.id,
        organizationId: org.id,
        teamId: null,
        scopeType: 'ORGANIZATION',
        reportType: repTypes[i % repTypes.length]!,
        frequency: freq === 'DAILY' ? 'WEEKLY' : freq,
        formats: i % 2 === 0 ? ['PDF', 'XLSX', 'CSV'] : ['PDF', 'CSV'],
        timezone: org.timezone,
        scheduledLocalTime: '08:00',
        scheduledWeekday: freq === 'MONTHLY' ? null : 1,
        scheduledMonthDay: freq === 'MONTHLY' ? 1 : null,
        enabled: false,
      });
    }

    if (i < 2 && tl && tlTeam) {
      plannedBriefingSchedules.push({
        id: deterministicUuid('tracemind-enrich-v1', `bsched::team::${org.slug}`),
        ownerUserId: tl.id,
        organizationId: org.id,
        teamId: tlTeam.id,
        scopeType: 'TEAM',
        briefingType: 'DAILY',
        timezone: org.timezone,
        scheduledLocalTime: '08:15',
        scheduledWeekday: null,
        scheduledMonthDay: null,
        enabled: false,
      });
      plannedReportSchedules.push({
        id: deterministicUuid('tracemind-enrich-v1', `rsched::team::${org.slug}`),
        ownerUserId: tl.id,
        organizationId: org.id,
        teamId: tlTeam.id,
        scopeType: 'TEAM',
        reportType: 'WORKFORCE_OPERATIONS',
        frequency: 'WEEKLY',
        formats: ['PDF', 'CSV'],
        timezone: org.timezone,
        scheduledLocalTime: '08:30',
        scheduledWeekday: 5,
        scheduledMonthDay: null,
        enabled: false,
      });
    }
  }

  // Ensure exact 8 briefing + 8 report schedules even if orgs count is 7 (7 org + 2 team = 9 -> cap cleanly at 8/8)
  plannedBriefingSchedules.length = Math.min(8, plannedBriefingSchedules.length);
  plannedReportSchedules.length = Math.min(8, plannedReportSchedules.length);

  // ---------------------------------------------------------------------------
  // 7. Notifications (+4 Platform Governance SA non-org, +28 Org/Team mixed read/unread)
  // ---------------------------------------------------------------------------
  const plannedNotifications: PlannedNotification[] = [];
  const saNotifSpecs = [
    {
      key: 'sa-gov-1',
      title: 'Platform Governance Audit Directory Synchronized',
      body: 'All registered tenant organizations passed quarterly RBAC and role separation checks.',
      isRead: true,
      actionUrl: '/platform/organizations',
      hoursAgo: 48,
    },
    {
      key: 'sa-gov-2',
      title: 'Pending Invitation Lifecycle Review',
      body: 'Two newly invited tenant manager/agent accounts remain awaiting activation across client workspaces.',
      isRead: true,
      actionUrl: '/platform/users',
      hoursAgo: 26,
    },
    {
      key: 'sa-gov-3',
      title: 'Platform AI Quota Monitoring Update',
      body: 'Deterministic fallback quota protection verified across scheduled reporting workers.',
      isRead: false,
      actionUrl: '/intelligence',
      hoursAgo: 6,
    },
    {
      key: 'sa-gov-4',
      title: 'New Platform Security Summary Available',
      body: 'Review active SUPER_ADMIN permission boundaries and cross-tenant isolation telemetry.',
      isRead: false,
      actionUrl: '/platform/organizations',
      hoursAgo: 2,
    },
  ];

  for (const spec of saNotifSpecs) {
    const createdAt = new Date(referenceDate.getTime() - spec.hoursAgo * 3_600_000);
    plannedNotifications.push({
      id: deterministicUuid('tracemind-enrich-v1', `notif::${spec.key}`),
      organizationId: null,
      userId: superAdminPrimary.id,
      title: spec.title,
      body: spec.body,
      isRead: spec.isRead,
      readAt: spec.isRead ? new Date(createdAt.getTime() + 900_000) : null,
      dedupeKey: `enrich:${spec.key}:${superAdminPrimary.id}`,
      actionUrl: spec.actionUrl,
      metadata: { scope: 'PLATFORM_GOVERNANCE', provenance: ENRICHMENT_PROVENANCE },
      createdAt,
    });
  }

  for (let i = 0; i < orgs.length; i += 1) {
    const org = orgs[i]!;
    const admin = users.find(
      (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
    );
    const tl = users.find(
      (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.TEAM_LEADER,
    );

    const recipientSpecs = [
      {
        recipient: admin,
        suffix: 'oa-att',
        title: `Attendance Exception Summary — ${org.name}`,
        body: 'Late arrivals and pending shift punch-outs flagged in today’s attendance review.',
        actionUrl: '/attendance',
        isRead: i % 2 === 0,
        hoursAgo: 18 + i,
      },
      {
        recipient: admin,
        suffix: 'oa-visit',
        title: `Visit Verification Queue Updated — ${org.name}`,
        body: 'Recent customer visits are awaiting operational verification review.',
        actionUrl: '/visits',
        isRead: false,
        hoursAgo: 4 + i,
      },
      {
        recipient: tl ?? admin,
        suffix: 'tl-assign',
        title: `Overdue Team Assignments Alert — ${org.name}`,
        body: 'Urgent client inspections have exceeded scheduled SLA completion windows.',
        actionUrl: '/assignments',
        isRead: i % 3 === 0,
        hoursAgo: 12 + i,
      },
      {
        recipient: tl ?? admin,
        suffix: 'tl-anom',
        title: `Intelligence Briefing & Anomaly Digest — ${org.name}`,
        body: 'Review newly generated operational anomalies and suggested corrective actions.',
        actionUrl: '/intelligence',
        isRead: i % 2 === 1,
        hoursAgo: 30 + i,
      },
    ];

    for (const r of recipientSpecs) {
      if (!r.recipient) continue;
      const createdAt = new Date(referenceDate.getTime() - r.hoursAgo * 3_600_000);
      plannedNotifications.push({
        id: deterministicUuid('tracemind-enrich-v1', `notif::${org.slug}::${r.suffix}`),
        organizationId: org.id,
        userId: r.recipient.id,
        title: r.title,
        body: r.body,
        isRead: r.isRead,
        readAt: r.isRead ? new Date(createdAt.getTime() + 1_800_000) : null,
        dedupeKey: `enrich:${org.slug}:${r.suffix}:${r.recipient.id}`,
        actionUrl: r.actionUrl,
        metadata: { organizationId: org.id, provenance: ENRICHMENT_PROVENANCE },
        createdAt,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Activity Events (+260 across 90 days & 12 event types) & Audit Logs (+36)
  // ---------------------------------------------------------------------------
  const plannedActivityEvents: PlannedActivityEvent[] = [];
  const activityTypes = [
    { eventType: 'USER_PROVISIONED', entityType: 'user', summary: 'Provisioned employee onboarding record' },
    { eventType: 'TEAM_MEMBERSHIP_UPDATED', entityType: 'team', summary: 'Updated team roster assignment' },
    { eventType: 'CUSTOMER_ENGAGED', entityType: 'customer', summary: 'Updated customer account inspection profile' },
    { eventType: 'ASSIGNMENT_CREATED', entityType: 'assignment', summary: 'Created new client field assignment' },
    { eventType: 'ASSIGNMENT_STATUS_UPDATED', entityType: 'assignment', summary: 'Progressed assignment status to in progress' },
    { eventType: 'ASSIGNMENT_COMPLETED', entityType: 'assignment', summary: 'Completed field assignment ahead of SLA deadline' },
    { eventType: 'ATTENDANCE_PUNCH_IN', entityType: 'attendance', summary: 'Logged morning shift punch-in (non-GPS mode)' },
    { eventType: 'ATTENDANCE_PUNCH_OUT', entityType: 'attendance', summary: 'Completed shift punch-out duration calculation' },
    { eventType: 'VISIT_SCHEDULED', entityType: 'visit', summary: 'Scheduled upcoming customer inspection visit' },
    { eventType: 'VISIT_CHECK_IN', entityType: 'visit', summary: 'Checked into scheduled customer appointment' },
    { eventType: 'VISIT_CHECK_OUT', entityType: 'visit', summary: 'Checked out of customer visit with summary notes' },
    { eventType: 'VISIT_VERIFIED', entityType: 'visit', summary: 'Verified visit completion documentation' },
  ] as const;

  for (let i = 0; i < 260; i += 1) {
    const org = orgs[i % orgs.length]!;
    const orgUsers = users.filter((u) => u.organizationId === org.id);
    const actor = orgUsers[i % orgUsers.length] ?? superAdminPrimary;
    const spec = activityTypes[i % activityTypes.length]!;
    const dayAgo = Math.floor((i / 260) * 89);
    const occurredAt = utcTimestampForOrgHour(addDays(todayUtc, -dayAgo), org.timezone, 9 + (i % 8), (i * 7) % 60);

    plannedActivityEvents.push({
      id: deterministicUuid('tracemind-enrich-v1', `activity::${i}`),
      organizationId: org.id,
      actorId: actor.id,
      eventType: spec.eventType,
      entityType: spec.entityType,
      entityId: null,
      summary: `${spec.summary} (${org.name})`,
      metadata: {
        provenance: ENRICHMENT_PROVENANCE,
        synthetic: true,
        locationIncluded: false,
      },
      occurredAt,
    });
  }

  const plannedAuditLogs: PlannedAuditLog[] = [];
  for (let i = 0; i < 36; i += 1) {
    const org = orgs[i % orgs.length]!;
    const admin =
      users.find(
        (u) => u.organizationId === org.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
      ) ?? superAdminPrimary;
    const createdAt = addDays(todayUtc, -(i * 2));
    const actions = [
      ['ENRICHMENT_RULE_THRESHOLD_UPDATED', 'anomaly_rule_configuration'],
      ['USER_INVITATION_ISSUED', 'user'],
      ['VISIT_VERIFICATION_REVIEWED', 'visit'],
      ['BRIEFING_SCHEDULE_CONFIGURED', 'ai_briefing_schedule'],
      ['REPORT_SCHEDULE_CONFIGURED', 'intelligence_report_schedule'],
      ['WORKFORCE_ROSTER_AUDITED', 'organization'],
    ] as const;
    const pair = actions[i % actions.length]!;
    plannedAuditLogs.push({
      id: deterministicUuid('tracemind-enrich-v1', `audit::${i}`),
      organizationId: org.id,
      actorId: admin.id,
      action: pair[0],
      resourceType: pair[1],
      resourceId: org.id,
      afterState: {
        provenance: ENRICHMENT_PROVENANCE,
        synthetic: true,
        verifiedByEnrichment: true,
      },
      createdAt,
    });
  }

  // ---------------------------------------------------------------------------
  // 9. Ask TraceMind Conversations (+10 OA/TL conversations, +40 messages; ZERO SUPER_ADMIN!)
  // ---------------------------------------------------------------------------
  const plannedConversations: PlannedConversation[] = [];
  const convSpecs: Array<{
    key: string;
    org: (typeof orgs)[number];
    role: 'ORGANIZATION_ADMIN' | 'TEAM_LEADER';
    title: string;
    q1: string;
    a1: string;
    q2: string;
    a2: string;
    sources: string[];
  }> = [
    {
      key: 'urbannest-oa',
      org: urbanNest,
      role: SystemRole.ORGANIZATION_ADMIN,
      title: 'UrbanNest 30-Day Attendance & Visit Review',
      q1: 'Summarize attendance punctuality and visit completion trends across UrbanNest Realty over the past 30 days.',
      a1: 'Based on UrbanNest Realty records (4,536 total historical attendance entries and 4,128 visits), attendance adherence remains above 88% with concentrated late check-in patterns isolated to specific morning shifts. Location-based metrics remain excluded in non-GPS mode.',
      q2: 'Which operational priority should team leads address first this week?',
      a2: 'Prioritize clearing pending visit verification backlogs and reassigning urgent overdue inspections before month-end close.',
      sources: ['get_attendance_summary', 'get_visit_summary'],
    },
    {
      key: 'urbannest-tl',
      org: urbanNest,
      role: SystemRole.TEAM_LEADER,
      title: 'Team Assignment Completion Bottlenecks',
      q1: 'How is my team tracking on overdue high-priority assignments right now?',
      a1: 'Your team shows strong overall completion velocity, with a small subset of open overdue items awaiting scheduled client follow-ups.',
      q2: 'Any pending customer verifications requiring supervisor sign-off?',
      a2: 'Several recent checked-out visits remain in PENDING verification and can be audited directly inside Visits Management.',
      sources: ['get_assignment_summary', 'get_visit_summary'],
    },
    {
      key: 'medora-oa',
      org: medora,
      role: SystemRole.ORGANIZATION_ADMIN,
      title: 'Medora Territory Visit & Evidence Audit',
      q1: 'Give me an operational snapshot of Medora Healthcare assignments and customer engagement.',
      a1: 'Medora Healthcare tracks 125 customer pharmacy/clinic accounts with 1,852 assignments and 3,048 visits, maintaining high verification discipline across districts.',
      q2: 'Are there active anomalies flagged for missed assignments?',
      a2: 'Active open anomalies highlight repeat late attendance and overdue work orders ready for manager review.',
      sources: ['get_executive_overview', 'get_operational_anomalies'],
    },
    {
      key: 'nexora-oa',
      org: nexora,
      role: SystemRole.ORGANIZATION_ADMIN,
      title: 'Nexora Distribution Workforce Capacity Check',
      q1: 'Compare workforce utilization across our five regional teams.',
      a1: 'Nexora Distribution manages 210 retail accounts across 5 teams with balanced visit coverage and low cancellation rates.',
      q2: 'Which teams have open recommendations queued?',
      a2: 'Open recommendations focus on redistributing overdue territory tasks and following up on late shift check-ins.',
      sources: ['get_workforce_summary', 'get_operational_recommendations'],
    },
    {
      key: 'nexora-tl',
      org: nexora,
      role: SystemRole.TEAM_LEADER,
      title: 'Nexora Weekly Team Punctuality Digest',
      q1: 'Did any team agents show repeated late check-ins or missing punch-outs recently?',
      a1: 'Yes—a small number of late check-ins were detected during early morning dispatch shifts, while punch-out completion remained healthy.',
      q2: 'What follow-up action is suggested?',
      a2: 'Review attendance shift logs with affected field agents and confirm morning kickoff expectations.',
      sources: ['get_attendance_summary', 'get_operational_anomalies'],
    },
    {
      key: 'voltedge-oa',
      org: orgBySlug.get('voltedge-solutions-ent') ?? urbanNest,
      role: SystemRole.ORGANIZATION_ADMIN,
      title: 'VoltEdge Solar Installation Assignment Pipeline',
      q1: 'How many customer sites and assignments are active in VoltEdge Solutions?',
      a1: 'VoltEdge Solutions covers 125 active commercial solar sites across 3 engineering teams with consistent completion rates.',
      q2: 'Highlight verification rejection rates if any.',
      a2: 'Only a minor fraction of visits were flagged or rejected; review notes indicate missing customer checklist sign-offs.',
      sources: ['get_customer_summary', 'get_visit_summary'],
    },
    {
      key: 'crestline-oa',
      org: orgBySlug.get('crestline-services-ent') ?? urbanNest,
      role: SystemRole.ORGANIZATION_ADMIN,
      title: 'Crestline Services SLA & Assignment Health',
      q1: 'Summarize open vs completed assignment volume for Crestline Services.',
      a1: 'Crestline Services maintains high SLA throughput across 1,852 assignments, with current focus on clearing remaining in-progress items.',
      q2: 'Are weekly operational briefings available?',
      a2: 'Yes—automated organization briefings and intelligence exports are available directly in the Briefings and Reports tabs.',
      sources: ['get_assignment_summary', 'get_briefings_summary'],
    },
  ];

  if (apex) {
    convSpecs.push(
      {
        key: 'apex-oa',
        org: apex,
        role: SystemRole.ORGANIZATION_ADMIN,
        title: 'Apex Realty Operations Readiness Overview',
        q1: 'Summarize customer accounts, attendance, and visit performance for Apex Realty Field Operations.',
        a1: 'Apex Realty Field Operations now tracks 24 active commercial real estate clients across 3 East Coast teams with verified attendance, assignment, and inspection check-out telemetry.',
        q2: 'Are GPS route distances available for these visits?',
        a2: 'No. Location coordinates and GPS route metrics are intentionally excluded in this operational mode.',
        sources: ['get_executive_overview', 'get_customer_summary'],
      },
      {
        key: 'apex-tl',
        org: apex,
        role: SystemRole.TEAM_LEADER,
        title: 'Apex East Coast Team Verification Status',
        q1: 'Show pending vs verified customer visits for my team.',
        a1: 'Your team has verified the majority of completed inspections while maintaining an active queue of pending and flagged items for manager audit.',
        q2: 'Any overdue assignments requiring attention?',
        a2: 'Open overdue work orders exist for upcoming parcel walkthroughs and should be prioritized.',
        sources: ['get_visit_summary', 'get_assignment_summary'],
      },
    );
  }

  if (summit) {
    convSpecs.push({
      key: 'summit-oa',
      org: summit,
      role: SystemRole.ORGANIZATION_ADMIN,
      title: 'Summit Property Inspections Operational Summary',
      q1: 'Give me a health summary of Summit Property Inspections across attendance and inspection visits.',
      a1: 'Summit Property Inspections oversees 11 active Mumbai/Pune/Thane inspection accounts with complete attendance, assignment, and documentation tracking.',
      q2: 'Which visit evidence formats are attached on inspected sites?',
      a2: 'Inspection visit records include PDF compliance checklists and scrubbed JPEG/WebP site photos.',
      sources: ['get_executive_overview', 'get_visit_summary'],
    });
  }

  for (let i = 0; i < convSpecs.length; i += 1) {
    const spec = convSpecs[i]!;
    const owner =
      users.find((u) => u.organizationId === spec.org.id && u.role.systemRole === spec.role) ??
      users.find((u) => u.organizationId === spec.org.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN)!;
    const ownerTeamId = owner.teamMemberships[0]?.teamId ?? teams.find((t) => t.organizationId === spec.org.id && t.leaderId === owner.id)?.id ?? null;
    const baseTime = addDays(referenceDate, -(i % 5));
    const convId = deterministicUuid('tracemind-enrich-v1', `conv::${spec.key}`);

    plannedConversations.push({
      id: convId,
      ownerUserId: owner.id,
      organizationId: spec.org.id,
      teamId: ownerTeamId,
      title: spec.title,
      roleAtCreation: spec.role,
      scopeMetadata: {
        role: spec.role,
        organizationId: spec.org.id,
        teamIds: ownerTeamId ? [ownerTeamId] : [],
        provenance: ENRICHMENT_PROVENANCE,
      },
      activeFilters: { organizationId: spec.org.id, ...(ownerTeamId ? { teamId: ownerTeamId } : {}) },
      summaryText: spec.a1,
      lastMessageAt: new Date(baseTime.getTime() - 180_000),
      messages: [
        {
          id: deterministicUuid('tracemind-enrich-v1', `msg::${spec.key}::1u`),
          role: 'USER',
          content: spec.q1,
          requestId: `enrich-${spec.key}-1`,
          idempotencyKey: `enrich-${spec.key}-1u`,
          dataSources: [],
          limitations: [],
          structuredBlocks: null,
          createdAt: new Date(baseTime.getTime() - 600_000),
        },
        {
          id: deterministicUuid('tracemind-enrich-v1', `msg::${spec.key}::1a`),
          role: 'ASSISTANT',
          content: spec.a1,
          requestId: `enrich-${spec.key}-1`,
          idempotencyKey: `enrich-${spec.key}-1a`,
          dataSources: spec.sources,
          limitations: ['Deterministic enrichment snapshot (AI_ENABLED=false); GPS metrics excluded.'],
          structuredBlocks: [{ type: 'summary', title: spec.title, items: [spec.a1] }],
          createdAt: new Date(baseTime.getTime() - 540_000),
        },
        {
          id: deterministicUuid('tracemind-enrich-v1', `msg::${spec.key}::2u`),
          role: 'USER',
          content: spec.q2,
          requestId: `enrich-${spec.key}-2`,
          idempotencyKey: `enrich-${spec.key}-2u`,
          dataSources: [],
          limitations: [],
          structuredBlocks: null,
          createdAt: new Date(baseTime.getTime() - 240_000),
        },
        {
          id: deterministicUuid('tracemind-enrich-v1', `msg::${spec.key}::2a`),
          role: 'ASSISTANT',
          content: spec.a2,
          requestId: `enrich-${spec.key}-2`,
          idempotencyKey: `enrich-${spec.key}-2a`,
          dataSources: spec.sources,
          limitations: ['Deterministic enrichment snapshot (AI_ENABLED=false); GPS metrics excluded.'],
          structuredBlocks: [{ type: 'recommendation', title: 'Next Operational Action', items: [spec.a2] }],
          createdAt: new Date(baseTime.getTime() - 180_000),
        },
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // 10. Anomaly & Recommendation Review Events (covering ALL lifecycle statuses including DISMISSED!)
  // ---------------------------------------------------------------------------
  const plannedAnomalyReviews: PlannedAnomalyReview[] = [];
  const anomStatuses: AnomalyStatus[] = [
    AnomalyStatus.DISMISSED,
    AnomalyStatus.RESOLVED,
    AnomalyStatus.UNDER_REVIEW,
    AnomalyStatus.ACKNOWLEDGED,
    AnomalyStatus.DISMISSED,
  ];
  for (let i = 0; i < Math.min(20, openAnomalies.length); i += 1) {
    const anom = openAnomalies[i]!;
    const reviewer =
      users.find(
        (u) => u.organizationId === anom.organizationId && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
      ) ?? superAdminPrimary;
    const newStatus = anomStatuses[i % anomStatuses.length]!;
    plannedAnomalyReviews.push({
      reviewEventId: deterministicUuid('tracemind-enrich-v1', `anom-rev::${anom.id}`),
      anomalyId: anom.id,
      organizationId: anom.organizationId,
      actorUserId: reviewer.id,
      previousStatus: AnomalyStatus.OPEN,
      newStatus,
      reviewNotes:
        newStatus === AnomalyStatus.DISMISSED
          ? `[${ENRICHMENT_PROVENANCE}] Dismissed following supervisor verification of planned territory reallocation.`
          : `[${ENRICHMENT_PROVENANCE}] Transitioned to ${newStatus} during enterprise triage review.`,
      createdAt: addDays(referenceDate, -(i % 5)),
    });
  }

  const plannedRecReviews: PlannedRecommendationReview[] = [];
  const recStatuses: RecommendationStatus[] = [
    RecommendationStatus.DISMISSED,
    RecommendationStatus.IMPLEMENTED,
    RecommendationStatus.IN_PROGRESS,
    RecommendationStatus.ACKNOWLEDGED,
    RecommendationStatus.DISMISSED,
  ];
  for (let i = 0; i < Math.min(14, openRecs.length); i += 1) {
    const rec = openRecs[i]!;
    const reviewer =
      users.find(
        (u) => u.organizationId === rec.organizationId && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
      ) ?? superAdminPrimary;
    const newStatus = recStatuses[i % recStatuses.length]!;
    plannedRecReviews.push({
      reviewEventId: deterministicUuid('tracemind-enrich-v1', `rec-rev::${rec.id}`),
      recommendationId: rec.id,
      organizationId: rec.organizationId,
      actorUserId: reviewer.id,
      previousStatus: RecommendationStatus.OPEN,
      newStatus,
      notes:
        newStatus === RecommendationStatus.DISMISSED
          ? `[${ENRICHMENT_PROVENANCE}] Dismissed after manager confirmed seasonal customer exception.`
          : `[${ENRICHMENT_PROVENANCE}] Reviewed and marked ${newStatus} by organization management.`,
      createdAt: addDays(referenceDate, -(i % 4)),
    });
  }

  // ---------------------------------------------------------------------------
  // 11. Real Intelligence Engine Targets for Apex Realty, Summit Property & Missing Scope/Types
  // ---------------------------------------------------------------------------
  const apexAdmin = apex
    ? users.find((u) => u.organizationId === apex.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN)
    : undefined;
  const summitAdmin = summit
    ? users.find((u) => u.organizationId === summit.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN)
    : undefined;
  const urbanNestAdmin = users.find(
    (u) => u.organizationId === urbanNest.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
  )!;
  const urbanNestTeam1 = teams.find((t) => t.organizationId === urbanNest.id);
  const urbanNestTL1 = urbanNestTeam1
    ? users.find((u) => u.id === urbanNestTeam1.leaderId)
    : undefined;
  const apexTeam1 = apexTeams[0];
  const apexTL1 = apexTeam1 ? users.find((u) => u.id === apexTeam1.leaderId) : undefined;
  const summitTeam1 = summit ? teams.find((t) => t.organizationId === summit.id) : undefined;
  const summitTL1 = summitTeam1 ? users.find((u) => u.id === summitTeam1.leaderId) : undefined;

  const briefingTargets: EnrichmentPlan['engineTargets']['briefingTargets'] = [];
  if (apex && apexAdmin) {
    briefingTargets.push(
      { organizationId: apex.id, scopeType: 'ORGANIZATION', briefingType: 'DAILY', actorUserId: apexAdmin.id, label: 'Apex Daily Org Briefing' },
      { organizationId: apex.id, scopeType: 'ORGANIZATION', briefingType: 'WEEKLY', actorUserId: apexAdmin.id, label: 'Apex Weekly Org Briefing' },
      { organizationId: apex.id, scopeType: 'ORGANIZATION', briefingType: 'MONTHLY', actorUserId: apexAdmin.id, label: 'Apex Monthly Org Briefing' },
    );
    if (apexTeam1 && apexTL1) {
      briefingTargets.push({
        organizationId: apex.id,
        scopeType: 'TEAM',
        briefingType: 'DAILY',
        teamId: apexTeam1.id,
        actorUserId: apexTL1.id,
        label: 'Apex Team 1 Daily Briefing',
      });
    }
  }
  if (summit && summitAdmin) {
    briefingTargets.push(
      { organizationId: summit.id, scopeType: 'ORGANIZATION', briefingType: 'DAILY', actorUserId: summitAdmin.id, label: 'Summit Daily Org Briefing' },
      { organizationId: summit.id, scopeType: 'ORGANIZATION', briefingType: 'WEEKLY', actorUserId: summitAdmin.id, label: 'Summit Weekly Org Briefing' },
    );
    if (summitTeam1 && summitTL1) {
      briefingTargets.push({
        organizationId: summit.id,
        scopeType: 'TEAM',
        briefingType: 'DAILY',
        teamId: summitTeam1.id,
        actorUserId: summitTL1.id,
        label: 'Summit Team 1 Daily Briefing',
      });
    }
  }
  // Custom cadence briefing gap fill
  briefingTargets.push({
    organizationId: urbanNest.id,
    scopeType: 'ORGANIZATION',
    briefingType: 'CUSTOM',
    actorUserId: urbanNestAdmin.id,
    label: 'UrbanNest Custom Window Briefing',
  });

  const reportTargets: EnrichmentPlan['engineTargets']['reportTargets'] = [];
  if (apex && apexAdmin) {
    reportTargets.push(
      { organizationId: apex.id, scopeType: 'ORGANIZATION', reportType: 'EXECUTIVE_PERFORMANCE', formats: ['PDF', 'XLSX', 'CSV'], actorUserId: apexAdmin.id, label: 'Apex Executive Report' },
      { organizationId: apex.id, scopeType: 'ORGANIZATION', reportType: 'ATTENDANCE', formats: ['PDF', 'CSV'], actorUserId: apexAdmin.id, label: 'Apex Attendance Report' },
      { organizationId: apex.id, scopeType: 'ORGANIZATION', reportType: 'ANOMALY_REVIEW', formats: ['PDF'], actorUserId: apexAdmin.id, label: 'Apex Anomaly Report' },
    );
  }
  if (summit && summitAdmin) {
    reportTargets.push(
      { organizationId: summit.id, scopeType: 'ORGANIZATION', reportType: 'EXECUTIVE_PERFORMANCE', formats: ['PDF', 'XLSX', 'CSV'], actorUserId: summitAdmin.id, label: 'Summit Executive Report' },
      { organizationId: summit.id, scopeType: 'ORGANIZATION', reportType: 'VISIT_PERFORMANCE', formats: ['PDF', 'CSV'], actorUserId: summitAdmin.id, label: 'Summit Visit Performance Report' },
    );
  }
  if (urbanNestTeam1 && urbanNestTL1) {
    reportTargets.push({
      organizationId: urbanNest.id,
      scopeType: 'TEAM',
      reportType: 'WORKFORCE_OPERATIONS',
      teamId: urbanNestTeam1.id,
      formats: ['PDF', 'CSV'],
      actorUserId: urbanNestTL1.id,
      label: 'UrbanNest Team 1 Workforce Report',
    });
  }
  if (summit && summitTeam1 && summitTL1) {
    reportTargets.push({
      organizationId: summit.id,
      scopeType: 'TEAM',
      reportType: 'ASSIGNMENT_PERFORMANCE',
      teamId: summitTeam1.id,
      formats: ['PDF', 'CSV'],
      actorUserId: summitTL1.id,
      label: 'Summit Team 1 Assignment Report',
    });
  }
  if (medora) {
    const medoraAdmin = users.find(
      (u) => u.organizationId === medora.id && u.role.systemRole === SystemRole.ORGANIZATION_ADMIN,
    );
    if (medoraAdmin) {
      reportTargets.push({
        organizationId: medora.id,
        scopeType: 'ORGANIZATION',
        reportType: 'CUSTOMER_ENGAGEMENT',
        formats: ['PDF', 'CSV'],
        actorUserId: medoraAdmin.id,
        label: 'Medora Customer Engagement Report',
      });
    }
  }

  const estimatedReportFiles = reportTargets.reduce((sum, t) => sum + t.formats.length, 0);
  const engineOrgIds = demoTargets.map((o) => o.id);

  const estimatedEngineAdditions = {
    anomalyDetectionRuns: engineOrgIds.length,
    operationalAnomalies: 6, // Conservative estimate for Apex + Summit non-location anomalies
    recommendationGenerationRuns: engineOrgIds.length,
    operationalRecommendations: 8,
    aiBriefings: briefingTargets.length,
    intelligenceReports: reportTargets.length,
    intelligenceReportFiles: estimatedReportFiles,
    aiUsageRecords: (briefingTargets.length + reportTargets.length) * 3,
  };

  const plannedAdditionsByTable: Record<string, number> = {
    organizations: 0,
    roles: 0,
    permissions: 0,
    role_permissions: 0,
    users: plannedUsers.length,
    teams: 0,
    team_members: plannedTeamMembers.length,
    customers: plannedCustomers.length,
    attendance: plannedAttendance.length,
    assignments: plannedAssignments.length,
    visits: plannedVisits.length,
    visit_evidences: plannedEvidences.length,
    gps_points: 0,
    activity_events: plannedActivityEvents.length,
    notifications: plannedNotifications.length,
    audit_logs: plannedAuditLogs.length,
    refresh_tokens: 0,
    password_reset_tokens: 0,
    ai_conversations: plannedConversations.length,
    ai_messages: plannedConversations.reduce((acc, c) => acc + c.messages.length, 0),
    ai_briefing_schedules: plannedBriefingSchedules.length,
    ai_briefings: estimatedEngineAdditions.aiBriefings,
    anomaly_rule_configurations: plannedRuleConfigs.length,
    anomaly_detection_runs: estimatedEngineAdditions.anomalyDetectionRuns,
    operational_anomalies: estimatedEngineAdditions.operationalAnomalies,
    anomaly_review_events: plannedAnomalyReviews.length,
    recommendation_generation_runs: estimatedEngineAdditions.recommendationGenerationRuns,
    operational_recommendations: estimatedEngineAdditions.operationalRecommendations,
    recommendation_review_events: plannedRecReviews.length,
    intelligence_report_schedules: plannedReportSchedules.length,
    intelligence_reports: estimatedEngineAdditions.intelligenceReports,
    intelligence_report_files: estimatedReportFiles,
    ai_usage_records: estimatedEngineAdditions.aiUsageRecords,
    spatial_ref_sys: 0,
    _prisma_migrations: 0,
  };

  const projectedFinalByTable: Record<string, number> = {};
  for (const [tbl, baseCnt] of Object.entries(baselineCounts)) {
    projectedFinalByTable[tbl] = baseCnt + (plannedAdditionsByTable[tbl] ?? 0);
  }

  return {
    seed: ENRICHMENT_SEED,
    referenceDate,
    baselineCounts,
    users: plannedUsers,
    teamMembers: plannedTeamMembers,
    customers: plannedCustomers,
    attendance: plannedAttendance,
    assignments: plannedAssignments,
    visits: plannedVisits,
    visitEvidences: plannedEvidences,
    anomalyRuleConfigs: plannedRuleConfigs,
    briefingSchedules: plannedBriefingSchedules,
    reportSchedules: plannedReportSchedules,
    notifications: plannedNotifications,
    activityEvents: plannedActivityEvents,
    auditLogs: plannedAuditLogs,
    conversations: plannedConversations,
    anomalyReviews: plannedAnomalyReviews,
    recommendationReviews: plannedRecReviews,
    engineTargets: {
      anomalyOrgIds: engineOrgIds,
      recommendationOrgIds: engineOrgIds,
      briefingTargets,
      reportTargets,
      estimatedEngineAdditions,
    },
    plannedAdditionsByTable,
    projectedFinalByTable,
  };
}
