import type {
  RecommendationCategory,
  RecommendationPriority,
} from '@tracemind/shared-types';

export const RECOMMENDATION_RULE_CODES = [
  'REVIEW_REPEATED_LATE_ATTENDANCE',
  'REVIEW_INCOMPLETE_ATTENDANCE',
  'REVIEW_ATTENDANCE_RECORD_GAPS',
  'REVIEW_ATTENDANCE_TRENDS',
  'REVIEW_REPEATED_VISIT_REJECTIONS',
  'REVIEW_MISSED_VISITS',
  'REVIEW_VISIT_VERIFICATION_ISSUES',
  'REVIEW_INCOMPLETE_VISITS',
  'REVIEW_VISIT_COMPLETION_DECLINE',
  'REVIEW_OVERDUE_ASSIGNMENTS',
  'REVIEW_HIGH_PRIORITY_OVERDUE_ASSIGNMENTS',
  'REVIEW_ASSIGNMENT_COMPLETION_DECLINE',
  'REVIEW_ASSIGNMENT_WORKLOAD_DISTRIBUTION',
  'REVIEW_CUSTOMER_ENGAGEMENT_DECLINE',
  'REVIEW_MISSED_CUSTOMER_ENGAGEMENTS',
  'REVIEW_TEAM_OPERATIONAL_TRENDS',
  'REVIEW_OPERATIONAL_DATA_QUALITY',
] as const;

export type RecommendationRuleCode = (typeof RECOMMENDATION_RULE_CODES)[number];

export interface RecommendationRuleDefinition {
  ruleCode: RecommendationRuleCode;
  ruleVersion: number;
  category: RecommendationCategory;
  name: string;
  description: string;
  requiredEvidence: string;
  eligibilitySummary: string;
  priorityCriteria: string;
  supportedEntities: Array<'ORGANIZATION' | 'TEAM' | 'EMPLOYEE' | 'CUSTOMER'>;
  suggestedActionType: string;
  minimumSampleSize: number;
  defaultTtlDays: number;
  defaultSuggestedActions: string[];
  linkedAnomalyRules: string[];
}

