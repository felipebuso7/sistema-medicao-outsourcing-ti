export type ContractAdjustmentIndex = "IGPM" | "IPCA" | "FIXED" | "NONE" | "OTHER";

export type ContractAlertScheduleInput = {
  startedAt: string;
  endsAt: string;
  adjustmentIndex: ContractAdjustmentIndex;
  adjustmentFrequencyMonths: number;
  adjustmentBaseDate: string | null;
  renewalNoticeMonths: number;
};

export type PlannedContractAlert = {
  /** Date that identifies the commercial event, suitable for an outbox deduplication key. */
  referenceDate: string;
  /** Date from which the event should be shown as actionable to the commercial team. */
  actionableFrom: string;
  kind: "RENEWAL_WARNING" | "ADJUSTMENT_DUE" | "CONTRACT_ENDING";
  state: "UPCOMING" | "DUE";
  description: string;
};

function parseDate(value: string, field: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${field} inválida.`);
  const result = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(result.getTime()) || result.toISOString().slice(0, 10) !== value) throw new Error(`${field} inválida.`);
  return result;
}

function iso(value: Date) { return value.toISOString().slice(0, 10); }
function daysInMonth(year: number, month: number) { return new Date(Date.UTC(year, month + 1, 0)).getUTCDate(); }

/** Adds calendar months without ever overflowing into an adjacent month (31 Jan + 1 = 28/29 Feb). */
function addMonths(value: Date, months: number) {
  const totalMonths = value.getUTCFullYear() * 12 + value.getUTCMonth() + months;
  const year = Math.floor(totalMonths / 12);
  const month = ((totalMonths % 12) + 12) % 12;
  return new Date(Date.UTC(year, month, Math.min(value.getUTCDate(), daysInMonth(year, month))));
}

function assertPositiveInteger(value: number, field: string, max: number) {
  if (!Number.isInteger(value) || value < 1 || value > max) throw new Error(`${field} deve estar entre 1 e ${max}.`);
}

/**
 * Produces a deterministic commercial agenda only. It does not write an outbox
 * event, change contract prices, or send an e-mail. The caller must explicitly
 * configure recipients and approve an operational scheduler before dispatch.
 */
export function planNextContractAlerts(input: ContractAlertScheduleInput, asOfDate: string): PlannedContractAlert[] {
  const startedAt = parseDate(input.startedAt, "Data inicial do contrato");
  const endsAt = parseDate(input.endsAt, "Data final do contrato");
  const asOf = parseDate(asOfDate, "Data de consulta");
  if (endsAt <= startedAt) throw new Error("A data final do contrato deve ser posterior à data inicial.");
  assertPositiveInteger(input.renewalNoticeMonths, "Antecedência do aviso", 12);
  assertPositiveInteger(input.adjustmentFrequencyMonths, "Periodicidade do reajuste", 60);

  const alerts: PlannedContractAlert[] = [];
  const endWarningDate = addMonths(endsAt, -input.renewalNoticeMonths);
  if (asOf <= endsAt) {
    alerts.push({
      kind: "RENEWAL_WARNING",
      referenceDate: iso(endsAt),
      actionableFrom: iso(endWarningDate),
      state: asOf >= endWarningDate ? "DUE" : "UPCOMING",
      description: "Revisar a proximidade do término/renovação contratual.",
    });
    alerts.push({
      kind: "CONTRACT_ENDING",
      referenceDate: iso(endsAt),
      actionableFrom: iso(endsAt),
      state: asOf >= endsAt ? "DUE" : "UPCOMING",
      description: "Contrato atinge sua data final; validar renovação, encerramento e eventuais devoluções.",
    });
  }

  if (input.adjustmentIndex !== "NONE") {
    if (!input.adjustmentBaseDate) throw new Error("A data-base do reajuste é obrigatória quando há índice de reajuste.");
    const baseDate = parseDate(input.adjustmentBaseDate, "Data-base do reajuste");
    let adjustmentDate = baseDate;
    while (adjustmentDate < asOf) adjustmentDate = addMonths(adjustmentDate, input.adjustmentFrequencyMonths);

    if (adjustmentDate <= endsAt) {
      const adjustmentWarningDate = addMonths(adjustmentDate, -input.renewalNoticeMonths);
      alerts.push({
        kind: "ADJUSTMENT_DUE",
        referenceDate: iso(adjustmentDate),
        actionableFrom: iso(adjustmentWarningDate),
        state: asOf >= adjustmentWarningDate ? "DUE" : "UPCOMING",
        description: `Revisar o reajuste contratual pelo índice ${input.adjustmentIndex}; a alteração de preços continua manual.`,
      });
    }
  }

  return alerts.sort((left, right) => left.actionableFrom.localeCompare(right.actionableFrom) || left.kind.localeCompare(right.kind));
}
