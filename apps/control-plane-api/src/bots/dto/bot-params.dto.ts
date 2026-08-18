import { IsUUID } from "class-validator";

/** LOAD-BEARING: see projects/dto/project-params.dto.ts for why this exists. */
export class BotParamsDto {
  @IsUUID()
  botId!: string;
}
