"use client";

import { useState, useTransition } from "react";
import { Printer } from "lucide-react";
import {
  setItemCondition,
  updateDeliveryNoteNotes,
  type ItemCondition,
} from "@/app/(app)/albaranes/actions";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
    >
      <Printer className="size-4" aria-hidden />
      Imprimir / guardar PDF
    </button>
  );
}

const CONDITION_LABELS: Record<ItemCondition, string> = {
  ok: "Vuelve bien",
  damaged: "Dañado",
  missing: "Falta",
};

export function ConditionSelect({
  itemId,
  noteId,
  value,
}: {
  itemId: string;
  noteId: string;
  value: ItemCondition | null;
}) {
  const [isPending, startTransition] = useTransition();
  const current = value ?? "ok";

  return (
    <>
      <select
        aria-label="Estado al volver"
        disabled={isPending}
        defaultValue={current}
        onChange={(e) =>
          startTransition(() =>
            setItemCondition(itemId, noteId, e.target.value as ItemCondition),
          )
        }
        className="no-print rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      >
        {(Object.keys(CONDITION_LABELS) as ItemCondition[]).map((c) => (
          <option key={c} value={c}>
            {CONDITION_LABELS[c]}
          </option>
        ))}
      </select>
      <span className="hidden print:inline">{CONDITION_LABELS[current]}</span>
    </>
  );
}

export function NotesEditor({ noteId, initial }: { noteId: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(true);
  const [isPending, startTransition] = useTransition();

  return (
    <div>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        onBlur={() => {
          if (saved) return;
          startTransition(async () => {
            await updateDeliveryNoteNotes(noteId, text);
            setSaved(true);
          });
        }}
        rows={3}
        placeholder="Observaciones (opcional)"
        className="no-print w-full rounded-lg border border-zinc-200 bg-white p-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <p className="no-print mt-1 text-xs text-zinc-400">
        {isPending ? "Guardando…" : saved ? "Guardado" : "Sin guardar"}
      </p>
      {text.trim() ? <p className="hidden whitespace-pre-wrap text-sm print:block">{text}</p> : null}
    </div>
  );
}
