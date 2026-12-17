import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";
import {
  ConditionSelect,
  NotesEditor,
  PrintButton,
} from "@/app/(app)/albaranes/doc-controls";
import type { ItemCondition } from "@/app/(app)/albaranes/actions";

const madrid = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Madrid",
});
const madridTime = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});

type NoteRow = {
  id: string;
  kind: "delivery" | "return";
  number: string;
  issued_at: string;
  notes: string | null;
  related_note_id: string | null;
  organizations: { name: string } | null;
  events: {
    id: string;
    name: string;
    start_at: string;
    end_at: string;
    venue_name: string | null;
    venue_address: string | null;
  } | null;
  clients: {
    name: string;
    contact_name: string | null;
    phone: string | null;
    email: string | null;
  } | null;
};

type ItemRow = {
  id: string;
  description: string;
  category: string | null;
  serial_number: string | null;
  quantity: number;
  condition: ItemCondition | null;
};

export default async function DeliveryNotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);
  if (!organizationId) notFound();

  const { data: noteData } = await supabase
    .from("delivery_notes")
    .select(
      "id, kind, number, issued_at, notes, related_note_id, organizations(name), events(id, name, start_at, end_at, venue_name, venue_address), clients(name, contact_name, phone, email)",
    )
    .eq("id", id)
    .maybeSingle();

  if (!noteData) notFound();
  const note = noteData as unknown as NoteRow;

  const [{ data: itemsData }, { data: related }] = await Promise.all([
    supabase
      .from("delivery_note_items")
      .select("id, description, category, serial_number, quantity, condition")
      .eq("delivery_note_id", id)
      .order("position", { ascending: true }),
    note.related_note_id
      ? supabase.from("delivery_notes").select("id, number").eq("id", note.related_note_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const items = (itemsData ?? []) as ItemRow[];
  const isReturn = note.kind === "return";
  const title = isReturn ? "Nota de abono (devolución de material)" : "Albarán de salida de material";
  const totalUnits = items.reduce((s, i) => s + i.quantity, 0);
  const issues = items.filter((i) => i.condition === "damaged" || i.condition === "missing").length;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        {note.events ? (
          <Link
            href={`/eventos/${note.events.id}`}
            className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Volver al evento
          </Link>
        ) : (
          <span />
        )}
        <PrintButton />
      </div>

      <article className="print-doc mx-auto w-full max-w-3xl rounded-xl border border-zinc-200 bg-white p-8 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-zinc-800">
          <div>
            <p className="text-xl font-semibold">{note.organizations?.name ?? "Calle Levante"}</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{title}</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-lg font-semibold">{note.number}</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {madrid.format(new Date(note.issued_at))}
            </p>
            {related ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Ref. albarán{" "}
                <Link href={`/albaranes/${related.id}`} className="underline">
                  {related.number}
                </Link>
              </p>
            ) : null}
          </div>
        </header>

        <section className="mb-6 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Cliente</p>
            {note.clients ? (
              <>
                <p className="font-medium">{note.clients.name}</p>
                {note.clients.contact_name ? <p>{note.clients.contact_name}</p> : null}
                {note.clients.phone ? <p>{note.clients.phone}</p> : null}
                {note.clients.email ? <p>{note.clients.email}</p> : null}
              </>
            ) : (
              <p className="text-zinc-500">Sin cliente asignado</p>
            )}
          </div>
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Evento</p>
            {note.events ? (
              <>
                <p className="font-medium">{note.events.name}</p>
                <p>
                  {madrid.format(new Date(note.events.start_at))},{" "}
                  {madridTime.format(new Date(note.events.start_at))}–
                  {madridTime.format(new Date(note.events.end_at))}
                </p>
                {note.events.venue_name ? <p>{note.events.venue_name}</p> : null}
                {note.events.venue_address ? <p>{note.events.venue_address}</p> : null}
              </>
            ) : null}
          </div>
        </section>

        <table className="mb-2 w-full text-left text-sm">
          <thead className="border-b border-zinc-300 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-700">
            <tr>
              <th className="py-2 pr-2 font-medium">#</th>
              <th className="py-2 pr-2 font-medium">Material</th>
              <th className="py-2 pr-2 font-medium">Categoría</th>
              <th className="py-2 pr-2 font-medium">Nº serie</th>
              <th className="py-2 pr-2 text-right font-medium">Uds.</th>
              {isReturn ? <th className="py-2 pl-2 font-medium">Estado</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((item, index) => (
              <tr key={item.id}>
                <td className="py-2 pr-2 text-zinc-500">{index + 1}</td>
                <td className="py-2 pr-2 font-medium">{item.description}</td>
                <td className="py-2 pr-2">{item.category ?? "—"}</td>
                <td className="py-2 pr-2 font-mono text-xs">{item.serial_number ?? "—"}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{item.quantity}</td>
                {isReturn ? (
                  <td className="py-2 pl-2">
                    <ConditionSelect itemId={item.id} noteId={note.id} value={item.condition} />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mb-6 text-right text-sm text-zinc-500">
          {items.length} línea{items.length === 1 ? "" : "s"} · {totalUnits} unidad
          {totalUnits === 1 ? "" : "es"}
          {isReturn && issues > 0 ? ` · ${issues} con incidencia` : ""}
        </p>

        <section className="mb-8">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Observaciones</p>
          <NotesEditor noteId={note.id} initial={note.notes ?? ""} />
        </section>

        <section className="grid grid-cols-2 gap-8 text-sm">
          <div>
            <div className="h-16 border-b border-zinc-400" />
            <p className="mt-1 text-zinc-500">{isReturn ? "Recibe (banda)" : "Entrega (banda)"}</p>
          </div>
          <div>
            <div className="h-16 border-b border-zinc-400" />
            <p className="mt-1 text-zinc-500">{isReturn ? "Devuelve" : "Recibe"} — nombre, DNI y firma</p>
          </div>
        </section>
      </article>
    </div>
  );
}
