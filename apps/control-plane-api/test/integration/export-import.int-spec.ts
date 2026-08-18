import { count, eq } from "drizzle-orm";
import { unzipSync, strFromU8 } from "fflate";

import { botVersions } from "../../src/database/schema/index.js";

import {
  createHarness,
  seedOrg,
  truncateAll,
  validVersionPayload,
  type Harness,
  type SeededOrg,
} from "./harness.js";

describe("BotVersion export/import bundle (real Postgres)", () => {
  let h: Harness;
  let org: SeededOrg;
  let other: SeededOrg;
  let botId: string;
  let version: string;

  beforeAll(async () => {
    h = await createHarness();
  }, 30_000);

  afterAll(async () => {
    await h.app.close();
  });

  beforeEach(async () => {
    await truncateAll(h.db);
    org = await seedOrg(h, "export");
    other = await seedOrg(h, "other-export");
    const project = (await h.http.post("/projects").set(org.auth).send({ name: "Export Project" }).expect(201))
      .body as { id: string };
    const bot = (
      await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Export Bot" }).expect(201)
    ).body as { id: string };
    botId = bot.id;
    const created = (
      await h.http.post(`/bots/${botId}/versions`).set(org.auth).send(validVersionPayload("0.0.0")).expect(201)
    ).body as { version: string };
    version = created.version;
  });

  it("requires authentication on export and import", async () => {
    await h.http.get(`/bots/${botId}/versions/${version}/export`).expect(401);
    await h.http.post(`/bots/${botId}/versions/import`).expect(401);
  });

  it("hides cross-organization export with 404", async () => {
    await h.http.get(`/bots/${botId}/versions/${version}/export`).set(other.auth).expect(404);
  });

  it("exports a secret-free ZIP with the four canonical files", async () => {
    const res = await h.http
      .get(`/bots/${botId}/versions/${version}/export`)
      .set(org.auth)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(res.headers["content-type"]).toMatch(/application\/zip/);
    const entries = unzipSync(new Uint8Array(res.body as Buffer));
    expect(Object.keys(entries).sort()).toEqual([
      "canvas.json",
      "flow.ir.json",
      "manifest.json",
      "variables.schema.json",
    ]);
    const joined = Object.values(entries)
      .map((bytes) => strFromU8(bytes))
      .join("\n");
    expect(joined).not.toMatch(/sk-/);
    expect(joined).not.toMatch(/"apiKey"\s*:/);
  });

  it("imports a valid bundle as a new immutable version (201)", async () => {
    const exported = await h.http
      .get(`/bots/${botId}/versions/${version}/export`)
      .set(org.auth)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);

    const prior = (
      await h.http.get(`/bots/${botId}/versions/${version}`).set(org.auth).expect(200)
    ).body as { id: string; version: string; canvas: unknown; flowIr: unknown };

    const imported = await h.http
      .post(`/bots/${botId}/versions/import`)
      .set(org.auth)
      .attach("bundle", Buffer.from(exported.body as Buffer), {
        filename: "bundle.zip",
        contentType: "application/zip",
      })
      .expect(201);

    expect(imported.body.version).not.toBe(version);
    expect(imported.body.canvas).toBeDefined();
    expect(imported.body.flowIr).toBeDefined();

    const afterPrior = (
      await h.http.get(`/bots/${botId}/versions/${version}`).set(org.auth).expect(200)
    ).body as { id: string; canvas: unknown; flowIr: unknown };
    expect(afterPrior.id).toBe(prior.id);
    expect(afterPrior.canvas).toEqual(prior.canvas);
    expect(afterPrior.flowIr).toEqual(prior.flowIr);
  });

  it("rejects an invalid import with 400 and persists nothing new", async () => {
    const [{ value: before }] = await h.db
      .select({ value: count() })
      .from(botVersions)
      .where(eq(botVersions.botId, botId));

    const res = await h.http
      .post(`/bots/${botId}/versions/import`)
      .set(org.auth)
      .attach("bundle", Buffer.from("not-a-zip"), { filename: "bundle.zip", contentType: "application/zip" })
      .expect(400);

    expect(res.body.message).toBeDefined();
    expect(Array.isArray(res.body.details)).toBe(true);

    const [{ value: after }] = await h.db
      .select({ value: count() })
      .from(botVersions)
      .where(eq(botVersions.botId, botId));
    expect(after).toBe(before);
  });
});
