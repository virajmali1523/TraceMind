import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AttendanceStatus, SystemRole } from '@tracemind/shared-types';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';

export class AttendanceQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ enum: AttendanceStatus })
  @IsEnum(AttendanceStatus)
  @IsOptional()
  status?: AttendanceStatus;

  @ApiPropertyOptional({ description: 'Filter by team UUID (Org Admin / Team Leader)' })
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional({ description: 'Filter by employee UUID' })
  @IsUUID()
  @IsOptional()
  userId?: string;

  @ApiPropertyOptional({ description: 'Legacy optional organization UUID filter (rejected for tenant isolation)' })
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional({
    enum: ['team', 'self', 'all'],
    description: 'Team Leader attendance scope: self (My Attendance) or team (assigned Field Agents)',
  })
  @IsIn(['team', 'self', 'all'])
  @IsOptional()
  scope?: 'team' | 'self' | 'all';

  @ApiPropertyOptional({
    enum: SystemRole,
    description: 'Filter attendance by role (Organization Admin only: TEAM_LEADER or FIELD_AGENT)',
  })
  @IsEnum(SystemRole)
  @IsOptional()
  role?: SystemRole;

  @ApiPropertyOptional({
    description: 'Filter only open/incomplete sessions (punched in without punch-out)',
  })
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : value === true || value === 'true',
  )
  @IsBoolean()
  @IsOptional()
  incompleteOnly?: boolean;
}

export class AttendancePunchDto {
  @ApiProperty({ example: 19.0653, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 72.8681, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({
    example: 18.4,
    minimum: 0,
    maximum: 50000,
    description: 'Browser/device geolocation accuracy in meters (required for Team Leader web attendance)',
  })
  @IsNumber()
  @Min(0)
  @Max(50000)
  @IsOptional()
  accuracy?: number;

  @ApiPropertyOptional({
    description: 'Client browser geolocation timestamp (audit metadata only; server clock is authoritative)',
  })
  @IsDateString()
  @IsOptional()
  locationTimestamp?: string;

  @ApiPropertyOptional({ example: 'Starting morning operational shift' })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({
    deprecated: true,
    description: 'Deprecated client timestamp field; ignored in favor of authoritative server clock',
  })
  @IsDateString()
  @IsOptional()
  recordedAt?: string;
}
