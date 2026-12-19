import { BadRequestException } from '@nestjs/common';
import {
  AnomalyCategory,
  AnomalyDetectionMethod,
} from '@tracemind/shared-types';
import { z } from 'zod';

export const ANOMALY_RULE_CODES = [
  'REPEATED_LATE_ATTENDANCE',
  'MISSING_PUNCH_OUT',
  'SHORT_RECORDED_WORK_DURATION',
  'MISSING_ATTENDANCE_RECORDS',
  'ATTENDANCE_RATE_DECLINE',
  'REPEATED_REJECTED_VISITS',
  'HIGH_VISIT_REJECTION_RATE',
  'HIGH_MISSED_VISIT_RATE',
  'REPEATED_GEOFENCE_VERIFICATION_FAILURE',
  'INCOMPLETE_VISIT_CHECKOUT',
  'VISIT_COMPLETION_DECLINE',
  'REPEATED_OVERDUE_ASSIGNMENTS',
  'HIGH_OVERDUE_ASSIGNMENT_RATE',
  'HIGH_PRIORITY_ASSIGNMENT_OVERDUE',
  'ASSIGNMENT_COMPLETION_DECLINE',
  'WORKLOAD_IMBALANCE',
  'CUSTOMER_ACTIVITY_DECLINE',
] as const;

export type AnomalyRuleCode = (typeof ANOMALY_RULE_CODES)[number];

export interface AnomalyRuleDefinition {
  ruleCode: AnomalyRuleCode;
  category: AnomalyCategory;
  name: string;
  description: string;
  supportedEntities: Array<'ORGANIZATION' | 'TEAM' | 'EMPLOYEE' | 'CUSTOMER'>;
  requiredData: string;
  detectionMethod: AnomalyDetectionMethod;
  defaultEnabled: boolean;
  defaultObservationWindowDays: number;
  minObservationWindowDays: number;
  maxObservationWindowDays: number;
  defaultMinimumSampleSize: number;
  minAllowedSampleSize: number;
  maxAllowedSampleSize: number;
  defaultThresholds: Record<string, number>;
  thresholdSchema: z.ZodType<Record<string, number>>;
  severityCriteria: string;
}

