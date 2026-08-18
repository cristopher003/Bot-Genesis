"use strict";

/**
 * REAL GOTCHA discovered running `drizzle-kit generate` for the first time
 * (not anticipated by design.md): drizzle-kit loads the TS schema through
 * `esbuild-register`, a classic CommonJS `require()` hook. `esbuild-register`
 * only teaches Node's `Module._extensions` how to COMPILE `.ts`/`.tsx` files —
 * it never teaches `Module._resolveFilename` to treat an explicit `./foo.js`
 * specifier as "resolve `./foo.ts` if the literal `.js` file doesn't exist".
 * That NodeNext-style extension mapping (`.js` specifier -> `.ts` source) is
 * exactly what every schema file in `src/database/schema/**` uses, because
 * those same files are also compiled by `tsc`/NodeNext for the running app.
 *
 * Without this hook, `drizzle-kit generate`/`drizzle-kit studio` fail with:
 *   Error: Cannot find module './organizations.js'
 *
 * This `--require`-preloaded hook is the fix: rewrite `.js` requests to `.ts`
 * ONLY when the literal `.js` file is absent and a sibling `.ts` file exists.
 * It changes NOTHING for the compiled app (which always has real `.js` files
 * in `dist/`) and nothing for Jest (ts-jest's `moduleNameMapper` already
 * solves this for the test runner independently). Scoped to `db:generate`
 * only via the `NODE_OPTIONS` in that one package.json script.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node CJS script, preloaded via --require, not part of the TS/ESM project graph */
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
/* eslint-enable @typescript-eslint/no-require-imports */

const originalResolveFilename = Module._resolveFilename;

Module._resolveFilename = function patchedResolveFilename(request, parent, ...rest) {
  if (request.endsWith(".js") && request.startsWith(".") && parent && parent.filename) {
    const dir = path.dirname(parent.filename);
    const candidate = path.resolve(dir, request);
    if (!fs.existsSync(candidate)) {
      const tsCandidate = `${candidate.slice(0, -3)}.ts`;
      if (fs.existsSync(tsCandidate)) {
        const rewritten = `${request.slice(0, -3)}.ts`;
        return originalResolveFilename.call(this, rewritten, parent, ...rest);
      }
    }
  }
  return originalResolveFilename.call(this, request, parent, ...rest);
};
