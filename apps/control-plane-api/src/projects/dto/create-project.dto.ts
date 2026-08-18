import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import type { Project } from "@bot-genesis/shared-types";

export class CreateProjectDto implements Pick<Project, "name"> {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
