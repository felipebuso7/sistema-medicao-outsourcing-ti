"use client";

import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  pendingLabel: string;
};

// Must be rendered inside a form. It provides immediate acknowledgement for
// server actions that otherwise navigate only after the response is complete.
export function PendingSubmitButton({ children, pendingLabel, className = "", disabled, ...props }: Props) {
  const { pending } = useFormStatus();
  return <button {...props} disabled={disabled || pending} aria-busy={pending} className={`inline-flex items-center justify-center gap-2 ${className}`}>
    {pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
    {pending ? pendingLabel : children}
  </button>;
}
