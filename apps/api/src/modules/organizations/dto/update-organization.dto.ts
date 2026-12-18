import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateOrganizationDto {
  @ApiPropertyOptional({ example: 'Apex Realty Field Ops' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ example: 'Real Estate Sales' })
  @IsString()
  @MaxLength(80)
  @IsOptional()
  industry?: string;

  @ApiPropertyOptional({ example: 'America/New_York' })
  @IsString()
  @MaxLength(64)
  @IsOptional()
  timezone?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 23 })
  @IsInt()
  @Min(0)
  @Max(23)
  @IsOptional()
  workdayStartHour?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 23 })
  @IsInt()
  @Min(0)
  @Max(23)
  @IsOptional()
  workdayEndHour?: number;

  @ApiPropertyOptional({ minimum: 25, maximum: 5000 })
  @IsInt()
  @Min(25)
  @Max(5000)
  @IsOptional()
  defaultGeofenceM?: number;
}
