import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import {
  CanvasCompilerError,
  compileCanvas,
  validateCanvas,
  type Canvas,
  type FlowIr,
  type ValidationResult,
} from "@bot-genesis/flow-schema";
import { createDefaultNodeRegistry } from "@bot-genesis/node-definitions";
import {
  SCHEMA_VERSION,
  validateRunRequest,
  type BotVersion,
  type RunRequest,
  type RunResult,
} from "@bot-genesis/shared-types";

import { BotVersionsService } from "../bot-versions/bot-versions.service.js";
import type { RunBotVersionDto } from "../bot-versions/dto/run-bot-version.dto.js";
import { findNodeConfigViolation } from "../bot-versions/node-config-validation.js";
import { RuntimeClientService } from "../bot-versions/runtime-client.service.js";
import { BotsRepository } from "../bots/bots.repository.js";
import { OrganizationSecretsService } from "../organization-secrets/organization-secrets.service.js";
import { PluginsService } from "../plugins/plugins.service.js";
import type { BotDraft } from "./bot-draft.types.js";
import { BotDraftsRepository } from "./bot-drafts.repository.js";
import type { UpsertBotDraftDto } from "./dto/upsert-bot-draft.dto.js";

function validationError(field: string, result: ValidationResult<unknown>, nodeId?: string) {
  return {
    message: `Invalid ${field}`,
    field,
    ...(nodeId ? { nodeId } : {}),
    details: (result.errors ?? []).map((error) => ({
      instancePath: error.instancePath,
      schemaPath: error.schemaPath,
      keyword: error.keyword,
      message: error.message,
      params: error.params,
    })),
  };
}

@Injectable()
export class BotDraftsService {
  constructor(
    private readonly drafts: BotDraftsRepository,
    private readonly bots: BotsRepository,
    private readonly runtimeClient: RuntimeClientService,
    private readonly organizationSecrets: OrganizationSecretsService,
    private readonly botVersions: BotVersionsService,
    private readonly plugins: PluginsService,
  ) {}

  async findOne(organizationId: string, botId: string): Promise<BotDraft | null> {
    await this.assertBotInOrg(organizationId, botId);
    return this.drafts.findOne(organizationId, botId);
  }

  async upsert(organizationId: string, botId: string, dto: UpsertBotDraftDto): Promise<BotDraft> {
    await this.assertBotInOrg(organizationId, botId);
    const canvas = this.validateAndCompile(botId, dto.canvas).canvas;
    return this.drafts.upsert(botId, canvas);
  }

  async run(
    organizationId: string,
    botId: string,
    dto: RunBotVersionDto,
    traceparent: string,
  ): Promise<RunResult> {
    const draft = await this.requireDraft(organizationId, botId);
    const { flowIr } = this.validateAndCompile(botId, draft.canvas);
    const secretOverlay = await this.organizationSecrets.buildSecretOverlay(organizationId);
    const runRequest: RunRequest = {
      schemaVersion: SCHEMA_VERSION,
      flowId: flowIr.flowId,
      version: flowIr.version,
      input: {
        text: dto.input.text,
        ...(dto.input.attachments?.length
          ? { attachments: dto.input.attachments.map((item) => ({ ...item })) }
          : {}),
      },
      variables: dto.variables ?? {},
      flowIr: flowIr as unknown as NonNullable<RunRequest["flowIr"]>,
      ...(dto.sessionId ? { sessionId: dto.sessionId } : {}),
      ...(Object.keys(secretOverlay).length ? { secretOverlay } : {}),
    };
    const result = validateRunRequest(runRequest);
    if (!result.valid) throw new BadRequestException(validationError("runRequest", result));
    return this.runtimeClient.run(runRequest, traceparent);
  }

  async listWaitingSessions(
    organizationId: string,
    botId: string,
  ): Promise<{ items: Array<{ sessionId: string; reason: string; token: string; updatedAt: number; nodeId?: string }> }> {
    await this.assertBotInOrg(organizationId, botId);
    // Same scope as draft/run: compileCanvas sets flowId=botId, version=0.0.0
    const scopeKey = `${botId}:0.0.0`;
    return this.runtimeClient.listWaitingSessions(scopeKey);
  }

  async publish(organizationId: string, botId: string): Promise<BotVersion> {
    const draft = await this.requireDraft(organizationId, botId);
    const { flowIr } = this.validateAndCompile(botId, draft.canvas);
    // CreateBotVersionDto's fields are typed `Record<string, unknown>` (Ajv
    // owns the deep shape check downstream in `create()`), but `Canvas` and
    // `FlowIr` are plain interfaces without an implicit index signature — the
    // same deviation documented in bot-versions.service.ts's own `run()`.
    return this.botVersions.create(organizationId, botId, {
      canvas: draft.canvas as unknown as Record<string, unknown>,
      flowIr: flowIr as unknown as Record<string, unknown>,
    });
  }

  private validateAndCompile(botId: string, input: unknown): { canvas: Canvas; flowIr: FlowIr } {
    const result = validateCanvas(input);
    if (!result.valid) throw new BadRequestException(validationError("canvas", result));
    if (!result.data) throw new Error("Validator reported valid but returned no data");
    const pluginDefs = this.plugins.catalogDefinitions();
    const extraKnownTypes = this.plugins.catalogTypeSet();
    let flowIr: FlowIr;
    try {
      flowIr = compileCanvas(result.data, {
        flowId: botId,
        version: "0.0.0",
        registry: createDefaultNodeRegistry(pluginDefs),
      });
    } catch (error) {
      if (error instanceof CanvasCompilerError) {
        throw new BadRequestException({ message: error.message, nodeId: error.nodeId, edgeId: error.edgeId });
      }
      throw error;
    }
    const violation = findNodeConfigViolation(flowIr, { extraKnownTypes });
    if (violation) {
      if (violation.result === null) {
        throw new BadRequestException({
          message: `Unknown node type "${violation.nodeType}"`,
          field: `flowIr.nodes[${violation.nodeId}].type`,
          nodeId: violation.nodeId,
          details: [],
        });
      }
      throw new BadRequestException(
        validationError(`flowIr.nodes[${violation.nodeId}].config`, violation.result, violation.nodeId),
      );
    }
    return { canvas: result.data, flowIr };
  }

  private async requireDraft(organizationId: string, botId: string): Promise<BotDraft> {
    const draft = await this.findOne(organizationId, botId);
    if (!draft) throw new NotFoundException("Bot draft not found");
    return draft;
  }

  private async assertBotInOrg(organizationId: string, botId: string): Promise<void> {
    if (!(await this.bots.findOne(organizationId, botId))) throw new NotFoundException("Bot not found");
  }
}
