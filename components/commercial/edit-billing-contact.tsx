"use client";

import { useActionState } from "react";
import { LoaderCircle, Pencil } from "lucide-react";
import { updateBillingContact, type RegistryActionState } from "@/app/(protected)/cadastros/actions";

const initial: RegistryActionState = {};
type Contact = { id: string; name: string; email: string; type: string; active: boolean; send_measurement: boolean; send_invoice: boolean };

export function EditBillingContact({ contact }: { contact: Contact }) {
  const [state, action, pending] = useActionState(updateBillingContact, initial);
  return <details className="group"><summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold text-[#0c2c3d]"><Pencil className="h-3 w-3" /> Editar</summary><form action={action} className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2"><input type="hidden" name="id" value={contact.id}/><input className="rounded-lg border px-3 py-2 text-sm" name="name" defaultValue={contact.name} required/><input className="rounded-lg border px-3 py-2 text-sm" name="email" type="email" defaultValue={contact.email} required/><select className="rounded-lg border px-3 py-2 text-sm" name="type" defaultValue={contact.type}><option>TO</option><option>CC</option><option>BCC</option></select><div className="flex flex-wrap gap-3 text-xs"><label><input className="mr-1" type="checkbox" name="active" defaultChecked={contact.active}/>Ativo</label><label><input className="mr-1" type="checkbox" name="sendMeasurement" defaultChecked={contact.send_measurement}/>Recebe boletim</label><label><input className="mr-1" type="checkbox" name="sendInvoice" defaultChecked={contact.send_invoice}/>Recebe fatura</label></div>{state.error?<p className="text-xs text-red-700">{state.error}</p>:state.success?<p className="text-xs text-emerald-700">{state.success}</p>:<span/>}<button disabled={pending} className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0c2c3d] px-3 py-2 text-xs font-bold text-white">{pending?<LoaderCircle className="h-3 w-3 animate-spin"/>:null}Salvar alterações</button></form></details>;
}
