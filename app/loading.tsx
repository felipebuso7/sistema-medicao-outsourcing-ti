export default function Loading() {
  return (
    <main className="grid min-h-[50vh] place-items-center px-6 py-16" aria-live="polite" aria-busy="true">
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-[#ef762f]" aria-hidden="true" />
        <span>Carregando o OneFlow…</span>
      </div>
    </main>
  );
}
