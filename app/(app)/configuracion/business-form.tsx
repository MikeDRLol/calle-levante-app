"use client";

import { useActionState } from "react";
import { updateBusinessData, type BusinessState } from "@/app/(app)/configuracion/business-actions";
import { DEFAULT_CONTRACT_TERMS } from "@/lib/documents/contract";

const inputClass =
  "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-600";

export type BusinessData = {
  legal_name: string | null;
  tax_id: string | null;
  address: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  iban: string | null;
  deposit_percent: number | null;
  contract_terms: string | null;
};

function Field({ label, name, value, placeholder }: { label: string; name: string; value: string | null; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{label}</label>
      <input id={name} name={name} defaultValue={value ?? ""} placeholder={placeholder} className={inputClass} />
    </div>
  );
}

export function BusinessForm({ organizationId, data }: { organizationId: string; data: BusinessData }) {
  const action = updateBusinessData.bind(null, organizationId);
  const [state, formAction, pending] = useActionState(action, null as BusinessState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Titular (nombre o razón social)" name="legal_name" value={data.legal_name} placeholder="Quien firma y cobra" />
        <Field label="NIF / DNI" name="tax_id" value={data.tax_id} />
        <Field label="Dirección" name="address" value={data.address} />
        <Field label="Email de contacto" name="contact_email" value={data.contact_email} />
        <Field label="Teléfono de contacto" name="contact_phone" value={data.contact_phone} />
        <Field label="IBAN para transferencias" name="iban" value={data.iban} placeholder="Sale en presupuestos y contratos" />
        <Field label="% de señal para reservar" name="deposit_percent" value={String(data.deposit_percent ?? 30)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contract_terms" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Cláusulas del contrato
        </label>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Vacío = se usan las cláusulas por defecto. Puedes usar {"{SENAL}"} y {"{BANDA}"}. Conviene que las revise un asesor.
        </p>
        <textarea
          id="contract_terms"
          name="contract_terms"
          rows={10}
          defaultValue={data.contract_terms ?? ""}
          placeholder={DEFAULT_CONTRACT_TERMS}
          className={`${inputClass} font-mono text-xs`}
        />
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {pending ? "Guardando..." : "Guardar datos"}
        </button>
        {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}
        {state?.ok ? <p className="text-sm text-emerald-600 dark:text-emerald-400">Guardado</p> : null}
      </div>
    </form>
  );
}
