"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { BarChart3, Boxes, Building2, ChevronRight, CircleDollarSign, ClipboardCheck, FileSpreadsheet, LogOut, Menu, Scale, Settings, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { logout } from "@/app/auth/actions";
import { cn } from "@/lib/utils";
import type { UserContext } from "@/types/auth";

const navigationGroups = [
  { label: "Visão geral", items: [{ label: "Dashboard", href: "/dashboard", icon: BarChart3 }] },
  { label: "Operação", items: [
    { label: "Inventário", href: "/inventario", icon: Boxes },
    { label: "Cadastros", href: "/cadastros", icon: Building2 },
    { label: "Ajustes", href: "/ajustes", icon: CircleDollarSign },
  ] },
  { label: "Faturamento", items: [
    { label: "Boletins de medição", href: "/cobrancas", icon: ClipboardCheck },
    { label: "Fiscal", href: "/fiscal", icon: FileSpreadsheet },
    { label: "Comercial", href: "/precificacao", icon: CircleDollarSign },
    { label: "Rescisão", href: "/rescisao", icon: Scale },
  ] },
  { label: "Administração", items: [{ label: "Administração", href: "/administracao", icon: Settings }] },
];
const navigation = navigationGroups.flatMap(group => group.items);

export function AppShell({ user, children }: { user: UserContext | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = [...navigation].sort((a, b) => b.href.length - a.href.length).find((item) => pathname.startsWith(item.href))?.label ?? "SERVICIA";
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="hidden min-h-screen bg-[#0c2c3d] px-4 py-6 text-white lg:flex lg:flex-col">
        <Link href="/dashboard" className="mb-8 block px-2 no-underline" aria-label="Oneflow - Gestão de Outsourcing">
          <span className="block h-[62px] w-[205px]" aria-hidden="true">
            <Image src="/images/oneflow-logo-white.png" alt="" width={2172} height={724} priority className="h-auto w-[205px]" />
          </span>
          <small className="mt-1 block w-[205px] text-center text-[10px] font-semibold tracking-[.16em] text-slate-300">GESTÃO DE OUTSOURCING</small>
        </Link>
        <nav aria-label="Navegação principal" className="space-y-5">
          {navigationGroups.map(group => <div key={group.label}>
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-slate-500">{group.label}</p>
            <div className="space-y-1">{group.items.map(({ label, href, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-300 transition hover:bg-white/10 hover:text-white", active && "bg-white/10 font-semibold text-white ring-1 ring-white/10")}><Icon className="h-4 w-4" />{label}<ChevronRight className="ml-auto h-3.5 w-3.5 opacity-50" /></Link>;
          })}</div></div>)}
        </nav>
        <div className="mt-auto border-t border-white/10 pt-5">
          <div className="mb-4 flex items-center gap-3 px-2">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-200 text-xs font-bold text-[#0c2c3d]">{(user?.fullName ?? "CF").slice(0, 2).toUpperCase()}</span>
            <span className="min-w-0"><strong className="block truncate text-xs">{user?.fullName ?? "Configuração"}</strong><small className="block truncate text-[10px] text-slate-400">{user?.roles.join(", ") || "Ambiente local"}</small></span>
          </div>
          {user ? <form action={logout}><button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-300 hover:bg-white/10"><LogOut className="h-4 w-4" /> Sair</button></form> : null}
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-20 items-center justify-between border-b border-slate-200 bg-white px-5 py-3 md:px-8">
          <div className="flex items-center gap-3"><button type="button" className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 text-[#0c2c3d] lg:hidden" aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"} aria-expanded={mobileOpen} onClick={() => setMobileOpen(value => !value)}>{mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#ef762f]">SERVICIA FACILITIES SERVICES</p><h1 className="mt-1 text-xl font-bold">{current}</h1></div></div>
          <div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"><ShieldCheck className="h-4 w-4" /> Ambiente protegido</div>
        </header>
        {mobileOpen ? <nav aria-label="Navegação móvel" className="border-b border-slate-200 bg-white p-3 lg:hidden"><div className="space-y-4">{navigationGroups.map(group => <div key={group.label}><p className="mb-1 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-slate-500">{group.label}</p><div className="grid gap-1 sm:grid-cols-2">{group.items.map(({ label, href, icon: Icon }) => { const active = pathname.startsWith(href); return <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={() => setMobileOpen(false)} className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100", active && "bg-slate-100 font-semibold text-[#0c2c3d]")}><Icon className="h-4 w-4" />{label}</Link>; })}</div></div>)}</div>{user ? <form action={logout} className="mt-4 border-t border-slate-200 pt-3"><button className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"><LogOut className="h-4 w-4" />Sair</button></form> : null}</nav> : null}
        <main className="p-5 md:p-8">{children}</main>
      </div>
    </div>
  );
}
