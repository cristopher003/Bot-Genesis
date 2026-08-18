import { validateCanvas } from "@bot-genesis/flow-schema";
import { count, eq } from "drizzle-orm";

import { botVersions } from "../../src/database/schema/index.js";

import {
  createHarness,
  seedOrg,
  truncateAll,
  validCanvas,
  validFlowIr,
  type Harness,
  type SeededOrg,
} from "./harness.js";

describe("BotVersion JSONB flow-schema validation at write time (real Postgres)", () => {
  let h: Harness;
  let org: SeededOrg;
  let botId: string;

  beforeAll(async () => {
    h = await createHarness();
  }, 30_000);

  afterAll(async () => {
    await h.app.close();
  });

  beforeEach(async () => {
    await truncateAll(h.db);
    org = await seedOrg(h, "validation");
    const project = (await h.http.post("/projects").set(org.auth).send({ name: "Validation Project" }).expect(201))
      .body as { id: string };
    const bot = (
      await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Validation Bot" }).expect(201)
    ).body as { id: string };
    botId = bot.id;
  });

  it("rejects an invalid canvas with 400 + real Ajv instancePaths, and persists NOTHING", async () => {
    const res = await h.http
      .post(`/bots/${botId}/versions`)
      .set(org.auth)
      .send({ canvas: { bogus: true }, flowIr: validFlowIr() })
      .expect(400);

    expect(res.body.field).toBe("canvas");
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details.length).toBeGreaterThan(0);
    expect(res.body.details[0]).toHaveProperty("instancePath");
    expect(res.body.details[0]).toHaveProperty("keyword");

    const [{ value: total }] = await h.db
      .select({ value: count() })
      .from(botVersions)
      .where(eq(botVersions.botId, botId));
    expect(total).toBe(0);
  });

  it("rejects an invalid flowIr with 400 + real Ajv instancePaths, and persists NOTHING", async () => {
    const res = await h.http
      .post(`/bots/${botId}/versions`)
      .set(org.auth)
      .send({ canvas: validCanvas(), flowIr: { bogus: true } })
      .expect(400);

    expect(res.body.field).toBe("flowIr");
    expect(res.body.details.length).toBeGreaterThan(0);

    const [{ value: total }] = await h.db
      .select({ value: count() })
      .from(botVersions)
      .where(eq(botVersions.botId, botId));
    expect(total).toBe(0);
  });

    it("rejects a FlowIR preview divergent from the Canvas compilation", async () => {
    await h.http
      .post(`/bots/${botId}/versions`)
      .set(org.auth)
      .send({ canvas: validCanvas(), flowIr: { ...validFlowIr("0.1.0"), nodes: [] } })
      .expect(400);

    const [{ value: total }] = await h.db
      .select({ value: count() })
      .from(botVersions)
      .where(eq(botVersions.botId, botId));
    expect(total).toBe(0);
  });

  it("persists a valid payload with schema_version DERIVED as '2026-01', and the stored JSONB round-trips through validateCanvas as still-valid", async () => {
    const res = await h.http
      .post(`/bots/${botId}/versions`)
      .set(org.auth)
      .send({ canvas: validCanvas(), flowIr: validFlowIr("0.1.0") })
      .expect(201);

    expect(res.body.schemaVersion).toBe("2026-01");

    const [row] = await h.db.select().from(botVersions).where(eq(botVersions.botId, botId));
    expect(row).toBeDefined();
    expect(row?.schemaVersion).toBe("2026-01");

    // Round-trip: the JSONB stored in Postgres, read back through Drizzle,
    // still passes the SAME real Ajv validator used at write time.
    const revalidated = validateCanvas(row?.canvas);
    expect(revalidated.valid).toBe(true);
  });

  describe("per-node provider-config validation (design.md §7/§8)", () => {
    it("rejects a malformed llm node config with 400 naming node.id, and persists NOTHING (real re-read)", async () => {
      const flowIr = {
        ...validFlowIr(),
        nodes: [
          { id: "n1", type: "chat_input", config: {}, outputs: ["text"] },
          { id: "n2", type: "llm", config: { provider: "openai" }, inputs: ["text"] }, // missing model
        ],
      };

      const res = await h.http
        .post(`/bots/${botId}/versions`)
        .set(org.auth)
        .send({ canvas: validCanvas(), flowIr })
        .expect(400);

      expect(res.body.nodeId).toBe("n2");

      const [{ value: total }] = await h.db
        .select({ value: count() })
        .from(botVersions)
        .where(eq(botVersions.botId, botId));
      expect(total).toBe(0);
    });

    it("rejects malformed stt/tts/http_tool node configs with 400 naming node.id, and persists nothing", async () => {
      const cases = [
        { type: "stt", config: {} }, // missing required "provider"
        { type: "tts", config: { provider: "openai", voice: "alloy" } }, // missing required "model"
        { type: "http_tool", config: { method: "GET" } }, // missing required "url"
      ];

      for (const { type, config } of cases) {
        const flowIr = {
          ...validFlowIr(),
          nodes: [
            { id: "n1", type: "chat_input", config: {}, outputs: ["text"] },
            { id: "n2", type, config, inputs: ["text"] },
          ],
        };

        const res = await h.http
          .post(`/bots/${botId}/versions`)
          .set(org.auth)
          .send({ canvas: validCanvas(), flowIr })
          .expect(400);

        expect(res.body.nodeId).toBe("n2");
      }

      const [{ value: total }] = await h.db
        .select({ value: count() })
        .from(botVersions)
        .where(eq(botVersions.botId, botId));
      expect(total).toBe(0);
    });

    it("skips config validation for chat_input/chat_output nodes with arbitrary config, and persists successfully", async () => {
      const flowIr = {
        ...validFlowIr(),
        nodes: [
          { id: "n1", type: "chat_input", config: { anything: "goes" }, inputs: [], outputs: ["text"] },
          { id: "n2", type: "chat_output", config: {}, inputs: ["response"], outputs: [] },
        ],
      };

      await h.http
        .post(`/bots/${botId}/versions`)
        .set(org.auth)
        .send({
          canvas: {
            ...validCanvas(),
            nodes: [
              { id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: { anything: "goes" } },
              { id: "n2", type: "chat_output", position: { x: 200, y: 0 }, data: {} },
            ],
          },
          flowIr,
        })
        .expect(201);

      const [{ value: total }] = await h.db
        .select({ value: count() })
        .from(botVersions)
        .where(eq(botVersions.botId, botId));
      expect(total).toBe(1);
    });

    it("rejects an unknown FlowNode.type with 400, and persists nothing", async () => {
      const flowIr = {
        ...validFlowIr(),
        nodes: [{ id: "n1", type: "definitely_not_a_real_node_type", config: {} }],
      };

      await h.http
        .post(`/bots/${botId}/versions`)
        .set(org.auth)
        .send({ canvas: validCanvas(), flowIr })
        .expect(400);

      const [{ value: total }] = await h.db
        .select({ value: count() })
        .from(botVersions)
        .where(eq(botVersions.botId, botId));
      expect(total).toBe(0);
    });
  });
});
