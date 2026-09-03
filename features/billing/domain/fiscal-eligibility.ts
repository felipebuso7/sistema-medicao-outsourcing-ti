export const FISCAL_WAIT_HOURS = 72;

export function fiscalReleaseAt(sentAt: string) {
  const sent = new Date(sentAt);
  if (Number.isNaN(sent.getTime())) throw new Error("Data de envio inválida.");
  return new Date(sent.getTime() + FISCAL_WAIT_HOURS * 60 * 60 * 1_000);
}

export function canReleaseToFiscal(sentAt: string, now = new Date()) {
  return now.getTime() >= fiscalReleaseAt(sentAt).getTime();
}
