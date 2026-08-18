import "reflect-metadata";

import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";

import { AppModule } from "../src/app.module.js";
import { HealthController } from "../src/health/health.controller.js";
import { HealthService } from "../src/health/health.service.js";

describe("AppModule", () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it("bootstraps without error", () => {
    expect(moduleRef).toBeDefined();
  });

  it("resolves HealthController + HealthService via real DI (constructor injection)", () => {
    const controller = moduleRef.get(HealthController);
    const service = moduleRef.get(HealthService);
    expect(controller).toBeInstanceOf(HealthController);
    expect(service).toBeInstanceOf(HealthService);
  });

  it("HealthController#check() returns a real health report via injected ConfigService + shared-types", () => {
    const controller = moduleRef.get(HealthController);
    const report = controller.check();
    expect(report.status).toBe("ok");
    expect(report.schemaVersion).toBe("2026-01");
    expect(report.service).toBe("@bot-genesis/control-plane-api");
    expect(report.recentChecks).toEqual({
      items: ["ok"],
      page: 1,
      pageSize: 1,
      total: 1,
    });
  });
});
