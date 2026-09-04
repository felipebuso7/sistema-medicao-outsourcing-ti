import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadDashboardSummary } from "@/services/dashboard/load-dashboard-summary";

export async function GET() {
  const client = await createClient();
  const { data: claims, error } = await client.auth.getClaims();
  if (error || !claims?.claims?.sub) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  return NextResponse.json(await loadDashboardSummary(client));
}
