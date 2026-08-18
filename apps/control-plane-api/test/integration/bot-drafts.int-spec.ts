import { jest } from "@jest/globals";
import { eq } from "drizzle-orm";

import { botDrafts, botVersions } from "../../src/database/schema/index.js";
import {
  createHarness,
  seedOrg,
  truncateAll,
  validCanvas,
  validVersionPayload,
  type Harness,
  type SeededOrg,
} from "./harness.js";

const VALID_RUN_RESULT = {
  schemaVersion: "2026-01",
  sessionId: "11111111-1111-1111-1111-111111111111",
  status: "success",
  output: { text: "hola desde el borrador" },
  traceId: "463d8ff6055c7476616edad29fb4df28",
};

/**
 * Real Postgres + a real org/bot row, exactly like run-proxy.int-spec.ts.
 * runtime-api is stubbed at the `global.fetch` boundary — the draft/run hop
 * proxies to the SAME runtime-api contract as a published version's run, it
 * just never persists a BotVersion.
 */
describe("Bot draft endpoints (GET/PUT draft, POST draft/run, POST draft/publish)", () => {
  let h: Harness;
  let org: SeededOrg;
  let botId: string;
  const originalFetch = global.fetch;

  beforeAll(async () => {
    h = await createHarness();
  }, 30_000);

  afterAll(async () => {
    await h.app.close();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  beforeEach(async () => {
    await truncateAll(h.db);
    org = await seedOrg(h, "drafts");
    const project = (
      await h.http.post("/projects").set(org.auth).send({ name: "Drafts Project" }).expect(201)
    ).body as { id: string };
    const bot = (
      await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Drafts Bot" }).expect(201)
    ).body as { id: string };
    botId = bot.id;
  });

  describe("GET /bots/:botId/draft", () => {
    it("401s without a bearer token", async () => {
      await h.http.get(`/bots/${botId}/draft`).expect(401);
    });

    it("returns an empty (falsy) body when no draft has been saved yet — Nest sends no content for a null return", async () => {
      const res = await h.http.get(`/bots/${botId}/draft`).set(org.auth).expect(200);
      // Nest/Express send NO body at all for a `null` controller return (not the
      // literal string "null") — control-plane-client.ts's `request()` already
      // treats a JSON-parse failure on an empty body as `undefined`, which is
      // exactly as falsy as `null` for every `draft ? ... : ...` check in Studio.
      expect(res.text).toBe("");
    });

    it("404s for a bot belonging to another organization", async () => {
      const otherOrg = await seedOrg(h, "drafts-other");
      await h.http.get(`/bots/${botId}/draft`).set(otherOrg.auth).expect(404);
    });
  });

  describe("PUT /bots/:botId/draft", () => {
    it("upserts a validated canvas and persists it (real re-read via GET)", async () => {
      const res = await h.http
        .put(`/bots/${botId}/draft`)
        .set(org.auth)
        .send({ canvas: validCanvas() })
        .expect(200);

      expect(res.body).toMatchObject({ botId, schemaVersion: "2026-01" });

      const [row] = await h.db.select().from(botDrafts).where(eq(botDrafts.botId, botId));
      expect(row).toBeDefined();

      const fetched = await h.http.get(`/bots/${botId}/draft`).set(org.auth).expect(200);
      expect(fetched.body.id).toBe(res.body.id);
    });

    it("a second PUT overwrites the same draft row (one draft per bot, never a new row)", async () => {
      await h.http.put(`/bots/${botId}/draft`).set(org.auth).send({ canvas: validCanvas() }).expect(200);
      const updatedCanvas = { ...validCanvas(), canvasId: "c1-renamed" };
      await h.http.put(`/bots/${botId}/draft`).set(org.auth).send({ canvas: updatedCanvas }).expect(200);

      const rows = await h.db.select().from(botDrafts).where(eq(botDrafts.botId, botId));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.canvas.canvasId).toBe("c1-renamed");
    });

    it("rejects an invalid canvas with 400 + real Ajv details, and persists nothing", async () => {
      const res = await h.http
        .put(`/bots/${botId}/draft`)
        .set(org.auth)
        .send({ canvas: { bogus: true } })
        .expect(400);

      expect(res.body.field).toBe("canvas");
      expect(Array.isArray(res.body.details)).toBe(true);
      expect(res.body.details.length).toBeGreaterThan(0);

      const rows = await h.db.select().from(botDrafts).where(eq(botDrafts.botId, botId));
      expect(rows).toHaveLength(0);
    });

    it("404s for a bot belonging to another organization, and persists nothing", async () => {
      const otherOrg = await seedOrg(h, "drafts-put-other");
      await h.http.put(`/bots/${botId}/draft`).set(otherOrg.auth).send({ canvas: validCanvas() }).expect(404);

      const rows = await h.db.select().from(botDrafts).where(eq(botDrafts.botId, botId));
      expect(rows).toHaveLength(0);
    });

    it("401s without a bearer token", async () => {
      await h.http.put(`/bots/${botId}/draft`).send({ canvas: validCanvas() }).expect(401);
    });
  });

  describe("POST /bots/:botId/draft/run (proxy to runtime-api, secretOverlay, never persists a BotVersion)", () => {
    beforeEach(async () => {
      await h.http.put(`/bots/${botId}/draft`).set(org.auth).send({ canvas: validCanvas() }).expect(200);
    });

    it("404s when no draft exists yet, even for the owning org", async () => {
      const bareBot = (
        await h.http
          .post("/bots")
          .set(org.auth)
          .send({ projectId: (await h.http.post("/projects").set(org.auth).send({ name: "Bare" }).expect(201)).body.id, name: "Bare Bot" })
          .expect(201)
      ).body as { id: string };

      global.fetch = jest.fn() as unknown as typeof fetch;
      await h.http.post(`/bots/${bareBot.id}/draft/run`).set(org.auth).send({ input: { text: "hola" } }).expect(404);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("200s with a real RunResult shape, compiling the draft canvas at version 0.0.0, and creates NO BotVersion row", async () => {
      global.fetch = jest.fn(
        async () => new Response(JSON.stringify(VALID_RUN_RESULT), { status: 200 }),
      ) as unknown as typeof fetch;

      const res = await h.http
        .post(`/bots/${botId}/draft/run`)
        .set(org.auth)
        .send({ input: { text: "hola" } })
        .expect(200);

      expect(res.body).toEqual(VALID_RUN_RESULT);

      const [, init] = (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
      const forwardedBody = JSON.parse(String(init.body)) as { flowId: string; version: string };
      expect(forwardedBody.flowId).toBe(botId);
      expect(forwardedBody.version).toBe("0.0.0");

      const versionRows = await h.db.select().from(botVersions).where(eq(botVersions.botId, botId));
      expect(versionRows).toHaveLength(0);
    });

    it("forwards the org's decrypted secretOverlay to runtime-api, never the ciphertext", async () => {
      await h.http
        .put("/organizations/me/secrets/OPENAI_API_KEY")
        .set(org.auth)
        .send({ value: "sk-super-secret-value" })
        .expect(200);

      global.fetch = jest.fn(
        async () => new Response(JSON.stringify(VALID_RUN_RESULT), { status: 200 }),
      ) as unknown as typeof fetch;

      await h.http.post(`/bots/${botId}/draft/run`).set(org.auth).send({ input: { text: "hola" } }).expect(200);

      const [, init] = (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
      const forwardedBody = JSON.parse(String(init.body)) as { secretOverlay?: Record<string, string> };
      expect(forwardedBody.secretOverlay).toEqual({ OPENAI_API_KEY: "sk-super-secret-value" });
    });

    it("omits secretOverlay entirely when the org has no secrets configured", async () => {
      global.fetch = jest.fn(
        async () => new Response(JSON.stringify(VALID_RUN_RESULT), { status: 200 }),
      ) as unknown as typeof fetch;

      await h.http.post(`/bots/${botId}/draft/run`).set(org.auth).send({ input: { text: "hola" } }).expect(200);

      const [, init] = (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
      const forwardedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      expect(forwardedBody).not.toHaveProperty("secretOverlay");
    });

    it("404s for a draft belonging to another organization", async () => {
      const otherOrg = await seedOrg(h, "drafts-run-other");
      global.fetch = jest.fn() as unknown as typeof fetch;
      await h.http.post(`/bots/${botId}/draft/run`).set(otherOrg.auth).send({ input: { text: "hola" } }).expect(404);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("401s without a bearer token", async () => {
      await h.http.post(`/bots/${botId}/draft/run`).send({ input: { text: "hola" } }).expect(401);
    });

    it("maps runtime-api unavailability to 502, never 500", async () => {
      global.fetch = jest.fn(async () => {
        throw new TypeError("fetch failed: connect ECONNREFUSED");
      }) as unknown as typeof fetch;

      await h.http.post(`/bots/${botId}/draft/run`).set(org.auth).send({ input: { text: "hola" } }).expect(502);
    });
  });

  describe("POST /bots/:botId/draft/publish (creates an immutable BotVersion via createNextPatch)", () => {
    it("404s when no draft exists yet", async () => {
      await h.http.post(`/bots/${botId}/draft/publish`).set(org.auth).expect(404);
    });

    it("publishes the draft canvas as BotVersion 0.0.0 when the bot has no prior versions", async () => {
      await h.http.put(`/bots/${botId}/draft`).set(org.auth).send({ canvas: validCanvas() }).expect(200);

      const res = await h.http.post(`/bots/${botId}/draft/publish`).set(org.auth).expect(201);

      expect(res.body).toMatchObject({ botId, version: "0.0.0", schemaVersion: "2026-01" });
      const rows = await h.db.select().from(botVersions).where(eq(botVersions.botId, botId));
      expect(rows).toHaveLength(1);
    });

    it("allocates the next patch after existing published versions, and the draft survives publish for further iteration", async () => {
      await h.http.post(`/bots/${botId}/versions`).set(org.auth).send(validVersionPayload("1.0.0")).expect(201);
      await h.http.put(`/bots/${botId}/draft`).set(org.auth).send({ canvas: validCanvas() }).expect(200);

      const res = await h.http.post(`/bots/${botId}/draft/publish`).set(org.auth).expect(201);
      expect(res.body.version).toBe("0.0.1");

      const rows = await h.db.select().from(botVersions).where(eq(botVersions.botId, botId));
      expect(rows).toHaveLength(2);

      // Publishing never deletes/mutates the working draft row.
      const draftRows = await h.db.select().from(botDrafts).where(eq(botDrafts.botId, botId));
      expect(draftRows).toHaveLength(1);
    });

    it("404s for a draft belonging to another organization, and persists nothing", async () => {
      await h.http.put(`/bots/${botId}/draft`).set(org.auth).send({ canvas: validCanvas() }).expect(200);
      const otherOrg = await seedOrg(h, "drafts-publish-other");

      await h.http.post(`/bots/${botId}/draft/publish`).set(otherOrg.auth).expect(404);

      const rows = await h.db.select().from(botVersions).where(eq(botVersions.botId, botId));
      expect(rows).toHaveLength(0);
    });

    it("401s without a bearer token", async () => {
      await h.http.post(`/bots/${botId}/draft/publish`).expect(401);
    });
  });
});
