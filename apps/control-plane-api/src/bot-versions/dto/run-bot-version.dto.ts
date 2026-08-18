import { Type } from "class-transformer";
import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";

export class RunAttachmentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  mimeType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  filename?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  sizeBytes?: number;

  @IsOptional()
  @IsIn(["inline", "url", "channel-media-id"])
  source?: "inline" | "url" | "channel-media-id";

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  channelMediaId?: string;
}

export class RunInputDto {
  @IsString()
  @MaxLength(32_000) // bounded so a request body cannot become a provider-cost DoS
  text!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RunAttachmentDto)
  attachments?: RunAttachmentDto[];
}

export class RunBotVersionDto {
  @ValidateNested()
  @Type(() => RunInputDto)
  input!: RunInputDto;

  @IsOptional()
  @IsString()
  @MinLength(1)
  sessionId?: string;

  // JSON object; deep shape validated by Ajv against run-request.schema.json
  // (booleans/objects allowed for await_external resume, etc.).
  @IsOptional()
  @IsObject()
  variables?: Record<string, unknown>;
}