export const ANOMALY_RULE_DEFINITIONS: readonly AnomalyRuleDefinition[] = [
  // =========================================================================
  // ATTENDANCE RULES
  // =========================================================================
  {
    ruleCode: 'REPEATED_LATE_ATTENDANCE',
    category: 'ATTENDANCE',
    name: 'Repeated Late Attendance',
    description:
      'Flags employees with repeated explicitly recorded LATE attendance entries within the observation window.',
    supportedEntities: ['EMPLOYEE'],
    requiredData: 'attendance (status = LATE)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 3,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 30,
    defaultThresholds: { minLateCount: 3, highSeverityCount: 5 },
    thresholdSchema: z
      .object({
        minLateCount: z.number().int().min(2).max(30),
        highSeverityCount: z.number().int().min(3).max(60),
      })
      .refine((v) => v.highSeverityCount >= v.minLateCount, {
        message: 'highSeverityCount must be >= minLateCount',
      }),
    severityCriteria: 'MEDIUM at minLateCount; HIGH at >= highSeverityCount.',
  },
  {
    ruleCode: 'MISSING_PUNCH_OUT',
    category: 'ATTENDANCE',
    name: 'Missing Punch-Out After Shift Grace',
    description:
      'Detects attendance records with punch-in but missing punch-out after organization workday end + grace period.',
    supportedEntities: ['EMPLOYEE'],
    requiredData: 'attendance (punchInAt, punchOutAt), organization.workdayEndHour',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 7,
    minObservationWindowDays: 1,
    maxObservationWindowDays: 30,
    defaultMinimumSampleSize: 1,
    minAllowedSampleSize: 1,
    maxAllowedSampleSize: 20,
    defaultThresholds: { minIncompleteCount: 2, graceHoursAfterWorkday: 3 },
    thresholdSchema: z.object({
      minIncompleteCount: z.number().int().min(1).max(20),
      graceHoursAfterWorkday: z.number().int().min(1).max(12),
    }),
    severityCriteria: 'LOW at 1-2 incomplete days (or minIncompleteCount); MEDIUM >= 3; HIGH >= 5.',
  },
  {
    ruleCode: 'SHORT_RECORDED_WORK_DURATION',
    category: 'ATTENDANCE',
    name: 'Short Recorded Work Duration',
    description:
      'Identifies completed non-HALF_DAY attendance records below a minimum recorded working duration threshold.',
    supportedEntities: ['EMPLOYEE'],
    requiredData: 'attendance (punchOutAt, totalMinutes, status != HALF_DAY)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 2,
    minAllowedSampleSize: 1,
    maxAllowedSampleSize: 30,
    defaultThresholds: { minDurationMinutes: 240, minShortCount: 2 },
    thresholdSchema: z.object({
      minDurationMinutes: z.number().int().min(30).max(600),
      minShortCount: z.number().int().min(1).max(20),
    }),
    severityCriteria: 'LOW at minShortCount; MEDIUM at >= minShortCount + 2.',
  },
  {
    ruleCode: 'MISSING_ATTENDANCE_RECORDS',
    category: 'ATTENDANCE',
    name: 'Missing Attendance Records',
    description:
      'Detects active field employees with multiple observation days lacking attendance entries (distinct from ABSENT).',
    supportedEntities: ['EMPLOYEE'],
    requiredData: 'users (ACTIVE FIELD_AGENT), attendance',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 7,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 30,
    defaultMinimumSampleSize: 3,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 30,
    defaultThresholds: { minMissingDays: 3, highMissingDays: 5 },
    thresholdSchema: z
      .object({
        minMissingDays: z.number().int().min(2).max(30),
        highMissingDays: z.number().int().min(2).max(30),
      })
      .refine((v) => v.highMissingDays >= v.minMissingDays, {
        message: 'highMissingDays must be >= minMissingDays',
      }),
    severityCriteria:
      'LOW below highMissingDays, MEDIUM at >= highMissingDays (capped below HIGH while leave calendars are absent).',
  },
  {
    ruleCode: 'ATTENDANCE_RATE_DECLINE',
    category: 'ATTENDANCE',
    name: 'Attendance Rate Decline vs Historical Baseline',
    description:
      'Identifies meaningful declines in team or organization attendance rate compared against prior weekly medians (MAD/IQR).',
    supportedEntities: ['ORGANIZATION', 'TEAM'],
    requiredData: 'attendance (recorded status rate across >= 3 prior comparable windows)',
    detectionMethod: 'STATISTICAL_BASELINE',
    defaultEnabled: true,
    defaultObservationWindowDays: 7,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 30,
    defaultMinimumSampleSize: 5,
    minAllowedSampleSize: 3,
    maxAllowedSampleSize: 50,
    defaultThresholds: { dropPercentagePoints: 15, minBaselineWeeks: 3 },
    thresholdSchema: z.object({
      dropPercentagePoints: z.number().min(5).max(80),
      minBaselineWeeks: z.number().int().min(2).max(8),
    }),
    severityCriteria: 'LOW/MEDIUM/HIGH scaled by percentage-point drop magnitude and IQR/MAD outlier status.',
  },

  // =========================================================================
  // VISIT RULES
  // =========================================================================
  {
    ruleCode: 'REPEATED_REJECTED_VISITS',
    category: 'VISITS',
    name: 'Repeated Rejected Visits',
    description:
      'Flags employees with repeated visits explicitly marked REJECTED (excluding PENDING review).',
    supportedEntities: ['EMPLOYEE'],
    requiredData: 'visits (verificationStatus = REJECTED)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 3,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 30,
    defaultThresholds: { minRejectedCount: 2, highSeverityCount: 4 },
    thresholdSchema: z
      .object({
        minRejectedCount: z.number().int().min(1).max(20),
        highSeverityCount: z.number().int().min(2).max(40),
      })
      .refine((v) => v.highSeverityCount >= v.minRejectedCount, {
        message: 'highSeverityCount must be >= minRejectedCount',
      }),
    severityCriteria: 'MEDIUM at minRejectedCount; HIGH at >= highSeverityCount.',
  },
  {
    ruleCode: 'HIGH_VISIT_REJECTION_RATE',
    category: 'VISITS',
    name: 'High Visit Rejection Rate',
    description:
      'Detects teams or employees whose rejected visit share exceeds threshold across reviewed visits (VERIFIED/FLAGGED/REJECTED).',
    supportedEntities: ['TEAM', 'EMPLOYEE'],
    requiredData: 'visits (verificationStatus in VERIFIED, FLAGGED, REJECTED)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 5,
    minAllowedSampleSize: 3,
    maxAllowedSampleSize: 50,
    defaultThresholds: { maxRejectionRatePercent: 25, highSeverityRatePercent: 45 },
    thresholdSchema: z
      .object({
        maxRejectionRatePercent: z.number().min(5).max(95),
        highSeverityRatePercent: z.number().min(10).max(100),
      })
      .refine((v) => v.highSeverityRatePercent >= v.maxRejectionRatePercent, {
        message: 'highSeverityRatePercent must be >= maxRejectionRatePercent',
      }),
    severityCriteria: 'MEDIUM at maxRejectionRatePercent; HIGH at >= highSeverityRatePercent.',
  },
  {
    ruleCode: 'HIGH_MISSED_VISIT_RATE',
    category: 'VISITS',
    name: 'High Missed Visit Rate',
    description:
      'Detects elevated missed visits (MISSED or overdue SCHEDULED past grace hours) for a team or employee.',
    supportedEntities: ['TEAM', 'EMPLOYEE'],
    requiredData: 'visits (status, scheduledAt)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 4,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 50,
    defaultThresholds: { maxMissedRatePercent: 20, scheduledGraceHours: 4 },
    thresholdSchema: z.object({
      maxMissedRatePercent: z.number().min(5).max(95),
      scheduledGraceHours: z.number().int().min(1).max(48),
    }),
    severityCriteria: 'MEDIUM at >= maxMissedRatePercent; HIGH at >= maxMissedRatePercent * 1.75.',
  },
  {
    ruleCode: 'REPEATED_GEOFENCE_VERIFICATION_FAILURE',
    category: 'VISITS',
    name: 'Repeated Geofence Verification Failure',
    description:
      'Flags repeated visits evaluated outside customer geofence boundaries (neutral review indicator; does not imply fraud).',
    supportedEntities: ['EMPLOYEE', 'CUSTOMER'],
    requiredData: 'visits (isWithinGeofence = false, status in CHECKED_IN, CHECKED_OUT)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 3,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 30,
    defaultThresholds: { minOutOfGeofenceCount: 3, highSeverityCount: 5 },
    thresholdSchema: z
      .object({
        minOutOfGeofenceCount: z.number().int().min(2).max(30),
        highSeverityCount: z.number().int().min(3).max(60),
      })
      .refine((v) => v.highSeverityCount >= v.minOutOfGeofenceCount, {
        message: 'highSeverityCount must be >= minOutOfGeofenceCount',
      }),
    severityCriteria: 'LOW/MEDIUM at minOutOfGeofenceCount; HIGH at >= highSeverityCount.',
  },
  {
    ruleCode: 'INCOMPLETE_VISIT_CHECKOUT',
    category: 'VISITS',
    name: 'Incomplete Visit Check-Out',
    description:
      'Detects CHECKED_IN visits missing checkedOutAt past a configurable open-visit grace duration.',
    supportedEntities: ['EMPLOYEE'],
    requiredData: 'visits (status = CHECKED_IN, checkedInAt, checkedOutAt = null)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 7,
    minObservationWindowDays: 1,
    maxObservationWindowDays: 30,
    defaultMinimumSampleSize: 1,
    minAllowedSampleSize: 1,
    maxAllowedSampleSize: 20,
    defaultThresholds: { graceHoursOpen: 12, minIncompleteCount: 1 },
    thresholdSchema: z.object({
      graceHoursOpen: z.number().int().min(2).max(72),
      minIncompleteCount: z.number().int().min(1).max(20),
    }),
    severityCriteria: 'LOW at 1 incomplete check-out; MEDIUM at >= 2; HIGH at >= 4.',
  },
  {
    ruleCode: 'VISIT_COMPLETION_DECLINE',
    category: 'VISITS',
    name: 'Visit Completion Volume Decline',
    description:
      'Detects statistically significant drops in completed visits compared to prior weekly baseline medians.',
    supportedEntities: ['ORGANIZATION', 'TEAM'],
    requiredData: 'visits (status = CHECKED_OUT across >= 3 prior comparable windows)',
    detectionMethod: 'STATISTICAL_BASELINE',
    defaultEnabled: true,
    defaultObservationWindowDays: 7,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 30,
    defaultMinimumSampleSize: 4,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 50,
    defaultThresholds: { relativeDropPercent: 30, minBaselinePeriods: 3 },
    thresholdSchema: z.object({
      relativeDropPercent: z.number().min(10).max(90),
      minBaselinePeriods: z.number().int().min(2).max(8),
    }),
    severityCriteria: 'LOW/MEDIUM/HIGH determined by relative drop vs median and MAD/IQR outlier fence.',
  },

  // =========================================================================
  // ASSIGNMENT RULES
  // =========================================================================
  {
    ruleCode: 'REPEATED_OVERDUE_ASSIGNMENTS',
    category: 'ASSIGNMENTS',
    name: 'Repeated Overdue Assignments',
    description:
      'Flags teams or employees with multiple open non-cancelled assignments past their dueAt timestamp.',
    supportedEntities: ['TEAM', 'EMPLOYEE'],
    requiredData: 'assignments (status not COMPLETED/CANCELLED, dueAt < now)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 90,
    defaultMinimumSampleSize: 3,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 50,
    defaultThresholds: { minOverdueCount: 3, highSeverityCount: 6 },
    thresholdSchema: z
      .object({
        minOverdueCount: z.number().int().min(2).max(50),
        highSeverityCount: z.number().int().min(3).max(100),
      })
      .refine((v) => v.highSeverityCount >= v.minOverdueCount, {
        message: 'highSeverityCount must be >= minOverdueCount',
      }),
    severityCriteria: 'MEDIUM at minOverdueCount; HIGH at >= highSeverityCount.',
  },
  {
    ruleCode: 'HIGH_OVERDUE_ASSIGNMENT_RATE',
    category: 'ASSIGNMENTS',
    name: 'High Overdue Assignment Rate',
    description:
      'Detects teams or organization units where overdue assignments represent an elevated share of due-dated active workload.',
    supportedEntities: ['ORGANIZATION', 'TEAM'],
    requiredData: 'assignments (status != CANCELLED, dueAt != null)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 90,
    defaultMinimumSampleSize: 4,
    minAllowedSampleSize: 3,
    maxAllowedSampleSize: 50,
    defaultThresholds: { maxOverdueRatePercent: 25, highSeverityRatePercent: 45 },
    thresholdSchema: z
      .object({
        maxOverdueRatePercent: z.number().min(5).max(95),
        highSeverityRatePercent: z.number().min(10).max(100),
      })
      .refine((v) => v.highSeverityRatePercent >= v.maxOverdueRatePercent, {
        message: 'highSeverityRatePercent must be >= maxOverdueRatePercent',
      }),
    severityCriteria: 'MEDIUM at maxOverdueRatePercent; HIGH at >= highSeverityRatePercent.',
  },
  {
    ruleCode: 'HIGH_PRIORITY_ASSIGNMENT_OVERDUE',
    category: 'ASSIGNMENTS',
    name: 'High or Urgent Priority Assignment Overdue',
    description:
      'Flags open HIGH or URGENT priority assignments that have exceeded their deadline.',
    supportedEntities: ['TEAM', 'EMPLOYEE'],
    requiredData: 'assignments (priority in HIGH, URGENT; dueAt < now; status not COMPLETED/CANCELLED)',
    detectionMethod: 'DETERMINISTIC_RULE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 1,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 1,
    minAllowedSampleSize: 1,
    maxAllowedSampleSize: 20,
    defaultThresholds: { minOverdueHighPriorityCount: 1 },
    thresholdSchema: z.object({
      minOverdueHighPriorityCount: z.number().int().min(1).max(20),
    }),
    severityCriteria: 'MEDIUM for HIGH priority overdue; HIGH when any URGENT or >= 3 overdue.',
  },
  {
    ruleCode: 'ASSIGNMENT_COMPLETION_DECLINE',
    category: 'ASSIGNMENTS',
    name: 'Assignment Completion Rate Decline',
    description:
      'Detects declines in completed assignments (via reliable completedAt timestamps) compared against historical baseline medians.',
    supportedEntities: ['ORGANIZATION', 'TEAM'],
    requiredData: 'assignments (completedAt, status != CANCELLED across >= 3 prior windows)',
    detectionMethod: 'STATISTICAL_BASELINE',
    defaultEnabled: true,
    defaultObservationWindowDays: 7,
    minObservationWindowDays: 3,
    maxObservationWindowDays: 30,
    defaultMinimumSampleSize: 4,
    minAllowedSampleSize: 2,
    maxAllowedSampleSize: 50,
    defaultThresholds: { relativeDropPercent: 25, minBaselinePeriods: 3 },
    thresholdSchema: z.object({
      relativeDropPercent: z.number().min(10).max(90),
      minBaselinePeriods: z.number().int().min(2).max(8),
    }),
    severityCriteria: 'LOW/MEDIUM/HIGH determined by drop magnitude and MAD/IQR statistical baseline.',
  },

  // =========================================================================
  // WORKFORCE & CUSTOMER RULES
  // =========================================================================
  {
    ruleCode: 'WORKLOAD_IMBALANCE',
    category: 'WORKFORCE',
    name: 'Team Assignment Workload Imbalance',
    description:
      'Identifies uneven distribution of open non-cancelled assignments among active agents within the same team.',
    supportedEntities: ['TEAM'],
    requiredData: 'team_members (ACTIVE FIELD_AGENT), assignments (open workload)',
    detectionMethod: 'STATISTICAL_BASELINE',
    defaultEnabled: true,
    defaultObservationWindowDays: 14,
    minObservationWindowDays: 1,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 6,
    minAllowedSampleSize: 4,
    maxAllowedSampleSize: 50,
    defaultThresholds: { minTeamAgents: 3, maxOverMedianRatio: 2.0 },
    thresholdSchema: z.object({
      minTeamAgents: z.number().int().min(2).max(20),
      maxOverMedianRatio: z.number().min(1.5).max(10),
    }),
    severityCriteria: 'LOW when ratio >= threshold; MEDIUM when ratio >= 3.0x team median.',
  },
  {
    ruleCode: 'CUSTOMER_ACTIVITY_DECLINE',
    category: 'CUSTOMERS',
    name: 'Customer Visit Activity Decline',
    description:
      'Detects previously active customers whose visit activity dropped meaningfully vs their own historical baseline.',
    supportedEntities: ['CUSTOMER'],
    requiredData: 'customers, visits across current and prior 30-day windows',
    detectionMethod: 'STATISTICAL_BASELINE',
    defaultEnabled: true,
    defaultObservationWindowDays: 30,
    minObservationWindowDays: 7,
    maxObservationWindowDays: 60,
    defaultMinimumSampleSize: 4,
    minAllowedSampleSize: 3,
    maxAllowedSampleSize: 30,
    defaultThresholds: { relativeDropPercent: 50, minBaselineVisits: 4 },
    thresholdSchema: z.object({
      relativeDropPercent: z.number().min(20).max(95),
      minBaselineVisits: z.number().int().min(3).max(30),
    }),
    severityCriteria: 'LOW at >= 50% drop; MEDIUM at >= 75% drop from >= 4 baseline visits.',
  },
];

