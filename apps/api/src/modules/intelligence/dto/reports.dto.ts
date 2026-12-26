import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  IntelligenceReportFormat,
  IntelligenceReportStatus,
  IntelligenceReportType,
} from '@tracemind/shared-types';

const REPORT_TYPES: IntelligenceReportType[] = [
  'EXECUTIVE_PERFORMANCE',
  'ATTENDANCE',
  'VISIT_PERFORMANCE',
  'ASSIGNMENT_PERFORMANCE',
  'WORKFORCE_OPERATIONS',
  'CUSTOMER_ENGAGEMENT',
  'ANOMALY_REVIEW',
  'CUSTOM_INTELLIGENCE',
];

const REPORT_FORMATS: IntelligenceReportFormat[] = ['PDF', 'XLSX', 'CSV'];
const REPORT_STATUSES: IntelligenceReportStatus[] = [
  'QUEUED',
  'GENERATING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
];
const CADENCE_TYPES = ['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'] as const;
const SCHEDULE_CADENCES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
const SCOPE_TYPES = ['PLATFORM', 'ORGANIZATION', 'TEAM'] as const;
const GENERATION_MODES = ['ON_DEMAND', 'SCHEDULED'] as const;
const REPORT_SORT_FIELDS = ['generatedAt', 'createdAt', 'title', 'reportType'] as const;
const SORT_ORDERS = ['asc', 'desc'] as const;
const CUSTOM_SECTIONS = [
  'overview',
  'attendance',
  'visits',
  'assignments',
  'workforce',
  'customers',
  'anomalies',
  'recommendations',
] as const;

export class ListReportsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @ApiPropertyOptional({ enum: REPORT_TYPES })
  @IsOptional()
  @IsEnum(REPORT_TYPES)
  reportType?: IntelligenceReportType;

  @ApiPropertyOptional({ enum: REPORT_STATUSES })
  @IsOptional()
  @IsEnum(REPORT_STATUSES)
  generationStatus?: IntelligenceReportStatus;

  @ApiPropertyOptional({ enum: SCOPE_TYPES })
  @IsOptional()
  @IsEnum(SCOPE_TYPES)
  scopeType?: 'PLATFORM' | 'ORGANIZATION' | 'TEAM';

  @ApiPropertyOptional({ enum: GENERATION_MODES })
  @IsOptional()
  @IsEnum(GENERATION_MODES)
  generationMode?: 'ON_DEMAND' | 'SCHEDULED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  teamId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: REPORT_SORT_FIELDS, default: 'generatedAt' })
  @IsOptional()
  @IsEnum(REPORT_SORT_FIELDS)
  sortBy?: (typeof REPORT_SORT_FIELDS)[number];

  @ApiPropertyOptional({ enum: SORT_ORDERS, default: 'desc' })
  @IsOptional()
  @IsEnum(SORT_ORDERS)
  sortOrder?: (typeof SORT_ORDERS)[number];
}

export class ReportOverviewQueryDto {
  @ApiPropertyOptional({ enum: REPORT_TYPES })
  @IsOptional()
  @IsEnum(REPORT_TYPES)
  reportType?: IntelligenceReportType;

  @ApiPropertyOptional({ enum: REPORT_STATUSES })
  @IsOptional()
  @IsEnum(REPORT_STATUSES)
  generationStatus?: IntelligenceReportStatus;

  @ApiPropertyOptional({ enum: SCOPE_TYPES })
  @IsOptional()
  @IsEnum(SCOPE_TYPES)
  scopeType?: 'PLATFORM' | 'ORGANIZATION' | 'TEAM';

  @ApiPropertyOptional({ enum: GENERATION_MODES })
  @IsOptional()
  @IsEnum(GENERATION_MODES)
  generationMode?: 'ON_DEMAND' | 'SCHEDULED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  teamId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;
}

export class GenerateReportDto {
  @ApiProperty({ enum: REPORT_TYPES })
  @IsEnum(REPORT_TYPES)
  reportType!: IntelligenceReportType;

  @ApiPropertyOptional({ enum: CADENCE_TYPES, default: 'CUSTOM' })
  @IsOptional()
  @IsEnum(CADENCE_TYPES)
  cadence?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';

  @ApiPropertyOptional({ enum: SCOPE_TYPES })
  @IsOptional()
  @IsEnum(SCOPE_TYPES)
  scopeType?: 'PLATFORM' | 'ORGANIZATION' | 'TEAM';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  teamId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string;

  @ApiPropertyOptional({ enum: CUSTOM_SECTIONS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsEnum(CUSTOM_SECTIONS, { each: true })
  sections?: Array<(typeof CUSTOM_SECTIONS)[number]>;

  @ApiPropertyOptional({ enum: REPORT_FORMATS, isArray: true, default: ['PDF'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsEnum(REPORT_FORMATS, { each: true })
  formats?: IntelligenceReportFormat[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  forceRegenerate?: boolean;
}

export class ExportReportDto {
  @ApiProperty({ enum: REPORT_FORMATS })
  @IsEnum(REPORT_FORMATS)
  format!: IntelligenceReportFormat;
}

export class CreateReportScheduleDto {
  @ApiProperty({ enum: REPORT_TYPES })
  @IsEnum(REPORT_TYPES)
  reportType!: IntelligenceReportType;

  @ApiProperty({ enum: SCHEDULE_CADENCES })
  @IsEnum(SCHEDULE_CADENCES)
  frequency!: 'DAILY' | 'WEEKLY' | 'MONTHLY';

  @ApiPropertyOptional({ enum: SCOPE_TYPES })
  @IsOptional()
  @IsEnum(SCOPE_TYPES)
  scopeType?: 'PLATFORM' | 'ORGANIZATION' | 'TEAM';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  teamId?: string;

  @ApiPropertyOptional({ enum: REPORT_FORMATS, isArray: true, default: ['PDF'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsEnum(REPORT_FORMATS, { each: true })
  formats?: IntelligenceReportFormat[];

  @ApiPropertyOptional({ default: '08:00', description: 'HH:mm' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  scheduledLocalTime?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  scheduledWeekday?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 28 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  scheduledMonthDay?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateReportScheduleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ enum: REPORT_FORMATS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsEnum(REPORT_FORMATS, { each: true })
  formats?: IntelligenceReportFormat[];

  @ApiPropertyOptional({ description: 'HH:mm' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  scheduledLocalTime?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  scheduledWeekday?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 28 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  scheduledMonthDay?: number;
}
