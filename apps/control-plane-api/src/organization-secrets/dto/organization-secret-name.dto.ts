import { Matches } from "class-validator";

/** Env-var NAME path param (ADR-0009): uppercase identifier only. */
export class OrganizationSecretNameDto {
  @Matches(/^[A-Z_][A-Z0-9_]*$/, {
    message: "name must match ^[A-Z_][A-Z0-9_]*$",
  })
  name!: string;
}
