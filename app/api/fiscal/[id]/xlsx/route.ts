import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const client = await createClient();
  const { data: claims } = await client.auth.getClaims();
  if (!claims?.claims?.sub) return Response.json({ error: "Não autenticado." }, { status: 401 });
  const { data: document } = await client.from("fiscal_documents").select("storage_path,sha256,fiscal_batches(batch_number)").eq("fiscal_batch_id", id).eq("document_type", "XLSX").eq("is_current", true).maybeSingle();
  if (!document) return Response.json({ error: "Boletim de faturamento ainda não gerado." }, { status: 404 });
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("fiscal-documents").download(document.storage_path);
  if (error || !data) return Response.json({ error: "Arquivo indisponível." }, { status: 404 });
  const batch = (document.fiscal_batches as unknown as Array<{ batch_number: string }>)[0];
  const filename = `${(batch?.batch_number ?? "boletim-faturamento").replace(/[^a-zA-Z0-9_-]/g, "_")}.xlsx`;
  return new Response(data.stream(), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store", "X-Content-SHA256": document.sha256 } });
}
