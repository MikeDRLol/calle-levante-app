import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MessageCircle, Phone } from "lucide-react";
import { EventStatusBadge } from "@/components/events/status-badge";
import { EditClientForm } from "@/app/(app)/clientes/[id]/edit-client-form";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";
import { currencyFormatter, eventDateFormatter } from "@/lib/utils/format";
import { ClientTimeline, type TimelineItem } from "@/app/(app)/clientes/[id]/client-timeline";

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  if (!organizationId) {
    notFound();
  }

  const { data: client } = await supabase
    .from("clients")
    .select("id, name, contact_name, phone, email, notes, tax_id, billing_address")
    .eq("id", id)
    .maybeSingle();

  if (!client) {
    notFound();
  }

  const { data: events } = await supabase
    .from("events")
    .select("id, name, event_type, status, start_at, created_at, source, total_amount")
    .eq("client_id", id)
    .order("start_at", { ascending: false });

  const eventIds = (events ?? []).map((e) => e.id as string);
  const eventName = new Map((events ?? []).map((e) => [e.id as string, e.name as string]));

  const [{ data: payments }, { data: conversations }, { data: emails }, { data: notes }] = await Promise.all([
    eventIds.length
      ? supabase.from("event_payments").select("id, amount, method, paid_at, event_id").in("event_id", eventIds)
      : Promise.resolve({ data: [] as { id: string; amount: number; method: string; paid_at: string; event_id: string }[] }),
    supabase.from("conversations").select("id, channel").eq("client_id", id),
    supabase
      .from("inbound_emails")
      .select("id, subject, received_at, event_id")
      .eq("client_id", id)
      .order("received_at", { ascending: false })
      .limit(20),
    eventIds.length
      ? supabase.from("delivery_notes").select("id, number, kind, issued_at, event_id").in("event_id", eventIds)
      : Promise.resolve({ data: [] as { id: string; number: string; kind: string; issued_at: string; event_id: string }[] }),
  ]);

  const conversationIds = (conversations ?? []).map((c) => c.id as string);
  const { data: messages } = conversationIds.length
    ? await supabase
        .from("messages")
        .select("id, direction, author, body, created_at, conversation_id")
        .in("conversation_id", conversationIds)
        .order("created_at", { ascending: false })
        .limit(30)
    : { data: [] as { id: string; direction: string; author: string; body: string | null; created_at: string; conversation_id: string }[] };

  const activeEvents = (events ?? []).filter((e) => e.status !== "cancelled");
  const totalAmount = activeEvents.reduce((sum, e) => sum + Number(e.total_amount ?? 0), 0);
  const paidAmount = (payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
  const pending = Math.max(totalAmount - paidAmount, 0);

  const SOURCE_LABEL: Record<string, string> = { panel: "a mano", whatsapp: "por WhatsApp", instagram: "por Instagram", email: "por email" };
  const METHOD_LABEL: Record<string, string> = { cash: "efectivo", transfer: "transferencia", bizum: "Bizum", card: "tarjeta", other: "otro" };

  const timeline: TimelineItem[] = [
    ...(events ?? []).map((e) => ({
      id: `ev-${e.id}`,
      at: e.created_at as string,
      kind: "event" as const,
      title: `Solicitud creada ${SOURCE_LABEL[(e.source as string) ?? "panel"] ?? ""}`.trim(),
      detail: e.name as string,
      href: `/eventos/${e.id}`,
    })),
    ...(payments ?? []).map((p) => ({
      id: `pay-${p.id}`,
      at: `${p.paid_at}T12:00:00Z`,
      kind: "payment" as const,
      title: `Cobro de ${currencyFormatter.format(Number(p.amount))} (${METHOD_LABEL[p.method] ?? p.method})`,
      detail: eventName.get(p.event_id) ?? "",
      href: `/eventos/${p.event_id}`,
    })),
    ...(emails ?? []).map((m) => ({
      id: `mail-${m.id}`,
      at: m.received_at as string,
      kind: "email" as const,
      title: "Correo recibido",
      detail: (m.subject as string | null) ?? "(sin asunto)",
      href: "/correos?ver=todos",
    })),
    ...(notes ?? []).map((n) => ({
      id: `dn-${n.id}`,
      at: n.issued_at as string,
      kind: "delivery" as const,
      title: n.kind === "delivery" ? `Albarán ${n.number}` : `Nota de abono ${n.number}`,
      detail: eventName.get(n.event_id) ?? "",
      href: `/albaranes/${n.id}`,
    })),
    ...(messages ?? []).map((m) => ({
      id: `msg-${m.id}`,
      at: m.created_at as string,
      kind: "whatsapp" as const,
      title: m.direction === "in" ? "WhatsApp del cliente" : m.author === "bot" ? "Respuesta del bot" : "Respuesta vuestra",
      detail: ((m.body as string | null) ?? "").slice(0, 160),
      href: `/conversaciones?id=${m.conversation_id}`,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 60);

  const phoneDigits = (client.phone ?? "").replace(/\D/g, "");
  const waDigits = phoneDigits.length === 9 ? `34${phoneDigits}` : phoneDigits;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div>
        <Link
          href="/clientes"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Clientes
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          {client.name}
        </h1>
      </div>

      <div className="flex flex-wrap gap-2">
        {waDigits ? (
          <a
            href={`https://wa.me/${waDigits}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <MessageCircle className="size-4" aria-hidden /> WhatsApp
          </a>
        ) : null}
        {client.phone ? (
          <a
            href={`tel:${client.phone}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Phone className="size-4" aria-hidden /> Llamar
          </a>
        ) : null}
        {client.email ? (
          <a
            href={`mailto:${client.email}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Mail className="size-4" aria-hidden /> Email
          </a>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Eventos", value: String(activeEvents.length) },
          { label: "Importe total", value: currencyFormatter.format(totalAmount) },
          { label: "Cobrado", value: currencyFormatter.format(paidAmount) },
          { label: "Pendiente", value: currencyFormatter.format(pending) },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{card.label}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">{card.value}</p>
          </div>
        ))}
      </div>

      <EditClientForm client={client} />

      <div className="flex flex-1 flex-col rounded-xl border border-zinc-200 dark:border-zinc-800">
        <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            Eventos ({events?.length ?? 0})
          </h2>
        </div>

        {!events || events.length === 0 ? (
          <p className="p-4 text-sm text-zinc-500 dark:text-zinc-400">
            Este cliente todavía no tiene eventos.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {events.map((event) => (
              <li key={event.id}>
                <Link
                  href={`/eventos/${event.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
                      {event.name}
                    </p>
                    <p className="text-xs capitalize text-zinc-500 dark:text-zinc-400">
                      {event.event_type} · {eventDateFormatter.format(new Date(event.start_at))}
                    </p>
                  </div>
                  <EventStatusBadge status={event.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ClientTimeline items={timeline} />
    </div>
  );
}
