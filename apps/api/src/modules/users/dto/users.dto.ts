import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SystemRole } from '@tracemind/shared-types';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';

export class UsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SystemRole })
  @IsEnum(SystemRole)
  @IsOptional()
  role?: SystemRole;
}

export class CreateOrganizationUserDto {
  @ApiProperty({ example: 'maya.patel@apexrealty.io' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Maya' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  firstName!: string;

  @ApiProperty({ example: 'Patel' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  lastName!: string;

  @ApiProperty({ enum: [SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT] })
  @IsEnum([SystemRole.TEAM_LEADER, SystemRole.FIELD_AGENT], {
    message: 'Organization Admins can only provision TEAM_LEADER or FIELD_AGENT accounts',
  })
  role!: SystemRole.TEAM_LEADER | SystemRole.FIELD_AGENT;

  @ApiProperty({ example: 'StrongPass123!' })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/[A-Z]/, { message: 'Password must contain an uppercase letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lowercase letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a number' })
  password!: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(32)
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(40)
  @IsOptional()
  employeeCode?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(80)
  @IsOptional()
  jobTitle?: string;

  @ApiPropertyOptional({ description: 'Optional team UUID within the same organization' })
  @IsUUID()
  @IsOptional()
  teamId?: string;
}

export class UpdateUserStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isActive!: boolean;
}
