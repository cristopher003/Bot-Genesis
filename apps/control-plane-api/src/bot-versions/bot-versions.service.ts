import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import {
  BundleValidationError,
  buildBundleDocuments,
  parseBundleZip,
  serializeBundleZip,
  serializeDeployPackZip,
} from "@bot-genesis/export-import";
import { CanvasCompilerError, compileCanvas, validateCanvas, validateFlowIr, type FlowIr, type ValidationResult } from "@bot-genesis/flow-schema";
import { createDefaultNodeRegistry } from "@bot-genesis/node-definitions";
import {
  SCHEMA_VERSION,
  validateRunRequest,
  type BotVersion,
  type PageResult,
  type RunRequest,
  type RunResult,
} from "@bot-genesis/shared-types";

import { BotsRepository } from "../bots/bots.repository.js";
import { isUniqueViolation } from "../common/db-errors.js";
import type { PageQueryDto } from "../common/dto/page-query.dto.js";
import { OrganizationSecretsService } from "../organization-secrets/organization-secrets.service.js";
import { PluginsService } from "../plugins/plugins.service.js";
import { BotVersionsRepository } from "./bot-versions.repository.js";
import type { CreateBotVersionDto } from "./dto/create-bot-version.dto.js";
import type { RunBotVersionDto } from "./dto/run-bot-version.dto.js";
import { findNodeConfigViolation } from "./node-config-validation.js";
import { RuntimeClientService } from "./runtime-client.service.js";

function toBundleErrorBody(error: BundleValidationError) {
  const first = error.diagnostics[0];
  return {
    message: first?.message ?? "Invalid bundle",
    ...(first?.field ? { field: first.field } : {}),
    details: error.diagnostics.map((d) => ({
      code: d.code,
      message: d.message,
      ...(d.field ? { field: d.field } : {}),
      ...(d.path ? { path: d.path } : {}),
      ...(d.details ? { details: d.details } : {}),
    })),
  };
}

/**
 * Ajv's `ErrorObject[]` shape is preserved rather than flattened to a
 * string, so the studio can point at the offending node. Typed via
 * `ValidationResult<unknown>` (re-exported by `@bot-genesis/flow-schema`)
 * instead of importing `ErrorObject` from `ajv` directly — this app does
 * NOT declare `ajv` as its own dependency (only flow-schema does), and a
 * direct `ajv` import would be a phantom dependency under pnpm's strict
 * node_modules isolation.
 *
 * `field` is widened from `"canvas" | "flowIr"` to `string` (both existing
 * call sites keep working verbatim — string literals are assignable to
 * `string`) so it can also read `flowIr.nodes[n2].config`/`runRequest` — see
 * design.md §8. `nodeId`, when supplied, is the machine-readable pointer the
 * studio needs alongside the human-readable `field` path.
 */
function toValidationErrorBody(field: string, result: ValidationResult<unknown>, nodeId?: string) {
  return {
    message: `Invalid ${field}`,
    field,
    ...(nodeId === undefined ? {} : { nodeId }),
    details: (result.errors ?? []).map((e) => ({
      instancePath: e.instancePath,
      schemaPath: e.schemaPath,
      keyword: e.keyword,
      message: e.message,
      params: e.params,
    })),
  };
}

@Injectable()
export class BotVersionsService {
  constructor(
    private readonly botVersionsRepository: BotVersionsRepository,
    private readonly botsRepository: BotsRepository,
    private readonly runtimeClient: RuntimeClientService,
    private readonly organizationSecrets: OrganizationSecretsService,
    private readonly plugins: PluginsService,
  ) {}

  async findMany(organizationId: string, botId: string, page: PageQueryDto): Promise<PageResult<BotVersion>> {
    await this.assertBotInOrg(organizationId, botId);
    return this.botVersionsRepository.findMany(organizationId, botId, page);
  }

  async findOne(organizationId: string, botId: string, version: string): Promise<BotVersion> {
    await this.assertBotInOrg(organizationId, botId);
    const botVersion = await this.botVersionsRepository.findOneByVersion(organizationId, botId, version);
    if (!botVersion) {
      throw new NotFoundException("Bot version not found");
    }
    return botVersion;
  }

