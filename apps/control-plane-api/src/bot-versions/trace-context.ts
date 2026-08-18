import { randomBytes } from "node:crypto";

// W3C Trace Context §3.2.2.3 — version 00, and neither trace-id nor
// parent-id may be all zeroes.
const TRACEPARENT = /^00-(?!0{32})[0-9a-f]{32}-(?!0{16})[0-9a-f]{16}-[0-9a-f]{2}$/;

/**
 * Forwards the caller's traceparent when present and well-formed, otherwise
 * synthesizes a fresh SAMPLED one so ADR-0008 correlation still survives the hop.
 *
 * This is HEADER-LEVEL propagation, deliberately: control-plane-api does not
 * wire the OTel SDK today (@bot-genesis/observability is not among its
 * dependencies), so there is no active span to derive a context from. When it
 * does adopt the SDK, replace this with the propagator API — the call site
 * does not change.
 */
export function resolveTraceparent(header: unknown): string {
  if (typeof header === "string" && TRACEPARENT.test(header)) return header;
  return `00-${randomBytes(16).toString("hex")}-${randomBytes(8).toString("hex")}-01`;
}
