import { randomUUID } from "node:crypto";

import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import supertest from "supertest";

import { AppModule } from "../../src/app.module.js";
import { configureCors } from "../../src/cors.js";
import { DRIZZLE, type DrizzleClient } from "../../src/database/drizzle.constants.js";

export interface Harness {
  app: INestApplication;
  db: DrizzleClient;
  http: ReturnType<typeof supertest>;
}

export interface SeededOrg {
  organizationId: string;
  email: string;
  accessToken: string;
  /** Ready to pass straight to supertest's `.set(...)`. */
  auth: Record<string, string>;
}

export interface HarnessOptions {
  corsOrigin?: string;
}

/**
 * Boots the REAL `AppModule` (DatabaseModule + AuthModule + all 4 feature
 * modules + the global `APP_GUARD`) against whatever `DATABASE_URL` is in the
 * environment, with the SAME global `ValidationPipe` `main.ts` installs — so
 * the integration tier exercises the exact app production runs, not a stub.
 */
export async function createHarness(options: HarnessOptions = {}): Promise<Harness> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  if (options.corsOrigin) {
    configureCors(app, {
      get: <T>(key: string, defaultValue?: T) => (key === "CORS_ORIGIN" ? options.corsOrigin : defaultValue) as T,
    });
  }
  await app.init();
  const db = app.get<DrizzleClient>(DRIZZLE);
  return { app, db, http: supertest(app.getHttpServer()) };
}

/**
 * One statement, CASCADE + RESTART IDENTITY. Listed explicitly (not relying
 * on cascading from `organizations` alone) so this stays correct even if a
 * future table is added without an FK back to organizations.
 */
export async function truncateAll(db: DrizzleClient): Promise<void> {
  await db.execute(sql`TRUNCATE TABLE bot_drafts, bot_versions, bots, projects, users, organizations RESTART IDENTITY CASCADE`);
}

/**
 * The real public path: register -> (implicitly logged in via the token
 * register itself returns) -> GET /organizations/me to learn the bootstrapped
 * organizationId. Every integration suite seeds its orgs through this
 * function, never by inserting rows directly — the whole point of this tier
 * is to exercise the real HTTP surface.
 */
export async function seedOrg(h: Harness, label: string): Promise<SeededOrg> {
  const email = `${label}-${randomUUID()}@example.com`;
  const password = "correct-horse-battery-staple-1";

  const registerResponse = await h.http
    .post("/auth/register")
    .send({ email, password, organizationName: `Org ${label} ${randomUUID().slice(0, 8)}` })
    .expect(201);

  const accessToken = registerResponse.body.accessToken as string;
  const auth = { Authorization: `Bearer ${accessToken}` };

  const meResponse = await h.http.get("/organizations/me").set(auth).expect(200);

  return {
    organizationId: meResponse.body.id as string,
    email,
    accessToken,
    auth,
  };
}

/** A minimal, real, Ajv-valid canvas+flowIr pair — same shape as flow-schema's own tests. */
export function validCanvas(): Record<string, unknown> {
  return {
    schemaVersion: "2026-01",
    canvasId: "c1",
    nodes: [
      { id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
      { id: "n2", type: "chat_output", position: { x: 200, y: 0 }, data: {} },
    ],
    edges: [{ id: "n1-n2", source: "n1", sourceHandle: "text", target: "n2", targetHandle: "response" }],
  };
}

export function validFlowIr(version = "0.1.0"): Record<string, unknown> {
  return {
    schemaVersion: "2026-01",
    flowId: "bot-001",
    version,
    nodes: [
      { id: "n1", type: "chat_input", config: {}, inputs: [], outputs: ["text"] },
      { id: "n2", type: "chat_output", config: {}, inputs: ["response"], outputs: [] },
    ],
    edges: [{ from: { node: "n1", port: "text" }, to: { node: "n2", port: "response" } }],
  };
}

export function validVersionPayload(version = "0.1.0"): Record<string, unknown> {
  return { canvas: validCanvas(), flowIr: validFlowIr(version) };
}
