const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Parses a human-friendly comma, semicolon or line-separated recipient list. */
export function parseContractRecipients(value: string): string[] {
  const recipients = [...new Set(value.split(/[,;\n]/).map((item) => item.trim().toLowerCase()).filter(Boolean))];
  if (recipients.length > 20) throw new Error("Informe no máximo 20 destinatários por contrato.");
  if (!recipients.every((recipient) => emailPattern.test(recipient))) throw new Error("Informe somente e-mails válidos nos destinatários do contrato.");
  return recipients;
}
