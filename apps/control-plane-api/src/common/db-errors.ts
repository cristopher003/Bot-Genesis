/**
 * True when `error` is a Postgres `unique_violation` (SQLSTATE 23505), the
 * error `node-postgres` throws for a violated `unique(...)` table
 * constraint. Services map this to `ConflictException` (409) instead of
 * letting it surface as an unhandled 500 — see design.md "unique(...) as a
 * table-level constraint... yields a predictable 23505 violation the
 * service can map."
 */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}
