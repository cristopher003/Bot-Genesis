import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import type { PageResult, Project } from "@bot-genesis/shared-types";

import { mockFn, type AnyMock } from "../../test/mock-fn.js";
import { ProjectsRepository } from "./projects.repository.js";
import { ProjectsService } from "./projects.service.js";

describe("ProjectsService", () => {
  let service: ProjectsService;
  let repository: {
    findMany: AnyMock;
    findOne: AnyMock;
    create: AnyMock;
    update: AnyMock;
    delete: AnyMock;
  };

  const project: Project = {
    id: "project-1",
    organizationId: "org-1",
    name: "Support Bot",
    description: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  beforeEach(async () => {
    repository = {
      findMany: mockFn(),
      findOne: mockFn(),
      create: mockFn(),
      update: mockFn(),
      delete: mockFn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [ProjectsService, { provide: ProjectsRepository, useValue: repository }],
    }).compile();

    service = moduleRef.get(ProjectsService);
  });

  it("findMany delegates to the org-scoped repository call", async () => {
    const page: PageResult<Project> = { items: [project], page: 1, pageSize: 20, total: 1 };
    repository.findMany.mockResolvedValue(page);

    const result = await service.findMany("org-1", { page: 1, pageSize: 20 });

    expect(repository.findMany).toHaveBeenCalledWith("org-1", { page: 1, pageSize: 20 });
    expect(result).toBe(page);
  });

  describe("findOne", () => {
    it("returns the project when found", async () => {
      repository.findOne.mockResolvedValue(project);

      const result = await service.findOne("org-1", "project-1");

      expect(repository.findOne).toHaveBeenCalledWith("org-1", "project-1");
      expect(result).toBe(project);
    });

    it("throws NotFoundException (404, not a leak) when the repository returns null", async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.findOne("org-1", "does-not-exist")).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  it("create delegates to the repository", async () => {
    repository.create.mockResolvedValue(project);

    const result = await service.create("org-1", { name: "Support Bot" });

    expect(repository.create).toHaveBeenCalledWith("org-1", { name: "Support Bot" });
    expect(result).toBe(project);
  });

  describe("update", () => {
    it("returns the updated project", async () => {
      repository.update.mockResolvedValue({ ...project, name: "Renamed" });

      const result = await service.update("org-1", "project-1", { name: "Renamed" });

      expect(repository.update).toHaveBeenCalledWith("org-1", "project-1", { name: "Renamed" });
      expect(result.name).toBe("Renamed");
    });

    it("throws NotFoundException when the repository returns null (out-of-org update attempt)", async () => {
      repository.update.mockResolvedValue(null);

      await expect(service.update("org-1", "other-orgs-project", { name: "x" })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe("delete", () => {
    it("resolves when the repository reports a row was deleted", async () => {
      repository.delete.mockResolvedValue(true);

      await expect(service.delete("org-1", "project-1")).resolves.toBeUndefined();
    });

    it("throws NotFoundException when the repository reports nothing was deleted", async () => {
      repository.delete.mockResolvedValue(false);

      await expect(service.delete("org-1", "other-orgs-project")).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
