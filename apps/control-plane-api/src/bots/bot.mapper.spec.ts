import type { BotRow } from "../database/schema/index.js";
import { toBotDto } from "./bot.mapper.js";

describe("toBotDto", () => {
  it("maps a row field-by-field, converting Date -> ISO-8601 string", () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const updatedAt = new Date("2026-01-02T00:00:00.000Z");
    const row = {
      id: "bot-1",
      projectId: "project-1",
      name: "Support Bot",
      description: null,
      createdAt,
      updatedAt,
    } as BotRow;

    const dto = toBotDto(row);

    expect(dto).toEqual({
      id: "bot-1",
      projectId: "project-1",
      name: "Support Bot",
      description: null,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
  });

  it("never forwards a column outside the wire contract, and has no organizationId (bots table has none)", () => {
    const row = {
      id: "bot-1",
      projectId: "project-1",
      name: "Support Bot",
      description: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      organizationId: "should-never-leak-bots-has-no-such-column",
    } as BotRow & { organizationId: string };

    const dto = toBotDto(row);

    expect(dto).not.toHaveProperty("organizationId");
    expect(Object.keys(dto).sort()).toEqual(
      ["createdAt", "description", "id", "name", "projectId", "updatedAt"].sort(),
    );
  });
});
