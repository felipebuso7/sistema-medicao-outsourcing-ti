import { describe, expect, it } from "vitest";
import { planNextContractAlerts } from "./contract-alert-schedule";

const contract = {
  startedAt: "2026-01-01",
  endsAt: "2028-06-30",
  adjustmentIndex: "IGPM" as const,
  adjustmentFrequencyMonths: 12,
  adjustmentBaseDate: "2027-01-01",
  renewalNoticeMonths: 3,
};

describe("contract alert schedule", () => {
  it("creates an actionable planning alert three months before the annual adjustment", () => {
    const alerts = planNextContractAlerts(contract, "2026-10-01");
    expect(alerts.find((alert) => alert.kind === "ADJUSTMENT_DUE")).toMatchObject({
      referenceDate: "2027-01-01", actionableFrom: "2026-10-01", state: "DUE",
    });
  });

  it("keeps the contract ending warning separate from the actual end-date event", () => {
    const alerts = planNextContractAlerts(contract, "2028-03-30");
    expect(alerts.find((alert) => alert.kind === "RENEWAL_WARNING")).toMatchObject({
      referenceDate: "2028-06-30", actionableFrom: "2028-03-30", state: "DUE",
    });
    expect(alerts.find((alert) => alert.kind === "CONTRACT_ENDING")).toMatchObject({
      referenceDate: "2028-06-30", actionableFrom: "2028-06-30", state: "UPCOMING",
    });
  });

  it("does not schedule price-related alerts when the contract has no adjustment index", () => {
    const alerts = planNextContractAlerts({ ...contract, adjustmentIndex: "NONE", adjustmentBaseDate: null }, "2026-10-01");
    expect(alerts.map((alert) => alert.kind)).not.toContain("ADJUSTMENT_DUE");
  });

  it("clamps month-end dates safely", () => {
    const alerts = planNextContractAlerts({ ...contract, endsAt: "2027-02-28", adjustmentBaseDate: "2026-01-31" }, "2026-11-01");
    expect(alerts.find((alert) => alert.kind === "ADJUSTMENT_DUE")).toMatchObject({ referenceDate: "2027-01-31", actionableFrom: "2026-10-31" });
  });
});
