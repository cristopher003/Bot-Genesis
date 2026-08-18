import type { ProjectRow } from "../database/schema/index.js";
import { toProjectDto } from "./project.mapper.js";

describe("toProjectDto", () => {
  it("maps a row field-by-field, converting Date -> ISO-8601 string", () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const updatedAt = new Date("2026-01-02T00:00:00.000Z");
    const row = {
      id: "project-1",
      organizationId: "org-1",
      name: "Support Bot",
      description: null,
      createdAt,
      updatedAt,
    } as ProjectRow;

    const dto = toProjectDto(row);

    expect(dto).toEqual({
      id: "project-1",
      organizationId: "org-1",
      name: "Support Bot",
      description: null,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
  });

  it("never forwards a column outside the wire contract (field-by-field, no spread)", () => {
    const row = {
      id: "project-1",
      organizationId: "org-1",
      name: "Support Bot",
      description: "desc",
      createdAt: new Date(),
      updatedAt: new Date(),
      passwordHash: "should-never-leak-here-either",
    } as ProjectRow & { passwordHash: string };

    const dto = toProjectDto(row);

    expect(dto).not.toHaveProperty("passwordHash");
    expect(Object.keys(dto).sort()).toEqual(
      ["createdAt", "description", "id", "name", "organizationId", "updatedAt"].sort(),
    );
  });
});
