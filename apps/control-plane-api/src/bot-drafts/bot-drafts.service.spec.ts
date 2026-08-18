import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";

import { mockFn, type AnyMock } from "../../test/mock-fn.js";
import { BotVersionsService } from "../bot-versions/bot-versions.service.js";
import { RuntimeClientService } from "../bot-versions/runtime-client.service.js";
import { BotsRepository } from "../bots/bots.repository.js";
import { OrganizationSecretsService } from "../organization-secrets/organization-secrets.service.js";
import { PluginsService } from "../plugins/plugins.service.js";
import { BotDraftsRepository } from "./bot-drafts.repository.js";
import { BotDraftsService } from "./bot-drafts.service.js";

const canvas = {
  schemaVersion: "2026-01",
  canvasId: "draft-canvas",
  nodes: [
    { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
    { id: "output", type: "chat_output", position: { x: 100, y: 0 }, data: {} },
  ],
  edges: [{ id: "edge", source: "input", sourceHandle: "text", target: "output", targetHandle: "response" }],
};

describe("BotDraftsService", () => {
  let service: BotDraftsService;
  let drafts: { findOne: AnyMock; upsert: AnyMock };
  let bots: { findOne: AnyMock };
  let runtime: { run: AnyMock; listWaitingSessions: AnyMock };
  let secrets: { buildSecretOverlay: AnyMock };
  let versions: { create: AnyMock };

  beforeEach(async () => {
    drafts = { findOne: mockFn(), upsert: mockFn() };
    bots = { findOne: mockFn().mockResolvedValue({ id: "bot-1" }) };
    runtime = { run: mockFn(), listWaitingSessions: mockFn() };
    secrets = { buildSecretOverlay: mockFn().mockResolvedValue({ OPENAI_API_KEY: "secret" }) };
    versions = { create: mockFn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BotDraftsService,
        { provide: BotDraftsRepository, useValue: drafts },
        { provide: BotsRepository, useValue: bots },
        { provide: RuntimeClientService, useValue: runtime },
        { provide: OrganizationSecretsService, useValue: secrets },
        { provide: BotVersionsService, useValue: versions },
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
    service = module.get(BotDraftsService);
  });

  it("upserts one validated, server-compilable Canvas", async () => {
    drafts.upsert.mockResolvedValue({ id: "draft-1", canvas });
    await service.upsert("org-1", "bot-1", { canvas });
    expect(drafts.upsert).toHaveBeenCalledWith("bot-1", canvas);
  });

  it("rejects an invalid Canvas without persistence", async () => {
    await expect(service.upsert("org-1", "bot-1", { canvas: { invalid: true } })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(drafts.upsert).not.toHaveBeenCalled();
  });

  it("404s cross-org before reading or writing a draft", async () => {
    bots.findOne.mockResolvedValue(null);
    await expect(service.findOne("other-org", "bot-1")).rejects.toBeInstanceOf(NotFoundException);
    expect(drafts.findOne).not.toHaveBeenCalled();
  });

  it("runs the compiled draft with vault secretOverlay and never creates a BotVersion", async () => {
    drafts.findOne.mockResolvedValue({ id: "draft-1", canvas });
    runtime.run.mockResolvedValue({ schemaVersion: "2026-01", sessionId: "s1", status: "success" });
    await service.run("org-1", "bot-1", { input: { text: "hola" } }, "00-aa-bb-01");
    expect(runtime.run).toHaveBeenCalledWith(
      expect.objectContaining({
        flowId: "bot-1",
        version: "0.0.0",
        secretOverlay: { OPENAI_API_KEY: "secret" },
      }),
      "00-aa-bb-01",
    );
    expect(versions.create).not.toHaveBeenCalled();
  });

  it("forwards playground attachments into the RunRequest input", async () => {
    drafts.findOne.mockResolvedValue({ id: "draft-1", canvas });
    runtime.run.mockResolvedValue({ schemaVersion: "2026-01", sessionId: "s1", status: "success" });
    await service.run(
      "org-1",
      "bot-1",
      {
        input: {
          text: "cv.pdf",
          attachments: [
            {
              id: "play-1",
              mimeType: "application/pdf",
              filename: "cv.pdf",
              sizeBytes: 12,
              source: "inline",
            },
          ],
        },
        sessionId: "sess-1",
      },
      "00-aa-bb-01",
    );
    expect(runtime.run).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "sess-1",
        input: expect.objectContaining({
          text: "cv.pdf",
          attachments: [
            expect.objectContaining({
              id: "play-1",
              mimeType: "application/pdf",
              filename: "cv.pdf",
            }),
          ],
        }),
      }),
      "00-aa-bb-01",
    );
  });

  it("publishes through the immutable BotVersionsService only on explicit request", async () => {
    drafts.findOne.mockResolvedValue({ id: "draft-1", canvas });
    versions.create.mockResolvedValue({ id: "version-1", version: "0.0.0" });
    await service.publish("org-1", "bot-1");
    expect(versions.create).toHaveBeenCalledWith(
      "org-1",
      "bot-1",
      expect.objectContaining({ canvas, flowIr: expect.objectContaining({ flowId: "bot-1", version: "0.0.0" }) }),
    );
  });

  it("lists waiting sessions with draft scope botId:0.0.0", async () => {
    runtime.listWaitingSessions.mockResolvedValue({
      items: [{ sessionId: "s1", reason: "review", token: "t", updatedAt: 1 }],
    });
    const page = await service.listWaitingSessions("org-1", "bot-1");
    expect(runtime.listWaitingSessions).toHaveBeenCalledWith("bot-1:0.0.0");
    expect(page.items).toHaveLength(1);
  });
});
