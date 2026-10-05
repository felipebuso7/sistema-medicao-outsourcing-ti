import { describe, expect, it } from "vitest";
import { companyCycleLabel, resolveCompanyBillingCycle } from "./company-billing-cycle";

describe("company billing cycles", () => {
  it("keeps the calendar-month policy complete, including a 31-day month", () => {
    expect(resolveCompanyBillingCycle("2026-09-30", { cycleStartDay: 1, scheduledSendDay: 1, scheduledSendMonthOffset: 1, contestationHours: 72 })).toEqual({
      startDate: "2026-09-01", endDate: "2026-09-30", scheduledSendDate: "2026-10-01", totalDays: 30,
    });
    expect(resolveCompanyBillingCycle("2026-10-31", { cycleStartDay: 1, scheduledSendDay: 1, scheduledSendMonthOffset: 1, contestationHours: 72 }).endDate).toBe("2026-10-31");
  });

  it("calculates a 26-to-25 cycle without dropping days", () => {
    expect(resolveCompanyBillingCycle("2026-09-30", { cycleStartDay: 26, scheduledSendDay: 25, scheduledSendMonthOffset: 0, contestationHours: 72 })).toEqual({
      startDate: "2026-09-26", endDate: "2026-10-25", scheduledSendDate: "2026-10-25", totalDays: 30,
    });
    expect(resolveCompanyBillingCycle("2026-09-24", { cycleStartDay: 26, scheduledSendDay: 25, scheduledSendMonthOffset: 0, contestationHours: 72 }).startDate).toBe("2026-08-26");
  });

  it("describes the policy in user-facing terms", () => {
    expect(companyCycleLabel({ cycleStartDay: 1 })).toBe("Do dia 01 ao último dia de cada mês");
    expect(companyCycleLabel({ cycleStartDay: 26 })).toBe("Do dia 26 ao dia 25 do mês seguinte");
  });
});
