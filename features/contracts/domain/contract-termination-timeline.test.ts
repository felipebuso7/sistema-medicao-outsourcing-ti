import { describe, expect, it } from "vitest";
import { calculateContractTerminationTimeline } from "./contract-termination-timeline";

describe("contract termination timeline", () => {
  it("isolates time before a late asset delivery from actual asset usage", () => {
    const result = calculateContractTerminationTimeline({ contractStartsAt: "2026-01-01", contractEndsAt: "2028-06-30", deliveredAt: "2026-10-01", proposedReturnAt: "2027-01-31" });
    expect(result).toMatchObject({
      contractDaysBeforeDelivery: 273,
      assetUsageDays: 123,
      remainingContractDaysAtReturn: 516,
      returnAfterContractEnd: false,
      requiresCommercialRule: true,
    });
  });

  it("does not invent a balance when the proposed return is after contract end", () => {
    const result = calculateContractTerminationTimeline({ contractStartsAt: "2026-01-01", contractEndsAt: "2026-12-31", deliveredAt: "2026-01-01", proposedReturnAt: "2027-01-10" });
    expect(result).toMatchObject({ assetUsageDays: 365, remainingContractDaysAtReturn: 0, returnAfterContractEnd: true });
  });

  it("rejects an asset without a reliable delivery date", () => {
    expect(() => calculateContractTerminationTimeline({ contractStartsAt: "2026-01-01", contractEndsAt: "2026-12-31", deliveredAt: null, proposedReturnAt: "2026-06-01" })).toThrow("não possui data de entrega confiável");
  });
});
