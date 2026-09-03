import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_BM_TEMPLATE, templateSchema } from "../../features/email/template";

export async function loadBmTemplate(client: SupabaseClient) {
  const { data, error } = await client.from("email_templates").select("subject,body,version").eq("key", "BM").maybeSingle();
  if (error) {
    if (["42P01", "PGRST205"].includes(error.code)) return { template: DEFAULT_BM_TEMPLATE, version: 0, available: false };
    throw new Error("Não foi possível consultar o template de e-mail.");
  }
  return { template: data ? templateSchema.parse(data) : DEFAULT_BM_TEMPLATE, version: data?.version ?? 0, available: true };
}
