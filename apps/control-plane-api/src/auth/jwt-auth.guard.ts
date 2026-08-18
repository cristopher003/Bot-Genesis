import { Injectable, type ExecutionContext } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Reflector } from "@nestjs/core";
import type { Observable } from "rxjs";

import { IS_PUBLIC_KEY } from "./public.decorator.js";

/**
 * Registered globally via `APP_GUARD` (app.module.ts, Phase 7) — fail-closed
 * by default. Every route requires a valid bearer token unless explicitly
 * marked `@Public()`.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    // getAllAndOverride: a handler-level @Public() wins over the class level,
    // so a public controller can still hold a protected route (and vice versa).
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) {
      return true;
    }
    return super.canActivate(context);
  }
}
