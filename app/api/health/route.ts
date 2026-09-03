import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export async function GET() {
  const started = performance.now();
  try {
    const result = await createAdminClient().from("billing_periods").select("id").limit(1).abortSignal(AbortSignal.timeout(5000));
    if (result.error) throw result.error;
    return Response.json({ status: "ok", service: "gestao-outsourcing", database: "ok", latencyMs: Math.round(performance.now() - started), timestamp: new Date().toISOString() }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "degraded", service: "gestao-outsourcing", database: "unavailable", timestamp: new Date().toISOString() }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
