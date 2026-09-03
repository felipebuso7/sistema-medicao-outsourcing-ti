import type { LucideIcon } from "lucide-react";

export function ModulePlaceholder({ title, sprint, description, icon: Icon }: { title: string; sprint: number; description: string; icon: LucideIcon }) {
  return <section className="mx-auto max-w-7xl rounded-2xl border border-slate-200 bg-white p-8"><span className="grid h-12 w-12 place-items-center rounded-xl bg-slate-100 text-[#0c2c3d]"><Icon className="h-6 w-6" /></span><p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Planejado para a Sprint {sprint}</p><h2 className="mt-2 text-2xl font-bold">{title}</h2><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">{description}</p></section>;
}
