import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsUUID } from 'class-validator';
import { type AnalyticsPreset } from '../analytics-date.util';

export const ANALYTICS_PRESETS: readonly AnalyticsPreset[] = [
  'today',
  'yesterday',
  'last_7_days',
  'last_30_days',
  'this_month',
  'last_month',
  'custom',
];

export const ANALYTICS_EXPORT_SECTIONS = [
  'attendance',
  'visits',
  'assignments',
  'workforce',
  'customers',
  'platform',
] as const;

export type AnalyticsExportSection = (typeof ANALYTICS_EXPORT_SECTIONS)[number];

export class AnalyticsQueryDto {
  @ApiPropertyOptional({ enum: ANALYTICS_PRESETS, default: 'last_30_days' })
  @IsIn(ANALYTICS_PRESETS)
  @IsOptional()
  preset?: AnalyticsPreset = 'last_30_days';

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-18' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Organization UUID (Super Admin only)' })
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional({ description: 'Team UUID within authorized scope' })
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional({ description: 'Employee UUID within authorized scope' })
  @IsUUID()
  @IsOptional()
  employeeId?: string;

  @ApiPropertyOptional({ description: 'Customer UUID within authorized scope' })
  @IsUUID()
  @IsOptional()
  customerId?: string;
}

export class AnalyticsExportQueryDto extends AnalyticsQueryDto {
  @ApiPropertyOptional({ enum: ANALYTICS_EXPORT_SECTIONS, default: 'attendance' })
  @IsIn(ANALYTICS_EXPORT_SECTIONS)
  @IsOptional()
  section?: AnalyticsExportSection = 'attendance';
}