  async create(organizationId: string, botId: string, dto: CreateBotVersionDto): Promise<BotVersion> {
    // 1. Parent must be visible to the caller's org, else 404.
    await this.assertBotInOrg(organizationId, botId);

    // 2. FAIL CLOSED before persist. Validators come from
    //    @bot-genesis/flow-schema — the same Ajv-compiled schemas the Python
    //    runtimes validate against. We do NOT reimplement any of this.
    const canvasResult = validateCanvas(dto.canvas);
    if (!canvasResult.valid) {
      throw new BadRequestException(toValidationErrorBody("canvas", canvasResult));
    }
    const flowIrResult = validateFlowIr(dto.flowIr);
    if (!flowIrResult.valid) {
      throw new BadRequestException(toValidationErrorBody("flowIr", flowIrResult));
    }

    const canvas = canvasResult.data;
    const flowIr = flowIrResult.data;
    /* istanbul ignore next -- unreachable: `valid` true implies `data` is set */
    if (!canvas || !flowIr) {
      throw new Error("Validator reported valid but returned no data");
    }

    const pluginDefs = this.plugins.catalogDefinitions();
    const extraKnownTypes = this.plugins.catalogTypeSet();

    // 2b. Per-node provider-config validation (design.md §7/§8). Runs AFTER
    //     validateFlowIr passes (so flowIr.nodes/schemaVersion are real) and
    //     BEFORE anything touches the database. An unknown FlowNode.type or a
    //     config that fails its provider-contracts validator is a 400 naming
    //     the offending node.id — nothing persists on either failure.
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
        toValidationErrorBody(`flowIr.nodes[${violation.nodeId}].config`, violation.result, violation.nodeId),
      );
    }

    // 3. The server allocates the patch while the bot row is locked, then
    // recompiles using that authoritative version. The client IR is only a
    // preview and must match the server result except for its unknown version.
    try {
      return await this.botVersionsRepository.createNextPatch({
        botId,
        schemaVersion: canvas.schemaVersion,
        canvas,
        compile: (version) => {
          let compiled: FlowIr;
          try {
            compiled = compileCanvas(canvas, {
              flowId: flowIr.flowId,
              version,
              registry: createDefaultNodeRegistry(pluginDefs),
            });
          } catch (error) {
            if (error instanceof CanvasCompilerError) {
              throw new BadRequestException({ message: error.message, nodeId: error.nodeId, edgeId: error.edgeId });
            }
            throw error;
          }
          const serverViolation = findNodeConfigViolation(compiled, { extraKnownTypes });
          if (serverViolation) {
            throw new BadRequestException({ message: "Compiled FlowIR has invalid provider configuration", nodeId: serverViolation.nodeId });
          }
          if (!flowIrStructurallyEqual(flowIr, compiled)) {
            throw new BadRequestException({ message: "flowIr does not match the server Canvas compilation" });
          }
          return compiled;
        },
      });
    } catch (error) {
      // unique(bot_id, version) violation -> 409, not a 500.
      if (isUniqueViolation(error)) {
        throw new ConflictException("Could not allocate a unique version for this bot");
      }
      throw error;
    }
  }

  /**
   * Builds a validated ZIP of the four canonical bundle documents for an
   * org-owned BotVersion. Manifest/variables are re-derived server-side so
   * the export never trusts stale client claims and never embeds secrets.
   */
  async export(organizationId: string, botId: string, version: string): Promise<Uint8Array> {
    const botVersion = await this.findOne(organizationId, botId, version);
    const bot = await this.botsRepository.findOne(organizationId, botId);
    if (!bot) {
      throw new NotFoundException("Bot not found");
    }

    try {
      const docs = buildBundleDocuments(botVersion.canvas, botVersion.flowIr, {
        botId: bot.id,
        name: bot.name,
        version: botVersion.version,
      });
      return serializeBundleZip(docs);
    } catch (error) {
      if (error instanceof BundleValidationError) {
        throw new BadRequestException(toBundleErrorBody(error));
      }
      throw error;
    }
  }

  /**
   * Builds a full standalone deploy pack (bundle/ + docker-compose.yml +
   * .env.example + README + input.example.json) for an org-owned
   * BotVersion — everything an operator needs to run `docker compose up`
   * against `apps/standalone-runtime` with no Control Plane, no Studio, no
   * database (ADR-0002 export-first). Reuses the same server-derived,
   * secret-free bundle documents as `export()`; only the wrapping archive
   * differs.
   */
  async exportDeployPack(organizationId: string, botId: string, version: string): Promise<Uint8Array> {
    const botVersion = await this.findOne(organizationId, botId, version);
    const bot = await this.botsRepository.findOne(organizationId, botId);
    if (!bot) {
      throw new NotFoundException("Bot not found");
    }

    try {
      const docs = buildBundleDocuments(botVersion.canvas, botVersion.flowIr, {
        botId: bot.id,
        name: bot.name,
        version: botVersion.version,
      });
      return serializeDeployPackZip(docs);
    } catch (error) {
      if (error instanceof BundleValidationError) {
        throw new BadRequestException(toBundleErrorBody(error));
      }
      throw error;
    }
  }

  /**
   * Fail-closed import: parse ZIP allowlist/schemas/secrets, then reuse
   * `create()` so Canvas is recompiled, FlowIR is compared normalized, and
   * only then `createNextPatch` allocates an immutable new version.
   */
  async importBundle(organizationId: string, botId: string, zipBytes: Uint8Array | Buffer): Promise<BotVersion> {
    await this.assertBotInOrg(organizationId, botId);

    let docs;
    try {
      docs = parseBundleZip(zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes));
    } catch (error) {
      if (error instanceof BundleValidationError) {
        throw new BadRequestException(toBundleErrorBody(error));
      }
      throw error;
    }

    return this.create(organizationId, botId, {
      canvas: docs.canvas as unknown as Record<string, unknown>,
      flowIr: docs.flowIr as unknown as Record<string, unknown>,
    });
  }

  /**
   * Proxies a run request to `runtime-api` for a specific, org-owned
   * BotVersion. NEVER writes/mutates any BotVersion row — `findOne` is a
   * read, and `RuntimeClientService.run()` is a pure outbound HTTP call.
   * See design.md §11.
   */
  async run(
    organizationId: string,
    botId: string,
    version: string,
    dto: RunBotVersionDto,
    traceparent: string,
  ): Promise<RunResult> {
    // Reuses the existing org-scoped lookup verbatim: a version in another
    // organization 404s here, before any network call is made.
    const botVersion = await this.findOne(organizationId, botId, version);
    const secretOverlay = await this.organizationSecrets.buildSecretOverlay(organizationId);

    const runRequest: RunRequest = {
      schemaVersion: SCHEMA_VERSION,
      flowId: botVersion.flowIr.flowId, // per the proposal: derived from the IR
      version: botVersion.version, // == flowIr.version, enforced at create()
      input: {
        text: dto.input.text,
        ...(dto.input.attachments?.length
          ? { attachments: dto.input.attachments.map((item) => ({ ...item })) }
          : {}),
      },
      variables: dto.variables ?? {},
      // See design.md §9: FlowIr is an INTERFACE, and TS grants implicit index
      // signatures only to type aliases / object literals — so this assignment
      // needs one localized assertion. Sound in fact: FlowIr's runtime shape is
      // plain JSON, and runtime-api re-validates it with validate_flow_ir().
      // Deviation from design's literal snippet: a single `as NonNullable<...>`
      // is rejected by TS2352 ("neither type sufficiently overlaps") because
      // `FlowIr`'s named fields don't structurally overlap with an index
      // signature type — verified by actually building, not assumed. `as
      // unknown as ...` is the standard, deliberate escape hatch for an
      // assertion TS can't otherwise verify but IS sound at runtime.
      flowIr: botVersion.flowIr as unknown as NonNullable<RunRequest["flowIr"]>,
      // Ajv sees a present-but-undefined property as PRESENT and fails its
      // minLength check. Spread conditionally — do NOT write `sessionId: dto.sessionId`.
      ...(dto.sessionId ? { sessionId: dto.sessionId } : {}),
      // Internal CP→runtime hop only; never populated from Studio's body.
      ...(Object.keys(secretOverlay).length > 0 ? { secretOverlay } : {}),
    };

    const validation = validateRunRequest(runRequest);
    if (!validation.valid) {
      throw new BadRequestException(toValidationErrorBody("runRequest", validation));
    }
    return this.runtimeClient.run(runRequest, traceparent);
  }

  private async assertBotInOrg(organizationId: string, botId: string): Promise<void> {
    const bot = await this.botsRepository.findOne(organizationId, botId);
    if (!bot) {
      throw new NotFoundException("Bot not found");
    }
  }
}

/** Strip version and compare with key-sorted JSON so Postgres jsonb reorderings do not false-fail. */
function flowIrStructurallyEqual(a: FlowIr, b: FlowIr): boolean {
  const { version: _a, ...left } = a;
  const { version: _b, ...right } = b;
  return stableStringify(left) === stableStringify(right);
}

function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, sortKeysDeep((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}
