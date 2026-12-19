import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { AI_TOOL_NAMES, type AIAnalyticsPreset, type AIToolName } from '@tracemind/shared-types';
import { ANALYTICS_PRESETS } from '../../analytics/dto/analytics-query.dto';

export class IntelligenceFilterInputDto {
  @ApiPropertyOptional({ enum: ANALYTICS_PRESETS, default: 'last_30_days' })
  @IsIn(ANALYTICS_PRESETS)
  @IsOptional()
  preset?: AIAnalyticsPreset;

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

export class IntelligenceQueryDto {
  @ApiProperty({
    description: 'Operational question answered strictly using authorized analytics tools',
    example: 'How is attendance and visit verification looking over the last 7 days?',
    maxLength: 1000,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  question!: string;

  @ApiPropertyOptional({ type: IntelligenceFilterInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => IntelligenceFilterInputDto)
  filters?: IntelligenceFilterInputDto;
}

export class InternalExecuteToolDto {
  @IsString()
  @IsIn(AI_TOOL_NAMES)
  tool!: AIToolName;

  @IsObject()
  arguments!: Record<string, unknown>;
}
