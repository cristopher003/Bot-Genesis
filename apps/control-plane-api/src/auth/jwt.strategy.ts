import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

import type { AuthenticatedUser, JwtPayload } from "./auth.types.js";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false, // explicit: expiry IS enforced
      secretOrKey: configService.getOrThrow<string>("JWT_SECRET"),
    });
  }

  /**
   * Signature verification already happened. This narrows the payload to the
   * two fields the whole authorization model depends on — nothing else from
   * the token is ever trusted downstream. Deliberately does NOT re-read the
   * user from the database: the token is short-lived and stateless
   * (revocation/refresh rotation are explicit out-of-scope items), so a DB
   * round-trip per request would buy nothing without a revocation list.
   */
  validate(payload: JwtPayload): AuthenticatedUser {
    return { userId: payload.sub, organizationId: payload.organizationId };
  }
}
