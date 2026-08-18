/**
 * Named PublicUser, not User, ON PURPOSE: the name itself asserts that this
 * type can never carry `passwordHash`. There is no `User` wire type at all —
 * `password_hash` never crosses a repository boundary except inside
 * `apps/control-plane-api/src/auth/users.repository.ts`'s narrow, unexported
 * `UserCredentials` type, which is never a shared DTO.
 */
export interface PublicUser {
  id: string;
  organizationId: string;
  email: string;
  createdAt: string;
}
