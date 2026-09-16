import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { decryptGoogleRefreshToken, encryptGoogleRefreshToken, exchangeGoogleCode, verifyGoogleState } from "@/lib/google/oauth";
import { getCurrentUser } from "@/services/auth/get-current-user";

const redirect = (request: NextRequest, result: string) => NextResponse.redirect(new URL(`/administracao?google=${result}`, request.url));

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  const code = request.nextUrl.searchParams.get("code"); const state = request.nextUrl.searchParams.get("state"); const storedState = request.cookies.get("servicia_google_oauth_state")?.value;
  if (!user?.roles.includes("ADMIN") || !code || !state || !storedState || state !== storedState || !verifyGoogleState(state, user.id)) return redirect(request, "invalid_state");
  try {
    const token = await exchangeGoogleCode(code);
    const identityResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${token.accessToken}` }, cache: "no-store" });
    const identity = await identityResponse.json() as { email?: string };
    const admin = createAdminClient(); const existing = await admin.from("google_oauth_connections").select("refresh_token_encrypted").eq("provider", "GOOGLE_WORKSPACE").maybeSingle();
    const encrypted = encryptGoogleRefreshToken(token.refreshToken || (existing.data ? decryptGoogleRefreshToken(existing.data.refresh_token_encrypted) : ""));
    if (!encrypted) return redirect(request, "missing_refresh_token");
    const saved = await admin.from("google_oauth_connections").upsert({ provider: "GOOGLE_WORKSPACE", account_email: identity.email?.toLowerCase() ?? null, refresh_token_encrypted: encrypted, scopes: token.scopes, connected_by: user.id, connected_at: new Date().toISOString() }, { onConflict: "provider" });
    if (saved.error) throw new Error("Não foi possível registrar a conexão Google.");
    await admin.from("audit_logs").insert({ user_id: user.id, action: "GOOGLE_WORKSPACE_CONNECTED", entity_type: "google_oauth_connections", metadata: { account_email: identity.email?.toLowerCase() ?? null, scopes: token.scopes } });
    const response = redirect(request, "connected"); response.cookies.set("servicia_google_oauth_state", "", { httpOnly: true, secure: true, sameSite: "lax", maxAge: 0, path: "/api/integrations/google" }); return response;
  } catch { return redirect(request, "failed"); }
}
