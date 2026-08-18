import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Minimal real Next.js config for the studio-web scaffold (ADR-0004,
 * Phase 7). `output: "standalone"` + `outputFileTracingRoot` are required
 * for the multi-stage Dockerfile to produce a small, self-contained
 * `.next/standalone` server bundle from inside this pnpm monorepo (Next.js'
 * documented pattern for monorepo Docker builds) — without
 * `outputFileTracingRoot`, Next.js mis-detects the workspace root and
 * silently omits sibling workspace packages (`@bot-genesis/flow-schema`)
 * from the traced output.
 *
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // Workspace packages must be transpiled/bundled in Docker monorepo builds;
  // otherwise Next leaves absolute /repo/packages/... requires that do not
  // exist in the standalone runner image (breaks Server Actions / RSC).
  transpilePackages: [
    "@bot-genesis/provider-contracts",
    "@bot-genesis/flow-schema",
    "@bot-genesis/node-definitions",
    "@bot-genesis/export-import",
  ],
  // Ensure ajv-formats (CJS require inside provider-contracts validators) is
  // present in the traced standalone output even if NFT misses it.
  outputFileTracingIncludes: {
    "/*": [
      "../../node_modules/.pnpm/ajv-formats@*/node_modules/ajv-formats/**/*",
      "../../node_modules/ajv-formats/**/*",
      "../../packages/provider-contracts/dist/**/*",
    ],
  },
  reactStrictMode: true,
};

export default nextConfig;
