/** Simple character-window chunker for MVP RAG ingest. */

const DEFAULT_CHUNK_SIZE = 800;
const DEFAULT_OVERLAP = 120;

export function chunkText(
  text: string,
  options?: { chunkSize?: number; overlap?: number },
): string[] {
  const chunkSize = options?.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const overlap = options?.overlap ?? DEFAULT_OVERLAP;
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [normalized];

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    const end = Math.min(start + chunkSize, normalized.length);
    const slice = normalized.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= normalized.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

export function formatEmbeddingLiteral(values: number[]): string {
  if (!values.every((n) => typeof n === "number" && Number.isFinite(n))) {
    throw new Error("embedding contains non-finite numbers");
  }
  return `[${values.join(",")}]`;
}

/** Safe for sql.raw after formatEmbeddingLiteral — only digits, signs, dots, e, commas, brackets. */
export function assertVectorLiteral(literal: string): string {
  if (!/^\[[-0-9eE+.,]+\]$/.test(literal)) {
    throw new Error("refusing unsafe vector literal");
  }
  return literal;
}
