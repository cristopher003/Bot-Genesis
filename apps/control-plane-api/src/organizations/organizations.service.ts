import { Injectable, NotFoundException } from "@nestjs/common";
import type { Organization } from "@bot-genesis/shared-types";

import type { UpdateOrganizationDto } from "./dto/update-organization.dto.js";
import { OrganizationsRepository } from "./organizations.repository.js";

@Injectable()
export class OrganizationsService {
  constructor(private readonly organizationsRepository: OrganizationsRepository) {}

  async getMine(organizationId: string): Promise<Organization> {
    const organization = await this.organizationsRepository.findOne(organizationId);
    if (!organization) {
      // Unreachable in practice: a valid JWT always carries an organizationId
      // that exists (no delete route exists). Fail loudly rather than
      // silently, in case that invariant is ever broken upstream.
      throw new NotFoundException("Organization not found");
    }
    return organization;
  }

  async updateMine(organizationId: string, dto: UpdateOrganizationDto): Promise<Organization> {
    const organization = await this.organizationsRepository.update(organizationId, dto);
    if (!organization) {
      throw new NotFoundException("Organization not found");
    }
    return organization;
  }
}
