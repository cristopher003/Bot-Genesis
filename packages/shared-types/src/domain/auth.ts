/**
 * Response of both `POST /auth/register` and `POST /auth/login`. Deliberately
 * carries NOTHING else (no user object) — there is structurally no place a
 * `password_hash` could leak through this type.
 */
export interface AuthTokenResponse {
  accessToken: string;
  tokenType: "Bearer";
}
