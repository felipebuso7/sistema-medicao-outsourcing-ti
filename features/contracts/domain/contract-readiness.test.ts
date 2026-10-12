import { describe, expect, it } from "vitest";
import { assessContractReadiness } from "./contract-readiness";

const base = { adjustmentIndex: "IGPM" as const, adjustmentBaseDate: "2027-01-01", notificationRecipients: ["financeiro@servicia.com.br"], terminationRule: "PENDING_DEFINITION" as const };

describe("contract readiness", () => {
  it("does not falsely mark a contract as ready while its termination formula is undefined", () => {
    const result = assessContractReadiness(base);
    expect(result.readyCount).toBe(2);
    expect(result.readyForFutureAutomation).toBe(false);
    expect(result.checks.find((check) => check.id === "TERMINATION")?.ready).toBe(false);
  });

  it("accepts contracts without periodic adjustment when recipients and a termination policy exist", () => {
    const result = assessContractReadiness({ ...base, adjustmentIndex: "NONE", adjustmentBaseDate: null, terminationRule: "MANUAL" });
    expect(result).toMatchObject({ readyCount: 3, totalCount: 3, readyForFutureAutomation: true });
  });
});
