"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { MessageCircle, Send, Users } from "lucide-react";
import {
  askBandAvailability,
  sendQuoteToClient,
  type WhatsAppActionState,
} from "@/app/(app)/eventos/[id]/whatsapp-actions";

export type AvailabilityRow = {
  id: string;
  answer: "pending" | "yes" | "no" | "maybe";
  send_error: string | null;
  resources: { name: string } | null;
};

const ANSWER_STYLES: Record<string, { label: string; className: string }> = {
  yes: { label: "Puede", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400" },
  no: { label: "No puede", className: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400" },
  maybe: { label: "Lo mira", className: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400" },
  pending: { label: "Sin respuesta", className: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
};

export function WhatsAppSection({
  eventId,
  availability,
  conversationId,
  totalAmount,
}: {
  eventId: string;
  availability: AvailabilityRow[];
  conversationId: string | null;
  totalAmount: number | null;
}) {
  const [askState, setAskState] = useState<WhatsAppActionState>(null);
  const [asking, startAsk] = useTransition();
  const quoteAction = sendQuoteToClient.bind(null, eventId);
  const [quoteState, quoteFormAction, sending] = useActionState(quoteAction, null as WhatsAppActionState);

  const yes = availability.filter((a) => a.answer === "yes").length;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          <Users className="size-3.5" aria-hidden />
          Disponibilidad de la banda
        </p>
        {availability.length > 0 ? (
          <span className="text-xs text-zinc-500">{yes}/{availability.length} pueden</span>
        ) : null}
      </div>

      {availability.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Todavía no se ha preguntado a la banda.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {availability.map((a) => {
            const style = ANSWER_STYLES[a.answer];
            return (
              <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-zinc-700 dark:text-zinc-300">{a.resources?.name ?? "—"}</span>
                <span className="flex items-center gap-2">
                  {a.send_error ? <span className="text-xs text-red-600" title={a.send_error}>no enviado</span> : null}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${style.className}`}>{style.label}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        disabled={asking}
        onClick={() => startAsk(async () => setAskState(await askBandAvailability(eventId)))}
        className="mt-3 flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
      >
        <MessageCircle className="size-4" aria-hidden />
        {asking ? "Enviando..." : availability.length ? "Preguntar a los que faltan" : "Preguntar a la banda por WhatsApp"}
      </button>
      {askState?.error ? <p className="mt-2 text-sm text-red-600 dark:text-red-400">{askState.error}</p> : null}
      {askState?.message ? <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">{askState.message}</p> : null}

      {conversationId ? (
        <form action={quoteFormAction} className="mt-4 flex flex-col gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Enviar presupuesto al cliente</p>
            <Link href={`/conversaciones?id=${conversationId}`} className="text-xs text-zinc-500 hover:underline">
              Ver conversación
            </Link>
          </div>
          <div className="flex gap-2">
            <input
              name="amount"
              type="number"
              min="0"
              step="0.01"
              required
              defaultValue={totalAmount ?? ""}
              placeholder="Importe €"
              aria-label="Importe del presupuesto"
              className="w-32 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-900"
            />
            <input
              name="note"
              placeholder="Nota opcional (qué incluye, formato…)"
              aria-label="Nota del presupuesto"
              className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-800 dark:bg-zinc-900"
            />
          </div>
          <button
            type="submit"
            disabled={sending}
            className="flex w-fit items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Send className="size-4" aria-hidden />
            {sending ? "Enviando..." : "Enviar por WhatsApp"}
          </button>
          {quoteState?.error ? <p className="text-sm text-red-600 dark:text-red-400">{quoteState.error}</p> : null}
          {quoteState?.message ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{quoteState.message}</p> : null}
        </form>
      ) : null}
    </div>
  );
}
