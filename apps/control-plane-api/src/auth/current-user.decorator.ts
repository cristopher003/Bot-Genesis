import { UnauthorizedException, createParamDecorator, type ExecutionContext } from "@nestjs/common";

import type { AuthenticatedUser } from "./auth.types.js";

/**
 * The ONLY sanctioned source of `organizationId` for a handler. Throws rather
 * than returning `undefined` — the failsafe for the whole tenant-isolation
 * model, reached only if `@CurrentUser()` is used on a `@Public()` route (a
 * programming error).
 */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthenticatedUser => {
  const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
  if (!request.user) {
    throw new UnauthorizedException();
  }
  return request.user;
});
