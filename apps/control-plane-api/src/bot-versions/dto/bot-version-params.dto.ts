import { IsUUID, Matches } from "class-validator";

/**
 * `GET /bots/:botId/versions/:version` — addressed by its semver (a valid
 * natural key thanks to `unique(bot_id, version)`), not a UUID. `botId`
 * still needs `@IsUUID()` so a malformed id 400s instead of 500ing at
 * Postgres (`22P02`).
 */
export class BotVersionParamsDto {
  @IsUUID()
  botId!: string;

  @Matches(/^\d+\.\d+\.\d+$/)
  version!: string;
}
