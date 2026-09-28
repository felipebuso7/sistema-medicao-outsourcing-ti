import { describe, expect, it } from "vitest";
import { competenceFromIsoDate, formatCompetence, nextCompetence } from "./schedule-adjustment";

describe("agendamento de ajuste", () => {
  it("deriva o mês do evento e agenda para a competência seguinte, inclusive na virada do ano", () => {
    expect(competenceFromIsoDate("2026-09-03")).toBe("2026-09");
    expect(nextCompetence(competenceFromIsoDate("2026-08-31"))).toBe("2026-09");
    expect(nextCompetence("2026-12")).toBe("2027-01");
    expect(formatCompetence("2027-01")).toBe("01/2027");
  });
  it("recusa datas civis inválidas", () => { expect(() => competenceFromIsoDate("2026-02-30")).toThrow("inválida"); });
});
