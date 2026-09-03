import { redirect } from "next/navigation";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { AppRole, UserContext } from "@/types/auth";

export async function getCurrentUser(): Promise<UserContext | null> {
  if (!hasSupabaseEnvironment()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");

  const userId = data.claims.sub;
  const [{ data: profile }, { data: roleRows }] = await Promise.all([
    supabase.from("profiles").select("full_name, active").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);

  if (profile && !profile.active) {
    await supabase.auth.signOut();
    redirect("/login?error=inactive");
  }

  return {
    id: userId,
    email: typeof data.claims.email === "string" ? data.claims.email : "",
    fullName: profile?.full_name ?? (typeof data.claims.email === "string" ? data.claims.email : "Usuário"),
    roles: (roleRows?.map((item) => item.role) ?? []) as AppRole[],
  };
}
