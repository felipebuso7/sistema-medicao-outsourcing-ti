import { createClient } from "@supabase/supabase-js";

const productionOrigin = "https://sistema-medicao-outsourcing-ti.vercel.app";
const routes = [
  "/dashboard",
  "/inventario",
  "/cadastros",
  "/precificacao",
  "/cobrancas",
  "/cobrancas/gerar",
  "/cobrancas/historico",
  "/ajustes",
  "/fiscal",
  "/administracao",
];

async function fetchFollowingInternalRedirects(path: string, cookie: string) {
  let url = new URL(path, productionOrigin);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await fetch(url, { headers: { Cookie: cookie }, redirect: "manual", signal: AbortSignal.timeout(30_000) });
    if (response.status < 300 || response.status >= 400) return response;
    const location = response.headers.get("location");
    if (!location) return response;
    const next = new URL(location, url);
    if (next.origin !== productionOrigin) throw new Error(`Redirecionamento externo inesperado em ${path}.`);
    url = next;
  }
  throw new Error(`Excesso de redirecionamentos em ${path}.`);
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variável ${name} ausente.`);
  return value;
}

async function main() {
  const supabaseUrl = required("NEXT_PUBLIC_SUPABASE_URL");
  const publishableKey = required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const secretKey = required("SUPABASE_SECRET_KEY");
  const email = required("QA_ADMIN_EMAIL");
  const captured = new Map<string, string>();
  const storage = {
    getItem: (key: string) => captured.get(key) ?? null,
    setItem: (key: string, value: string) => { captured.set(key, value); },
    removeItem: (key: string) => { captured.delete(key); },
  };
  const admin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const qa = createClient(supabaseUrl, publishableKey, { auth: { persistSession: true, autoRefreshToken: false, storage } });
  for (const path of ["/", "/login"]) {
    const response = await fetchFollowingInternalRedirects(path, "");
    const body = await response.text();
    if (response.status !== 200 || !body.includes("Entre na sua conta")) throw new Error(`${path} não exibiu o formulário público de login.`);
    console.log(`PASS ${path} HTTP=200 PUBLIC_LOGIN`);
  }
  for (const path of ["/api/dashboard", "/api/consolidated?competence=2026-09"]) {
    const response = await fetch(`${productionOrigin}${path}`, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    if (response.status !== 401) throw new Error(`${path} deveria negar acesso sem login, mas respondeu HTTP ${response.status}.`);
    console.log(`PASS ${path} HTTP=401 UNAUTHENTICATED`);
  }
  for (const path of ["/api/units", "/api/measurements/legacy/pdf"]) {
    const response = await fetch(`${productionOrigin}${path}`, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    if (response.status !== 404) throw new Error(`${path} deveria estar removido, mas respondeu HTTP ${response.status}.`);
    console.log(`PASS ${path} HTTP=404 LEGACY_REMOVED`);
  }
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error || !link.data.properties?.hashed_token) throw new Error("Não foi possível iniciar a sessão de QA.");
  const verified = await qa.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
  if (verified.error || !verified.data.session) throw new Error("Não foi possível autenticar a sessão de QA.");

  try {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
    const storageKey = `sb-${projectRef}-auth-token`;
    const storedSession = captured.get(storageKey);
    if (!storedSession) throw new Error("A sessão de QA não foi persistida.");
    const encoded = `base64-${Buffer.from(storedSession, "utf8").toString("base64url")}`;
    const chunkSize = 3180;
    const chunks = Array.from({ length: Math.ceil(encoded.length / chunkSize) }, (_, index) => encoded.slice(index * chunkSize, (index + 1) * chunkSize));
    const cookie = chunks.length === 1 ? `${storageKey}=${chunks[0]}` : chunks.map((chunk, index) => `${storageKey}.${index}=${chunk}`).join("; ");

    let failures = 0;
    for (const route of routes) {
      const response = await fetchFollowingInternalRedirects(route, cookie);
      const body = await response.text();
      const containsServerError = /This page couldn.t load|A server error occurred|Application error/i.test(body);
      const ok = response.status === 200 && !containsServerError;
      if (!ok) failures += 1;
      console.log(`${ok ? "PASS" : "FAIL"} ${route} HTTP=${response.status}${containsServerError ? " SERVER_ERROR" : ""}`);
    }
    const apiChecks = [
      { path: "/api/dashboard", contentType: "application/json" },
      { path: "/api/consolidated?competence=2026-09", contentType: "text/csv" },
    ];
    for (const check of apiChecks) {
      const response = await fetchFollowingInternalRedirects(check.path, cookie);
      const contentType = response.headers.get("content-type") ?? "";
      const ok = response.status === 200 && contentType.includes(check.contentType);
      if (!ok) failures += 1;
      console.log(`${ok ? "PASS" : "FAIL"} ${check.path} HTTP=${response.status} TYPE=${contentType}`);
    }
    if (failures) throw new Error(`${failures} rota(s) protegida(s) falharam no smoke test.`);
  } finally {
    await qa.auth.signOut({ scope: "local" });
  }
}

main().catch(error => { console.error(error instanceof Error ? error.message : "Falha desconhecida no smoke test."); process.exitCode = 1; });
