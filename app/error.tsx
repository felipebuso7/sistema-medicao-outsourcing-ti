"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto grid min-h-[60vh] max-w-xl place-items-center px-6 py-16 text-center">
      <section role="alert" className="w-full rounded-xl border border-red-200 bg-red-50 p-6 text-red-950">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-red-700">Não foi possível concluir</p>
        <h1 className="mt-2 text-xl font-bold">Ocorreu um erro ao carregar esta tela</h1>
        <p className="mt-2 text-sm text-red-800">Tente novamente. Se o problema persistir, registre o horário e a operação realizada para consulta no histórico.</p>
        <button type="button" onClick={() => reset()} className="mt-5 min-h-11 rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#123f55]">Tentar novamente</button>
      </section>
    </main>
  );
}
