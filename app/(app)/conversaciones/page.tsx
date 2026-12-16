import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EventStatusBadge } from "@/components/events/status-badge";
import { MarkRead, ModeToggle, ReplyForm } from "@/app/(app)/conversaciones/conversation-controls";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";

type ConversationRow = {
  id: string;
  external_id: string;
  contact_name: string | null;
  mode: "bot" | "human";
  state: string;
  unread_count: number;
  last_message_at: string | null;
  event_id: string | null;
  events: { name: string; status: string } | null;
};

type MessageRow = {
  id: string;
  direction: "in" | "out";
  author: string;
  body: string | null;
  status: string | null;
  error: string | null;
  created_at: string;
};

const timeFormatter = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});

const AUTHOR_LABELS: Record<string, string> = { bot: "Bot", team: "Banda", client: "Cliente", member: "Músico" };

export default async function ConversacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  const [{ data: conversations }, { data: settings }] = organizationId
    ? await Promise.all([
        supabase
          .from("conversations")
          .select("id, external_id, contact_name, mode, state, unread_count, last_message_at, event_id, events(name, status)")
          .order("last_message_at", { ascending: false, nullsFirst: false })
          .limit(100),
        supabase.from("whatsapp_settings").select("phone_number_id").eq("organization_id", organizationId).maybeSingle(),
      ])
    : [{ data: null }, { data: null }];

  const list = (conversations ?? []) as unknown as ConversationRow[];
  const selected = list.find((c) => c.id === id) ?? list[0] ?? null;

  const { data: messages } = selected
    ? await supabase
        .from("messages")
        .select("id, direction, author, body, status, error, created_at")
        .eq("conversation_id", selected.id)
        .order("created_at", { ascending: true })
        .limit(300)
    : { data: null };

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Conversaciones"
        description="Lo que hablan los clientes con el bot de WhatsApp. Podéis parar el bot y contestar vosotros."
      />

      {list.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-8 dark:border-zinc-800 dark:bg-zinc-900/30">
          <MessageCircle className="size-6 text-zinc-400" aria-hidden />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Todavía no hay conversaciones. Aparecerán aquí cuando un cliente escriba al WhatsApp del grupo.
          </p>
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
          <ul className="flex flex-col divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {list.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/conversaciones?id=${c.id}`}
                  className={`flex flex-col gap-0.5 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 ${selected?.id === c.id ? "bg-zinc-50 dark:bg-zinc-800/60" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-zinc-900 dark:text-zinc-50">
                      {c.contact_name ?? `+${c.external_id}`}
                    </span>
                    {c.unread_count > 0 ? (
                      <span className="rounded-full bg-emerald-600 px-1.5 text-xs font-semibold text-white">{c.unread_count}</span>
                    ) : null}
                  </div>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {c.mode === "human" ? "Lo lleváis vosotros" : "Bot"}
                    {c.last_message_at ? ` · ${timeFormatter.format(new Date(c.last_message_at))}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {selected ? (
            <section className="flex min-h-[480px] flex-col rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <MarkRead conversationId={selected.id} unread={selected.unread_count} />
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 p-3 dark:border-zinc-800">
                <div>
                  <p className="font-medium text-zinc-900 dark:text-zinc-50">
                    {selected.contact_name ?? "Sin nombre"} <span className="text-sm font-normal text-zinc-500">+{selected.external_id}</span>
                  </p>
                  {selected.event_id && selected.events ? (
                    <Link href={`/eventos/${selected.event_id}`} className="mt-0.5 inline-flex items-center gap-2 text-sm text-zinc-600 hover:underline dark:text-zinc-300">
                      {selected.events.name} <EventStatusBadge status={selected.events.status} />
                    </Link>
                  ) : (
                    <p className="text-sm text-zinc-500">Todavía sin solicitud de bolo</p>
                  )}
                </div>
                <ModeToggle conversationId={selected.id} mode={selected.mode} />
              </header>

              <ol className="flex flex-1 flex-col gap-2 overflow-y-auto p-4">
                {((messages ?? []) as MessageRow[]).map((m) => (
                  <li key={m.id} className={`flex flex-col ${m.direction === "out" ? "items-end" : "items-start"}`}>
                    <div
                      className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${
                        m.direction === "out"
                          ? m.author === "team"
                            ? "bg-emerald-600 text-white"
                            : "bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-50"
                          : "border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
                      }`}
                    >
                      {m.body}
                    </div>
                    <span className="mt-0.5 text-[11px] text-zinc-400">
                      {AUTHOR_LABELS[m.author] ?? m.author} · {timeFormatter.format(new Date(m.created_at))}
                      {m.status === "failed" ? ` · no enviado: ${m.error ?? ""}` : m.status === "read" ? " · leído" : ""}
                    </span>
                  </li>
                ))}
              </ol>

              <ReplyForm conversationId={selected.id} canSend={Boolean(settings?.phone_number_id)} />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
