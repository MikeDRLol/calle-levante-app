import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { currencyFormatter } from "@/lib/utils/format";

type Pending = { key: string; text: string; href: string; tone: "red" | "amber" | "zinc" };

const day = new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", timeZone: "Europe/Madrid" });

/** Lo que alguien de la banda tiene que mirar hoy. */
export async function PendingPanel({ supabase }: { supabase: SupabaseClient }) {
  const now = new Date();
  const nowIso = now.toISOString();
  const since = new Date(now.getTime() - 120 * 86400000).toISOString();

  const [inquiries, unread, newEmails, pastEvents, deliveryNotes] = await Promise.all([
    supabase
      .from("events")
      .select("id, name, start_at, created_at")
      .in("status", ["inquiry", "tentative"])
      .gte("start_at", nowIso)
      .order("created_at", { ascending: true }),
    supabase.from("conversations").select("id, contact_name, unread_count").gt("unread_count", 0),
    supabase.from("inbound_emails").select("id", { count: "exact", head: true }).eq("is_lead", true).eq("status", "new"),
    supabase
      .from("events")
      .select("id, name, end_at, total_amount, event_payments(amount)")
      .in("status", ["confirmed", "in_progress", "completed"])
      .lt("end_at", nowIso)
      .gte("end_at", since),
    supabase
      .from("delivery_notes")
      .select("event_id, kind, number, events(id, name, end_at)")
      .gte("issued_at", since),
  ]);

  const items: Pending[] = [];

  for (const e of inquiries.data ?? []) {
    const ageDays = Math.floor((now.getTime() - new Date(e.created_at as string).getTime()) / 86400000);
    items.push({
      key: `inq-${e.id}`,
      text: `Solicitud sin cerrar: ${e.name} (${day.format(new Date(e.start_at as string))})${ageDays >= 2 ? ` · hace ${ageDays} días` : ""}`,
      href: `/eventos/${e.id}`,
      tone: ageDays >= 3 ? "red" : "amber",
    });
  }

  const unreadRows = unread.data ?? [];
  if (unreadRows.length > 0) {
    items.push({
      key: "unread",
      text: `${unreadRows.length} conversación${unreadRows.length === 1 ? "" : "es"} de WhatsApp con mensajes sin leer`,
      href: "/conversaciones",
      tone: "amber",
    });
  }

  if ((newEmails.count ?? 0) > 0) {
    items.push({
      key: "emails",
      text: `${newEmails.count} petición${newEmails.count === 1 ? "" : "es"} por email sin evento creado`,
      href: "/correos",
      tone: "amber",
    });
  }

  for (const e of pastEvents.data ?? []) {
    const total = Number(e.total_amount ?? 0);
    const paid = ((e.event_payments as unknown as { amount: number }[] | null) ?? []).reduce((s, p) => s + Number(p.amount), 0);
    if (total > 0 && paid < total) {
      items.push({
        key: `pay-${e.id}`,
        text: `Cobro pendiente: ${e.name} · faltan ${currencyFormatter.format(total - paid)}`,
        href: `/eventos/${e.id}`,
        tone: "red",
      });
    }
  }

  type NoteRow = { event_id: string; kind: string; number: string; events: { id: string; name: string; end_at: string } | null };
  const notes = (deliveryNotes.data ?? []) as unknown as NoteRow[];
  const returned = new Set(notes.filter((n) => n.kind === "return").map((n) => n.event_id));
  const outstanding = new Map<string, NoteRow>();
  for (const n of notes) {
    if (n.kind === "delivery" && !returned.has(n.event_id) && n.events && n.events.end_at < nowIso) {
      outstanding.set(n.event_id, n);
    }
  }
  for (const n of outstanding.values()) {
    items.push({
      key: `ret-${n.event_id}`,
      text: `Material sin devolver: ${n.events?.name} (albarán ${n.number}, falta la nota de abono)`,
      href: `/eventos/${n.event_id}`,
      tone: "amber",
    });
  }

  const order = { red: 0, amber: 1, zinc: 2 };
  items.sort((a, b) => order[a.tone] - order[b.tone]);

  const dot = { red: "bg-red-500", amber: "bg-amber-500", zinc: "bg-zinc-400" };

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800">
      <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <AlertCircle className="size-4 text-zinc-500 dark:text-zinc-400" aria-hidden />
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Pendientes</h2>
        {items.length > 0 ? (
          <span className="rounded-full bg-zinc-100 px-2 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            {items.length}
          </span>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 p-4 text-sm text-zinc-500 dark:text-zinc-400">
          <CheckCircle2 className="size-4 text-emerald-500" aria-hidden /> Todo al día.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {items.slice(0, 12).map((item) => (
            <li key={item.key}>
              <Link href={item.href} className="flex items-center gap-3 px-4 py-2.5 text-sm text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-900">
                <span className={`size-2 shrink-0 rounded-full ${dot[item.tone]}`} aria-hidden />
                {item.text}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
