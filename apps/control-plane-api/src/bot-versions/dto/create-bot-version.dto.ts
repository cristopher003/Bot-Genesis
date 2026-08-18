import { IsObject } from "class-validator";

export class CreateBotVersionDto {
  // @IsObject() only — NOT @ValidateNested(). Ajv owns the deep validation
  // of these payloads via validateCanvas/validateFlowIr; a parallel
  // class-validator tree would be a second, drifting source of truth for
  // the same contract. `whitelist: true` strips only unknown TOP-LEVEL DTO
  // properties, so the nested JSON passes through to Ajv byte-for-byte.
  @IsObject()
  canvas!: Record<string, unknown>;

  @IsObject()
  flowIr!: Record<string, unknown>;
}
