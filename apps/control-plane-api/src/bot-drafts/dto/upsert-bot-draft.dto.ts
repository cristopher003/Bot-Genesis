import { IsObject } from "class-validator";

export class UpsertBotDraftDto {
  @IsObject()
  canvas!: Record<string, unknown>;
}
