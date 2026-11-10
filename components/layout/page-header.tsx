import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, description, backHref, backLabel, context, action }: { eyebrow: string; title: string; description: string; backHref?: string; backLabel?: string; context?: string; action?: ReactNode }) {
 return <header className="flex flex-col justify-between gap-4 md:flex-row md:items-end" aria-label={title}>
    <div className="min-w-0">
      {backHref ? <Link href={backHref} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate-600 hover:text-[#0c2c3d]"><ArrowLeft className="h-4 w-4" />{backLabel ?? "Voltar"}</Link> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">{eyebrow}</p>{context ? <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{context}</span> : null}</div>
      <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#142b38]">{title}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">{description}</p>
    </div>
    {action ? <div className="shrink-0">{action}</div> : null}
  </header>;
}
