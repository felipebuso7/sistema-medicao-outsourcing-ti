"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { FileCheck2, LoaderCircle } from "lucide-react";
import { generateBillings, type GenerateState } from "@/app/(protected)/cobrancas/actions";

const initial: GenerateState = {};
export function GenerateBillingsButton({ competence }: { competence: string }) {
  const [key] = useState(() => crypto.randomUUID()); const [state, action, pending] = useActionState(generateBillings, initial);
  return <form action={action} className="space-y-2"><input type="hidden" name="competence" value={competence}/><input type="hidden" name="idempotencyKey" value={key}/><button disabled={pending || Boolean(state.success)} className="inline-flex items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <FileCheck2 className="h-4 w-4"/>}{pending ? "Gerando e salvando..." : "Confirmar cálculo e salvar BMs"}</button>{state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : state.success ? <p role="status" className="text-sm text-emerald-700">{state.success}</p> : null}{state.success || state.error ? <Link className="block rounded-lg border border-[#0c2c3d] bg-white px-3 py-2 text-center text-sm font-bold text-[#0c2c3d]" href="/cobrancas/historico">Continuar para PDF e envio dos BMs</Link> : null}</form>;
}
