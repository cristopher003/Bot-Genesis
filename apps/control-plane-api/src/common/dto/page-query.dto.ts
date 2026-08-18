import { Type } from "class-transformer";
import { IsInt, Max, Min } from "class-validator";
import { DEFAULT_PAGE_SIZE, type PageRequest } from "@bot-genesis/shared-types";

/**
 * Validated `PageRequest` for `@Query()` bindings. `@Type(() => Number)`
 * requires the global `ValidationPipe`'s `transform: true` (main.ts) — query
 * params always arrive as strings, and without the transform `@IsInt()`
 * would reject every request.
 */
export class PageQueryDto implements PageRequest {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100) // bounds the worst-case response
  pageSize: number = DEFAULT_PAGE_SIZE;
}
