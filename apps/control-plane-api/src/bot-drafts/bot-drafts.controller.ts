import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Req } from "@nestjs/common";
import type { Request } from "express";
import type { BotVersion, RunResult } from "@bot-genesis/shared-types";

import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { BotIdParamsDto } from "../bot-versions/dto/bot-id-params.dto.js";
import { RunBotVersionDto } from "../bot-versions/dto/run-bot-version.dto.js";
import { resolveTraceparent } from "../bot-versions/trace-context.js";
import type { BotDraft } from "./bot-draft.types.js";
import { BotDraftsService } from "./bot-drafts.service.js";
import { UpsertBotDraftDto } from "./dto/upsert-bot-draft.dto.js";

@Controller("bots/:botId/draft")
export class BotDraftsController {
  constructor(private readonly service: BotDraftsService) {}

  @Get()
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
  ): Promise<BotDraft | null> {
    return this.service.findOne(user.organizationId, params.botId);
  }

  @Put()
  upsert(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
    @Body() dto: UpsertBotDraftDto,
  ): Promise<BotDraft> {
    return this.service.upsert(user.organizationId, params.botId, dto);
  }

  @Get("waiting-sessions")
  listWaitingSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
  ): Promise<{
    items: Array<{ sessionId: string; reason: string; token: string; updatedAt: number; nodeId?: string }>;
  }> {
    return this.service.listWaitingSessions(user.organizationId, params.botId);
  }

  @Post("run")
  @HttpCode(HttpStatus.OK)
  run(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
    @Body() dto: RunBotVersionDto,
    @Req() request: Request,
  ): Promise<RunResult> {
    return this.service.run(
      user.organizationId,
      params.botId,
      dto,
      resolveTraceparent(request.headers.traceparent),
    );
  }

  @Post("publish")
  publish(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
  ): Promise<BotVersion> {
    return this.service.publish(user.organizationId, params.botId);
  }
}
