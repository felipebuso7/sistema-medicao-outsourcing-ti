export function competenceFromIsoDate(value: string) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(value);
  if (!match || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new Error("Data do ajuste inválida.");
  return `${match[1]}-${match[2]}`;
}

export function nextCompetence(competence: string) {
  const [year, month] = competence.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatCompetence(competence: string) { const [year, month] = competence.split("-"); return `${month}/${year}`; }
