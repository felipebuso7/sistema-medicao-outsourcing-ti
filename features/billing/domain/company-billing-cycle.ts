export type CompanyBillingCycleInput = {
  cycleStartDay: number;
  scheduledSendDay: number;
  scheduledSendMonthOffset: 0 | 1;
  contestationHours: number;
};

export type CompanyBillingCycleWindow = {
  startDate: string;
  endDate: string;
  scheduledSendDate: string;
  totalDays: number;
};

function assertDay(value: number, field: string) {
  if (!Number.isInteger(value) || value < 1 || value > 28) throw new Error(`${field} deve estar entre 1 e 28.`);
}
function assertSendDay(value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 31) throw new Error("Dia programado de envio deve estar entre 1 e 31.");
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Data de referência inválida.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Data de referência inválida.");
  return date;
}

function iso(date: Date) { return date.toISOString().slice(0, 10); }
function addUtcMonths(year: number, monthIndex: number, offset: number) {
  const total = year * 12 + monthIndex + offset;
  return { year: Math.floor(total / 12), monthIndex: ((total % 12) + 12) % 12 };
}
function daysInMonth(year: number, monthIndex: number) { return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate(); }
function dayInMonth(year: number, monthIndex: number, day: number) { return new Date(Date.UTC(year, monthIndex, Math.min(day, daysInMonth(year, monthIndex)))); }

/**
 * A cycle always covers every day without gaps: day 1 means calendar month;
 * day 26 means 26th through 25th of the following month. This is intentional
 * so an asset is never silently omitted between two company closings.
 */
export function resolveCompanyBillingCycle(referenceDate: string, config: CompanyBillingCycleInput): CompanyBillingCycleWindow {
  assertDay(config.cycleStartDay, "Dia inicial do ciclo");
  assertSendDay(config.scheduledSendDay);
  if (config.scheduledSendMonthOffset !== 0 && config.scheduledSendMonthOffset !== 1) throw new Error("Mês programado de envio inválido.");
  if (!Number.isInteger(config.contestationHours) || config.contestationHours < 0 || config.contestationHours > 720) throw new Error("Prazo de contestação inválido.");

  const reference = parseDate(referenceDate);
  const year = reference.getUTCFullYear();
  const monthIndex = reference.getUTCMonth();
  const startMonth = reference.getUTCDate() >= config.cycleStartDay ? { year, monthIndex } : addUtcMonths(year, monthIndex, -1);
  const start = dayInMonth(startMonth.year, startMonth.monthIndex, config.cycleStartDay);
  const nextStartMonth = addUtcMonths(startMonth.year, startMonth.monthIndex, 1);
  const nextStart = dayInMonth(nextStartMonth.year, nextStartMonth.monthIndex, config.cycleStartDay);
  const end = new Date(nextStart.getTime() - 86_400_000);
  const endMonth = { year: end.getUTCFullYear(), monthIndex: end.getUTCMonth() };
  const sendMonth = addUtcMonths(endMonth.year, endMonth.monthIndex, config.scheduledSendMonthOffset);
  const scheduledSend = dayInMonth(sendMonth.year, sendMonth.monthIndex, config.scheduledSendDay);
  const totalDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  return { startDate: iso(start), endDate: iso(end), scheduledSendDate: iso(scheduledSend), totalDays };
}

export function companyCycleLabel(cycle: Pick<CompanyBillingCycleInput, "cycleStartDay">) {
  return cycle.cycleStartDay === 1 ? "Do dia 01 ao último dia de cada mês" : `Do dia ${String(cycle.cycleStartDay).padStart(2, "0")} ao dia ${String(cycle.cycleStartDay - 1).padStart(2, "0")} do mês seguinte`;
}
