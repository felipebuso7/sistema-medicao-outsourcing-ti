"use client";

import { useActionState, useEffect, useState } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { verifyPasswordRecoveryOtp, type PasswordState } from "@/app/auth/actions";

const initialState: PasswordState = {};

export default function RecoverySessionPage() {
  const [legacyError, setLegacyError] = useState<string>();
  const [checkingLegacyLink, setCheckingLegacyLink] = useState(true);
  const [state, action, pending] = useActionState(verifyPasswordRecoveryOtp, initialState);

  useEffect(() => {
    const establishLegacySession = async () => {
      const query = new URLSearchParams(window.location.search);
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const code = query.get("code");
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");
      if (!code && !accessToken && !refreshToken) {
        setCheckingLegacyLink(false);
        return;
      }

      const supabase = createClient();
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          setLegacyError("O link automático não pôde ser validado. Use abaixo o código recebido no e-mail.");
          setCheckingLegacyLink(false);
          return;
        }
        window.history.replaceState(null, "", "/auth/recovery");
        window.location.replace("/definir-senha");
        return;
      }

      if (!accessToken || !refreshToken || !["recovery", "invite"].includes(fragment.get("type") ?? "")) {
        setLegacyError("O link automático está incompleto. Use abaixo o código recebido no e-mail.");
        setCheckingLegacyLink(false);
        return;
      }
      const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (error) {
        setLegacyError("Não foi possível validar o link automático. Use abaixo o código recebido no e-mail.");
        setCheckingLegacyLink(false);
        return;
      }
      window.history.replaceState(null, "", "/auth/recovery");
      window.location.replace("/definir-senha");
    };
    void establishLegacySession();
  }, []);

  if (checkingLegacyLink) return <main className="grid min-h-screen place-items-center bg-[#0c2c3d] p-6"><section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl"><LoaderCircle className="mx-auto h-8 w-8 animate-spin text-[#ef762f]"/><h1 className="mt-4 text-xl font-bold">Validando acesso seguro</h1><p className="mt-2 text-sm text-slate-500">Aguarde enquanto preparamos a definição da sua senha.</p></section></main>;

  return <main className="grid min-h-screen place-items-center bg-[#0c2c3d] p-6"><section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl"><ShieldCheck className="h-9 w-9 text-[#ef762f]"/><p className="mt-5 text-xs font-bold uppercase tracking-[.2em] text-[#ef762f]">Recuperação segura</p><h1 className="mt-2 text-2xl font-bold">Validar código</h1><p className="mt-2 text-sm leading-6 text-slate-500">Informe seu e-mail e o código numérico recebido. Depois você poderá criar uma nova senha.</p>{legacyError ? <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{legacyError}</p> : null}{state.error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}<form action={action} className="mt-6 space-y-4"><label className="block text-left text-xs font-bold text-slate-600">E-mail<input type="email" name="email" autoComplete="email" required className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label><label className="block text-left text-xs font-bold text-slate-600">Código recebido<input type="text" name="token" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8} required className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-center text-lg font-bold tracking-[.35em]"/></label><button disabled={pending} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#ef762f] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null}{pending ? "Validando..." : "Validar e criar nova senha"}</button></form><a href="/login" className="mt-5 block text-center text-xs font-semibold text-slate-500 underline">Voltar ao login</a></section></main>;
}
