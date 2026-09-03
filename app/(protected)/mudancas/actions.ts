"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { changeRequestSchema } from "@/validations/change-request";

export async function createChangeRequest(formData: FormData) {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) redirect("/mudancas?error=permission");
  const parsed = changeRequestSchema.safeParse({
    title: formData.get("title"), description: formData.get("description"), justification: formData.get("justification"),
    impact: formData.get("impact"), implementationPlan: formData.get("implementationPlan"), rollbackPlan: formData.get("rollbackPlan"),
    testPlan: formData.get("testPlan"), risk: formData.get("risk"), plannedStartAt: formData.get("plannedStartAt") || undefined,
    plannedEndAt: formData.get("plannedEndAt") || undefined,
  });
  if (!parsed.success) redirect(`/mudancas?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "invalid")}`);
  const data = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("change_requests").insert({
    title: data.title, description: data.description, justification: data.justification, impact: data.impact,
    implementation_plan: data.implementationPlan, rollback_plan: data.rollbackPlan, test_plan: data.testPlan,
    risk: data.risk, requested_by: user.id, planned_start_at: data.plannedStartAt || null, planned_end_at: data.plannedEndAt || null,
  });
  if (error) redirect("/mudancas?error=persistence");
  revalidatePath("/mudancas");
  redirect("/mudancas?created=1");
}

export async function transitionChange(formData: FormData) {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) redirect("/mudancas?error=permission");
  const id = String(formData.get("id") ?? "");
  const target = String(formData.get("target") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["ASSESSMENT","AUTHORIZED","SCHEDULED","IMPLEMENTING","REVIEW","COMPLETED","REJECTED","CANCELLED","DRAFT"].includes(target) || note.length < 3) redirect("/mudancas?error=invalid_transition");
  const supabase = await createClient();
  const { error } = await supabase.rpc("transition_change", { p_change_id: id, p_target: target, p_note: note, p_evidence: {} });
  if (error) redirect(`/mudancas?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/mudancas");
  redirect("/mudancas?transitioned=1");
}
