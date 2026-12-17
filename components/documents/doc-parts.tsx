import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/app/(app)/albaranes/doc-controls";
import type { DocData } from "@/lib/documents/load";
import { docDate, docTime } from "@/lib/documents/load";

export function DocToolbar({ eventId }: { eventId: string }) {
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-2">
      <Link
        href={`/eventos/${eventId}`}
        className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Volver al evento
      </Link>
      <PrintButton />
    </div>
  );
}

export function MissingData({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="no-print rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      Faltan datos: {items.join(", ")}. Se pueden rellenar en Configuración y en la ficha del cliente.
    </div>
  );
}

export function OrgBlock({ org }: { org: DocData["org"] }) {
  return (
    <div className="text-sm">
      <p className="text-xl font-semibold">{org.name}</p>
      {org.legal_name ? <p>{org.legal_name}</p> : null}
      {org.tax_id ? <p>NIF: {org.tax_id}</p> : null}
      {org.address ? <p>{org.address}</p> : null}
      {[org.contact_phone, org.contact_email].filter(Boolean).length ? (
        <p>{[org.contact_phone, org.contact_email].filter(Boolean).join(" · ")}</p>
      ) : null}
    </div>
  );
}

export function EventBlock({ event }: { event: DocData["event"] }) {
  return (
    <div className="text-sm">
      <p className="font-medium">{event.typeLabel}{event.performance_format ? ` · ${event.performance_format}` : ""}</p>
      <p className="first-letter:uppercase">{docDate.format(new Date(event.start_at))}</p>
      <p>
        De {docTime.format(new Date(event.start_at))} a {docTime.format(new Date(event.end_at))}
      </p>
      {event.venue_name ? <p>{event.venue_name}</p> : null}
      {event.venue_address ? <p>{event.venue_address}</p> : null}
    </div>
  );
}

export function missingFor(data: DocData, needClientId: boolean) {
  const missing: string[] = [];
  if (!data.org.legal_name) missing.push("titular de la banda");
  if (!data.org.tax_id) missing.push("NIF de la banda");
  if (!data.org.iban) missing.push("IBAN");
  if (data.event.price === null) missing.push("precio del evento");
  if (!data.event.venue_name) missing.push("lugar");
  if (!data.client) missing.push("cliente");
  if (needClientId && data.client && !data.client.tax_id) missing.push("DNI del cliente");
  return missing;
}
