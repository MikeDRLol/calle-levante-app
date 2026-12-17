import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";
import { dateFormatter } from "@/lib/utils/format";

type Row = {
  id: string;
  kind: "delivery" | "return";
  number: string;
  issued_at: string;
  events: { id: string; name: string } | null;
  clients: { name: string } | null;
};

export default async function AlbaranesPage() {
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  const { data } = organizationId
    ? await supabase
        .from("delivery_notes")
        .select("id, kind, number, issued_at, events(id, name), clients(name)")
        .order("issued_at", { ascending: false })
    : { data: null };
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Albaranes"
        description="Albaranes de salida y notas de abono del material"
      />

      {rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/30">
          <ClipboardList className="size-6 text-zinc-400" aria-hidden />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Todavía no hay albaranes. Se generan desde la ficha de cada evento, con el material que
            tenga asignado.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Número</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Fecha</th>
                <th className="px-4 py-3 font-medium">Evento</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {rows.map((r) => (
                <tr key={r.id} className="bg-white dark:bg-zinc-950">
                  <td className="px-4 py-3">
                    <Link href={`/albaranes/${r.id}`} className="font-mono font-medium hover:underline">
                      {r.number}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                    {r.kind === "delivery" ? "Salida" : "Abono (devolución)"}
                  </td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                    {dateFormatter.format(new Date(r.issued_at))}
                  </td>
                  <td className="px-4 py-3">
                    {r.events ? (
                      <Link href={`/eventos/${r.events.id}`} className="hover:underline">
                        {r.events.name}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">{r.clients?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
