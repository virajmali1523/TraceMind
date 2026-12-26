import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const ANOMALY_CATEGORIES = [
  'ATTENDANCE',
  'VISITS',
  'ASSIGNMENTS',
  'WORKFORCE',
  'CUSTOMERS',
] as const;

export const ANOMALY_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;

export const ANOMALY_STATUSES = [
  'OPEN',
  'ACKNOWLEDGED',
  'UNDER_REVIEW',
  'RESOLVED',
  'DISMISSED',
] as const;

export class ListAnomaliesQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  limit?: number = 20;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(80)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(80)
  @IsOptional()
  ruleCode?: string;

  @ApiPropertyOptional({ enum: ANOMALY_CATEGORIES })
  @IsIn(ANOMALY_CATEGORIES)
  @IsOptional()
  category?: (typeof ANOMALY_CATEGORIES)[number];

  @ApiPropertyOptional({ enum: ANOMALY_SEVERITIES })
  @IsIn(ANOMALY_SEVERITIES)
  @IsOptional()
  severity?: (typeof ANOMALY_SEVERITIES)[number];

  @ApiPropertyOptional({ enum: ANOMALY_STATUSES })
  @IsIn(ANOMALY_STATUSES)
  @IsOptional()
  status?: (typeof ANOMALY_STATUSES)[number];

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  employeeId?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ enum: ['lastDetectedAt', 'severity', 'occurrenceCount'] })
  @IsIn(['lastDetectedAt', 'severity', 'occurrenceCount'])
  @IsOptional()
  sortBy?: 'lastDetectedAt' | 'severity' | 'occurrenceCount' = 'lastDetectedAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsIn(['asc', 'desc'])
  @IsOptional()
  sortOrder?: 'asc' | 'desc' = 'desc';
}

export class AnomalyOverviewQueryDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  employeeId?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(80)
  @IsOptional()
  ruleCode?: string;

  @ApiPropertyOptional({ enum: ANOMALY_CATEGORIES })
  @IsIn(ANOMALY_CATEGORIES)
  @IsOptional()
  category?: (typeof ANOMALY_CATEGORIES)[number];

  @ApiPropertyOptional({ enum: ANOMALY_SEVERITIES })
  @IsIn(ANOMALY_SEVERITIES)
  @IsOptional()
  severity?: (typeof ANOMALY_SEVERITIES)[number];

  @ApiPropertyOptional({ enum: ANOMALY_STATUSES })
  @IsIn(ANOMALY_STATUSES)
  @IsOptional()
  status?: (typeof ANOMALY_STATUSES)[number];

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(80)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ default: 30 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  @IsOptional()
  days?: number = 30;
}

export class UpdateAnomalyStatusDto {
  @ApiProperty({ enum: ANOMALY_STATUSES })
  @IsIn(ANOMALY_STATUSES)
  status!: (typeof ANOMALY_STATUSES)[number];

  @ApiPropertyOptional({ enum: ANOMALY_STATUSES })
  @IsIn(ANOMALY_STATUSES)
  @IsOptional()
  expectedStatus?: (typeof ANOMALY_STATUSES)[number];

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsString()
  @MaxLength(1000)
  @IsOptional()
  reviewNotes?: string;
}

export class ExplainAnomalyDto {
  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  forceRegenerate?: boolean;
}

export class TriggerAnomalyDetectionDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;
}

export class UpdateAnomalyRuleDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  @IsOptional()
  observationWindowDays?: number;

  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  minimumSampleSize?: number;

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  thresholdConfiguration?: Record<string, number>;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  resetToDefaults?: boolean;
}

export class ListAnomalyRulesQueryDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;
}
