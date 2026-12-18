export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INVITED = 'INVITED',
  SUSPENDED = 'SUSPENDED',
}

export enum AssignmentStatus {
  PENDING = 'PENDING',
  ASSIGNED = 'ASSIGNED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum AssignmentPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum VisitStatus {
  SCHEDULED = 'SCHEDULED',
  CHECKED_IN = 'CHECKED_IN',
  CHECKED_OUT = 'CHECKED_OUT',
  MISSED = 'MISSED',
  CANCELLED = 'CANCELLED',
}

export enum VisitVerificationStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  FLAGGED = 'FLAGGED',
  REJECTED = 'REJECTED',
}

export enum AttendanceStatus {
  PRESENT = 'PRESENT',
  LATE = 'LATE',
  ABSENT = 'ABSENT',
  HALF_DAY = 'HALF_DAY',
}

export enum NotificationChannel {
  IN_APP = 'IN_APP',
  EMAIL = 'EMAIL',
  PUSH = 'PUSH',
}

/**
 * Typed boundary contract for the future Python FastAPI + Gemini Intelligence service.
 * Kept strictly server-to-server; credentials never leave the backend.
 */
export interface IntelligenceSummaryRequest {
  organizationId: string;
  date: string;
  teamId?: string;
}

export interface IntelligenceSummaryResponse {
  organizationId: string;
  generatedAt: string;
  summaryText: string;
  highlights: string[];
  anomaliesDetected: number;
  providerStatus: 'connected' | 'not_configured';
}
