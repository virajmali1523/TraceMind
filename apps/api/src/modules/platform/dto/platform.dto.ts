import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SystemRole } from '@tracemind/shared-types';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';

export class CreatePlatformOrganizationDto {
  @ApiProperty({ example: 'Metro Realty Corp' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  organizationName!: string;

  @ApiPropertyOptional({ example: 'Real Estate Sales', default: 'Real Estate Sales' })
  @IsString()
  @MaxLength(80)
  @IsOptional()
  industry?: string = 'Real Estate Sales';

  @ApiPropertyOptional({ example: 'Asia/Kolkata', default: 'Asia/Kolkata' })
  @IsString()
  @MaxLength(64)
  @IsOptional()
  timezone?: string = 'Asia/Kolkata';

  @ApiProperty({ example: 'Aarav' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  adminFirstName!: string;

  @ApiProperty({ example: 'Shah' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  adminLastName!: string;

  @ApiProperty({ example: 'aarav@metrorealty.io' })
  @IsEmail()
  adminEmail!: string;

  @ApiProperty({ example: 'StrongPass123!' })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/[A-Z]/, { message: 'Password must contain an uppercase letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lowercase letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a number' })
  adminPassword!: string;
}

export class UpdateOrganizationStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isActive!: boolean;
}

export class PlatformUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  organizationId?: string;

  @ApiPropertyOptional({ enum: SystemRole })
  @IsOptional()
  role?: SystemRole;
}
