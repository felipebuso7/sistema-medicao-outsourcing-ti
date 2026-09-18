"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { discardBillingPeriod } from "@/app/(protected)/cobrancas/actions";

export function DiscardPeriodButton({ competence, billingCount, status }: { competence: string; billingCount: number; status: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router=useRouter();
  if (status !== "OPEN") return null;
  const message = billingCount ? `Excluir o fechamento ${competence} e cancelar os ${billingCount} BM(s) ainda em aberto? A rastreabilidade será preservada, mas esta competência sairá da lista de fechamentos iniciados.` : `Excluir o rascunho do fechamento ${competence}? Nenhum BM foi gerado.`;
  return <form action={async (form) => { if (!window.confirm(message)) return; setPending(true);setError(null);try{await discardBillingPeriod(form);router.refresh()}catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível excluir este fechamento.")}finally{setPending(false)} }}><input type="hidden" name="competence" value={competence}/><button type="submit" disabled={pending} title={billingCount ? "Excluir fechamento e cancelar BMs em aberto" : "Excluir rascunho"} aria-label={billingCount ? "Excluir fechamento e cancelar BMs em aberto" : "Excluir rascunho"} className="ml-2 rounded border border-red-200 p-2 text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-4 w-4"/><span className="sr-only">{pending ? "Excluindo..." : "Excluir fechamento"}</span></button>{error?<span role="alert" className="ml-2 text-xs font-bold text-red-700">{error}</span>:null}</form>;
}
