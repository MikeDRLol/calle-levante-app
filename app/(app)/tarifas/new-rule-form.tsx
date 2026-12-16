"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { createPriceRule, type PricingFormState } from "@/app/(app)/tarifas/actions";
import { EVENT_TYPES, MONTH_LABELS } from "@/lib/events/constants";

const initialState: PricingFormState = null;

const inputClass =
  "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-600";
const labelClass = "text-sm font-medium text-zinc-700 dark:text-zinc-300";

export function NewRuleForm({ formats }: { formats: string[] }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(createPriceRule, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending && !state?.error) {
      formRef.current?.reset();
      setOpen(false);
    }
    wasPending.current = pending;
  }, [pending, state]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-fit items-center gap-2 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        <Plus className="size-4" aria-hidden />
        Nueva tarifa
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Nueva tarifa</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Cerrar"
          className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <X className="size-4" />
        </button>
      </div>

      <form ref={formRef} action={formAction} className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-name" className={labelClass}>Nombre</label>
            <input id="rule-name" name="name" required placeholder="Boda formato completo" className={inputClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-type" className={labelClass}>Tipo de evento</label>
            <select id="rule-type" name="event_type" defaultValue="" className={inputClass}>
              <option value="">Cualquiera</option>
              {EVENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-format" className={labelClass}>Formato</label>
            <input
              id="rule-format"
              name="performance_format"
              list="rule-format-options"
              placeholder="Cualquiera"
              className={inputClass}
            />
            <datalist id="rule-format-options">
              {formats.map((f) => <option key={f} value={f} />)}
            </datalist>
          </div>
        </div>

        <fieldset>
          <legend className={`mb-2 ${labelClass}`}>Meses en que aplica (ninguno marcado = todo el año)</legend>
          <div className="flex flex-wrap gap-2">
            {MONTH_LABELS.map((label, index) => (
              <label
                key={label}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2 py-1 text-sm text-zinc-700 dark:border-zinc-800 dark:text-zinc-300"
              >
                <input type="checkbox" name="season_months" value={index + 1} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-base" className={labelClass}>Precio base (€)</label>
            <input id="rule-base" name="base_amount" type="number" min="0" step="0.01" required className={inputClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-hours" className={labelClass}>Horas incluidas</label>
            <input id="rule-hours" name="included_hours" type="number" min="0" step="0.5" placeholder="Sin límite" className={inputClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-extra-hour" className={labelClass}>Hora extra (€)</label>
            <input id="rule-extra-hour" name="extra_hour_amount" type="number" min="0" step="0.01" placeholder="0" className={inputClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-km" className={labelClass}>€ por km</label>
            <input id="rule-km" name="price_per_km" type="number" min="0" step="0.01" placeholder="0" className={inputClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-free-km" className={labelClass}>Km incluidos</label>
            <input id="rule-free-km" name="free_km" type="number" min="0" step="1" placeholder="0" className={inputClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rule-priority" className={labelClass}>Prioridad</label>
            <input id="rule-priority" name="priority" type="number" step="1" defaultValue="0" className={inputClass} />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input type="checkbox" name="round_trip" defaultChecked />
          Cobrar ida y vuelta (los km del evento se cuentan dos veces)
        </label>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="rule-notes" className={labelClass}>Notas</label>
          <textarea id="rule-notes" name="notes" rows={2} className={inputClass} />
        </div>

        {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}

        <div>
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {pending ? "Guardando..." : "Guardar tarifa"}
          </button>
        </div>
      </form>
    </div>
  );
}
