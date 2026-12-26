import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin@apexrealty.io' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'TraceMind#2026' })
  @IsString()
  @MinLength(1)
  password!: string;

  @ApiPropertyOptional({ enum: ['web', 'mobile'], default: 'web' })
  @IsEnum(['web', 'mobile'])
  @IsOptional()
  deviceType?: 'web' | 'mobile' = 'web';
}

export class RegisterOrganizationDto {
  @ApiProperty({ example: 'Apex Realty Group' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  organizationName!: string;

  @ApiPropertyOptional({ example: 'Real Estate Sales', default: 'Real Estate Sales' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @IsOptional()
  industry?: string = 'Real Estate Sales';

  @ApiPropertyOptional({ example: 'America/New_York', default: 'UTC' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  @IsOptional()
  timezone?: string = 'UTC';

  @ApiProperty({ example: 'Elena' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  firstName!: string;

  @ApiProperty({ example: 'Vance' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  lastName!: string;

  @ApiProperty({ example: 'elena@apexrealty.io' })
  @IsEmail()
  email!: string;

  @ApiProperty({
    example: 'StrongPass123!',
    description: 'Min 10 chars with uppercase, lowercase, and digit',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/[A-Z]/, { message: 'Password must contain an uppercase letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lowercase letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a number' })
  password!: string;
}

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description:
      'Refresh token (optional for web clients using HttpOnly cookies; required for mobile clients)',
  })
  @IsString()
  @IsOptional()
  refreshToken?: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'admin@apexrealty.io' })
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Password reset token' })
  @IsString()
  @MinLength(16)
  token!: string;

  @ApiProperty({ example: 'NewStrongPass123!' })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/[A-Z]/, { message: 'Password must contain an uppercase letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lowercase letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a number' })
  newPassword!: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Elena' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Vance' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  lastName?: string;

  @ApiPropertyOptional({ example: '+919820011223', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string | null;
}

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current account password' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({
    example: 'NewStrongPass123!',
    description: 'Min 10 chars with uppercase, lowercase, and digit',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/[A-Z]/, { message: 'Password must contain an uppercase letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lowercase letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a number' })
  newPassword!: string;
}
