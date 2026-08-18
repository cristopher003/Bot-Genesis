/**
 * Proves the three CJS/ESM interop forms design.md §7 prescribes actually
 * work in THIS repo's real `module: NodeNext` + ts-jest ESM setup — turning
 * "does interop work?" from an assumption into a red/green signal, exactly
 * as design.md's "ESM/CJS Interop Register" section describes.
 */
import { ExtractJwt, Strategy } from "passport-jwt";
import pg from "pg";
import { hash, verify } from "@node-rs/argon2";

describe("ESM/CJS interop register", () => {
  it("pg: default-import + destructure yields a real Pool constructor", () => {
    const { Pool } = pg;
    expect(typeof Pool).toBe("function");
    // Constructing (without .connect()-ing) is enough to prove the class is
    // real, not an empty stub — pg.Pool connects lazily.
    const pool = new Pool({ connectionString: "postgres://user:pass@localhost:5432/db" });
    expect(pool).toBeInstanceOf(Pool);
    void pool.end();
  });

  it("passport-jwt: named ESM imports resolve to callable symbols", () => {
    expect(typeof ExtractJwt.fromAuthHeaderAsBearerToken).toBe("function");
    const extractor = ExtractJwt.fromAuthHeaderAsBearerToken();
    expect(typeof extractor).toBe("function");
    expect(typeof Strategy).toBe("function");
  });

  it("@node-rs/argon2: named ESM imports resolve to callable, working functions", async () => {
    expect(typeof hash).toBe("function");
    expect(typeof verify).toBe("function");
    const hashed = await hash("esm-interop-smoke-test-password");
    expect(hashed.startsWith("$argon2")).toBe(true);
    await expect(verify(hashed, "esm-interop-smoke-test-password")).resolves.toBe(true);
    await expect(verify(hashed, "wrong-password")).resolves.toBe(false);
  });
});
