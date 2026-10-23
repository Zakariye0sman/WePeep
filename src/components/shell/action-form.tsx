"use client";

// A form that runs a server function and says what happened: the error next to the form, or a short confirmation.
// (Every such form acts, so none is shown on the website, where people only look around: data-acts, globals.css.)
import { useActionState, useEffect, useRef } from "react";

import type { ActionResult } from "@/app/actions";

export function ActionForm({
  action,
  children,
  submitLabel,
  className = "",
  submitClassName = "button button-primary",
  resetOnSuccess = true,
}: {
  action: (previous: ActionResult, form: FormData) => Promise<ActionResult>;
  children: React.ReactNode;
  submitLabel: string;
  className?: string;
  submitClassName?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, run, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) form.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={form} action={run} className={className} data-acts>
      {children}
      {state.error ? <p role="alert" className="error mt-3">{state.error}</p> : null}
      {state.ok ? <p role="status" className="mt-3 text-sm font-semibold text-brand-ink">{state.ok}</p> : null}
      <button type="submit" className={`${submitClassName} mt-3`} disabled={pending}>
        {pending ? "Working…" : submitLabel}
      </button>
    </form>
  );
}
