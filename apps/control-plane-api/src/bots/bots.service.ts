import { Injectable, NotFoundException } from "@nestjs/common";
import type { Bot, PageResult } from "@bot-genesis/shared-types";

import { ProjectsRepository } from "../projects/projects.repository.js";
import type { CreateBotDto } from "./dto/create-bot.dto.js";
import type { ListBotsQueryDto } from "./dto/list-bots-query.dto.js";
import type { UpdateBotDto } from "./dto/update-bot.dto.js";
import { BotsRepository } from "./bots.repository.js";

@Injectable()
export class BotsService {
  constructor(
    private readonly botsRepository: BotsRepository,
    private readonly projectsRepository: ProjectsRepository,
  ) {}

  /**
   * A `projectId` from another org must 404 exactly like a nonexistent
   * project — so listing (like create) verifies the parent first, rather
   * than silently returning an empty page for a project that DOES exist,
   * just not for this caller.
   */
  async findMany(organizationId: string, query: ListBotsQueryDto): Promise<PageResult<Bot>> {
    const project = await this.projectsRepository.findOne(organizationId, query.projectId);
    if (!project) {
      throw new NotFoundException("Project not found");
    }
    return this.botsRepository.findMany(organizationId, query.projectId, query);
  }

  async findOne(organizationId: string, botId: string): Promise<Bot> {
    const bot = await this.botsRepository.findOne(organizationId, botId);
    if (!bot) {
      throw new NotFoundException("Bot not found");
    }
    return bot;
  }

  async create(organizationId: string, dto: CreateBotDto): Promise<Bot> {
    // The FK alone would happily accept a foreign project — this is the
    // check that makes cross-tenant attachment 404 instead of succeeding.
    const project = await this.projectsRepository.findOne(organizationId, dto.projectId);
    if (!project) {
      throw new NotFoundException("Project not found");
    }
    return this.botsRepository.create(dto.projectId, dto);
  }

  async update(organizationId: string, botId: string, dto: UpdateBotDto): Promise<Bot> {
    const bot = await this.botsRepository.update(organizationId, botId, dto);
    if (!bot) {
      throw new NotFoundException("Bot not found");
    }
    return bot;
  }

  async delete(organizationId: string, botId: string): Promise<void> {
    const deleted = await this.botsRepository.delete(organizationId, botId);
    if (!deleted) {
      throw new NotFoundException("Bot not found");
    }
  }
}
