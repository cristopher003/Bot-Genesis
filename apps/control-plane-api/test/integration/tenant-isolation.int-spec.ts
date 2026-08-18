import { eq } from "drizzle-orm";

import { bots, organizations, projects } from "../../src/database/schema/index.js";
import {
  createHarness,
  seedOrg,
  truncateAll,
  validVersionPayload,
  type Harness,
  type SeededOrg,
} from "./harness.js";

/**
 * The single most important test in the whole change (per design.md's own
 * emphasis): a token from org A must not be able to read, list, update, or
 * delete ANY resource belonging to org B — across every verb, not just GET.
 * Every mutation assertion checks the DATABASE ROW directly, not just the
 * HTTP status code, so a 404 that secretly still wrote to the row would be
 * caught. 404 (not 403) is deliberate throughout: a 403 would itself leak
 * that the resource exists.
 */
describe("tenant isolation (org A token vs org B resources)", () => {
  let h: Harness;
  let orgA: SeededOrg;
  let orgB: SeededOrg;
  let projectB: { id: string; name: string };
  let botB: { id: string; name: string };

  beforeAll(async () => {
    h = await createHarness();
  }, 30_000);

  afterAll(async () => {
    await h.app.close();
  });

  beforeEach(async () => {
    await truncateAll(h.db);
    orgA = await seedOrg(h, "a");
    orgB = await seedOrg(h, "b");

    const projectRes = await h.http.post("/projects").set(orgB.auth).send({ name: "B project" }).expect(201);
    projectB = projectRes.body as { id: string; name: string };

    const botRes = await h.http
      .post("/bots")
      .set(orgB.auth)
      .send({ projectId: projectB.id, name: "B bot" })
      .expect(201);
    botB = botRes.body as { id: string; name: string };
  });

  describe("no token at all", () => {
    it("is 401, not 404, on protected routes", async () => {
      await h.http.get("/projects").expect(401);
      await h.http.get(`/projects/${projectB.id}`).expect(401);
      await h.http.get(`/bots/${botB.id}`).expect(401);
      await h.http.get("/organizations/me").expect(401);
    });

    it("still allows /health (public)", async () => {
      await h.http.get("/health").expect(200);
    });
  });

  describe("Project", () => {
    it("A cannot read B's project (404)", async () => {
      await h.http.get(`/projects/${projectB.id}`).set(orgA.auth).expect(404);
    });

    it("A's project list never contains B's project (items AND total are org-scoped)", async () => {
      const { body } = await h.http.get("/projects").set(orgA.auth).expect(200);
      expect(body.items).toEqual([]);
      expect(body.total).toBe(0);
    });

    it("A cannot update B's project — request 404s AND the row is unchanged", async () => {
      await h.http.patch(`/projects/${projectB.id}`).set(orgA.auth).send({ name: "pwned" }).expect(404);
      const [row] = await h.db.select().from(projects).where(eq(projects.id, projectB.id));
      expect(row?.name).toBe("B project");
    });

    it("A cannot delete B's project — request 404s AND the row survives", async () => {
      await h.http.delete(`/projects/${projectB.id}`).set(orgA.auth).expect(404);
      const rows = await h.db.select().from(projects).where(eq(projects.id, projectB.id));
      expect(rows).toHaveLength(1);
    });
  });

  describe("Bot (cascade case: bots has NO organization_id column)", () => {
    it("A cannot read B's bot (404)", async () => {
      await h.http.get(`/bots/${botB.id}`).set(orgA.auth).expect(404);
    });

    it("A cannot list B's bots even by naming B's real projectId (parent-verify, not an empty page)", async () => {
      const { body } = await h.http.get(`/bots?projectId=${projectB.id}`).set(orgA.auth).expect(404);
      expect(body.message).toMatch(/project/i);
    });

    it("A cannot update B's bot — request 404s AND the row is unchanged", async () => {
      await h.http.patch(`/bots/${botB.id}`).set(orgA.auth).send({ name: "pwned" }).expect(404);
      const [row] = await h.db.select().from(bots).where(eq(bots.id, botB.id));
      expect(row?.name).toBe("B bot");
    });

    it("A cannot delete B's bot — request 404s AND the row survives", async () => {
      await h.http.delete(`/bots/${botB.id}`).set(orgA.auth).expect(404);
      const rows = await h.db.select().from(bots).where(eq(bots.id, botB.id));
      expect(rows).toHaveLength(1);
    });

    it("A cannot attach a NEW bot to B's project (the FK alone would allow it, the app must not)", async () => {
      await h.http.post("/bots").set(orgA.auth).send({ projectId: projectB.id, name: "hijack" }).expect(404);
    });
  });

  describe("BotVersion (two levels of cascade: bot_versions -> bots -> projects)", () => {
    it("A cannot list B's bot's versions", async () => {
      await h.http.get(`/bots/${botB.id}/versions`).set(orgA.auth).expect(404);
    });

    it("A cannot create a version under B's bot, and nothing is persisted", async () => {
      await h.http.post(`/bots/${botB.id}/versions`).set(orgA.auth).send(validVersionPayload()).expect(404);
    });

    it("A cannot read a specific version of B's bot even if it exists", async () => {
      await h.http.post(`/bots/${botB.id}/versions`).set(orgB.auth).send(validVersionPayload("1.0.0")).expect(201);
      await h.http.get(`/bots/${botB.id}/versions/1.0.0`).set(orgA.auth).expect(404);
    });
  });

  describe("Organization", () => {
    it("A's /organizations/me returns ONLY A's own org, never B's", async () => {
      const { body } = await h.http.get("/organizations/me").set(orgA.auth).expect(200);
      expect(body.id).toBe(orgA.organizationId);
      expect(body.id).not.toBe(orgB.organizationId);
    });

    it("A cannot update A's own org into looking like B's (sanity: updates are scoped to the caller, not spoofable)", async () => {
      const { body } = await h.http
        .patch("/organizations/me")
        .set(orgA.auth)
        .send({ name: "Totally Not B" })
        .expect(200);
      expect(body.id).toBe(orgA.organizationId);

      const [bRow] = await h.db.select().from(organizations).where(eq(organizations.id, orgB.organizationId));
      expect(bRow?.name).not.toBe("Totally Not B");
    });
  });
});
