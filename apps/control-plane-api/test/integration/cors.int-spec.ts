import { createHarness, type Harness } from "./harness.js";

describe("CORS contract for Studio", () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness({ corsOrigin: "https://studio.example.test" });
  }, 30_000);

  afterAll(async () => {
    await h.app.close();
  });

  it("authorizes the configured Studio origin and its authenticated headers", async () => {
    const response = await h.http
      .options("/health")
      .set("Origin", "https://studio.example.test")
      .set("Access-Control-Request-Method", "GET")
      .set("Access-Control-Request-Headers", "Authorization, Content-Type")
      .expect(204);

    expect(response.headers["access-control-allow-origin"]).toBe("https://studio.example.test");
    expect(response.headers["access-control-allow-headers"]).toContain("Authorization");
    expect(response.headers["access-control-allow-headers"]).toContain("Content-Type");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("allows PUT preflight for organization secrets upsert", async () => {
    const response = await h.http
      .options("/organizations/me/secrets/GEMINI_API_KEY")
      .set("Origin", "https://studio.example.test")
      .set("Access-Control-Request-Method", "PUT")
      .set("Access-Control-Request-Headers", "Authorization, Content-Type")
      .expect(204);

    expect(String(response.headers["access-control-allow-methods"])).toMatch(/PUT/i);
  });

  it("does not authorize an origin outside the configured allowlist", async () => {
    const response = await h.http
      .options("/health")
      .set("Origin", "https://unconfigured.example.test")
      .set("Access-Control-Request-Method", "GET")
      .expect(404);

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
  });
});
