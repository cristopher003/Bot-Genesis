import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import type { Bot, PageResult, Project } from "@bot-genesis/shared-types";

import { mockFn, type AnyMock } from "../../test/mock-fn.js";
import { ProjectsRepository } from "../projects/projects.repository.js";
import { BotsRepository } from "./bots.repository.js";
import { BotsService } from "./bots.service.js";

describe("BotsService", () => {
  let service: BotsService;
  let botsRepository: {
    findMany: AnyMock;
    findOne: AnyMock;
    create: AnyMock;
    update: AnyMock;
    delete: AnyMock;
  };
  let projectsRepository: { findOne: AnyMock };

  const project: Project = {
    id: "project-1",
    organizationId: "org-1",
    name: "Support Bot Project",
    description: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  const bot: Bot = {
    id: "bot-1",
    projectId: "project-1",
    name: "Support Bot",
    description: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  beforeEach(async () => {
    botsRepository = {
      findMany: mockFn(),
      findOne: mockFn(),
      create: mockFn(),
      update: mockFn(),
      delete: mockFn(),
    };
    projectsRepository = { findOne: mockFn() };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        BotsService,
        { provide: BotsRepository, useValue: botsRepository },
        { provide: ProjectsRepository, useValue: projectsRepository },
      ],
    }).compile();

    service = moduleRef.get(BotsService);
  });

  describe("findMany", () => {
    it("verifies the parent project belongs to the org BEFORE listing", async () => {
      projectsRepository.findOne.mockResolvedValue(project);
      const page: PageResult<Bot> = { items: [bot], page: 1, pageSize: 20, total: 1 };
      botsRepository.findMany.mockResolvedValue(page);

      const result = await service.findMany("org-1", { projectId: "project-1", page: 1, pageSize: 20 });

      expect(projectsRepository.findOne).toHaveBeenCalledWith("org-1", "project-1");
      expect(botsRepository.findMany).toHaveBeenCalledWith("org-1", "project-1", {
        projectId: "project-1",
        page: 1,
        pageSize: 20,
      });
      expect(result).toBe(page);
    });

    it("404s (not an empty page) when the projectId belongs to another org", async () => {
      projectsRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findMany("org-B", { projectId: "org-A-project", page: 1, pageSize: 20 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(botsRepository.findMany).not.toHaveBeenCalled();
    });
  });

  describe("findOne", () => {
    it("returns the bot when visible to the caller's org", async () => {
      botsRepository.findOne.mockResolvedValue(bot);

      const result = await service.findOne("org-1", "bot-1");

      expect(result).toBe(bot);
    });

    it("throws NotFoundException when not visible to the caller's org", async () => {
      botsRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne("org-B", "org-A-bot")).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("create", () => {
    it("verifies the parent project belongs to the org, then creates via projectId (not organizationId)", async () => {
      projectsRepository.findOne.mockResolvedValue(project);
      botsRepository.create.mockResolvedValue(bot);

      const result = await service.create("org-1", { projectId: "project-1", name: "Support Bot" });

      expect(projectsRepository.findOne).toHaveBeenCalledWith("org-1", "project-1");
      expect(botsRepository.create).toHaveBeenCalledWith("project-1", { projectId: "project-1", name: "Support Bot" });
      expect(result).toBe(bot);
    });

    it("404s and never calls repository.create when the project belongs to another org (FK alone would allow it)", async () => {
      projectsRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create("org-B", { projectId: "org-A-project", name: "hijack" }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(botsRepository.create).not.toHaveBeenCalled();
    });
  });

  describe("update", () => {
    it("returns the updated bot", async () => {
      botsRepository.update.mockResolvedValue({ ...bot, name: "Renamed" });

      const result = await service.update("org-1", "bot-1", { name: "Renamed" });

      expect(result.name).toBe("Renamed");
    });

    it("throws NotFoundException for a cross-org update attempt", async () => {
      botsRepository.update.mockResolvedValue(null);

      await expect(service.update("org-B", "org-A-bot", { name: "pwned" })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe("delete", () => {
    it("resolves when a row was deleted", async () => {
      botsRepository.delete.mockResolvedValue(true);

      await expect(service.delete("org-1", "bot-1")).resolves.toBeUndefined();
    });

    it("throws NotFoundException for a cross-org delete attempt", async () => {
      botsRepository.delete.mockResolvedValue(false);

      await expect(service.delete("org-B", "org-A-bot")).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
