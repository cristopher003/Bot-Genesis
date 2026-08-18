import { Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { decryptSecret, encryptSecret, parseSecretsMasterKey } from "./secret-crypto.js";
import type { OrganizationSecretListItem } from "./organization-secret.mapper.js";
import { OrganizationSecretsRepository } from "./organization-secrets.repository.js";

@Injectable()
export class OrganizationSecretsService {
  private readonly masterKey: Buffer;

  constructor(
    private readonly repository: OrganizationSecretsRepository,
    config: ConfigService,
  ) {
    this.masterKey = parseSecretsMasterKey(config.getOrThrow<string>("SECRETS_MASTER_KEY"));
  }

  list(organizationId: string): Promise<OrganizationSecretListItem[]> {
    return this.repository.listMeta(organizationId);
  }

  async upsert(organizationId: string, name: string, value: string): Promise<OrganizationSecretListItem> {
    const ciphertext = encryptSecret(value, this.masterKey);
    return this.repository.upsert(organizationId, name, ciphertext);
  }

  async delete(organizationId: string, name: string): Promise<void> {
    const deleted = await this.repository.delete(organizationId, name);
    if (!deleted) {
      throw new NotFoundException("Secret not found");
    }
  }

  /** Decrypt all org secrets for the playground hop (never returned to Studio). */
  async buildSecretOverlay(organizationId: string): Promise<Record<string, string>> {
    const rows = await this.repository.listCiphertextRows(organizationId);
    const overlay: Record<string, string> = {};
    for (const row of rows) {
      overlay[row.name] = decryptSecret(row.ciphertext, this.masterKey);
    }
    return overlay;
  }
}
