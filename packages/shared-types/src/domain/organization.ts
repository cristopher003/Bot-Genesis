/**
 * Wire DTO for the root of the tenancy hierarchy (Épica 2). Hand-written,
 * NOT codegen'd — see domain/index.ts and the top-of-file comment in
 * ../pagination.ts for why this concept has no Python consumer.
 */
export interface Organization {
  id: string;
  name: string;
  createdAt: string; // ISO-8601. NOT Date: this is a JSON wire shape.
  updatedAt: string;
}
