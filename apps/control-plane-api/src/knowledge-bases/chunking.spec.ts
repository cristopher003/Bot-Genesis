import { describe, expect, it } from "@jest/globals";

import { assertVectorLiteral, chunkText, formatEmbeddingLiteral } from "./chunking.js";

describe("chunkText", () => {
  it("returns a single chunk for short text", () => {
    expect(chunkText("hola mundo")).toEqual(["hola mundo"]);
  });

  it("splits long text with overlap", () => {
    const text = "a".repeat(1000);
    const chunks = chunkText(text, { chunkSize: 400, overlap: 50 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("").includes("a")).toBe(true);
  });
});

describe("formatEmbeddingLiteral", () => {
  it("formats a safe vector literal", () => {
    const literal = formatEmbeddingLiteral([0.1, -2, 3e-2]);
    expect(assertVectorLiteral(literal)).toBe(literal);
  });
});
