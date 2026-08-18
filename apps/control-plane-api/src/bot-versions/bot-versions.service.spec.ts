import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { buildBundleDocuments, serializeBundleZip } from "@bot-genesis/export-import";
import type { Bot, BotVersion, PageResult, RunResult } from "@bot-genesis/shared-types";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { mockFn, type AnyMock } from "../../test/mock-fn.js";
import { BotsRepository } from "../bots/bots.repository.js";
import { OrganizationSecretsService } from "../organization-secrets/organization-secrets.service.js";
import { PluginsService } from "../plugins/plugins.service.js";
import { BotVersionsRepository } from "./bot-versions.repository.js";
import { BotVersionsService } from "./bot-versions.service.js";
import { RuntimeClientService } from "./runtime-client.service.js";

/**
 * Real, valid fixtures — same shape as flow-schema's own test/validators.test.ts
 * (`canvas.schemaVersion`/`flowIr.schemaVersion` = "2026-01"). `validateCanvas`/
 * `validateFlowIr` are exercised for REAL (not mocked): they are pure functions,
 * so this is the cheapest possible way to prove the gating pipeline actually
 * calls the real Ajv validators, not a stand-in.
 */
const VALID_CANVAS = {
  schemaVersion: "2026-01",
  canvasId: "c1",
  nodes: [
    { id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
    { id: "n2", type: "chat_output", position: { x: 200, y: 0 }, data: {} },
  ],
  edges: [{ id: "n1-n2", source: "n1", sourceHandle: "text", target: "n2", targetHandle: "response" }],
};

const VALID_FLOW_IR = {
  schemaVersion: "2026-01",
  flowId: "bot-001",
  version: "0.1.0",
  nodes: [
    { id: "n1", type: "chat_input", config: {}, inputs: [], outputs: ["text"] },
    { id: "n2", type: "chat_output", config: {}, inputs: ["response"], outputs: [] },
  ],
  edges: [{ from: { node: "n1", port: "text" }, to: { node: "n2", port: "response" } }],
};

const INVALID_CANVAS = { bogus: true };
const INVALID_FLOW_IR = { bogus: true };

describe("BotVersionsService", () => {
  let service: BotVersionsService;
  let botVersionsRepository: { findMany: AnyMock; findOneByVersion: AnyMock; createNextPatch: AnyMock };
  let botsRepository: { findOne: AnyMock };
  let runtimeClient: { run: AnyMock };

  const bot: Bot = {
    id: "bot-1",
    projectId: "project-1",
    name: "Support Bot",
    description: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  const persistedVersion: BotVersion = {
    id: "version-1",
    botId: "bot-1",
    version: "0.1.0",
    schemaVersion: "2026-01",
    canvas: VALID_CANVAS as unknown as BotVersion["canvas"],
    flowIr: VALID_FLOW_IR as unknown as BotVersion["flowIr"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  beforeEach(async () => {
    botVersionsRepository = {
      findMany: mockFn(),
      findOneByVersion: mockFn(),
      createNextPatch: mockFn(),
    };
    botsRepository = { findOne: mockFn() };
    runtimeClient = { run: mockFn() };
    const organizationSecrets = {
      buildSecretOverlay: mockFn().mockResolvedValue({}),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        BotVersionsService,
        { provide: BotVersionsRepository, useValue: botVersionsRepository },
        { provide: BotsRepository, useValue: botsRepository },
        { provide: RuntimeClientService, useValue: runtimeClient },
        { provide: OrganizationSecretsService, useValue: organizationSecrets },
        {
          provide: PluginsService,
          useValue: {
            catalogDefinitions: () => [],
            catalogTypeSet: () => new Set(),
            listCatalog: () => [],
          },
        },
      ],
    }).compile();

    service = moduleRef.get(BotVersionsService);
  });

  describe("create", () => {
    it("404s when the parent bot is not visible to the caller's org, and never touches the version repository", async () => {
      botsRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create("org-B", "org-A-bot", { version: "0.1.0", canvas: VALID_CANVAS, flowIr: VALID_FLOW_IR }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });

    it("rejects an invalid canvas with 400 and NEVER calls repository.create (persists nothing)", async () => {
      botsRepository.findOne.mockResolvedValue(bot);

      await expect(
        service.create("org-1", "bot-1", { version: "0.1.0", canvas: INVALID_CANVAS, flowIr: VALID_FLOW_IR }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });

    it("rejects an invalid flowIr with 400 and NEVER calls repository.create (persists nothing)", async () => {
      botsRepository.findOne.mockResolvedValue(bot);

      await expect(
        service.create("org-1", "bot-1", { version: "0.1.0", canvas: VALID_CANVAS, flowIr: INVALID_FLOW_IR }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });

    it("rejects a FlowIR preview that diverges from the server Canvas compilation", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.createNextPatch.mockImplementation(async (input) => input.compile("0.1.0"));

      await expect(
        service.create("org-1", "bot-1", {
          canvas: VALID_CANVAS,
          flowIr: { ...VALID_FLOW_IR, nodes: [{ ...VALID_FLOW_IR.nodes[0], outputs: [] }, VALID_FLOW_IR.nodes[1]] },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(botVersionsRepository.createNextPatch).toHaveBeenCalled();
    });

    it("persists a valid payload with schemaVersion DERIVED from canvas.schemaVersion (never client-supplied)", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.createNextPatch.mockResolvedValue(persistedVersion);

      const result = await service.create("org-1", "bot-1", {
        canvas: VALID_CANVAS,
        flowIr: VALID_FLOW_IR,
      });

      expect(botVersionsRepository.createNextPatch).toHaveBeenCalledWith(expect.objectContaining({
        botId: "bot-1",
        schemaVersion: "2026-01",
        canvas: VALID_CANVAS,
      }));
      expect(result).toBe(persistedVersion);
    });

    it("maps a unique(bot_id, version) violation (23505) to ConflictException (409), not a 500", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.createNextPatch.mockRejectedValue({ code: "23505" });

      await expect(
        service.create("org-1", "bot-1", { canvas: VALID_CANVAS, flowIr: VALID_FLOW_IR }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it("rejects a malformed llm node config with 400 naming the offending node.id, and persists nothing", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      const flowIr = {
        ...VALID_FLOW_IR,
        nodes: [
          { id: "n1", type: "chat_input", config: {}, outputs: ["text"] },
          { id: "n2", type: "llm", config: { provider: "openai" }, inputs: ["text"] }, // missing model
        ],
      };

      const error = await service
        .create("org-1", "bot-1", { version: "0.1.0", canvas: VALID_CANVAS, flowIr })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({ nodeId: "n2" });
      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });

    it("rejects a malformed stt/tts/http_tool node config with 400 naming the node.id, and persists nothing", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      const flowIr = {
        ...VALID_FLOW_IR,
        nodes: [
          { id: "n1", type: "chat_input", config: {}, outputs: ["text"] },
          { id: "n2", type: "tts", config: { provider: "openai", voice: "alloy" }, inputs: ["text"] }, // missing model
        ],
      };

      const error = await service
        .create("org-1", "bot-1", { version: "0.1.0", canvas: VALID_CANVAS, flowIr })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({ nodeId: "n2" });
      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });

    it("skips provider-config validation for chat_input/chat_output nodes and persists a valid payload", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.createNextPatch.mockImplementation(async (input) => {
        input.compile("0.1.0");
        return persistedVersion;
      });
      const flowIr = {
        ...VALID_FLOW_IR,
        nodes: [
          { id: "n1", type: "chat_input", config: { arbitrary: "stuff" }, inputs: [], outputs: ["text"] },
          { id: "n2", type: "chat_output", config: {}, inputs: ["response"], outputs: [] },
        ],
      };

      await service.create("org-1", "bot-1", {
        canvas: { ...VALID_CANVAS, nodes: [{ ...VALID_CANVAS.nodes[0], data: { arbitrary: "stuff" } }, VALID_CANVAS.nodes[1]] },
        flowIr,
      });

      expect(botVersionsRepository.createNextPatch).toHaveBeenCalled();
    });

    it("rejects an unknown node type with 400, and persists nothing", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      const flowIr = {
        ...VALID_FLOW_IR,
        nodes: [{ id: "n1", type: "not_a_real_node_type", config: {} }],
      };

      await expect(
        service.create("org-1", "bot-1", { version: "0.1.0", canvas: VALID_CANVAS, flowIr }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });
  });

  describe("findMany / findOne", () => {
    it("findMany verifies the parent bot belongs to the org before listing", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      const page: PageResult<BotVersion> = { items: [persistedVersion], page: 1, pageSize: 20, total: 1 };
      botVersionsRepository.findMany.mockResolvedValue(page);

      const result = await service.findMany("org-1", "bot-1", { page: 1, pageSize: 20 });

      expect(botsRepository.findOne).toHaveBeenCalledWith("org-1", "bot-1");
      expect(result).toBe(page);
    });

    it("findMany 404s when the bot belongs to another org", async () => {
      botsRepository.findOne.mockResolvedValue(null);

      await expect(service.findMany("org-B", "org-A-bot", { page: 1, pageSize: 20 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it("findOne 404s when the version does not exist for this bot/org", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.findOneByVersion.mockResolvedValue(null);

      await expect(service.findOne("org-1", "bot-1", "9.9.9")).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("run", () => {
    const runResult: RunResult = {
      schemaVersion: "2026-01",
      sessionId: "11111111-1111-1111-1111-111111111111",
      status: "success",
      output: { text: "hola desde el bot" },
      traceId: "463d8ff6055c7476616edad29fb4df28",
    };

    it("404s cross-org, before any call to the runtime client", async () => {
      botsRepository.findOne.mockResolvedValue(null);

      await expect(
        service.run("org-B", "org-A-bot", "0.1.0", { input: { text: "hola" } }, "00-aa-bb-01"),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(runtimeClient.run).not.toHaveBeenCalled();
    });

    it("builds a RunRequest with flowId derived from flowIr.flowId and delegates to RuntimeClientService", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.findOneByVersion.mockResolvedValue(persistedVersion);
      runtimeClient.run.mockResolvedValue(runResult);

      const result = await service.run(
        "org-1",
        "bot-1",
        "0.1.0",
        { input: { text: "hola" } },
        "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
      );

      expect(runtimeClient.run).toHaveBeenCalledTimes(1);
      const [runRequest, traceparent] = runtimeClient.run.mock.calls[0] as [
        { flowId: string; version: string; sessionId?: string },
        string,
      ];
      expect(runRequest.flowId).toBe(VALID_FLOW_IR.flowId);
      expect(runRequest.version).toBe(persistedVersion.version);
      expect(runRequest.sessionId).toBeUndefined();
      expect(traceparent).toBe("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");
      expect(result).toBe(runResult);
    });

    it("does not persist/mutate anything — never touches botVersionsRepository.create", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.findOneByVersion.mockResolvedValue(persistedVersion);
      runtimeClient.run.mockResolvedValue(runResult);

      await service.run("org-1", "bot-1", "0.1.0", { input: { text: "hola" } }, "00-aa-bb-01");

      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });

    it("spreads sessionId only when supplied by the caller (never sends an undefined property)", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.findOneByVersion.mockResolvedValue(persistedVersion);
      runtimeClient.run.mockResolvedValue(runResult);

      await service.run(
        "org-1",
        "bot-1",
        "0.1.0",
        { input: { text: "hola" }, sessionId: "caller-session-1" },
        "00-aa-bb-01",
      );

      const [runRequest] = runtimeClient.run.mock.calls[0] as [{ sessionId?: string }];
      expect(runRequest.sessionId).toBe("caller-session-1");
    });
  });

  describe("export / importBundle", () => {
    it("export 404s for cross-org bots and never builds a zip", async () => {
      botsRepository.findOne.mockResolvedValue(null);
      await expect(service.export("org-B", "org-A-bot", "0.1.0")).rejects.toBeInstanceOf(NotFoundException);
    });

    it("export returns a ZIP built from the org-owned version", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.findOneByVersion.mockResolvedValue(persistedVersion);

      const zip = await service.export("org-1", "bot-1", "0.1.0");
      expect(zip.byteLength).toBeGreaterThan(0);
      // ZIP local file header magic
      expect(zip[0]).toBe(0x50);
      expect(zip[1]).toBe(0x4b);
    });

    it("exportDeployPack 404s for cross-org bots and never builds a pack", async () => {
      botsRepository.findOne.mockResolvedValue(null);
      await expect(service.exportDeployPack("org-B", "org-A-bot", "0.1.0")).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it("exportDeployPack returns a ZIP with bundle/ + docker-compose.yml + .env.example + README + input.example.json", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.findOneByVersion.mockResolvedValue(persistedVersion);

      const zip = await service.exportDeployPack("org-1", "bot-1", "0.1.0");
      expect(zip.byteLength).toBeGreaterThan(0);
      expect(zip[0]).toBe(0x50);
      expect(zip[1]).toBe(0x4b);

      const entries = unzipSync(zip);
      expect(Object.keys(entries).sort()).toEqual(
        [
          "bundle/canvas.json",
          "bundle/flow.ir.json",
          "bundle/manifest.json",
          "bundle/variables.schema.json",
          "docker-compose.yml",
          ".env.example",
          "README.md",
          "input.example.json",
        ].sort(),
      );
      const compose = strFromU8(entries["docker-compose.yml"]!);
      expect(compose).toContain('"serve", "/bundle", "--host", "0.0.0.0", "--port", "8080"');
      const manifest = JSON.parse(strFromU8(entries["bundle/manifest.json"]!)) as { botId: string };
      expect(manifest.botId).toBe("bot-1");
    });

    it("importBundle creates a new immutable version via createNextPatch", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      const imported: BotVersion = { ...persistedVersion, id: "version-2", version: "0.1.1" };
      botVersionsRepository.createNextPatch.mockImplementation(async (input) => {
        input.compile("0.1.1");
        return imported;
      });

      const docs = buildBundleDocuments(
        VALID_CANVAS as BotVersion["canvas"],
        VALID_FLOW_IR as BotVersion["flowIr"],
        { botId: "bot-1", name: "Support Bot", version: "0.1.0" },
      );
      const zip = serializeBundleZip(docs);
      const result = await service.importBundle("org-1", "bot-1", zip);

      expect(result.version).toBe("0.1.1");
      expect(botVersionsRepository.createNextPatch).toHaveBeenCalledTimes(1);
    });

    it("importBundle 400s on secret values and never persists", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      const docs = buildBundleDocuments(
        VALID_CANVAS as BotVersion["canvas"],
        VALID_FLOW_IR as BotVersion["flowIr"],
        { botId: "bot-1", name: "Support Bot", version: "0.1.0" },
      );
      const dirtyFlow = {
        ...docs.flowIr,
        nodes: [
          ...docs.flowIr.nodes,
          {
            id: "evil",
            type: "llm",
            config: {
              schemaVersion: "2026-01",
              provider: "openai",
              model: "gpt-4.1",
              apiKey: "sk-leaked",
            },
          },
        ],
      };
      const files = {
        "canvas.json": JSON.stringify(docs.canvas),
        "flow.ir.json": JSON.stringify(dirtyFlow),
        "manifest.json": JSON.stringify(docs.manifest),
        "variables.schema.json": JSON.stringify(docs.variables),
      };
      const input: Record<string, Uint8Array> = {};
      for (const [name, text] of Object.entries(files)) input[name] = strToU8(text);
      const zip = zipSync(input);

      await expect(service.importBundle("org-1", "bot-1", zip)).rejects.toBeInstanceOf(BadRequestException);
      expect(botVersionsRepository.createNextPatch).not.toHaveBeenCalled();
    });

    it("importBundle 400s when FlowIR diverges from Canvas recompilation and persists nothing", async () => {
      botsRepository.findOne.mockResolvedValue(bot);
      botVersionsRepository.createNextPatch.mockImplementation(async (input) => input.compile("0.1.1"));

      const divergentFlow = {
        ...VALID_FLOW_IR,
        nodes: [{ ...VALID_FLOW_IR.nodes[0], outputs: [] }, VALID_FLOW_IR.nodes[1]],
      };
      const docs = buildBundleDocuments(
        VALID_CANVAS as BotVersion["canvas"],
        VALID_FLOW_IR as BotVersion["flowIr"],
        { botId: "bot-1", name: "Support Bot", version: "0.1.0" },
      );
      const files = {
        "canvas.json": JSON.stringify(docs.canvas),
        "flow.ir.json": JSON.stringify(divergentFlow),
        "manifest.json": JSON.stringify(docs.manifest),
        "variables.schema.json": JSON.stringify(docs.variables),
      };
      const input: Record<string, Uint8Array> = {};
      for (const [name, text] of Object.entries(files)) input[name] = strToU8(text);

      await expect(service.importBundle("org-1", "bot-1", zipSync(input))).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
