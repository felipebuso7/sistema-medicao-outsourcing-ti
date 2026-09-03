"use client";

import { useActionState } from "react";
import { LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import { login, type LoginState } from "@/app/auth/actions";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(login, initialState);
  return (
    <form action={action} className="space-y-5">
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-semibold text-slate-700">E-mail corporativo</label>
        <div className="flex items-center rounded-lg border border-slate-200 bg-white px-3 focus-within:ring-2 focus-within:ring-orange-200">
          <Mail aria-hidden className="h-4 w-4 text-slate-400" />
          <input id="email" name="email" type="email" autoComplete="email" required className="w-full border-0 bg-transparent px-3 py-3 outline-none" />
        </div>
      </div>
      <div className="space-y-2">
        <label htmlFor="password" className="text-sm font-semibold text-slate-700">Senha</label>
        <div className="flex items-center rounded-lg border border-slate-200 bg-white px-3 focus-within:ring-2 focus-within:ring-orange-200">
          <LockKeyhole aria-hidden className="h-4 w-4 text-slate-400" />
          <input id="password" name="password" type="password" autoComplete="current-password" required minLength={8} className="w-full border-0 bg-transparent px-3 py-3 outline-none" />
        </div>
      </div>
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}
      <button disabled={pending} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#ef762f] px-4 py-3 font-bold text-white transition hover:bg-[#dc6828] disabled:opacity-60">
        {pending ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : null}
        {pending ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
