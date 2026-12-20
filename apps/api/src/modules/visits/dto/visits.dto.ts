import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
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
  MinLength,
} from 'class-validator';
import { VisitStatus, VisitVerificationStatus } from '@tracemind/shared-types';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';

export class VisitsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ enum: VisitStatus })
  @IsEnum(VisitStatus)
  @IsOptional()
  status?: VisitStatus;

  @ApiPropertyOptional({ enum: VisitVerificationStatus })
  @IsEnum(VisitVerificationStatus)
  @IsOptional()
  verificationStatus?: VisitVerificationStatus;

  @ApiPropertyOptional({ description: 'Filter by field employee UUID' })
  @IsUUID()
  @IsOptional()
  agentId?: string;

  @ApiPropertyOptional({ description: 'Filter by team UUID (Org Admin / Team Leader)' })
  @IsUUID()
  @IsOptional()
  teamId?: string;

  @ApiPropertyOptional({ description: 'Filter by customer/site UUID' })
  @IsUUID()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ description: 'Filter to incomplete open check-ins missing check-out' })
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @IsOptional()
  incompleteOnly?: boolean;

  @ApiPropertyOptional({
    enum: ['WITHIN', 'OUTSIDE', 'NOT_EVALUATED'],
    description: 'Filter by geofence evaluation outcome',
  })
  @IsIn(['WITHIN', 'OUTSIDE', 'NOT_EVALUATED'])
  @IsOptional()
  geofenceStatus?: 'WITHIN' | 'OUTSIDE' | 'NOT_EVALUATED';

  @ApiPropertyOptional({
    enum: ['createdAt', 'checkedInAt', 'checkedOutAt'],
    default: 'createdAt',
  })
  @IsIn(['createdAt', 'checkedInAt', 'checkedOutAt'])
  @IsOptional()
  declare sortBy?: 'createdAt' | 'checkedInAt' | 'checkedOutAt';

  @ApiPropertyOptional({ description: 'Deprecated organization filter (retained for validation compatibility)' })
  @IsUUID()
  @IsOptional()
  organizationId?: string;
}

export class VisitCheckInDto {
  @ApiProperty({ description: 'Customer site UUID' })
  @IsUUID()
  customerId!: string;

  @ApiPropertyOptional({ description: 'Optional linked assignment UUID' })
  @IsUUID()
  @IsOptional()
  assignmentId?: string;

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

  @ApiPropertyOptional({ example: 'Arrived at site entrance for buyer walkthrough' })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  summary?: string;
}

export class VisitCheckOutDto {
  @ApiProperty({ example: 19.0655, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 72.8683, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({ example: 'Completed property inspection and collected signature' })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  summary?: string;
}

export class UploadVisitEvidenceDto {
  @ApiProperty({ example: 'site-front-photo.jpg' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  fileName!: string;

  @ApiProperty({
    enum: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    example: 'image/jpeg',
  })
  @IsIn(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
  mimeType!: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

  @ApiProperty({ description: 'Base64-encoded file payload (max 10 MiB decoded)' })
  @IsString()
  @MinLength(4)
  contentBase64!: string;

  @ApiPropertyOptional({ example: 'Main gate signage photo' })
  @IsString()
  @MaxLength(255)
  @IsOptional()
  caption?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  capturedAt?: string;
}

export class ReviewVisitDto {
  @ApiProperty({
    enum: [
      VisitVerificationStatus.VERIFIED,
      VisitVerificationStatus.FLAGGED,
      VisitVerificationStatus.REJECTED,
    ],
  })
  @IsEnum([
    VisitVerificationStatus.VERIFIED,
    VisitVerificationStatus.FLAGGED,
    VisitVerificationStatus.REJECTED,
  ])
  verificationStatus!:
    | VisitVerificationStatus.VERIFIED
    | VisitVerificationStatus.FLAGGED
    | VisitVerificationStatus.REJECTED;

  @ApiPropertyOptional({
    example: 'Verified within 150m geofence and photo evidence confirmed.',
  })
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  reviewNotes?: string;

  @ApiPropertyOptional({
    enum: VisitVerificationStatus,
    description: 'Optional optimistic concurrency guard matching the currently viewed verification status',
  })
  @IsEnum(VisitVerificationStatus)
  @IsOptional()
  expectedVerificationStatus?: VisitVerificationStatus;
}
