/** Exactly the claims we sign. `sub` is the user id (RFC 7519 §4.1.2). */
export interface JwtPayload {
  sub: string;
  organizationId: string;
  iat?: number;
  exp?: number;
}

/** What `JwtStrategy#validate` puts on `request.user`. No email, no hash. */
export interface AuthenticatedUser {
  userId: string;
  organizationId: string;
}
