"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { discardEmptyBillingPeriod } from "@/app/(protected)/cobrancas/actions";

export function DiscardPeriodButton({ competence, billingCount, status }: { competence: string; billingCount: number; status: string }) {
  const [pending, setPending] = useState(false);
  if (billingCount || status !== "OPEN") return null;
  return <form action={async (form) => { if (!window.confirm(`Excluir o rascunho do fechamento ${competence}? Nenhum BM foi gerado.`)) return; setPending(true); await discardEmptyBillingPeriod(form); }}><input type="hidden" name="competence" value={competence}/><button disabled={pending} className="ml-2 rounded border border-red-200 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50"><Trash2 className="mr-1 inline h-3.5 w-3.5"/>{pending ? "Excluindo..." : "Excluir rascunho"}</button></form>;
}
