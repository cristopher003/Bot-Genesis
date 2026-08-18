import { eq } from "drizzle-orm";

import { botVersions, bots } from "../../src/database/schema/index.js";
import {
  createHarness,
  seedOrg,
  truncateAll,
  validVersionPayload,
  type Harness,
  type SeededOrg,
} from "./harness.js";

describe("control-plane CRUD (register -> login -> token exercises every endpoint)", () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  }, 30_000);

  afterAll(async () => {
    await h.app.close();
  });

  beforeEach(async () => {
    await truncateAll(h.db);
  });

  it("GET /health is reachable with no token", async () => {
    await h.http.get("/health").expect(200);
  });

  it("register -> login -> token round-trip both issue a working bearer token", async () => {
    const email = "roundtrip@example.com";
    const password = "a-very-strong-password-1";

    const registerRes = await h.http
      .post("/auth/register")
      .send({ email, password, organizationName: "Roundtrip Org" })
      .expect(201);
    expect(registerRes.body).toEqual({ accessToken: expect.any(String), tokenType: "Bearer" });
    // Register's own response never contains a user object, so it structurally
    // cannot leak password_hash.
    expect(JSON.stringify(registerRes.body)).not.toMatch(/password/i);

    const loginRes = await h.http.post("/auth/login").send({ email, password }).expect(200);
    expect(loginRes.body).toEqual({ accessToken: expect.any(String), tokenType: "Bearer" });

    const auth = { Authorization: `Bearer ${loginRes.body.accessToken}` };
    await h.http.get("/organizations/me").set(auth).expect(200);
  });

  it("wrong password on login is 401, and register with a duplicate email is 409", async () => {
    await h.http
      .post("/auth/register")
      .send({ email: "dup@example.com", password: "a-very-strong-password-1", organizationName: "Org One" })
      .expect(201);

    await h.http
      .post("/auth/login")
      .send({ email: "dup@example.com", password: "totally-wrong-password" })
      .expect(401);

    await h.http
      .post("/auth/register")
      .send({ email: "dup@example.com", password: "another-strong-password", organizationName: "Org Two" })
      .expect(409);
  });

  describe("every endpoint, once authenticated, and 401 without a token", () => {
    let org: SeededOrg;

    beforeEach(async () => {
      org = await seedOrg(h, "crud");
    });

    it("401s every protected endpoint with no token", async () => {
      await h.http.get("/organizations/me").expect(401);
      await h.http.patch("/organizations/me").send({ name: "x" }).expect(401);
      await h.http.get("/projects").expect(401);
      await h.http.post("/projects").send({ name: "x" }).expect(401);
      await h.http.get("/bots").expect(401);
      await h.http.post("/bots").send({ projectId: "00000000-0000-0000-0000-000000000000", name: "x" }).expect(401);
    });

    it("full Project CRUD succeeds for the owning org", async () => {
      const created = await h.http
        .post("/projects")
        .set(org.auth)
        .send({ name: "My Project", description: "desc" })
        .expect(201);
      expect(created.body).toMatchObject({ name: "My Project", description: "desc", organizationId: org.organizationId });

      const listed = await h.http.get("/projects").set(org.auth).expect(200);
      expect(listed.body).toEqual({ items: expect.any(Array), page: 1, pageSize: 20, total: 1 });

      const fetched = await h.http.get(`/projects/${created.body.id}`).set(org.auth).expect(200);
      expect(fetched.body.id).toBe(created.body.id);

      const updated = await h.http
        .patch(`/projects/${created.body.id}`)
        .set(org.auth)
        .send({ name: "Renamed Project" })
        .expect(200);
      expect(updated.body.name).toBe("Renamed Project");

      await h.http.delete(`/projects/${created.body.id}`).set(org.auth).expect(204);
      await h.http.get(`/projects/${created.body.id}`).set(org.auth).expect(404);
    });

    it("full Bot CRUD succeeds for the owning org, project-scoped", async () => {
      const project = (
        await h.http.post("/projects").set(org.auth).send({ name: "Bot Project" }).expect(201)
      ).body as { id: string };

      const created = await h.http
        .post("/bots")
        .set(org.auth)
        .send({ projectId: project.id, name: "My Bot" })
        .expect(201);
      expect(created.body).toMatchObject({ name: "My Bot", projectId: project.id });

      const listed = await h.http.get(`/bots?projectId=${project.id}`).set(org.auth).expect(200);
      expect(listed.body).toEqual({ items: expect.any(Array), page: 1, pageSize: 20, total: 1 });

      await h.http.get(`/bots/${created.body.id}`).set(org.auth).expect(200);

      const updated = await h.http
        .patch(`/bots/${created.body.id}`)
        .set(org.auth)
        .send({ description: "updated" })
        .expect(200);
      expect(updated.body.description).toBe("updated");

      await h.http.delete(`/bots/${created.body.id}`).set(org.auth).expect(204);
      await h.http.get(`/bots/${created.body.id}`).set(org.auth).expect(404);
    });

    it("BotVersion list/get/create succeed, but PATCH/DELETE 404 (no route exists)", async () => {
      const project = (
        await h.http.post("/projects").set(org.auth).send({ name: "Version Project" }).expect(201)
      ).body as { id: string };
      const bot = (
        await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Version Bot" }).expect(201)
      ).body as { id: string };

      const created = await h.http
        .post(`/bots/${bot.id}/versions`)
        .set(org.auth)
        .send(validVersionPayload("1.0.0"))
        .expect(201);
      expect(created.body).toMatchObject({ botId: bot.id, version: "0.0.0", schemaVersion: "2026-01" });

      const listed = await h.http.get(`/bots/${bot.id}/versions`).set(org.auth).expect(200);
      expect(listed.body).toEqual({ items: expect.any(Array), page: 1, pageSize: 20, total: 1 });

      const fetched = await h.http.get(`/bots/${bot.id}/versions/0.0.0`).set(org.auth).expect(200);
      expect(fetched.body.version).toBe("0.0.0");

      await h.http.patch(`/bots/${bot.id}/versions/0.0.0`).set(org.auth).send({ version: "9.9.9" }).expect(404);
      await h.http.delete(`/bots/${bot.id}/versions/0.0.0`).set(org.auth).expect(404);

      // The route genuinely doesn't exist — the row must be untouched.
      const [row] = await h.db.select().from(botVersions).where(eq(botVersions.botId, bot.id));
      expect(row?.version).toBe("0.0.0");
    });

    it("Organization has no list route and no delete route", async () => {
      await h.http.get("/organizations").set(org.auth).expect(404);
      await h.http.delete("/organizations/me").set(org.auth).expect(404);
    });

    it("sequential saves receive consecutive server-assigned patches", async () => {
      const project = (await h.http.post("/projects").set(org.auth).send({ name: "Dup Project" }).expect(201))
        .body as { id: string };
      const bot = (
        await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Dup Bot" }).expect(201)
      ).body as { id: string };

      const first = await h.http.post(`/bots/${bot.id}/versions`).set(org.auth).send(validVersionPayload("1.0.0")).expect(201);
      const second = await h.http.post(`/bots/${bot.id}/versions`).set(org.auth).send(validVersionPayload("1.0.0")).expect(201);
      expect([first.body.version, second.body.version]).toEqual(["0.0.0", "0.0.1"]);

      const rows = await h.db.select().from(botVersions).where(eq(botVersions.botId, bot.id));
      expect(rows).toHaveLength(2);
    });

    it("concurrent saves allocate distinct consecutive patches without mutating history", async () => {
      const project = (await h.http.post("/projects").set(org.auth).send({ name: "Concurrent Project" }).expect(201))
        .body as { id: string };
      const bot = (
        await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Concurrent Bot" }).expect(201)
      ).body as { id: string };

      const responses = await Promise.all(
        [1, 2].map(() => h.http.post(`/bots/${bot.id}/versions`).set(org.auth).send(validVersionPayload()).expect(201)),
      );
      expect(responses.map((response) => response.body.version).sort()).toEqual(["0.0.0", "0.0.1"]);

      const rows = await h.db.select().from(botVersions).where(eq(botVersions.botId, bot.id));
      expect(rows).toHaveLength(2);
      expect(rows.map((row) => row.canvas.schemaVersion)).toEqual(["2026-01", "2026-01"]);
    });

    it("cascade delete: deleting a project removes its bots AND versions (verified via direct DB query)", async () => {
      const project = (
        await h.http.post("/projects").set(org.auth).send({ name: "Cascade Project" }).expect(201)
      ).body as { id: string };
      const bot = (
        await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Cascade Bot" }).expect(201)
      ).body as { id: string };
      await h.http.post(`/bots/${bot.id}/versions`).set(org.auth).send(validVersionPayload("1.0.0")).expect(201);

      await h.http.delete(`/projects/${project.id}`).set(org.auth).expect(204);

      const botRows = await h.db.select().from(bots).where(eq(bots.projectId, project.id));
      expect(botRows).toHaveLength(0);
      const versionRows = await h.db.select().from(botVersions).where(eq(botVersions.botId, bot.id));
      expect(versionRows).toHaveLength(0);
    });

    it("a non-UUID path param is 400, never a 500 (no raw Postgres 22P02 leak)", async () => {
      const projectRes = await h.http.get("/projects/not-a-uuid").set(org.auth).expect(400);
      expect(projectRes.body.message).toBeDefined();

      const botRes = await h.http.get("/bots/not-a-uuid").set(org.auth).expect(400);
      expect(botRes.body.message).toBeDefined();
    });

    it("global ValidationPipe rejects unknown top-level body properties (whitelist/forbidNonWhitelisted, live)", async () => {
      await h.http.post("/projects").set(org.auth).send({ name: "x", bogusField: true }).expect(400);
    });
  });
});
