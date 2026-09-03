import { describe, expect, it } from "vitest";
import { changeRequestSchema } from "./change-request";

const valid = { title: "Atualizar integração", description: "Atualização controlada da integração.", justification: "Correção necessária", impact: "Janela de cinco minutos", implementationPlan: "Implantar nova versão", rollbackPlan: "Restaurar versão anterior", testPlan: "Validar consulta de ativos", risk: "MEDIUM" as const };

describe("change request validation", () => {
  it("accepts a complete request", () => expect(changeRequestSchema.safeParse(valid).success).toBe(true));
  it("rejects missing rollback evidence", () => expect(changeRequestSchema.safeParse({ ...valid, rollbackPlan: "" }).success).toBe(false));
  it("rejects an inverted schedule", () => expect(changeRequestSchema.safeParse({ ...valid, plannedStartAt: "2026-09-02T10:00", plannedEndAt: "2026-09-02T09:00" }).success).toBe(false));
});
