import { NextResponse } from "next/server";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { createGoogleState, googleAuthorizationUrl, isGoogleOAuthConfigured } from "@/lib/google/oauth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.roles.includes("ADMIN")) return NextResponse.redirect(new URL("/administracao?google=forbidden", process.env.APP_URL));
  if (!isGoogleOAuthConfigured()) return NextResponse.redirect(new URL("/administracao?google=missing_config", process.env.APP_URL));
  const state = createGoogleState(user.id); const response = NextResponse.redirect(googleAuthorizationUrl(state));
  response.cookies.set("servicia_google_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/integrations/google" });
  return response;
}
