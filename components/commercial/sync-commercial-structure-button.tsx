"use client";

import { useActionState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { syncCommercialStructure, type RegistryActionState } from "@/app/(protected)/cadastros/actions";

const initial: RegistryActionState = {};
export function SyncCommercialStructureButton() {
  const [state, action, pending] = useActionState(syncCommercialStructure, initial);
  return <form action={action} className="text-right"><button disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <RefreshCw className="h-4 w-4"/>}{pending ? "Relacionando..." : "Atualizar estrutura do Milldesk"}</button>{state.error ? <p className="mt-2 text-xs text-red-700">{state.error}</p> : state.success ? <p className="mt-2 text-xs text-emerald-700">{state.success}</p> : null}</form>;
}
