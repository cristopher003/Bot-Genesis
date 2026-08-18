import { IsString, MinLength } from "class-validator";

export class UpsertOrganizationSecretDto {
  @IsString()
  @MinLength(1)
  value!: string;
}
