import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import type { Project } from "@bot-genesis/shared-types";

export class UpdateProjectDto implements Partial<Pick<Project, "name" | "description">> {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
