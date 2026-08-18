import { afterEach, describe, expect, it, vi } from "vitest";

import { controlPlane, ControlPlaneError } from "../app/lib/control-plane-client";

afterEach(() => {
  vi.unstubAllGlobals();
  controlPlane.logout();
});

describe("controlPlane session", () => {
  it("keeps the JWT only in memory and sends it after login", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    await controlPlane.projects();
    const headers = fetch.mock.calls[1]?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer token-1");
  });

  it("exposes API failures to the editable UI", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "invalid canvas" }), { status: 400 })));
    await expect(controlPlane.projects()).rejects.toBeInstanceOf(ControlPlaneError);
  });

  it("downloads binary export without forcing JSON content-type", async () => {
    const blob = new Blob(["PK"], { type: "application/zip" });
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(blob, { status: 200, headers: { "Content-Type": "application/zip" } }));
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    const result = await controlPlane.exportVersion("bot-1", "0.1.0");
    // Duck-type Blob: happy-dom/Node can expose distinct Blob constructors.
    expect(result).toMatchObject({ size: expect.any(Number), type: "application/zip" });
    expect(typeof result.arrayBuffer).toBe("function");
    const headers = fetch.mock.calls[1]?.[1]?.headers as Headers;
    expect(headers.get("Content-Type")).toBeNull();
    expect(headers.get("Authorization")).toBe("Bearer token-1");
  });

  it("imports multipart FormData without setting Content-Type", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "v2", version: "0.1.1", canvas: {}, flowIr: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    await controlPlane.importBundle("bot-1", new Blob(["PK"], { type: "application/zip" }));
    const init = fetch.mock.calls[1]?.[1] as RequestInit;
    expect(init.body).toBeInstanceOf(FormData);
    const headers = init.headers as Headers;
    expect(headers.get("Content-Type")).toBeNull();
    expect(headers.get("Authorization")).toBe("Bearer token-1");
  });

  it("reads, saves, runs, and publishes a bot draft against the right endpoints/verbs", async () => {
    const canvas = { schemaVersion: "2026-01" as const, canvasId: "c1", nodes: [], edges: [] };
    const savedDraft = { id: "draft-1", botId: "bot-1", schemaVersion: "2026-01", canvas, createdAt: "t1", updatedAt: "t2" };
    const runResult = { schemaVersion: "2026-01", sessionId: "s1", status: "success", output: { text: "hola" } };
    const publishedVersion = { id: "version-1", version: "0.0.0", canvas, flowIr: {} };

    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 200 })) // GET draft: none yet
      .mockResolvedValueOnce(new Response(JSON.stringify(savedDraft), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(runResult), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(publishedVersion), { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");

    const empty = await controlPlane.draft("bot-1");
    expect(empty).toBeUndefined();
    expect(fetch.mock.calls[1]?.[0]).toBe("http://localhost:3001/bots/bot-1/draft");
    expect(fetch.mock.calls[1]?.[1]?.method).toBeUndefined();

    const saved = await controlPlane.saveDraft("bot-1", canvas);
    expect(saved).toEqual(savedDraft);
    expect(fetch.mock.calls[2]?.[0]).toBe("http://localhost:3001/bots/bot-1/draft");
    expect(fetch.mock.calls[2]?.[1]?.method).toBe("PUT");
    expect(JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))).toEqual({ canvas });

    const ran = await controlPlane.runDraft("bot-1", "hola", { sessionId: "sess-play" });
    expect(ran).toEqual(runResult);
    expect(fetch.mock.calls[3]?.[0]).toBe("http://localhost:3001/bots/bot-1/draft/run");
    expect(fetch.mock.calls[3]?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(fetch.mock.calls[3]?.[1]?.body))).toEqual({
      input: { text: "hola" },
      sessionId: "sess-play",
    });

    const published = await controlPlane.publishDraft("bot-1");
    expect(published).toEqual(publishedVersion);
    expect(fetch.mock.calls[4]?.[0]).toBe("http://localhost:3001/bots/bot-1/draft/publish");
    expect(fetch.mock.calls[4]?.[1]?.method).toBe("POST");
  });

  it("surfaces a draft run failure (e.g. runtime-api down) as a ControlPlaneError", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "runtime-api unavailable" }), { status: 502 }));
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    await expect(controlPlane.runDraft("bot-1", "hola")).rejects.toBeInstanceOf(ControlPlaneError);
  });

  it("sends playground attachment metadata in draft/run without uploading bytes", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ schemaVersion: "2026-01", sessionId: "s1", status: "success" }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    await controlPlane.runDraft("bot-1", "cv.pdf", {
      sessionId: "sess-att",
      attachments: [
        {
          id: "play-1",
          mimeType: "application/pdf",
          filename: "cv.pdf",
          sizeBytes: 12,
          source: "inline",
        },
      ],
    });
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toEqual({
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
      sessionId: "sess-att",
    });
  });

  it("sends resume variables (including booleans) on draft/run", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ schemaVersion: "2026-01", sessionId: "sess-wait", status: "success", output: { text: "ok" } }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    await controlPlane.runDraft("bot-1", "continuar", {
      sessionId: "sess-wait",
      variables: { _awaitExternal: false, externalResult: "aprobado" },
    });
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toEqual({
      input: { text: "continuar" },
      sessionId: "sess-wait",
      variables: { _awaitExternal: false, externalResult: "aprobado" },
    });
  });

  it("lists draft waiting sessions", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [{ sessionId: "s1", reason: "review", token: "t", updatedAt: 1 }],
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    const page = await controlPlane.listDraftWaitingSessions("bot-1");
    expect(page.items[0]?.sessionId).toBe("s1");
    expect(String(fetch.mock.calls[1]?.[0])).toContain("/bots/bot-1/draft/waiting-sessions");
  });

  it("lists secrets metadata and upserts by name without exposing values on GET", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: "token-1" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: "s1", name: "GEMINI_API_KEY", updatedAt: "2026-01-01T00:00:00.000Z" }]), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "s1", name: "GEMINI_API_KEY", updatedAt: "2026-01-02T00:00:00.000Z" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    await controlPlane.login("user@example.com", "password");
    const listed = await controlPlane.listSecrets();
    expect(listed).toEqual([{ id: "s1", name: "GEMINI_API_KEY", updatedAt: "2026-01-01T00:00:00.000Z" }]);
    expect(listed[0]).not.toHaveProperty("value");
    expect(listed[0]).not.toHaveProperty("ciphertext");
    await controlPlane.upsertSecret("GEMINI_API_KEY", "sk-never-in-get");
    expect(fetch.mock.calls[2]?.[0]).toContain("/organizations/me/secrets/GEMINI_API_KEY");
    expect(JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))).toEqual({ value: "sk-never-in-get" });
    await controlPlane.deleteSecret("GEMINI_API_KEY");
    expect(fetch.mock.calls[3]?.[1]?.method).toBe("DELETE");
  });
});
