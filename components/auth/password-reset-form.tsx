"use client";

import { useState, type FormEvent } from "react";
import { LoaderCircle, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function PasswordResetForm() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setStatus("error");
      return;
    }
    setStatus("sending");
    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      // PKCE exige que o navegador que pede a recuperação guarde o verificador.
      // Por isso esta chamada é deliberadamente feita no cliente, não em Server Action.
      redirectTo: `${window.location.origin}/auth/recovery`,
    });
    setStatus(error ? "error" : "sent");
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-4 w-full text-center text-sm font-semibold text-[#0c2c3d] hover:text-[#ef762f]">Primeiro acesso ou esqueci minha senha</button>;
  return <form onSubmit={requestReset} className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><label className="text-xs font-bold text-slate-600">E-mail da conta<div className="mt-1 flex items-center rounded-lg border bg-white px-3"><Mail className="h-4 w-4 text-slate-400"/><input required value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" className="w-full px-3 py-2.5 outline-none"/></div></label>{status === "sent" ? <p className="text-sm text-emerald-700">Link enviado. Abra-o neste mesmo navegador para definir sua nova senha.</p> : null}{status === "error" ? <p className="text-sm text-red-700">Não foi possível enviar ou validar o e-mail. Tente novamente em alguns minutos.</p> : null}<button disabled={status === "sending" || status === "sent"} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0c2c3d] px-3 py-2.5 text-sm font-bold text-white disabled:opacity-60">{status === "sending" ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null}{status === "sending" ? "Enviando..." : "Enviar link seguro"}</button></form>;
}
