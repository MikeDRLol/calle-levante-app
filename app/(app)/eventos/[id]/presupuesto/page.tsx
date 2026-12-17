import { notFound } from "next/navigation";
import { currencyFormatter } from "@/lib/utils/format";
import { docShortDate, loadDocData } from "@/lib/documents/load";
import { DocToolbar, EventBlock, MissingData, OrgBlock, missingFor } from "@/components/documents/doc-parts";

export default async function PresupuestoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadDocData(id);
  if (!data) notFound();
  const { org, event, client } = data;
  const b = event.breakdown;
  const today = new Date();
  const validUntil = new Date(today.getTime() + 30 * 86400000);

  const lines: { concept: string; amount: number }[] = [];
  if (b?.matched) {
    if (b.base_amount) lines.push({ concept: `Actuación${b.rule_name ? ` (${b.rule_name})` : ""}${b.duration_hours ? ` · ${String(b.duration_hours).replace(".", ",")} h` : ""}`, amount: b.base_amount });
    if (b.extra_hours_amount) lines.push({ concept: `Horas extra (${b.extra_hours} h)`, amount: b.extra_hours_amount });
    if (b.travel_amount) lines.push({ concept: `Desplazamiento (${b.km_charged} km)`, amount: b.travel_amount });
    for (const x of b.extras ?? []) lines.push({ concept: `${x.name}${x.quantity > 1 ? ` × ${x.quantity}` : ""}`, amount: x.amount });
  }
  const linesTotal = lines.reduce((s, l) => s + l.amount, 0);
  const total = event.price;
  if (total !== null && (lines.length === 0 || Math.abs(linesTotal - total) > 0.01)) {
    lines.length = 0;
    lines.push({ concept: `Actuación musical · ${event.typeLabel}`, amount: total });
  }
  const deposit = total !== null ? Math.round(total * org.deposit_percent) / 100 : null;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <DocToolbar eventId={event.id} />
      <MissingData items={missingFor(data, false)} />

      <article className="print-doc mx-auto w-full max-w-3xl rounded-xl border border-zinc-200 bg-white p-8 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-zinc-800">
          <OrgBlock org={org} />
          <div className="text-right text-sm">
            <p className="text-lg font-semibold">Presupuesto</p>
            <p>{docShortDate.format(today)}</p>
            <p className="text-zinc-500">Válido hasta el {docShortDate.format(validUntil)}</p>
          </div>
        </header>

        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="text-sm">
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Para</p>
            {client ? (
              <>
                <p className="font-medium">{client.name}</p>
                {client.contact_name && client.contact_name !== client.name ? <p>{client.contact_name}</p> : null}
                {client.phone ? <p>{client.phone}</p> : null}
                {client.email ? <p>{client.email}</p> : null}
              </>
            ) : (
              <p>—</p>
            )}
          </div>
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Evento</p>
            <EventBlock event={event} />
          </div>
        </section>

        <table className="mb-4 w-full text-left text-sm">
          <thead className="border-b border-zinc-300 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-700">
            <tr>
              <th className="py-2 font-medium">Concepto</th>
              <th className="py-2 text-right font-medium">Importe</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="py-2">{l.concept}</td>
                <td className="py-2 text-right tabular-nums">{currencyFormatter.format(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-zinc-300 dark:border-zinc-700">
              <td className="py-2 font-semibold">Total</td>
              <td className="py-2 text-right text-lg font-semibold tabular-nums">
                {total !== null ? currencyFormatter.format(total) : "Por definir"}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="mb-6 text-xs text-zinc-500">Impuestos incluidos, salvo que se indique lo contrario.</p>

        <section className="space-y-1 text-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Condiciones</p>
          {deposit !== null ? (
            <p>
              Para reservar la fecha se abona una señal del {String(org.deposit_percent).replace(".", ",")} % ({currencyFormatter.format(deposit)}).
              El resto, como máximo el día del evento.
            </p>
          ) : null}
          {org.iban ? <p>Transferencia a: {org.iban}{org.legal_name ? ` (titular: ${org.legal_name})` : ""}</p> : null}
          <p>La fecha no queda reservada hasta recibir la señal.</p>
        </section>

        <p className="mt-8 text-center text-sm text-zinc-500">¡Muchas gracias por contar con {org.name}! 🎶</p>
      </article>
    </div>
  );
}