export const ANOMALY_RULE_MAP = new Map<string, AnomalyRuleDefinition>(
  ANOMALY_RULE_DEFINITIONS.map((def) => [def.ruleCode, def]),
);

export function validateRuleUpdateInput(params: {
  ruleCode: string;
  observationWindowDays?: number;
  minimumSampleSize?: number;
  thresholdConfiguration?: Record<string, unknown>;
}): {
  def: AnomalyRuleDefinition;
  observationWindowDays?: number;
  minimumSampleSize?: number;
  thresholdConfiguration?: Record<string, number>;
} {
  const def = ANOMALY_RULE_MAP.get(params.ruleCode);
  if (!def) {
    throw new BadRequestException(`Unknown anomaly rule code '${params.ruleCode}'.`);
  }

  if (params.observationWindowDays !== undefined) {
    if (
      params.observationWindowDays < def.minObservationWindowDays ||
      params.observationWindowDays > def.maxObservationWindowDays
    ) {
      throw new BadRequestException(
        `observationWindowDays for ${def.ruleCode} must be between ${def.minObservationWindowDays} and ${def.maxObservationWindowDays}.`,
      );
    }
  }

  if (params.minimumSampleSize !== undefined) {
    if (
      params.minimumSampleSize < def.minAllowedSampleSize ||
      params.minimumSampleSize > def.maxAllowedSampleSize
    ) {
      throw new BadRequestException(
        `minimumSampleSize for ${def.ruleCode} must be between ${def.minAllowedSampleSize} and ${def.maxAllowedSampleSize}.`,
      );
    }
  }

  let validatedThresholds: Record<string, number> | undefined;
  if (params.thresholdConfiguration !== undefined) {
    const merged = {
      ...def.defaultThresholds,
      ...params.thresholdConfiguration,
    };
    const parsed = def.thresholdSchema.safeParse(merged);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new BadRequestException(`Invalid thresholdConfiguration for ${def.ruleCode}: ${msg}`);
    }
    validatedThresholds = parsed.data;
  }

  return {
    def,
    observationWindowDays: params.observationWindowDays,
    minimumSampleSize: params.minimumSampleSize,
    thresholdConfiguration: validatedThresholds,
  };
}
