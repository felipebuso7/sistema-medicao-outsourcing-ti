"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Mail, UserRound } from "lucide-react";
import { requestPlatformAccess, type LoginState } from "@/app/auth/actions";

export function AccessRequestForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(requestPlatformAccess, {} as LoginState);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-3 w-full text-center text-sm font-semibold text-[#0c2c3d] hover:text-[#ef762f]">Solicitar cadastro</button>;
  const sent = state.error === "SOLICITACAO_ENVIADA";
  return <form action={action} className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
    <p className="text-sm font-bold text-slate-800">Solicitar acesso</p>
    <p className="text-xs leading-5 text-slate-600">O cadastro não libera acesso automaticamente. O administrador avaliará a solicitação e, se aprovada, você receberá um convite.</p>
    <label className="text-xs font-bold text-slate-600">Nome completo<div className="mt-1 flex items-center rounded-lg border bg-white px-3"><UserRound className="h-4 w-4 text-slate-400"/><input required name="name" minLength={2} maxLength={160} autoComplete="name" className="w-full px-3 py-2.5 outline-none"/></div></label>
    <label className="text-xs font-bold text-slate-600">E-mail corporativo<div className="mt-1 flex items-center rounded-lg border bg-white px-3"><Mail className="h-4 w-4 text-slate-400"/><input required name="email" type="email" autoComplete="email" className="w-full px-3 py-2.5 outline-none"/></div></label>
    <label className="sr-only" aria-hidden>Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
    {sent ? <p role="status" className="text-sm text-emerald-700">Solicitação registrada. Aguarde a análise do administrador.</p> : state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : null}
    <button disabled={pending || sent} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0c2c3d] px-3 py-2.5 text-sm font-bold text-white disabled:opacity-60">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null}{pending ? "Enviando..." : "Enviar para aprovação"}</button>
  </form>;
}
