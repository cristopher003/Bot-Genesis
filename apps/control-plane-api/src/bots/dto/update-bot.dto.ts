import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import type { Bot } from "@bot-genesis/shared-types";

export class UpdateBotDto implements Partial<Pick<Bot, "name" | "description">> {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
