import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IntelligenceFilterInputDto } from './intelligence-query.dto';

export class CreateConversationDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsString()
  @IsOptional()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ type: IntelligenceFilterInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => IntelligenceFilterInputDto)
  filters?: IntelligenceFilterInputDto;
}

export class ListConversationsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  limit?: number = 20;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsString()
  @MaxLength(80)
  @IsOptional()
  search?: string;
}

export class ListMessagesQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number = 50;
}

export class UpdateConversationDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({ type: IntelligenceFilterInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => IntelligenceFilterInputDto)
  filters?: IntelligenceFilterInputDto;
}

export class SendConversationMessageDto {
  @ApiProperty({ maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  content!: string;

  @ApiPropertyOptional({ type: IntelligenceFilterInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => IntelligenceFilterInputDto)
  filters?: IntelligenceFilterInputDto;

  @ApiPropertyOptional({ maxLength: 128 })
  @IsString()
  @MaxLength(128)
  @IsOptional()
  idempotencyKey?: string;
}

export class RegenerateMessageDto {
  @ApiPropertyOptional({ type: IntelligenceFilterInputDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => IntelligenceFilterInputDto)
  filters?: IntelligenceFilterInputDto;
}
