import type { INestApplication } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

type CorsConfig = Pick<ConfigService, "get">;

export function configureCors(app: INestApplication, configService: CorsConfig): void {
  const configuredOrigins = configService.get<string>("CORS_ORIGIN");
  const isDevelopment = configService.get<string>("NODE_ENV", "development") === "development";
  if (!configuredOrigins && !isDevelopment) {
    throw new Error("CORS_ORIGIN must be configured outside development");
  }

  const allowedOrigins = (configuredOrigins ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    credentials: true,
  });
}
