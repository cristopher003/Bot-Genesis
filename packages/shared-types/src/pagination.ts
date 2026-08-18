/**
 * Hand-written, TS-only pagination helper types — NOT codegen'd.
 *
 * Per design.md ("which packages are dual-language"): shared-types only
 * codegens contracts that cross the Node<->Python boundary (schemas/). This
 * concept has no Python consumer — apps/runtime-api and
 * apps/standalone-runtime execute flows, they don't paginate anything.
 * apps/control-plane-api (NestJS) needs this for the CRUD list endpoints of
 * Épica 2 (proyectos/bots/versiones), and apps/studio-web (Next.js) needs
 * the exact same request/response shape to call those endpoints — a real,
 * present, dual-Node-consumer need, not a speculative one.
 */

export interface PageRequest {
  page: number;
  pageSize: number;
}

export interface PageResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export const DEFAULT_PAGE_SIZE = 20;

export function toPageResult<T>(items: T[], request: PageRequest, total: number): PageResult<T> {
  return {
    items,
    page: request.page,
    pageSize: request.pageSize,
    total,
  };
}
