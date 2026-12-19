import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

export const BRIEFING_TYPES = ['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'] as const;
export const SCHEDULE_BRIEFING_TYPES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export const BRIEFING_SCOPES = ['PLATFORM', 'ORGANIZATION', 'TEAM'] as const;
export const BRIEFING_STATUSES = [
  'QUEUED',
  'GENERATING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
] as const;

export class GenerateBriefingDto {
  @ApiProperty({ enum: BRIEFING_TYPES })
  @IsIn(BRIEFING_TYPES)
  briefingType!: (typeof BRIEFING_TYPES)[number];

  @ApiPropertyOptional({ enum: BRIEFING_SCOPES })
  @IsIn(BRIEFING_SCOPES)
  @IsOptional()
  scopeType?: (typeof BRIEFING_SCOPES)[number];

  @ApiPropertyOptional({ description: 'Organization UUID (Super Admin drill-down only)' })
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional({ description: 'Team UUID within authorized scope' })
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-17' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  forceRegenerate?: boolean;
}

export class ListBriefingsQueryDto {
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

  @ApiPropertyOptional({ enum: BRIEFING_TYPES })
  @IsIn(BRIEFING_TYPES)
  @IsOptional()
  briefingType?: (typeof BRIEFING_TYPES)[number];

  @ApiPropertyOptional({ enum: BRIEFING_STATUSES })
  @IsIn(BRIEFING_STATUSES)
  @IsOptional()
  generationStatus?: (typeof BRIEFING_STATUSES)[number];

  @ApiPropertyOptional({ enum: BRIEFING_SCOPES })
  @IsIn(BRIEFING_SCOPES)
  @IsOptional()
  scopeType?: (typeof BRIEFING_SCOPES)[number];

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  endDate?: string;
}

export class CreateBriefingScheduleDto {
  @ApiProperty({ enum: SCHEDULE_BRIEFING_TYPES })
  @IsIn(SCHEDULE_BRIEFING_TYPES)
  briefingType!: (typeof SCHEDULE_BRIEFING_TYPES)[number];

  @ApiPropertyOptional({ enum: BRIEFING_SCOPES })
  @IsIn(BRIEFING_SCOPES)
  @IsOptional()
  scopeType?: (typeof BRIEFING_SCOPES)[number];

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional({ example: '07:00', description: '24h HH:MM local time' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'scheduledLocalTime must be in 24-hour HH:MM format',
  })
  @IsOptional()
  scheduledLocalTime?: string = '07:00';

  @ApiPropertyOptional({ description: 'ISO weekday 1 (Monday) to 7 (Sunday) for WEEKLY' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  @IsOptional()
  scheduledWeekday?: number;

  @ApiPropertyOptional({ description: 'Day of month 1 to 28 for MONTHLY' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  @IsOptional()
  scheduledMonthDay?: number;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  enabled?: boolean = false;
}

export class UpdateBriefingScheduleDto {
  @ApiPropertyOptional({ example: '08:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'scheduledLocalTime must be in 24-hour HH:MM format',
  })
  @IsOptional()
  scheduledLocalTime?: string;

  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  @IsOptional()
  scheduledWeekday?: number;

  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  @IsOptional()
  scheduledMonthDay?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;
}
