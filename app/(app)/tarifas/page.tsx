import { Tag } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { NewRuleForm } from "@/app/(app)/tarifas/new-rule-form";
import { NewExtraForm } from "@/app/(app)/tarifas/new-extra-form";
import { DeleteExtraButton, DeleteRuleButton, ToggleRuleButton } from "@/app/(app)/tarifas/row-buttons";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";
import { currencyFormatter } from "@/lib/utils/format";
import { EVENT_TYPE_LABELS, MONTH_LABELS } from "@/lib/events/constants";

type PriceRule = {
  id: string;
  name: string;
  event_type: string | null;
  performance_format: string | null;
  season_months: number[] | null;
  base_amount: number;
  included_hours: number | null;
  extra_hour_amount: number;
  price_per_km: number;
  free_km: number;
  round_trip: boolean;
  priority: number;
  is_active: boolean;
  notes: string | null;
};

type PriceExtra = { id: string; name: string; amount: number; unit: string };

export default async function TarifasPage() {
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  if (!organizationId) {
    return (
      <div className="flex flex-1 flex-col">
        <PageHeader title="Tarifas" description="Precios por tipo de evento, formato y temporada" />
        <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-8 dark:border-zinc-800 dark:bg-zinc-900/30">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Tu usuario todavía no pertenece a ninguna organización.
          </p>
        </div>
      </div>
    );
  }

  const [{ data: rules }, { data: extras }, { data: canManage }, { data: eventFormats }] = await Promise.all([
    supabase
      .from("price_rules")
      .select(
        "id, name, event_type, performance_format, season_months, base_amount, included_hours, extra_hour_amount, price_per_km, free_km, round_trip, priority, is_active, notes",
      )
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    supabase.from("price_extras").select("id, name, amount, unit").order("name", { ascending: true }),
    supabase.rpc("fn_user_has_permission", {
      p_organization_id: organizationId,
      p_permission_key: "pricing.manage",
    }),
    supabase.from("events").select("performance_format").not("performance_format", "is", null),
  ]);

  const priceRules = (rules ?? []) as PriceRule[];
  const priceExtras = (extras ?? []) as PriceExtra[];
  const formats = Array.from(
    new Set([
      ...priceRules.map((r) => r.performance_format),
      ...(eventFormats ?? []).map((e) => e.performance_format as string | null),
    ].filter((f): f is string => Boolean(f))),
  ).sort();

  return (
    <div className="flex flex-1 flex-col gap-8">
      <PageHeader
        title="Tarifas"
        description="El precio orientativo de cada bolo sale de aquí. Nunca se envía al cliente sin que lo aprobéis."
      />

      {!canManage ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          Puedes ver las tarifas, pero tu rol no puede cambiarlas. Se ajusta en Configuración → Permisos.
        </p>
      ) : null}

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tarifas</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Para cada bolo se usa la tarifa activa más específica (tipo, formato y meses que encajan).
            Si empatan, gana la de mayor prioridad.
          </p>
        </div>

        {canManage ? <NewRuleForm formats={formats} /> : null}

        {priceRules.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-8 dark:border-zinc-800 dark:bg-zinc-900/30">
            <Tag className="size-6 text-zinc-400" aria-hidden />
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Todavía no hay tarifas. Empieza por una general (sin tipo ni formato) y luego añade las específicas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Tarifa</th>
                  <th className="px-4 py-3 font-medium">Aplica a</th>
                  <th className="px-4 py-3 text-right font-medium">Base</th>
                  <th className="px-4 py-3 font-medium">Horas</th>
                  <th className="px-4 py-3 font-medium">Desplazamiento</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {priceRules.map((rule) => (
                  <tr key={rule.id} className={rule.is_active ? "" : "opacity-60"}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-900 dark:text-zinc-50">{rule.name}</p>
                      {rule.notes ? <p className="text-xs text-zinc-500 dark:text-zinc-400">{rule.notes}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                      {describeScope(rule)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-900 dark:text-zinc-50">
                      {currencyFormatter.format(Number(rule.base_amount))}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                      {rule.included_hours === null
                        ? "Sin límite"
                        : `${Number(rule.included_hours)} h incl. · ${currencyFormatter.format(Number(rule.extra_hour_amount))}/h extra`}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                      {Number(rule.price_per_km) === 0
                        ? "Incluido"
                        : `${currencyFormatter.format(Number(rule.price_per_km))}/km · ${Number(rule.free_km)} km gratis${rule.round_trip ? " · ida y vuelta" : ""}`}
                    </td>
                    <td className="px-4 py-3">
                      {canManage ? (
                        <ToggleRuleButton ruleId={rule.id} isActive={rule.is_active} />
                      ) : (
                        <span className="text-xs text-zinc-500">{rule.is_active ? "Activa" : "Inactiva"}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage ? <DeleteRuleButton ruleId={rule.id} /> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Extras</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Se marcan en cada bolo y se suman al precio de la tarifa.
        </p>

        {priceExtras.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">Sin extras todavía.</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-zinc-100 dark:divide-zinc-800">
            {priceExtras.map((extra) => (
              <li key={extra.id} className="flex items-center justify-between gap-2 py-2">
                <span className="text-sm text-zinc-700 dark:text-zinc-300">{extra.name}</span>
                <div className="flex items-center gap-3">
                  <span className="text-sm tabular-nums text-zinc-900 dark:text-zinc-50">
                    {currencyFormatter.format(Number(extra.amount))}
                    {extra.unit === "per_hour" ? " / hora" : ""}
                  </span>
                  {canManage ? <DeleteExtraButton extraId={extra.id} /> : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        {canManage ? <NewExtraForm /> : null}
      </section>
    </div>
  );
}

function describeScope(rule: PriceRule) {
  const parts = [
    rule.event_type ? EVENT_TYPE_LABELS[rule.event_type] ?? rule.event_type : "Cualquier tipo",
    rule.performance_format ? `formato ${rule.performance_format}` : null,
    rule.season_months && rule.season_months.length > 0
      ? rule.season_months.map((m) => MONTH_LABELS[m - 1]).join(", ")
      : null,
  ].filter(Boolean);
  const scope = parts.join(" · ");
  return rule.priority !== 0 ? `${scope} · prioridad ${rule.priority}` : scope;
}
