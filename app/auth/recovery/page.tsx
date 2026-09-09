"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function RecoverySessionPage() {
  const [error, setError] = useState<string>();

  useEffect(() => {
    const establishSession = async () => {
      const query = new URLSearchParams(window.location.search);
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const code = query.get("code");
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");
      const supabase = createClient();
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          setError("Não foi possível validar o link. Solicite uma nova redefinição neste mesmo navegador e abra o e-mail nele.");
          return;
        }
        window.history.replaceState(null, "", "/auth/recovery");
        window.location.replace("/definir-senha");
        return;
      }
      if (!accessToken || !refreshToken || !["recovery", "invite"].includes(fragment.get("type") ?? "")) {
        setError("Link de recuperação inválido ou incompleto. Solicite uma nova redefinição de senha.");
        return;
      }
      const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (sessionError) {
        setError("Não foi possível validar o link. Solicite uma nova redefinição de senha.");
        return;
      }
      window.history.replaceState(null, "", "/auth/recovery");
      window.location.replace("/definir-senha");
    };
    void establishSession();
  }, []);

  return <main className="grid min-h-screen place-items-center bg-[#0c2c3d] p-6"><section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">{error ? <><ShieldCheck className="mx-auto h-8 w-8 text-red-600"/><h1 className="mt-4 text-xl font-bold">Link não validado</h1><p className="mt-2 text-sm text-red-700">{error}</p><a href="/login" className="mt-5 inline-block text-sm font-semibold text-[#0c2c3d] underline">Voltar ao login</a></> : <><LoaderCircle className="mx-auto h-8 w-8 animate-spin text-[#ef762f]"/><h1 className="mt-4 text-xl font-bold">Validando acesso seguro</h1><p className="mt-2 text-sm text-slate-500">Aguarde enquanto preparamos a definição da sua senha.</p></>}</section></main>;
}
