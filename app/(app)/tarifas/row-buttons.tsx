"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { deletePriceExtra, deletePriceRule, togglePriceRule } from "@/app/(app)/tarifas/actions";

export function ToggleRuleButton({ ruleId, isActive }: { ruleId: string; isActive: boolean }) {
  const [isPending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(() => togglePriceRule(ruleId, !isActive))}
      className={`rounded-full px-2 py-1 text-xs font-medium disabled:opacity-60 ${
        isActive
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400"
          : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
      }`}
    >
      {isActive ? "Activa" : "Inactiva"}
    </button>
  );
}

function DeleteButton({ label, onConfirm }: { label: string; onConfirm: () => Promise<void> }) {
  const [isPending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => {
        if (confirm(`¿Borrar ${label}? Los presupuestos ya calculados no cambian.`)) {
          startTransition(() => onConfirm());
        }
      }}
      aria-label={`Borrar ${label}`}
      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-red-600 disabled:opacity-60 dark:hover:bg-zinc-800 dark:hover:text-red-400"
    >
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}

export function DeleteRuleButton({ ruleId }: { ruleId: string }) {
  return <DeleteButton label="esta tarifa" onConfirm={() => deletePriceRule(ruleId)} />;
}

export function DeleteExtraButton({ extraId }: { extraId: string }) {
  return <DeleteButton label="este extra" onConfirm={() => deletePriceExtra(extraId)} />;
}
