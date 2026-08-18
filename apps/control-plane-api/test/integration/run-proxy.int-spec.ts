import { jest } from "@jest/globals";
import { eq } from "drizzle-orm";

import { botVersions } from "../../src/database/schema/index.js";
import {
  createHarness,
  seedOrg,
  truncateAll,
  validVersionPayload,
  type Harness,
  type SeededOrg,
} from "./harness.js";

const VALID_RUN_RESULT = {
  schemaVersion: "2026-01",
  sessionId: "11111111-1111-1111-1111-111111111111",
  status: "success",
  output: { text: "hola desde el bot" },
  traceId: "463d8ff6055c7476616edad29fb4df28",
};

/**
 * `runtime-api` is stubbed at the `global.fetch` boundary — design.md §13's
 * Testing Strategy table is explicit about this tier: "*.int-spec.ts against
 * real Postgres, fetch stubbed". Real Postgres + a real org/bot/BotVersion
 * row are exercised end-to-end; only the outbound HTTP hop to runtime-api is
 * a test double, exactly mirroring RuntimeClientService's own unit tests.
 */
describe("POST /bots/:botId/versions/:version/run (proxy to runtime-api)", () => {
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
    org = await seedOrg(h, "run-proxy");
    const project = (
      await h.http.post("/projects").set(org.auth).send({ name: "Run Proxy Project" }).expect(201)
    ).body as { id: string };
    const bot = (
      await h.http.post("/bots").set(org.auth).send({ projectId: project.id, name: "Run Proxy Bot" }).expect(201)
    ).body as { id: string };
    botId = bot.id;
    await h.http.post(`/bots/${botId}/versions`).set(org.auth).send(validVersionPayload("0.1.0")).expect(201);
  });

  it("200s with a real RunResult shape for the caller's own org, and never mutates the BotVersion row", async () => {
    global.fetch = jest.fn(
      async () => new Response(JSON.stringify(VALID_RUN_RESULT), { status: 200 }),
    ) as unknown as typeof fetch;

    const [before] = await h.db.select().from(botVersions).where(eq(botVersions.botId, botId));

    const res = await h.http
      .post(`/bots/${botId}/versions/0.0.0/run`)
      .set(org.auth)
      .send({ input: { text: "hola" } })
      .expect(200);

    expect(res.body).toEqual(VALID_RUN_RESULT);

    const [after] = await h.db.select().from(botVersions).where(eq(botVersions.botId, botId));
    expect(after).toEqual(before);
  });

  it("forwards a well-formed inbound traceparent verbatim to runtime-api", async () => {
    const fetchMock = jest.fn(
      async () => new Response(JSON.stringify(VALID_RUN_RESULT), { status: 200 }),
    ) as unknown as typeof fetch;
    global.fetch = fetchMock;

    const inboundTraceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    await h.http
      .post(`/bots/${botId}/versions/0.0.0/run`)
      .set(org.auth)
      .set("traceparent", inboundTraceparent)
      .send({ input: { text: "hola" } })
      .expect(200);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).traceparent).toBe(inboundTraceparent);
  });

  it("404s for a BotVersion belonging to another organization", async () => {
    global.fetch = jest.fn(
      async () => new Response(JSON.stringify(VALID_RUN_RESULT), { status: 200 }),
    ) as unknown as typeof fetch;

    const otherOrg = await seedOrg(h, "run-proxy-other");

    await h.http
      .post(`/bots/${botId}/versions/0.0.0/run`)
      .set(otherOrg.auth)
      .send({ input: { text: "hola" } })
      .expect(404);
  });

  it("401s without a bearer token", async () => {
    await h.http.post(`/bots/${botId}/versions/0.0.0/run`).send({ input: { text: "hola" } }).expect(401);
  });

  it("maps runtime-api unavailability (connection refused / timeout) to 502, never 500", async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError("fetch failed: connect ECONNREFUSED");
    }) as unknown as typeof fetch;

    await h.http
      .post(`/bots/${botId}/versions/0.0.0/run`)
      .set(org.auth)
      .send({ input: { text: "hola" } })
      .expect(502);
  });

  it("maps a non-2xx runtime-api response to 502, never 500", async () => {
    global.fetch = jest.fn(
      async () => new Response(JSON.stringify({ detail: "boom" }), { status: 500 }),
    ) as unknown as typeof fetch;

    await h.http
      .post(`/bots/${botId}/versions/0.0.0/run`)
      .set(org.auth)
      .send({ input: { text: "hola" } })
      .expect(502);
  });
});
