import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import type { Organization } from "@bot-genesis/shared-types";

export class UpdateOrganizationDto implements Partial<Pick<Organization, "name">> {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;
}
