export type ContractReadinessInput = {
  adjustmentIndex: "IGPM" | "IPCA" | "FIXED" | "NONE" | "OTHER";
  adjustmentBaseDate: string | null;
  notificationRecipients: string[];
  terminationRule: "PENDING_DEFINITION" | "REMAINING_BALANCE" | "PERCENTAGE_OF_REMAINING" | "FIXED_PER_ASSET" | "NO_PENALTY" | "MANUAL";
};

export type ContractReadinessCheck = { id: "RECIPIENTS" | "ADJUSTMENT" | "TERMINATION"; label: string; ready: boolean; detail: string };

/**
 * This is a transparent checklist, not an activation switch. A passing result
 * never sends mail, changes price, creates an adjustment, or affects a BM.
 */
export function assessContractReadiness(input: ContractReadinessInput) {
  const checks: ContractReadinessCheck[] = [
    { id: "RECIPIENTS", label: "Destinatários", ready: input.notificationRecipients.length > 0, detail: input.notificationRecipients.length ? `${input.notificationRecipients.length} e-mail(s) configurado(s).` : "Defina quem receberá os futuros alertas." },
    { id: "ADJUSTMENT", label: "Reajuste", ready: input.adjustmentIndex === "NONE" || Boolean(input.adjustmentBaseDate), detail: input.adjustmentIndex === "NONE" ? "Contrato sem reajuste periódico." : input.adjustmentBaseDate ? "Índice e data-base informados." : "Informe a data-base do reajuste." },
    { id: "TERMINATION", label: "Rescisão", ready: input.terminationRule !== "PENDING_DEFINITION", detail: input.terminationRule === "PENDING_DEFINITION" ? "A fórmula de rescisão ainda precisa ser homologada." : "Política de rescisão parametrizada." },
  ];
  return { checks, readyCount: checks.filter((check) => check.ready).length, totalCount: checks.length, readyForFutureAutomation: checks.every((check) => check.ready) };
}
