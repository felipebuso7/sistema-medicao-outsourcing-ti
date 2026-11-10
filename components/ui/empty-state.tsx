import { Inbox } from "lucide-react";

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return <div className="flex flex-col items-center justify-center gap-2 px-4 py-16 text-center" role="status" aria-live="polite">
    <Inbox className="h-8 w-8 text-slate-300" aria-hidden="true" />
    <p className="font-semibold text-slate-700">{title}</p>
    {description ? <p className="max-w-md text-sm text-slate-500">{description}</p> : null}
  </div>;
}
