import Link from "next/link";
import { Mail } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";
import { formatSpanishDate } from "@/lib/whatsapp/parsing";
import { StatusButton } from "@/app/(app)/correos/status-button";

const when = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});

type Row = {
  id: string;
  from_email: string | null;
  from_name: string | null;
  subject: string | null;
  received_at: string;
  body_text: string | null;
  is_lead: boolean;
  status: "new" | "converted" | "ignored";
  detected: { eventTypeLabel?: string | null; date?: string | null; phone?: string | null } | null;
  client_id: string | null;
  event_id: string | null;
};

export default async function CorreosPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const { ver } = await searchParams;
  const showAll = ver === "todos";
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  let query = supabase
    .from("inbound_emails")
    .select("id, from_email, from_name, subject, received_at, body_text, is_lead, status, detected, client_id, event_id")
    .order("received_at", { ascending: false })
    .limit(100);
  if (!showAll) query = query.eq("is_lead", true).neq("status", "ignored");
  const { data } = organizationId ? await query : { data: null };
  const rows = (data ?? []) as unknown as Row[];

  const tab = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium ${active ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"}`;

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Correos" description="Peticiones que llegan por email a la banda" />

      <div className="mb-4 flex gap-2">
        <Link href="/correos" className={tab(!showAll)}>Peticiones</Link>
        <Link href="/correos?ver=todos" className={tab(showAll)}>Todos los correos</Link>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/30">
          <Mail className="size-6 text-zinc-400" aria-hidden />
          <p className="max-w-md text-sm text-zinc-500 dark:text-zinc-400">
            Todavía no ha llegado nada. Cuando entre un correo pidiendo un bolo aparecerá aquí, con el
            cliente y la solicitud ya creados si trae fecha.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => {
            const d = r.detected ?? {};
            const preview = (r.body_text ?? "").replace(/\s+/g, " ").slice(0, 220);
            return (
              <li
                key={r.id}
                className={`rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 ${r.status === "ignored" ? "opacity-60" : ""}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-900 dark:text-zinc-50">
                      {r.subject || "(sin asunto)"}
                    </p>
                    <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                      {r.from_name ? `${r.from_name} · ` : ""}
                      {r.from_email}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-400">{when.format(new Date(r.received_at))}</span>
                    <StatusButton id={r.id} ignored={r.status === "ignored"} />
                  </div>
                </div>

                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{preview}{preview.length >= 220 ? "…" : ""}</p>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  {r.is_lead ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      Petición
                    </span>
                  ) : (
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      Otro correo
                    </span>
                  )}
                  {d.eventTypeLabel ? <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{d.eventTypeLabel}</span> : null}
                  {d.date ? <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">📅 {formatSpanishDate(d.date)}</span> : null}
                  {d.phone ? <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">📞 {d.phone}</span> : null}
                  {r.is_lead && !d.date ? (
                    <span className="text-amber-700 dark:text-amber-400">Sin fecha clara: crea el evento a mano</span>
                  ) : null}
                  <span className="flex-1" />
                  {r.client_id ? (
                    <Link href={`/clientes/${r.client_id}`} className="font-medium text-zinc-700 underline dark:text-zinc-200">
                      Cliente
                    </Link>
                  ) : null}
                  {r.event_id ? (
                    <Link href={`/eventos/${r.event_id}`} className="font-medium text-zinc-700 underline dark:text-zinc-200">
                      Ver solicitud
                    </Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
