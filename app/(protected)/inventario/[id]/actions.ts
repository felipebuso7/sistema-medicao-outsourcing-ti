"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

async function authorize(assetId: string) {
  const user = await getCurrentUser();
  if (!user || !user.roles.some(role => role === "ADMIN" || role === "TI_BILLING")) redirect(`/inventario/${assetId}?error=permission`);
  return createClient();
}

export async function assignCustody(formData: FormData) {
  const assetId=String(formData.get("assetId")??""); const name=String(formData.get("custodianName")??"").trim();
  if(!/^[0-9a-f-]{36}$/i.test(assetId)||name.length<2) redirect(`/inventario/${assetId}?error=invalid`);
  const supabase=await authorize(assetId); const {error}=await supabase.rpc("assign_asset_custody",{p_asset_id:assetId,p_custodian_name:name,p_custodian_reference:String(formData.get("custodianReference")??""),p_company_name:String(formData.get("companyName")??""),p_department_name:String(formData.get("departmentName")??""),p_assigned_at:String(formData.get("assignedAt")??new Date().toISOString()),p_evidence:{source:"manual",recordedAt:new Date().toISOString()}});
  if(error) redirect(`/inventario/${assetId}?error=${encodeURIComponent(error.message)}`); revalidatePath(`/inventario/${assetId}`); redirect(`/inventario/${assetId}?custody=assigned`);
}

export async function closeCustody(formData: FormData) {
  const assetId=String(formData.get("assetId")??""); const custodyId=String(formData.get("custodyId")??""); const reason=String(formData.get("reason")??"").trim();
  if(!/^[0-9a-f-]{36}$/i.test(assetId)||!custodyId||reason.length<3) redirect(`/inventario/${assetId}?error=invalid`);
  const supabase=await authorize(assetId); const {error}=await supabase.rpc("close_asset_custody",{p_custody_id:custodyId,p_returned_at:String(formData.get("returnedAt")??new Date().toISOString()),p_reason:reason,p_evidence:{source:"manual",recordedAt:new Date().toISOString()}});
  if(error) redirect(`/inventario/${assetId}?error=${encodeURIComponent(error.message)}`); revalidatePath(`/inventario/${assetId}`); redirect(`/inventario/${assetId}?custody=closed`);
}

export async function transitionLifecycle(formData: FormData) {
  const assetId=String(formData.get("assetId")??""); const target=String(formData.get("target")??""); const reason=String(formData.get("reason")??"").trim();
  const states=["RECEIVED","IN_STOCK","ASSIGNED","IN_USE","MAINTENANCE","RETURN_PENDING","RETURNED","RETIRED","DISPOSED","LOST"];
  if(!/^[0-9a-f-]{36}$/i.test(assetId)||!states.includes(target)||reason.length<3) redirect(`/inventario/${assetId}?error=invalid`);
  const supabase=await authorize(assetId); const {error}=await supabase.rpc("transition_asset_lifecycle",{p_asset_id:assetId,p_target:target,p_reason:reason,p_evidence:{source:"manual",recordedAt:new Date().toISOString()}});
  if(error) redirect(`/inventario/${assetId}?error=${encodeURIComponent(error.message)}`); revalidatePath(`/inventario/${assetId}`); redirect(`/inventario/${assetId}?lifecycle=updated`);
}
