import { BadGatewayException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { jest } from "@jest/globals";
import type { RunRequest } from "@bot-genesis/shared-types";

import { RuntimeClientService } from "./runtime-client.service.js";

const VALID_RUN_REQUEST: RunRequest = {
  schemaVersion: "2026-01",
  flowId: "bot-001",
  version: "0.1.0",
  input: { text: "hola" },
  flowIr: {
    schemaVersion: "2026-01",
    flowId: "bot-001",
    version: "0.1.0",
    nodes: [
      { id: "n1", type: "chat_input", config: {}, outputs: ["text"] },
      { id: "n2", type: "chat_output", config: {}, inputs: ["text"] },
    ],
    edges: [{ from: { node: "n1", port: "text" }, to: { node: "n2", port: "text" } }],
  },
};

const VALID_RUN_RESULT = {
  schemaVersion: "2026-01",
  sessionId: "11111111-1111-1111-1111-111111111111",
  status: "success",
  output: { text: "hola desde el bot" },
  traceId: "463d8ff6055c7476616edad29fb4df28",
};

function configServiceStub(overrides: Record<string, string> = {}): ConfigService {
  const values: Record<string, string> = { RUNTIME_API_URL: "http://runtime-api.internal:8000", ...overrides };
  return {
    getOrThrow: (key: string) => {
      const value = values[key];
      if (value === undefined) throw new Error(`missing config: ${key}`);
      return value;
    },
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe("RuntimeClientService", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("returns a validated RunResult on a real 200 JSON response", async () => {
    global.fetch = jest.fn(
      async () =>
        new Response(JSON.stringify(VALID_RUN_RESULT), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    ) as unknown as typeof fetch;

    const service = new RuntimeClientService(configServiceStub());
    const result = await service.run(VALID_RUN_REQUEST, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");

    expect(result).toEqual(VALID_RUN_RESULT);
  });

  it("forwards the traceparent header and posts the JSON body to {baseUrl}/run", async () => {
    const fetchMock = jest.fn(
      async () => new Response(JSON.stringify(VALID_RUN_RESULT), { status: 200 }),
    ) as unknown as typeof fetch;
    global.fetch = fetchMock;

    const service = new RuntimeClientService(configServiceStub({ RUNTIME_API_URL: "http://runtime-api:8000/" }));
    await service.run(VALID_RUN_REQUEST, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    // Trailing slash on RUNTIME_API_URL is stripped, so no double slash.
    expect(url).toBe("http://runtime-api:8000/run");
    expect((init.headers as Record<string, string>).traceparent).toBe(
      "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    );
    expect(JSON.parse(init.body as string)).toEqual(VALID_RUN_REQUEST);
  });

  it("maps a fetch rejection (connection refused / DNS / client-side timeout) to 502, never 500", async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const service = new RuntimeClientService(configServiceStub());

    await expect(
      service.run(VALID_RUN_REQUEST, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it("maps a non-2xx response to 502", async () => {
    global.fetch = jest.fn(
      async () => new Response(JSON.stringify({ detail: "boom" }), { status: 500 }),
    ) as unknown as typeof fetch;

    const service = new RuntimeClientService(configServiceStub());

    await expect(
      service.run(VALID_RUN_REQUEST, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it("maps a malformed (non-JSON) response body to 502", async () => {
    global.fetch = jest.fn(
      async () => new Response("not json at all {{{", { status: 200 }),
    ) as unknown as typeof fetch;

    const service = new RuntimeClientService(configServiceStub());

    await expect(
      service.run(VALID_RUN_REQUEST, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it("maps a schema-invalid RunResult body to 502 (trust nothing that crosses a boundary)", async () => {
    global.fetch = jest.fn(
      async () => new Response(JSON.stringify({ not: "a real RunResult" }), { status: 200 }),
    ) as unknown as typeof fetch;

    const service = new RuntimeClientService(configServiceStub());

    await expect(
      service.run(VALID_RUN_REQUEST, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it("throws at construction time (getOrThrow) when RUNTIME_API_URL is unset", () => {
    const configService = {
      getOrThrow: () => {
        throw new Error("missing config: RUNTIME_API_URL");
      },
      get: () => undefined,
    } as unknown as ConfigService;

    expect(() => new RuntimeClientService(configService)).toThrow();
  });

  it("lists waiting sessions via GET /sessions/waiting?scopeKey=", async () => {
    const fetchMock = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            items: [{ sessionId: "s1", reason: "review", token: "t1", updatedAt: 1 }],
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch;
    global.fetch = fetchMock;

    const service = new RuntimeClientService(configServiceStub());
    const page = await service.listWaitingSessions("bot-1:0.0.0");

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.sessionId).toBe("s1");
    const [url] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe("http://runtime-api.internal:8000/sessions/waiting?scopeKey=bot-1%3A0.0.0");
  });
});