export const RECOMMENDATION_RULE_DEFINITIONS: readonly RecommendationRuleDefinition[] = [
  {
    ruleCode: 'REVIEW_REPEATED_LATE_ATTENDANCE',
    ruleVersion: 1,
    category: 'ATTENDANCE',
    name: 'Review Repeated Late Attendance',
    description:
      'Advises reviewing start-of-day scheduling, territory travel buffers, or check-in blockers when repeated LATE attendance entries persist.',
    requiredEvidence: 'Persisted active REPEATED_LATE_ATTENDANCE anomaly with recorded entry sample',
    eligibilitySummary: 'Active non-resolved REPEATED_LATE_ATTENDANCE anomaly with >= 3 sample entries',
    priorityCriteria: 'HIGH when anomaly severity is HIGH (>= 5 lates or recurring); else MEDIUM',
    supportedEntities: ['EMPLOYEE'],
    suggestedActionType: 'SCHEDULE_AND_SHIFT_REVIEW',
    minimumSampleSize: 3,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Confirm first-stop territory distance vs workday start hour with the team leader.',
      'Verify whether mobile check-in connectivity delayed punch-in timestamps.',
      'Document agreed schedule adjustments without treating delays automatically as misconduct.',
    ],
    linkedAnomalyRules: ['REPEATED_LATE_ATTENDANCE'],
  },
  {
    ruleCode: 'REVIEW_INCOMPLETE_ATTENDANCE',
    ruleVersion: 1,
    category: 'ATTENDANCE',
    name: 'Review Incomplete Attendance Sessions',
    description:
      'Surfaces recurring missing punch-out records past shift grace so team leaders can verify actual shift completion.',
    requiredEvidence: 'Persisted active MISSING_PUNCH_OUT anomaly past organization workday end grace',
    eligibilitySummary: 'Active non-resolved MISSING_PUNCH_OUT anomaly >= 2 incomplete records',
    priorityCriteria: 'HIGH if missing count >= 5; MEDIUM if >= 3; LOW otherwise',
    supportedEntities: ['EMPLOYEE'],
    suggestedActionType: 'ATTENDANCE_LOG_RECONCILIATION',
    minimumSampleSize: 1,
    defaultTtlDays: 10,
    defaultSuggestedActions: [
      'Verify end-of-shift punch-out workflow reminders with the affected field employee.',
      'Inspect whether device battery or offline sync blocked end-of-day checkout.',
      'Reconcile missing duration entries per organization attendance verification policy.',
    ],
    linkedAnomalyRules: ['MISSING_PUNCH_OUT'],
  },
  {
    ruleCode: 'REVIEW_ATTENDANCE_RECORD_GAPS',
    ruleVersion: 1,
    category: 'ATTENDANCE',
    name: 'Review Unlogged Attendance Calendar Days',
    description:
      'Highlights multiple calendar days without attendance entries while explicitly noting leave/holiday calendar limitations.',
    requiredEvidence: 'Persisted active MISSING_ATTENDANCE_RECORDS anomaly',
    eligibilitySummary: 'Active MISSING_ATTENDANCE_RECORDS anomaly across >= 5 eligible days',
    priorityCriteria: 'MEDIUM if missing days >= 5; LOW otherwise (capped below HIGH due to absent leave/holiday schema)',
    supportedEntities: ['EMPLOYEE'],
    suggestedActionType: 'LEAVE_AND_ROSTER_CHECK',
    minimumSampleSize: 5,
    defaultTtlDays: 10,
    defaultSuggestedActions: [
      'Cross-check unlogged dates against approved leave, weekly off-days, or public holidays.',
      'Confirm whether employee had field-exempt or office assignments on unlogged dates.',
      'Verify attendance app login status if absence was unintended.',
    ],
    linkedAnomalyRules: ['MISSING_ATTENDANCE_RECORDS'],
  },
  {
    ruleCode: 'REVIEW_ATTENDANCE_TRENDS',
    ruleVersion: 1,
    category: 'ATTENDANCE',
    name: 'Review Team Attendance Rate Decline',
    description:
      'Recommends team-level review when recorded attendance rate declines statistically below historical baseline medians.',
    requiredEvidence: 'Persisted active ATTENDANCE_RATE_DECLINE anomaly (>= 3 prior baseline windows)',
    eligibilitySummary: 'Active ATTENDANCE_RATE_DECLINE anomaly with statistical baseline drop',
    priorityCriteria: 'Maps directly from verified statistical severity (HIGH/MEDIUM/LOW)',
    supportedEntities: ['TEAM'],
    suggestedActionType: 'TEAM_ATTENDANCE_CADENCE_REVIEW',
    minimumSampleSize: 3,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Review team-wide attendance patterns with team leadership for the declined period.',
      'Check if regional holidays, training sessions, or coverage gaps explain the dip.',
      'Confirm recording consistency across all active team members.',
    ],
    linkedAnomalyRules: ['ATTENDANCE_RATE_DECLINE'],
  },
  {
    ruleCode: 'REVIEW_REPEATED_VISIT_REJECTIONS',
    ruleVersion: 1,
    category: 'VISITS',
    name: 'Review Repeated Visit Rejections',
    description:
      'Prompts supervisor coaching or verification criteria alignment when multiple visits for an agent are rejected.',
    requiredEvidence: 'Persisted active REPEATED_REJECTED_VISITS anomaly',
    eligibilitySummary: 'Active REPEATED_REJECTED_VISITS anomaly (>= 2 rejected visits)',
    priorityCriteria: 'HIGH when rejected visits >= 4 or recurring; else MEDIUM',
    supportedEntities: ['EMPLOYEE'],
    suggestedActionType: 'VISIT_VERIFICATION_COACHING',
    minimumSampleSize: 2,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Inspect reviewer rejection notes and attached visit evidence on the flagged visits.',
      'Clarify required visit check-in, photo, or customer sign-off standards.',
      'Reverify customer site coordinates if rejections stem from boundary mismatches.',
    ],
    linkedAnomalyRules: ['REPEATED_REJECTED_VISITS'],
  },
  {
    ruleCode: 'REVIEW_MISSED_VISITS',
    ruleVersion: 1,
    category: 'VISITS',
    name: 'Review Elevated Team Missed Visit Rate',
    description:
      'Advises rebalancing daily visit schedules or customer appointment confirmations when missed visits exceed team threshold.',
    requiredEvidence: 'Persisted active HIGH_MISSED_VISIT_RATE anomaly (excluding CANCELLED)',
    eligibilitySummary: 'Active HIGH_MISSED_VISIT_RATE anomaly across >= 5 eligible scheduled visits',
    priorityCriteria: 'HIGH when missed rate >= 35%; else MEDIUM',
    supportedEntities: ['TEAM'],
    suggestedActionType: 'VISIT_SCHEDULING_REVIEW',
    minimumSampleSize: 5,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Review overdue and MISSED scheduled visits to separate customer cancellations from capacity bottlenecks.',
      'Audit daily appointment density per field agent within the affected team.',
      'Reschedule open customer engagements with confirmed time slots.',
    ],
    linkedAnomalyRules: ['HIGH_MISSED_VISIT_RATE'],
  },
  {
    ruleCode: 'REVIEW_VISIT_VERIFICATION_ISSUES',
    ruleVersion: 1,
    category: 'VISITS',
    name: 'Review Visit Verification & Geofence Failures',
    description:
      'Combines elevated team rejection rates and repeated out-of-geofence check-ins as neutral data/verification signals.',
    requiredEvidence:
      'Persisted active HIGH_VISIT_REJECTION_RATE or REPEATED_GEOFENCE_VERIFICATION_FAILURE anomaly',
    eligibilitySummary: 'Active rejection rate (>= 5 reviewed visits) or out-of-geofence (>= 3 visits) anomaly',
    priorityCriteria: 'HIGH when severity HIGH or >= 5 out-of-geofence records; else MEDIUM',
    supportedEntities: ['TEAM', 'EMPLOYEE'],
    suggestedActionType: 'GEOFENCE_AND_VERIFICATION_AUDIT',
    minimumSampleSize: 3,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Verify stored customer site latitude/longitude pins and geofence radii for large properties.',
      'Review pending and rejected verification evidence without inferring location fraud.',
      'Update customer site geofence boundaries where multi-gate complexes cause peripheral drift.',
    ],
    linkedAnomalyRules: [
      'HIGH_VISIT_REJECTION_RATE',
      'REPEATED_GEOFENCE_VERIFICATION_FAILURE',
    ],
  },
  {
    ruleCode: 'REVIEW_INCOMPLETE_VISITS',
    ruleVersion: 1,
    category: 'VISITS',
    name: 'Review Incomplete Visit Check-Outs',
    description:
      'Prompts closing out stale CHECKED_IN visits remaining open past the configured check-out grace period.',
    requiredEvidence: 'Persisted active INCOMPLETE_VISIT_CHECKOUT anomaly',
    eligibilitySummary: 'Active INCOMPLETE_VISIT_CHECKOUT anomaly (>= 1 visit past 12h grace)',
    priorityCriteria: 'HIGH if stale open visits >= 4; MEDIUM if >= 2; LOW if 1',
    supportedEntities: ['EMPLOYEE'],
    suggestedActionType: 'VISIT_CHECKOUT_FOLLOWUP',
    minimumSampleSize: 1,
    defaultTtlDays: 7,
    defaultSuggestedActions: [
      'Confirm with the assigned agent whether the stale CHECKED_IN visits concluded on site.',
      'Remind agents to record checkout before leaving the customer perimeter.',
      'Verify mobile offline queue behavior if checkout submissions failed.',
    ],
    linkedAnomalyRules: ['INCOMPLETE_VISIT_CHECKOUT'],
  },
  {
    ruleCode: 'REVIEW_VISIT_COMPLETION_DECLINE',
    ruleVersion: 1,
    category: 'VISITS',
    name: 'Review Visit Completion Volume Decline',
    description:
      'Highlights statistically verified drops in completed CHECKED_OUT visits relative to historical weekly baselines.',
    requiredEvidence: 'Persisted active VISIT_COMPLETION_DECLINE anomaly (>= 3 prior windows)',
    eligibilitySummary: 'Active VISIT_COMPLETION_DECLINE anomaly with median/MAD/IQR deviation',
    priorityCriteria: 'Maps from statistical anomaly severity (HIGH/MEDIUM/LOW)',
    supportedEntities: ['TEAM'],
    suggestedActionType: 'PIPELINE_AND_COVERAGE_REVIEW',
    minimumSampleSize: 3,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Compare completed visit drop against active assignment queue and team availability.',
      'Check if customer site closures or seasonal scheduling shifts explain lower visit volume.',
      'Prioritize pending customer follow-ups in the upcoming week.',
    ],
    linkedAnomalyRules: ['VISIT_COMPLETION_DECLINE'],
  },
  {
    ruleCode: 'REVIEW_OVERDUE_ASSIGNMENTS',
    ruleVersion: 1,
    category: 'ASSIGNMENTS',
    name: 'Review Overdue Employee Assignments & Team Backlog',
    description:
      'Flags recurring past-due non-cancelled assignments per employee or elevated team overdue ratios for deadline triage.',
    requiredEvidence:
      'Persisted active REPEATED_OVERDUE_ASSIGNMENTS or HIGH_OVERDUE_ASSIGNMENT_RATE anomaly',
    eligibilitySummary: 'Active overdue assignment count (>= 3) or team overdue rate (>= 25% of >= 5 due assignments)',
    priorityCriteria: 'HIGH if severity HIGH or >= 6 overdue items; else MEDIUM',
    supportedEntities: ['EMPLOYEE', 'TEAM'],
    suggestedActionType: 'ASSIGNMENT_DEADLINE_TRIAGE',
    minimumSampleSize: 3,
    defaultTtlDays: 10,
    defaultSuggestedActions: [
      'Review each overdue open assignment due date with the team leader.',
      'Confirm whether customer delays, blockers, or stale status updates kept tasks open.',
      'Re-sequence due dates or redistribute backlog manually where appropriate.',
    ],
    linkedAnomalyRules: ['REPEATED_OVERDUE_ASSIGNMENTS', 'HIGH_OVERDUE_ASSIGNMENT_RATE'],
  },
  {
    ruleCode: 'REVIEW_HIGH_PRIORITY_OVERDUE_ASSIGNMENTS',
    ruleVersion: 1,
    category: 'ASSIGNMENTS',
    name: 'Prioritize Overdue High & Urgent Assignments',
    description:
      'Escalates non-completed HIGH and URGENT priority assignments that remain open past their deadline.',
    requiredEvidence: 'Persisted active HIGH_PRIORITY_ASSIGNMENT_OVERDUE anomaly',
    eligibilitySummary: 'At least 1 active HIGH/URGENT non-cancelled assignment past dueAt',
    priorityCriteria: 'HIGH whenever URGENT assignments are overdue or count >= 3; else MEDIUM',
    supportedEntities: ['TEAM', 'ORGANIZATION'],
    suggestedActionType: 'URGENT_ASSIGNMENT_ESCALATION',
    minimumSampleSize: 1,
    defaultTtlDays: 7,
    defaultSuggestedActions: [
      'Review overdue URGENT and HIGH assignments immediately with responsible team leads.',
      'Identify external customer blockers preventing task closure.',
      'Update status or reassign priority coverage through the Assignments workspace.',
    ],
    linkedAnomalyRules: ['HIGH_PRIORITY_ASSIGNMENT_OVERDUE'],
  },
  {
    ruleCode: 'REVIEW_ASSIGNMENT_COMPLETION_DECLINE',
    ruleVersion: 1,
    category: 'ASSIGNMENTS',
    name: 'Review Assignment Completion Rate Decline',
    description:
      'Alerts managers when verified assignment completions (`completedAt`) fall materially below prior period medians.',
    requiredEvidence: 'Persisted active ASSIGNMENT_COMPLETION_DECLINE anomaly using completedAt timestamps',
    eligibilitySummary: 'Active ASSIGNMENT_COMPLETION_DECLINE anomaly with >= 3 prior baseline windows',
    priorityCriteria: 'Maps from statistical anomaly severity (HIGH/MEDIUM/LOW)',
    supportedEntities: ['TEAM'],
    suggestedActionType: 'THROUGHPUT_AND_BLOCKER_REVIEW',
    minimumSampleSize: 3,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Inspect open IN_PROGRESS assignments to check for stalled customer approvals or bottlenecks.',
      'Verify field agents are marking completed tasks cleanly in real time.',
      'Compare newly created vs closed assignment ratios across the last 30 days.',
    ],
    linkedAnomalyRules: ['ASSIGNMENT_COMPLETION_DECLINE'],
  },
  {
    ruleCode: 'REVIEW_ASSIGNMENT_WORKLOAD_DISTRIBUTION',
    ruleVersion: 1,
    category: 'ASSIGNMENTS',
    name: 'Review Intra-Team Assignment Workload Distribution',
    description:
      'Recommends balancing open tasks when assignment concentration across eligible field agents in the same team diverges sharply from the team median.',
    requiredEvidence: 'Persisted active WORKLOAD_IMBALANCE anomaly within single team (>= 3 active agents)',
    eligibilitySummary: 'Active WORKLOAD_IMBALANCE anomaly with open ratio >= 2x median and spread >= 3',
    priorityCriteria: 'MEDIUM if ratio >= 3.0x median; LOW otherwise',
    supportedEntities: ['TEAM'],
    suggestedActionType: 'WORKLOAD_REBALANCING_REVIEW',
    minimumSampleSize: 6,
    defaultTtlDays: 10,
    defaultSuggestedActions: [
      'Inspect open assignment counts across all active agents inside the flagged team.',
      'Confirm whether specialized customer accounts explain higher assignment concentration.',
      'Manually redistribute upcoming assignments where appropriate without automated reassignment.',
    ],
    linkedAnomalyRules: ['WORKLOAD_IMBALANCE'],
  },
  {
    ruleCode: 'REVIEW_CUSTOMER_ENGAGEMENT_DECLINE',
    ruleVersion: 1,
    category: 'CUSTOMERS',
    name: 'Review Customer Engagement Drop',
    description:
      'Highlights customers with strong prior visit baselines whose recorded visit activity dropped significantly in the current period.',
    requiredEvidence: 'Persisted active CUSTOMER_ACTIVITY_DECLINE anomaly (>= 4 baseline visits)',
    eligibilitySummary: 'Active CUSTOMER_ACTIVITY_DECLINE anomaly (cold-start customers excluded)',
    priorityCriteria: 'MEDIUM if drop >= 75%; LOW if >= 50%',
    supportedEntities: ['CUSTOMER'],
    suggestedActionType: 'ACCOUNT_FOLLOWUP_REVIEW',
    minimumSampleSize: 4,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Confirm with account owner whether client project phase or inspection schedule concluded.',
      'Review recent completed visits and open assignments tied to the customer.',
      'Schedule a check-in visit or update customer status notes if engagement paused intentionally.',
    ],
    linkedAnomalyRules: ['CUSTOMER_ACTIVITY_DECLINE'],
  },
  {
    ruleCode: 'REVIEW_MISSED_CUSTOMER_ENGAGEMENTS',
    ruleVersion: 1,
    category: 'CUSTOMERS',
    name: 'Review Missed Customer Scheduled Engagements',
    description:
      'Detects specific customer accounts accumulating multiple MISSED visits or overdue customer-linked assignments.',
    requiredEvidence: 'Persisted MISSED/overdue scheduled visits >= 2 OR overdue assignments >= 2 for same customer in 14d',
    eligibilitySummary: 'Verified scheduled visits or overdue assignments >= 2 for an active customer',
    priorityCriteria: 'HIGH if total missed+overdue >= 4; MEDIUM otherwise',
    supportedEntities: ['CUSTOMER'],
    suggestedActionType: 'CUSTOMER_SCHEDULE_RECOVERY',
    minimumSampleSize: 2,
    defaultTtlDays: 10,
    defaultSuggestedActions: [
      'Verify upcoming appointments and customer availability for affected site contacts.',
      'Assign follow-up coverage for missed customer visits through Assignments.',
      'Document reschedule reasons on visit records for audit clarity.',
    ],
    linkedAnomalyRules: [],
  },
  {
    ruleCode: 'REVIEW_TEAM_OPERATIONAL_TRENDS',
    ruleVersion: 1,
    category: 'WORKFORCE',
    name: 'Review Compound Team Operational Signals',
    description:
      'Synthesizes cases where a single team experiences concurrent active anomalies across 2+ operational categories (e.g., attendance + visits/assignments).',
    requiredEvidence: '2+ active non-resolved anomalies across >= 2 distinct categories in same team',
    eligibilitySummary: 'Same team has open anomalies spanning >= 2 categories (ATTENDANCE/VISITS/ASSIGNMENTS)',
    priorityCriteria: 'HIGH if any contributing anomaly is HIGH or >= 3 categories affected; else MEDIUM',
    supportedEntities: ['TEAM'],
    suggestedActionType: 'CROSS_FUNCTIONAL_TEAM_CHECKIN',
    minimumSampleSize: 2,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Conduct a coordinated team check-in covering attendance, visit execution, and task deadlines.',
      'Separate shared operational bottlenecks (routing load, site access, coverage) from isolated records.',
      'Track resolution sequence across linked anomalies in Anomaly Detection.',
    ],
    linkedAnomalyRules: [],
  },
  {
    ruleCode: 'REVIEW_OPERATIONAL_DATA_QUALITY',
    ruleVersion: 1,
    category: 'WORKFORCE',
    name: 'Review Operational Logging & Telemetry Hygiene',
    description:
      'Highlights recurring incomplete attendance punch-outs, stale visit check-outs, or logging gaps across the organization that degrade metric completeness.',
    requiredEvidence:
      '>= 2 active logging-completeness anomalies (MISSING_PUNCH_OUT, INCOMPLETE_VISIT_CHECKOUT, MISSING_ATTENDANCE_RECORDS)',
    eligibilitySummary: 'Organization has >= 2 open hygiene anomalies reducing analytics completeness',
    priorityCriteria: 'HIGH if >= 5 hygiene anomalies open; MEDIUM otherwise',
    supportedEntities: ['ORGANIZATION'],
    suggestedActionType: 'DATA_COMPLETENESS_HYGIENE',
    minimumSampleSize: 2,
    defaultTtlDays: 14,
    defaultSuggestedActions: [
      'Brief field teams on timely attendance punch-out and visit check-out completion.',
      'Confirm mobile app background sync and session persistence across active devices.',
      'Account for open logging gaps as explicit data limitations when reading period reports.',
    ],
    linkedAnomalyRules: [
      'MISSING_PUNCH_OUT',
      'INCOMPLETE_VISIT_CHECKOUT',
      'MISSING_ATTENDANCE_RECORDS',
    ],
  },
];

export const RECOMMENDATION_RULE_MAP = new Map<string, RecommendationRuleDefinition>(
  RECOMMENDATION_RULE_DEFINITIONS.map((r) => [r.ruleCode, r]),
);

export function mapAnomalySeverityToPriority(
  severity: 'LOW' | 'MEDIUM' | 'HIGH',
  occurrenceCount = 1,
): RecommendationPriority {
  if (severity === 'HIGH') return 'HIGH';
  if (severity === 'MEDIUM' && occurrenceCount >= 3) return 'HIGH';
  return severity;
}
