/** Normaliza os textos de patrimônio e modelo recebidos do Milldesk para exportação. */
export function extractCostCenter(value: string | null) {
  return value?.match(/\bCC\.?\s*([^|]+)/i)?.[1]?.trim() ?? "";
}

export function extractPatrimony(value: string | null) {
  return value?.match(/\bPatrim\.?\s*([^|]+)/i)?.[1]?.trim() ?? value?.trim() ?? "";
}

export function extractModel(value: string | null) {
  return value?.split(/\s*-\s*Item\s+/i)[0]?.trim() ?? "";
}

export function extractItem(value: string | null) {
  return value?.match(/\bItem\s+([^|]+)/i)?.[1]?.trim() ?? "";
}

export function formatBrazilDate(value: string | null) {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}
