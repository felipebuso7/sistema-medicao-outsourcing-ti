type Group = { name: string; variables: string[] };

const groups: Group[] = [
  { name: "Readiness Supabase", variables: ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"] },
  { name: "Smoke autenticado", variables: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "QA_ADMIN_EMAIL"] },
  { name: "SMTP", variables: ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"] },
];

const seen = new Set<string>();
let missing = 0;
for (const group of groups) {
  console.log(`\n${group.name}`);
  for (const variable of group.variables) {
    if (seen.has(variable)) continue;
    seen.add(variable);
    const present = Boolean(process.env[variable]?.trim());
    if (!present) missing += 1;
    console.log(`${present ? "PRESENT" : "MISSING"} ${variable}`);
  }
}

if (missing) {
  console.error(`\n${missing} variável(is) obrigatória(s) ausente(s). Nenhuma integração foi executada.`);
  process.exitCode = 2;
} else {
  console.log("\nTodas as pré-condições básicas estão presentes. Execute os smoke tests somente com aprovação operacional.");
}
