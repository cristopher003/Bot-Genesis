import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import type { Bot } from "@bot-genesis/shared-types";

/** Body carries `projectId` — `POST /bots` (see design.md route table). */
export class CreateBotDto implements Pick<Bot, "name" | "projectId"> {
  @IsUUID()
  projectId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
