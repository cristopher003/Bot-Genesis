import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import type { Organization } from "@bot-genesis/shared-types";

import { mockFn, type AnyMock } from "../../test/mock-fn.js";
import { OrganizationsRepository } from "./organizations.repository.js";
import { OrganizationsService } from "./organizations.service.js";

describe("OrganizationsService", () => {
  let service: OrganizationsService;
  let repository: { findOne: AnyMock; update: AnyMock };

  const organization: Organization = {
    id: "org-1",
    name: "Acme",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  beforeEach(async () => {
    repository = { findOne: mockFn(), update: mockFn() };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [OrganizationsService, { provide: OrganizationsRepository, useValue: repository }],
    }).compile();

    service = moduleRef.get(OrganizationsService);
  });

  describe("getMine", () => {
    it("returns the org-scoped organization", async () => {
      repository.findOne.mockResolvedValue(organization);

      const result = await service.getMine("org-1");

      expect(repository.findOne).toHaveBeenCalledWith("org-1");
      expect(result).toBe(organization);
    });

    it("throws NotFoundException when the repository returns null", async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.getMine("org-1")).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("updateMine", () => {
    it("delegates to the repository with organizationId as scope+resource id", async () => {
      repository.update.mockResolvedValue({ ...organization, name: "Renamed" });

      const result = await service.updateMine("org-1", { name: "Renamed" });

      expect(repository.update).toHaveBeenCalledWith("org-1", { name: "Renamed" });
      expect(result.name).toBe("Renamed");
    });

    it("throws NotFoundException when the repository returns null", async () => {
      repository.update.mockResolvedValue(null);

      await expect(service.updateMine("org-1", { name: "x" })).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
