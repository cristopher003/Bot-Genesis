import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import type { BotVersion, PageResult, RunResult } from "@bot-genesis/shared-types";

import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { PageQueryDto } from "../common/dto/page-query.dto.js";
import { BotVersionsService } from "./bot-versions.service.js";
import { BotIdParamsDto } from "./dto/bot-id-params.dto.js";
import { BotVersionParamsDto } from "./dto/bot-version-params.dto.js";
import { CreateBotVersionDto } from "./dto/create-bot-version.dto.js";
import { RunBotVersionDto } from "./dto/run-bot-version.dto.js";
import { resolveTraceparent } from "./trace-context.js";

/**
 * NO update/delete route exists here at all — not "return 405". BotVersion
 * immutability (specs/domain-model, control-plane-crud) is satisfied by
 * absence: there is no `@Patch`/`@Delete` handler to remove, and no
 * repository method they could call even if one existed.
 */
@Controller("bots/:botId/versions")
export class BotVersionsController {
  constructor(private readonly botVersionsService: BotVersionsService) {}

  @Get()
  findMany(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
    @Query() query: PageQueryDto,
  ): Promise<PageResult<BotVersion>> {
    return this.botVersionsService.findMany(user.organizationId, params.botId, query);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
    @Body() dto: CreateBotVersionDto,
  ): Promise<BotVersion> {
    return this.botVersionsService.create(user.organizationId, params.botId, dto);
  }

  /**
   * Static path segment `import` MUST be registered before `:version` so Nest
   * does not treat "import" as a version string.
   */
  @Post("import")
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor("bundle", {
      limits: { fileSize: 20 * 1024 * 1024, files: 1 },
    }),
  )
  importBundle(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotIdParamsDto,
    @UploadedFile() file: { buffer?: Buffer; originalname?: string } | undefined,
  ): Promise<BotVersion> {
    if (!file?.buffer?.byteLength) {
      throw new BadRequestException({
        message: "Missing multipart field 'bundle'",
        field: "bundle",
        details: [],
      });
    }
    return this.botVersionsService.importBundle(user.organizationId, params.botId, file.buffer);
  }

  @Get(":version")
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotVersionParamsDto,
  ): Promise<BotVersion> {
    return this.botVersionsService.findOne(user.organizationId, params.botId, params.version);
  }

  @Get(":version/export")
  @Header("Content-Type", "application/zip")
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotVersionParamsDto,
  ): Promise<StreamableFile> {
    const zip = await this.botVersionsService.export(user.organizationId, params.botId, params.version);
    return new StreamableFile(Buffer.from(zip), {
      type: "application/zip",
      disposition: `attachment; filename="bot-${params.botId}-${params.version}.zip"`,
    });
  }

  /**
   * Same fail-closed, secret-free bundle as `:version/export`, wrapped as a
   * full `docker compose up`-ready deploy pack (see
   * `@bot-genesis/export-import`'s `serializeDeployPackZip`) instead of the
   * bare four-file bundle ZIP. No new capability — a friendlier packaging
   * of an already-org-scoped, already-validated export.
   */
  @Get(":version/export-deploy")
  @Header("Content-Type", "application/zip")
  async exportDeploy(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotVersionParamsDto,
  ): Promise<StreamableFile> {
    const zip = await this.botVersionsService.exportDeployPack(user.organizationId, params.botId, params.version);
    return new StreamableFile(Buffer.from(zip), {
      type: "application/zip",
      disposition: `attachment; filename="bot-${params.botId}-${params.version}-deploy.zip"`,
    });
  }

  @Post(":version/run")
  // @Post defaults to 201; a run is not a creation. Also: this route neither
  // writes nor mutates any BotVersion row — immutability is preserved.
  @HttpCode(HttpStatus.OK)
  run(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: BotVersionParamsDto, // reuses GET :version's addressing
    @Body() dto: RunBotVersionDto,
    @Req() request: Request,
  ): Promise<RunResult> {
    return this.botVersionsService.run(
      user.organizationId,
      params.botId,
      params.version,
      dto,
      resolveTraceparent(request.headers.traceparent),
    );
  }
}
