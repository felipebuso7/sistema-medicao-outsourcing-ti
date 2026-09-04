import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { PasswordResetForm } from "@/components/auth/password-reset-form";
import { AccessRequestForm } from "@/components/auth/access-request-form";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export default async function LoginPage() {
  const configured = hasSupabaseEnvironment();
  if (configured) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims) redirect("/dashboard");
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#0c2c3d] p-6">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl shadow-black/20">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#ef762f] font-black text-white">S</div>
          <div><strong className="block text-lg">SERVICIA</strong><span className="text-xs text-slate-500">Gestão de Outsourcing de TI</span></div>
        </div>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-[#ef762f]">Acesso seguro</p>
        <h1 className="mt-2 text-2xl font-bold">Entre na sua conta</h1>
        <p className="mb-7 mt-2 text-sm leading-6 text-slate-500">Use suas credenciais corporativas. O acesso é controlado por perfil e auditado.</p>
        {configured ? <><LoginForm /><PasswordResetForm /><AccessRequestForm /></> : <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">Configure as variáveis públicas do Supabase para habilitar a autenticação.</div>}
        <div className="mt-7 flex items-center gap-2 border-t border-slate-100 pt-5 text-xs text-slate-500"><ShieldCheck className="h-4 w-4" /> Sessão protegida pelo Supabase Auth</div>
      </section>
    </main>
  );
}
