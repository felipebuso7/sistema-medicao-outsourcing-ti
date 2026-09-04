import { describe, expect, it } from "vitest";
import { aggregateBillings } from "@/services/dashboard/load-dashboard-summary";

describe("aggregateBillings", () => {
  it("soma os valores em reais e reconhece estados posteriores ao envio", () => {
    expect(aggregateBillings([
      { status: "CALCULATED", final_amount: "100.25" },
      { status: "SENT", final_amount: 200 },
      { status: "APPROVED", final_amount: "50.50" },
      { status: "INVOICED", final_amount: null },
    ])).toEqual({ billings: 4, sentBillings: 3, totalAmount: 350.75 });
  });
});
