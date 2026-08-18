import { SetMetadata, type CustomDecorator } from "@nestjs/common";

export const IS_PUBLIC_KEY = "auth:isPublic";

/** Opt a route (or a whole controller) out of the global JwtAuthGuard. */
export const Public = (): CustomDecorator => SetMetadata(IS_PUBLIC_KEY, true);
