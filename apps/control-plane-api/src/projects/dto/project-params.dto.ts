import { IsUUID } from "class-validator";

/**
 * LOAD-BEARING: without `@IsUUID()`, `GET /projects/not-a-uuid` sends a
 * non-UUID string into a `uuid` column comparison and Postgres raises
 * `22P02 invalid input syntax for type uuid` -> 500. control-plane-crud
 * requires 400 for validation failures, not 500.
 */
export class ProjectParamsDto {
  @IsUUID()
  projectId!: string;
}
