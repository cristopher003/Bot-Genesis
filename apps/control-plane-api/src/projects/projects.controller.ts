import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from "@nestjs/common";
import type { PageResult, Project } from "@bot-genesis/shared-types";

import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { PageQueryDto } from "../common/dto/page-query.dto.js";
import { CreateProjectDto } from "./dto/create-project.dto.js";
import { ProjectParamsDto } from "./dto/project-params.dto.js";
import { UpdateProjectDto } from "./dto/update-project.dto.js";
import { ProjectsService } from "./projects.service.js";

@Controller("projects")
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  findMany(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PageQueryDto,
  ): Promise<PageResult<Project>> {
    return this.projectsService.findMany(user.organizationId, query);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProjectDto): Promise<Project> {
    return this.projectsService.create(user.organizationId, dto);
  }

  @Get(":projectId")
  findOne(@CurrentUser() user: AuthenticatedUser, @Param() params: ProjectParamsDto): Promise<Project> {
    return this.projectsService.findOne(user.organizationId, params.projectId);
  }

  @Patch(":projectId")
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ProjectParamsDto,
    @Body() dto: UpdateProjectDto,
  ): Promise<Project> {
    return this.projectsService.update(user.organizationId, params.projectId, dto);
  }

  @Delete(":projectId")
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@CurrentUser() user: AuthenticatedUser, @Param() params: ProjectParamsDto): Promise<void> {
    return this.projectsService.delete(user.organizationId, params.projectId);
  }
}
