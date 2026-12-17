"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FileText } from "lucide-react";
import { createDeliveryNote, type DeliveryNoteKind } from "@/app/(app)/albaranes/actions";

export type DeliveryNoteSummary = {
  id: string;
  kind: DeliveryNoteKind;
  number: string;
};

export function DeliveryNotesSection({
  eventId,
  notes,
  materialCount,
}: {
  eventId: string;
  notes: DeliveryNoteSummary[];
  materialCount: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const hasDelivery = notes.some((n) => n.kind === "delivery");

  function create(kind: DeliveryNoteKind) {
    setError(null);
    startTransition(async () => {
      const result = await createDeliveryNote(eventId, kind);
      if (result?.error) setError(result.error);
    });
  }

  const button =
    "rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800";

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        Albaranes
      </p>

      {notes.length === 0 ? (
        <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
          {materialCount === 0
            ? "Asigna material al evento para poder generar el albarán."
            : `Genera el albarán cuando salga el material (${materialCount} pieza${materialCount === 1 ? "" : "s"}).`}
        </p>
      ) : (
        <ul className="mb-3 flex flex-col gap-1.5">
          {notes.map((n) => (
            <li key={n.id}>
              <Link
                href={`/albaranes/${n.id}`}
                className="inline-flex items-center gap-2 text-sm text-zinc-700 hover:underline dark:text-zinc-300"
              >
                <FileText className="size-4 text-zinc-400" aria-hidden />
                <span className="font-mono">{n.number}</span>
                <span className="text-zinc-500">
                  {n.kind === "delivery" ? "Salida" : "Abono (devolución)"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          disabled={isPending || materialCount === 0}
          onClick={() => create("delivery")}
        >
          {hasDelivery ? "Nuevo albarán de salida" : "Generar albarán de salida"}
        </button>
        <button
          type="button"
          className={button}
          disabled={isPending || !hasDelivery}
          onClick={() => create("return")}
        >
          Generar nota de abono
        </button>
      </div>
      {error ? <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
