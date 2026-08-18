import { BadGatewayException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { validateRunResult, type RunRequest, type RunResult } from "@bot-genesis/shared-types";

/**
 * The repo's first inter-app HTTP call. `apps/control-plane-api` (Node) ->
 * `apps/runtime-api` (Python), over plain HTTP with no service-to-service
 * auth (ADR-0002: the runtime is stateless and export-first — see
 * design.md §Decision "upstream failures become 502 via a localized
 * try/catch"). Every upstream failure mode (connection refused, timeout,
 * non-2xx, malformed JSON, a JSON body that fails RunResult validation) maps
 * to a 502 — NEVER a raw 500, and NEVER a 504 (specs/control-plane-crud
 * explicitly requires 502 for "connection refused or timeout").
 */
@Injectable()
export class RuntimeClientService {
  private readonly logger = new Logger(RuntimeClientService.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(configService: ConfigService) {
    // getOrThrow: a control plane that cannot reach the runtime is
    // misconfigured; fail at boot, not on the first /run.
    this.baseUrl = configService.getOrThrow<string>("RUNTIME_API_URL").replace(/\/+$/, "");
    // ConfigService does NOT coerce env vars — get<number>() on a real
    // environment returns a STRING. Parse explicitly (same class of bug the
    // DATABASE_POOL_MAX read has to avoid).
    const raw = Number.parseInt(configService.get<string>("RUNTIME_RUN_TIMEOUT_MS") ?? "", 10);
    this.timeoutMs = Number.isFinite(raw) && raw > 0 ? raw : 60_000;
  }

  async run(runRequest: RunRequest, traceparent: string): Promise<RunResult> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/run`, {
        method: "POST",
        headers: { "content-type": "application/json", traceparent },
        body: JSON.stringify(runRequest),
        // Node 22 global. Aborts land in the catch below as a TimeoutError.
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      // Connection refused, DNS failure and client-side timeout all arrive
      // here. None is the CALLER's fault and none is OUR bug -> 502, never a
      // raw 500. (504 was considered and rejected: specs/control-plane-crud
      // explicitly requires 502 for "connection refused or timeout".)
      this.logger.error(`runtime-api call failed: ${(error as Error).name}`);
      throw new BadGatewayException("runtime-api is unavailable");
    }

    if (!response.ok) {
      this.logger.error(`runtime-api returned ${response.status}`);
      throw new BadGatewayException(`runtime-api returned ${response.status}`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException("runtime-api returned a non-JSON body");
    }

    // Same fail-closed discipline as the write path: trust nothing that
    // crosses a boundary, validate against the shared schema.
    const validated = validateRunResult(body);
    if (!validated.valid) {
      throw new BadGatewayException("runtime-api returned a malformed RunResult");
    }
    return validated.data as RunResult;
  }

  async listWaitingSessions(scopeKey: string): Promise<{ items: WaitingSessionItem[] }> {
    let response: Response;
    try {
      const url = new URL(`${this.baseUrl}/sessions/waiting`);
      url.searchParams.set("scopeKey", scopeKey);
      response = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      this.logger.error(`runtime-api waiting list failed: ${(error as Error).name}`);
      throw new BadGatewayException("runtime-api is unavailable");
    }

    if (!response.ok) {
      this.logger.error(`runtime-api waiting list returned ${response.status}`);
      throw new BadGatewayException(`runtime-api returned ${response.status}`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException("runtime-api returned a non-JSON body");
    }

    if (!body || typeof body !== "object" || !Array.isArray((body as { items?: unknown }).items)) {
      throw new BadGatewayException("runtime-api returned a malformed waiting list");
    }
    return body as { items: WaitingSessionItem[] };
  }
}

export interface WaitingSessionItem {
  sessionId: string;
  reason: string;
  token: string;
  updatedAt: number;
  nodeId?: string;
}
