import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from "@nestjs/common";
import type { Bot, PageResult } from "@bot-genesis/shared-types";

import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { BotParamsDto } from "./dto/bot-params.dto.js";
import { CreateBotDto } from "./dto/create-bot.dto.js";
import { ListBotsQueryDto } from "./dto/list-bots-query.dto.js";
import { UpdateBotDto } from "./dto/update-bot.dto.js";
import { BotsService } from "./bots.service.js";

@Controller("bots")
export class BotsController {
  constructor(private readonly botsService: BotsService) {}

  @Get()
  findMany(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListBotsQueryDto,
  ): Promise<PageResult<Bot>> {
    return this.botsService.findMany(user.organizationId, query);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBotDto): Promise<Bot> {
    return this.botsService.create(user.organizationId, dto);
  }

  @Get(":botId")
  findOne(@CurrentUser() user: AuthenticatedUser, @Param() params: BotParamsDto): Promise<Bot> {
    return this.botsService.findOne(user.organizationId, params.botId);
  }

  @Patch(":botId")
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotParamsDto,
    @Body() dto: UpdateBotDto,
  ): Promise<Bot> {
    return this.botsService.update(user.organizationId, params.botId, dto);
  }

  @Delete(":botId")
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@CurrentUser() user: AuthenticatedUser, @Param() params: BotParamsDto): Promise<void> {
    return this.botsService.delete(user.organizationId, params.botId);
  }
}
