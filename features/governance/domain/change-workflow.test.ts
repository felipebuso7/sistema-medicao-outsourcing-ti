import { describe, expect, it } from "vitest";

import {
  canTransitionChange,
  requiresIndependentAuthorization,
  validateChangeReadiness,
} from "./change-workflow";

describe("change enablement governance", () => {
  it("requires assessment and authorization before implementation", () => {
    expect(canTransitionChange("DRAFT", "IMPLEMENTING")).toBe(false);
    expect(canTransitionChange("DRAFT", "ASSESSMENT")).toBe(true);
    expect(canTransitionChange("ASSESSMENT", "AUTHORIZED")).toBe(true);
    expect(canTransitionChange("SCHEDULED", "IMPLEMENTING")).toBe(true);
  });

  it("requires independent authorization for higher risks", () => {
    expect(requiresIndependentAuthorization("HIGH")).toBe(true);
    expect(requiresIndependentAuthorization("CRITICAL")).toBe(true);
    expect(requiresIndependentAuthorization("LOW")).toBe(false);
  });

  it("reports missing implementation evidence", () => {
    expect(
      validateChangeReadiness({
        risk: "MEDIUM",
        impact: "",
        implementationPlan: "Aplicar a migração",
        rollbackPlan: "",
        testPlan: "Executar testes automatizados",
      }),
    ).toEqual(["impact", "rollbackPlan"]);
  });
});
