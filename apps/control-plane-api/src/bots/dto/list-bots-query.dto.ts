import { Type } from "class-transformer";
import { IsInt, IsUUID, Max, Min } from "class-validator";
import { DEFAULT_PAGE_SIZE, type PageRequest } from "@bot-genesis/shared-types";

/**
 * `GET /bots?projectId=&page=&pageSize=` — Bot is project-scoped, so
 * `projectId` is a required query param, not optional (see design.md route
 * table). `whitelist: true` in the global ValidationPipe means a caller
 * cannot list "all bots in my org" without naming a project.
 */
export class ListBotsQueryDto implements PageRequest {
  @IsUUID()
  projectId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = DEFAULT_PAGE_SIZE;
}
