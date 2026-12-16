"use client";

import Link from "next/link";
import { useActionState, useTransition } from "react";
import { Calculator } from "lucide-react";
import { applyQuoteAsTotal, calculateQuote, type QuoteState } from "@/app/(app)/eventos/[id]/quote-actions";
import { currencyFormatter } from "@/lib/utils/format";

export type QuoteBreakdown = {
  matched: boolean;
  reason?: string;
  rule_name?: string;
  base_amount?: number;
  duration_hours?: number;
  included_hours?: number | null;
  extra_hours?: number;
  extra_hours_amount?: number;
  km_charged?: number;
  free_km?: number;
  travel_amount?: number;
  extras?: { name: string; unit: string; quantity: number; amount: number }[];
  extras_amount?: number;
  total?: number;
};

export type PriceExtraOption = { id: string; name: string; amount: number; unit: string };

const initialState: QuoteState = null;

export function QuoteSection({
  eventId,
  organizationId,
  extras,
  selectedExtras,
  breakdown,
  quotedAmount,
  totalAmount,
  performanceFormat,
  distanceKm,
}: {
  eventId: string;
  organizationId: string;
  extras: PriceExtraOption[];
  selectedExtras: { price_extra_id: string; quantity: number }[];
  breakdown: QuoteBreakdown | null;
  quotedAmount: number | null;
  totalAmount: number | null;
  performanceFormat: string | null;
  distanceKm: number | null;
}) {
  const action = calculateQuote.bind(null, eventId, organizationId);
  const [state, formAction, pending] = useActionState(action, initialState);
  const [applying, startApplying] = useTransition();
  const selected = new Map(selectedExtras.map((e) => [e.price_extra_id, Number(e.quantity)]));
  const alreadyApplied = quotedAmount !== null && totalAmount !== null && Number(quotedAmount) === Number(totalAmount);

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Presupuesto orientativo
        </p>
        <Link href="/tarifas" className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50">
          Ver tarifas
        </Link>
      </div>

      <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
        Formato: <span className="text-zinc-900 dark:text-zinc-50">{performanceFormat ?? "sin indicar"}</span>
        {" · "}
        Distancia (ida): <span className="text-zinc-900 dark:text-zinc-50">{distanceKm !== null ? `${Number(distanceKm)} km` : "sin indicar"}</span>
        <span className="block text-xs">Se cambian con el botón Editar del evento.</span>
      </p>

      <form action={formAction} className="flex flex-col gap-3">
        {extras.length > 0 ? (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium text-zinc-700 dark:text-zinc-300">Extras</legend>
            {extras.map((extra) => (
              <div key={extra.id} className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                  <input type="checkbox" name="extra_ids" value={extra.id} defaultChecked={selected.has(extra.id)} />
                  {extra.name}
                  <span className="text-xs text-zinc-400">
                    {currencyFormatter.format(Number(extra.amount))}
                    {extra.unit === "per_hour" ? "/h" : ""}
                  </span>
                </label>
                {extra.unit === "fixed" ? (
                  <input
                    name={`quantity_${extra.id}`}
                    type="number"
                    min="1"
                    step="1"
                    defaultValue={selected.get(extra.id) ?? 1}
                    aria-label={`Cantidad de ${extra.name}`}
                    className="w-16 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-sm dark:border-zinc-800 dark:bg-zinc-900"
                  />
                ) : null}
              </div>
            ))}
          </fieldset>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className="flex w-fit items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <Calculator className="size-4" aria-hidden />
          {pending ? "Calculando..." : breakdown ? "Recalcular" : "Calcular precio"}
        </button>

        {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}
      </form>

      {breakdown?.matched ? (
        <div className="mt-4 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">Tarifa aplicada: {breakdown.rule_name}</p>
          <dl className="flex flex-col gap-1 text-sm">
            <Line label="Base" amount={breakdown.base_amount} />
            {breakdown.extra_hours ? (
              <Line label={`${breakdown.extra_hours} h extra`} amount={breakdown.extra_hours_amount} />
            ) : null}
            {breakdown.travel_amount ? (
              <Line label={`Desplazamiento (${breakdown.km_charged} km, ${breakdown.free_km} gratis)`} amount={breakdown.travel_amount} />
            ) : null}
            {(breakdown.extras ?? []).map((e) => (
              <Line key={e.name} label={e.name} amount={e.amount} />
            ))}
            <div className="mt-1 flex justify-between border-t border-zinc-100 pt-2 font-semibold dark:border-zinc-800">
              <dt className="text-zinc-900 dark:text-zinc-50">Total orientativo</dt>
              <dd className="tabular-nums text-zinc-900 dark:text-zinc-50">
                {currencyFormatter.format(Number(breakdown.total ?? 0))}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            disabled={applying || alreadyApplied}
            onClick={() => startApplying(() => applyQuoteAsTotal(eventId))}
            className="mt-3 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {alreadyApplied ? "Es el importe acordado" : applying ? "Aplicando..." : "Usar como importe acordado"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Line({ label, amount }: { label: string; amount?: number }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-zinc-600 dark:text-zinc-300">{label}</dt>
      <dd className="tabular-nums text-zinc-900 dark:text-zinc-50">{currencyFormatter.format(Number(amount ?? 0))}</dd>
    </div>
  );
}
