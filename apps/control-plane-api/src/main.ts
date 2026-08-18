import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { ValidationPipe } from "@nestjs/common";

import { AppModule } from "./app.module.js";
import { configureCors } from "./cors.js";

/**
 * Control plane bootstrap (ADR-0005: NestJS). Reads `PORT` via the
 * already-bootstrapped app's `ConfigService` (registered globally by
 * `AppModule`'s `ConfigModule.forRoot({ isGlobal: true })`) instead of a
 * raw `process.env.PORT` read, per project standards ("ConfigModule/
 * ConfigService for env vars, not raw process.env").
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties with no decorator
      forbidNonWhitelisted: true, // ...and 400 if the client sent any
      transform: true, // required for @Type(() => Number) on query DTOs
    }),
  );
  const configService = app.get(ConfigService);
  configureCors(app, configService);
  const port = configService.get<number>("PORT", 3001);
  await app.listen(port);
  // eslint-disable-next-line no-console -- intentional startup log, not debug noise
  console.log(`[control-plane-api] listening on port ${port}`);
}

void bootstrap();
