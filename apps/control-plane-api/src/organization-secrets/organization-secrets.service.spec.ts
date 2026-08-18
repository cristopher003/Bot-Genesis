import { NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";

import { mockFn, type AnyMock } from "../../test/mock-fn.js";
import { encryptSecret, parseSecretsMasterKey } from "./secret-crypto.js";
import { OrganizationSecretsRepository } from "./organization-secrets.repository.js";
import { OrganizationSecretsService } from "./organization-secrets.service.js";

describe("OrganizationSecretsService", () => {
  const masterHex = "0707070707070707070707070707070707070707070707070707070707070707";
  const key = parseSecretsMasterKey(masterHex);

  let service: OrganizationSecretsService;
  let repository: {
    listMeta: AnyMock;
    listCiphertextRows: AnyMock;
    upsert: AnyMock;
    delete: AnyMock;
  };

  beforeEach(async () => {
    repository = {
      listMeta: mockFn(),
      listCiphertextRows: mockFn(),
      upsert: mockFn(),
      delete: mockFn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationSecretsService,
        { provide: OrganizationSecretsRepository, useValue: repository },
        {
          provide: ConfigService,
          useValue: { getOrThrow: (name: string) => (name === "SECRETS_MASTER_KEY" ? masterHex : undefined) },
        },
      ],
    }).compile();

    service = moduleRef.get(OrganizationSecretsService);
  });

  it("list returns metadata only from repository", async () => {
    const items = [{ id: "1", name: "GEMINI_API_KEY", updatedAt: "2026-01-01T00:00:00.000Z" }];
    repository.listMeta.mockResolvedValue(items);
    await expect(service.list("org-1")).resolves.toEqual(items);
    expect(repository.listMeta).toHaveBeenCalledWith("org-1");
  });

  it("upsert encrypts before repository write", async () => {
    repository.upsert.mockImplementation(async (_org: string, name: string, ciphertext: string) => {
      expect(ciphertext).not.toContain("plain-secret");
      expect(ciphertext.split(":")).toHaveLength(3);
      return { id: "1", name, updatedAt: "2026-01-01T00:00:00.000Z" };
    });
    const result = await service.upsert("org-1", "GEMINI_API_KEY", "plain-secret");
    expect(result.name).toBe("GEMINI_API_KEY");
  });

  it("delete throws NotFound when missing", async () => {
    repository.delete.mockResolvedValue(false);
    await expect(service.delete("org-1", "MISSING")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("buildSecretOverlay decrypts ciphertext rows", async () => {
    repository.listCiphertextRows.mockResolvedValue([
      {
        id: "1",
        organizationId: "org-1",
        name: "GEMINI_API_KEY",
        ciphertext: encryptSecret("vault-value", key),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    await expect(service.buildSecretOverlay("org-1")).resolves.toEqual({ GEMINI_API_KEY: "vault-value" });
  });
});
