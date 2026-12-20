import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { AssignmentPriority, AssignmentStatus } from '@tracemind/shared-types';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';

export class AssignmentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AssignmentStatus })
  @IsEnum(AssignmentStatus)
  @IsOptional()
  status?: AssignmentStatus;

  @ApiPropertyOptional({ enum: AssignmentPriority })
  @IsEnum(AssignmentPriority)
  @IsOptional()
  priority?: AssignmentPriority;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  assigneeId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ description: 'Filter overdue open assignments (dueAt < now)' })
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : value === true || value === 'true',
  )
  @IsBoolean()
  @IsOptional()
  overdue?: boolean;
}

export class CreateAssignmentDto {
  @ApiProperty({ example: 'Site Visit & Property Walkthrough' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ example: 'Meet buyer representative and verify site documents.' })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Customer UUID within the organization' })
  @IsUUID()
  customerId!: string;

  @ApiPropertyOptional({ description: 'Field Employee UUID within the organization' })
  @IsUUID()
  @IsOptional()
  assigneeId?: string;

  @ApiPropertyOptional({ description: 'Team UUID within the organization' })
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional({ enum: AssignmentPriority, default: AssignmentPriority.MEDIUM })
  @IsEnum(AssignmentPriority)
  @IsOptional()
  priority?: AssignmentPriority = AssignmentPriority.MEDIUM;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  scheduledStart?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  scheduledEnd?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  dueAt?: string;
}

export class UpdateAssignmentDto extends PartialType(CreateAssignmentDto) {}

export class UpdateAssignmentStatusDto {
  @ApiProperty({ enum: AssignmentStatus })
  @IsEnum(AssignmentStatus)
  status!: AssignmentStatus;
}
