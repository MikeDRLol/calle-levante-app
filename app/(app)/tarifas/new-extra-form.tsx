"use client";

import { useActionState, useEffect, useRef } from "react";
import { createPriceExtra, type PricingFormState } from "@/app/(app)/tarifas/actions";

const initialState: PricingFormState = null;

const inputClass =
  "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-600";

export function NewExtraForm() {
  const [state, formAction, pending] = useActionState(createPriceExtra, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending && !state?.error) {
      formRef.current?.reset();
    }
    wasPending.current = pending;
  }, [pending, state]);

  return (
    <form ref={formRef} action={formAction} className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <input name="name" required placeholder="Técnico de sonido" aria-label="Nombre del extra" className={`flex-1 ${inputClass}`} />
        <input name="amount" type="number" min="0" step="0.01" required placeholder="€" aria-label="Importe" className={`w-28 ${inputClass}`} />
        <select name="unit" defaultValue="fixed" aria-label="Unidad" className={inputClass}>
          <option value="fixed">Precio fijo</option>
          <option value="per_hour">Por hora de evento</option>
        </select>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {pending ? "Añadiendo..." : "Añadir extra"}
        </button>
      </div>
      {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}
    </form>
  );
}
