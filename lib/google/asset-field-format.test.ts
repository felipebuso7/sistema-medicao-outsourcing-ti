import { describe, expect, it } from "vitest";
import { extractCostCenter, extractItem, extractModel, extractPatrimony, formatBrazilDate } from "./asset-field-format";

describe("normalização de campos do Milldesk para planilhas", () => {
  it("separa centro de custo e patrimônio", () => {
    expect(extractCostCenter("CC 2160 | Patrim. 449")).toBe("2160");
    expect(extractPatrimony("CC 2160 | Patrim. 449")).toBe("449");
  });

  it("separa modelo e item", () => {
    expect(extractModel("Moto G06 - Item 24288")).toBe("Moto G06");
    expect(extractItem("Moto G06 - Item 24288")).toBe("24288");
  });

  it("mantém datas como texto brasileiro, sem fórmula do Sheets", () => {
    expect(formatBrazilDate("2026-09-01")).toBe("01/09/2026");
    expect(formatBrazilDate(null)).toBe("");
  });
});
