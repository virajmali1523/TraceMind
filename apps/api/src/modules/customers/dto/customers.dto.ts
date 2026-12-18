import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsEmail,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateCustomerDto {
  @ApiProperty({ example: 'Skyline Residences Phase II' })
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name!: string;

  @ApiPropertyOptional({ example: 'Skyline Developers LLP' })
  @IsString()
  @MaxLength(140)
  @IsOptional()
  companyName?: string;

  @ApiPropertyOptional({ example: 'contact@skylinedev.com' })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ example: '+91 98200 12345' })
  @IsString()
  @MaxLength(32)
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({ example: 'Plot 14, Bandra Kurla Complex' })
  @IsString()
  @MaxLength(255)
  @IsOptional()
  addressLine1?: string;

  @ApiPropertyOptional({ example: 'Mumbai' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  city?: string;

  @ApiPropertyOptional({ example: 'Maharashtra' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  state?: string;

  @ApiPropertyOptional({ example: '400051' })
  @IsString()
  @MaxLength(24)
  @IsOptional()
  postalCode?: string;

  @ApiPropertyOptional({ example: 'India' })
  @IsString()
  @MaxLength(64)
  @IsOptional()
  country?: string;

  @ApiPropertyOptional({ example: 19.0653 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional({ example: 72.8681 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  @IsOptional()
  longitude?: number;

  @ApiPropertyOptional({ default: 150, minimum: 25, maximum: 5000 })
  @IsInt()
  @Min(25)
  @Max(5000)
  @IsOptional()
  geofenceRadiusM?: number = 150;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  notes?: string;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {}
