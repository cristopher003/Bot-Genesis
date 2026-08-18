import type { OrganizationRow } from "../database/schema/index.js";
import { toOrganizationDto } from "./organization.mapper.js";

describe("toOrganizationDto", () => {
  it("maps a row field-by-field, converting Date -> ISO-8601 string", () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const updatedAt = new Date("2026-01-02T00:00:00.000Z");
    const row = { id: "org-1", name: "Acme", createdAt, updatedAt } as OrganizationRow;

    const dto = toOrganizationDto(row);

    expect(dto).toEqual({
      id: "org-1",
      name: "Acme",
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
    expect(typeof dto.createdAt).toBe("string");
  });

  it("never forwards a column outside the wire contract (field-by-field, no spread)", () => {
    const row = {
      id: "org-1",
      name: "Acme",
      createdAt: new Date(),
      updatedAt: new Date(),
      // Simulates a future/unexpected column reaching the mapper.
      secretInternalField: "should-never-leak",
    } as OrganizationRow & { secretInternalField: string };

    const dto = toOrganizationDto(row);

    expect(dto).not.toHaveProperty("secretInternalField");
    expect(Object.keys(dto).sort()).toEqual(["createdAt", "id", "name", "updatedAt"]);
  });
});
