export const changeStatuses = [
  "DRAFT",
  "ASSESSMENT",
  "AUTHORIZED",
  "SCHEDULED",
  "IMPLEMENTING",
  "REVIEW",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;

export type ChangeStatus = (typeof changeStatuses)[number];
export type ChangeRisk = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

const transitions: Record<ChangeStatus, readonly ChangeStatus[]> = {
  DRAFT: ["ASSESSMENT", "CANCELLED"],
  ASSESSMENT: ["AUTHORIZED", "REJECTED", "DRAFT", "CANCELLED"],
  AUTHORIZED: ["SCHEDULED", "CANCELLED"],
  SCHEDULED: ["IMPLEMENTING", "CANCELLED"],
  IMPLEMENTING: ["REVIEW"],
  REVIEW: ["COMPLETED", "IMPLEMENTING"],
  COMPLETED: [],
  REJECTED: ["DRAFT"],
  CANCELLED: [],
};

export function canTransitionChange(from: ChangeStatus, to: ChangeStatus): boolean {
  return from !== to && transitions[from].includes(to);
}

export function requiresIndependentAuthorization(risk: ChangeRisk): boolean {
  return risk === "HIGH" || risk === "CRITICAL";
}

export function validateChangeReadiness(input: {
  risk: ChangeRisk;
  impact: string;
  implementationPlan: string;
  rollbackPlan: string;
  testPlan: string;
}): string[] {
  const missing: string[] = [];
  if (!input.impact.trim()) missing.push("impact");
  if (!input.implementationPlan.trim()) missing.push("implementationPlan");
  if (!input.rollbackPlan.trim()) missing.push("rollbackPlan");
  if (!input.testPlan.trim()) missing.push("testPlan");
  return missing;
}
