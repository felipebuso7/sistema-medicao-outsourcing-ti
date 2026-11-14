"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, DownloadCloud, LoaderCircle, X } from "lucide-react";
import { runInventoryImport, type ImportActionState } from "@/app/(protected)/inventario/importacao/actions";

const initialState: ImportActionState = {};

export function ImportInventoryButton({ disabled = false }: { disabled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState(runInventoryImport, initialState);
  useEffect(() => {
    if (state.success) router.refresh();
  }, [router, state.success]);
  return <>
    <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#dc6828] disabled:opacity-50"><DownloadCloud className="h-4 w-4" /> Sincronizar agora</button>
    {open ? <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-5" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="import-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
      <div className="flex items-start justify-between"><span className="grid h-10 w-10 place-items-center rounded-lg bg-amber-50 text-amber-700"><AlertTriangle className="h-5 w-5" /></span><button aria-label="Fechar" onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
      <h2 id="import-title" className="mt-5 text-xl font-bold">{state.success ? "Sincronização concluída" : "Confirmar sincronização"}</h2>
      <p className="mt-3 text-sm leading-6 text-slate-600">{state.success ? "O inventário e a estrutura comercial foram atualizados. Você já pode revisar os resultados ou iniciar uma nova sincronização." : "Esta operação consultará o sistema externo e atualizará o inventário local. Nenhum boletim de medição já emitido será alterado."}</p>
      {state.error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}
      {state.success ? <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{state.success}</p> : null}
      <form action={action} className="mt-6 flex justify-end gap-3"><input type="hidden" name="idempotencyKey" value={idempotencyKey} />{state.success ? <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-[#0b334f] px-5 py-2.5 text-sm font-bold text-white">Fechar</button> : <><button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold">Cancelar</button><button disabled={pending} aria-busy={pending} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}{pending ? "Sincronizando…" : "Sincronizar"}</button></>}</form>
    </section></div> : null}
  </>;
}
