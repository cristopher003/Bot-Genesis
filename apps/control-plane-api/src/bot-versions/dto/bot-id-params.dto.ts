import { IsUUID } from "class-validator";

/** For `GET|POST /bots/:botId/versions` (no `version` segment). */
export class BotIdParamsDto {
  @IsUUID()
  botId!: string;
}
