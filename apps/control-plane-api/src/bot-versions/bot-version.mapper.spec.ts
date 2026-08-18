import type { BotVersionRow } from "../database/schema/index.js";
import { toBotVersionDto } from "./bot-version.mapper.js";

const CANVAS = { schemaVersion: "2026-01", canvasId: "c1", nodes: [], edges: [] };
const FLOW_IR = {
  schemaVersion: "2026-01",
  flowId: "bot-001",
  version: "0.1.0",
  nodes: [],
  edges: [],
};

describe("toBotVersionDto", () => {
  it("maps a row field-by-field, converting Date -> ISO-8601 string, and passes canvas/flowIr through untouched", () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const updatedAt = new Date("2026-01-01T00:00:00.000Z");
    const row = {
      id: "version-1",
      botId: "bot-1",
      version: "0.1.0",
      schemaVersion: "2026-01",
      canvas: CANVAS,
      flowIr: FLOW_IR,
      createdAt,
      updatedAt,
    } as unknown as BotVersionRow;

    const dto = toBotVersionDto(row);

    expect(dto).toEqual({
      id: "version-1",
      botId: "bot-1",
      version: "0.1.0",
      schemaVersion: "2026-01",
      canvas: CANVAS,
      flowIr: FLOW_IR,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
  });

  it("never forwards a column outside the wire contract (field-by-field, no spread)", () => {
    const row = {
      id: "version-1",
      botId: "bot-1",
      version: "0.1.0",
      schemaVersion: "2026-01",
      canvas: CANVAS,
      flowIr: FLOW_IR,
      createdAt: new Date(),
      updatedAt: new Date(),
      internalDraftFlag: true,
    } as unknown as BotVersionRow & { internalDraftFlag: boolean };

    const dto = toBotVersionDto(row);

    expect(dto).not.toHaveProperty("internalDraftFlag");
    expect(Object.keys(dto).sort()).toEqual(
      ["botId", "canvas", "createdAt", "flowIr", "id", "schemaVersion", "updatedAt", "version"].sort(),
    );
  });
});
