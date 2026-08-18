import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule, type JwtModuleOptions } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";

import { DatabaseModule } from "../database/database.module.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { JwtStrategy } from "./jwt.strategy.js";
import { UsersRepository } from "./users.repository.js";

/**
 * Imports `DatabaseModule` directly (not `@Global()` — every module that
 * needs `DRIZZLE` imports it explicitly, per project standards) so
 * `UsersRepository` can inject it. This is independent of Phase 7's
 * `AppModule` wiring: `AuthModule` composes its own dependency graph here.
 */
@Module({
  imports: [
    DatabaseModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService): JwtModuleOptions => ({
        // getOrThrow: an unset JWT_SECRET must abort boot, never silently
        // fall back to a default that would sign forgeable tokens.
        secret: configService.getOrThrow<string>("JWT_SECRET"),
        signOptions: { expiresIn: configService.get<string>("JWT_EXPIRES_IN", "1h") },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, UsersRepository, JwtStrategy],
})
export class AuthModule {}
