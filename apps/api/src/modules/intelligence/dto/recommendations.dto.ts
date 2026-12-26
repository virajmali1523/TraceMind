import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  RecommendationCategory,
  RecommendationGenerationSource,
  RecommendationPriority,
  RecommendationStatus,
} from '@tracemind/shared-types';

const CATEGORY_VALUES: RecommendationCategory[] = [
  'ATTENDANCE',
  'VISITS',
  'ASSIGNMENTS',
  'CUSTOMERS',
  'WORKFORCE',
];
const PRIORITY_VALUES: RecommendationPriority[] = ['LOW', 'MEDIUM', 'HIGH'];
const STATUS_VALUES: RecommendationStatus[] = [
  'OPEN',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'IMPLEMENTED',
  'DISMISSED',
  'EXPIRED',
];
const SOURCE_VALUES: RecommendationGenerationSource[] = [
  'ANOMALY_LINKED',
  'DIRECT_OPERATIONAL',
];

export class RecommendationOverviewQueryDto {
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
  @IsString()
  @MaxLength(80)
  ruleCode?: string;

  @ApiPropertyOptional({ enum: CATEGORY_VALUES })
  @IsOptional()
  @IsEnum(CATEGORY_VALUES)
  category?: RecommendationCategory;

  @ApiPropertyOptional({ enum: PRIORITY_VALUES })
  @IsOptional()
  @IsEnum(PRIORITY_VALUES)
  priority?: RecommendationPriority;

  @ApiPropertyOptional({ enum: STATUS_VALUES })
  @IsOptional()
  @IsEnum(STATUS_VALUES)
  status?: RecommendationStatus;

  @ApiPropertyOptional({ enum: SOURCE_VALUES })
  @IsOptional()
  @IsEnum(SOURCE_VALUES)
  source?: RecommendationGenerationSource;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(7)
  @Max(90)
  days?: number;
}

export class ListRecommendationsQueryDto {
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
  @Max(100)
  limit?: number;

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
  @IsString()
  @MaxLength(80)
  ruleCode?: string;

  @ApiPropertyOptional({ enum: CATEGORY_VALUES })
  @IsOptional()
  @IsEnum(CATEGORY_VALUES)
  category?: RecommendationCategory;

  @ApiPropertyOptional({ enum: PRIORITY_VALUES })
  @IsOptional()
  @IsEnum(PRIORITY_VALUES)
  priority?: RecommendationPriority;

  @ApiPropertyOptional({ enum: STATUS_VALUES })
  @IsOptional()
  @IsEnum(STATUS_VALUES)
  status?: RecommendationStatus;

  @ApiPropertyOptional({ enum: SOURCE_VALUES })
  @IsOptional()
  @IsEnum(SOURCE_VALUES)
  source?: RecommendationGenerationSource;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['lastEvaluatedAt', 'priority', 'firstGeneratedAt'] })
  @IsOptional()
  @IsString()
  sortBy?: 'lastEvaluatedAt' | 'priority' | 'firstGeneratedAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endDate?: string;
}

export class UpdateRecommendationStatusDto {
  @ApiProperty({ enum: STATUS_VALUES })
  @IsEnum(STATUS_VALUES)
  status!: RecommendationStatus;

  @ApiPropertyOptional({ enum: STATUS_VALUES })
  @IsOptional()
  @IsEnum(STATUS_VALUES)
  expectedStatus?: RecommendationStatus;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class EnhanceRecommendationDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  forceRegenerate?: boolean;
}

export class TriggerRecommendationGenerationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
