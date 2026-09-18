"use client";
import {useState} from "react";
import {Trash2} from "lucide-react";
import {hideCancelledBilling} from "@/app/(protected)/cobrancas/actions";
export function HideCancelledBillingButton({id}:{id:string}){const[pending,setPending]=useState(false);const[error,setError]=useState<string|null>(null);return <form action={async form=>{if(!window.confirm("Ocultar este BM cancelado da listagem? A rastreabilidade será preservada."))return;setPending(true);setError(null);try{await hideCancelledBilling(form)}catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível ocultar o BM.")}finally{setPending(false)}}}><input type="hidden" name="id" value={id}/><button disabled={pending} title="Ocultar BM cancelado" aria-label="Ocultar BM cancelado" className="rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4"/></button>{error?<span role="alert" className="ml-2 text-xs text-red-700">{error}</span>:null}</form>}
