import { Injectable, NotFoundException } from "@nestjs/common";
import type { PageResult, Project } from "@bot-genesis/shared-types";

import type { PageQueryDto } from "../common/dto/page-query.dto.js";
import type { CreateProjectDto } from "./dto/create-project.dto.js";
import type { UpdateProjectDto } from "./dto/update-project.dto.js";
import { ProjectsRepository } from "./projects.repository.js";

@Injectable()
export class ProjectsService {
  constructor(private readonly projectsRepository: ProjectsRepository) {}

  findMany(organizationId: string, page: PageQueryDto): Promise<PageResult<Project>> {
    return this.projectsRepository.findMany(organizationId, page);
  }

  async findOne(organizationId: string, projectId: string): Promise<Project> {
    const project = await this.projectsRepository.findOne(organizationId, projectId);
    if (!project) {
      throw new NotFoundException("Project not found");
    }
    return project;
  }

  create(organizationId: string, dto: CreateProjectDto): Promise<Project> {
    return this.projectsRepository.create(organizationId, dto);
  }

  async update(organizationId: string, projectId: string, dto: UpdateProjectDto): Promise<Project> {
    const project = await this.projectsRepository.update(organizationId, projectId, dto);
    if (!project) {
      throw new NotFoundException("Project not found");
    }
    return project;
  }

  async delete(organizationId: string, projectId: string): Promise<void> {
    const deleted = await this.projectsRepository.delete(organizationId, projectId);
    if (!deleted) {
      throw new NotFoundException("Project not found");
    }
  }
}
