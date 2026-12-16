"use client";

import { useActionState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { saveWhatsAppSettings, type WhatsAppFormState } from "@/app/(app)/configuracion/whatsapp-actions";

const inputClass =
  "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-600";
const labelClass = "text-sm font-medium text-zinc-700 dark:text-zinc-300";

export type WhatsAppSettingsData = {
  phone_number_id: string | null;
  display_phone: string | null;
  bot_enabled: boolean;
  dossier_url: string | null;
  instagram_url: string | null;
  responsible_resource_id: string | null;
  availability_template: string | null;
} | null;

export function WhatsAppForm({
  organizationId,
  settings,
  people,
  recipients,
  serverStatus,
  webhookUrl,
  canManage,
}: {
  organizationId: string;
  settings: WhatsAppSettingsData;
  people: { id: string; name: string; hasPhone: boolean }[];
  recipients: string[];
  serverStatus: { label: string; ok: boolean }[];
  webhookUrl: string;
  canManage: boolean;
}) {
  const action = saveWhatsAppSettings.bind(null, organizationId);
  const [state, formAction, pending] = useActionState(action, null as WhatsAppFormState);
  const selected = new Set(recipients);

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div>
        <p className={labelClass}>Conexión con Meta (servidor)</p>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {serverStatus.map((s) => (
            <li key={s.label} className="flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-400">
              {s.ok ? <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden /> : <XCircle className="size-3.5 text-red-500" aria-hidden />}
              {s.label}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          URL del webhook para Meta: <code className="select-all">{webhookUrl}</code>
        </p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
        <fieldset disabled={!canManage} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="phone_number_id" className={labelClass}>Phone number ID (Meta)</label>
              <input id="phone_number_id" name="phone_number_id" inputMode="numeric" defaultValue={settings?.phone_number_id ?? ""} className={inputClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="display_phone" className={labelClass}>Número que ven los clientes</label>
              <input id="display_phone" name="display_phone" placeholder="+34 600 000 000" defaultValue={settings?.display_phone ?? ""} className={inputClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="dossier_url" className={labelClass}>Enlace al dossier</label>
              <input id="dossier_url" name="dossier_url" type="url" placeholder="https://…" defaultValue={settings?.dossier_url ?? ""} className={inputClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="instagram_url" className={labelClass}>Instagram</label>
              <input id="instagram_url" name="instagram_url" type="url" placeholder="https://instagram.com/…" defaultValue={settings?.instagram_url ?? ""} className={inputClass} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="responsible_resource_id" className={labelClass}>Quién recibe los avisos</label>
              <select id="responsible_resource_id" name="responsible_resource_id" defaultValue={settings?.responsible_resource_id ?? ""} className={inputClass}>
                <option value="">Nadie</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.hasPhone}>
                    {p.name}{p.hasPhone ? "" : " (sin teléfono)"}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="availability_template" className={labelClass}>Plantilla de disponibilidad (opcional)</label>
              <input id="availability_template" name="availability_template" placeholder="consulta_disponibilidad" defaultValue={settings?.availability_template ?? ""} className={inputClass} />
            </div>
          </div>

          <fieldset>
            <legend className={`mb-2 ${labelClass}`}>A quién se pregunta si puede ir a cada bolo</legend>
            {people.length === 0 ? (
              <p className="text-sm text-zinc-500">Añade primero a los músicos en Personal, con su teléfono.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {people.map((p) => (
                  <label key={p.id} className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2 py-1 text-sm text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                    <input type="checkbox" name="recipients" value={p.id} defaultChecked={selected.has(p.id)} disabled={!p.hasPhone} />
                    {p.name}
                    {p.hasPhone ? "" : <span className="text-xs text-zinc-400">(sin teléfono)</span>}
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input type="checkbox" name="bot_enabled" defaultChecked={settings?.bot_enabled ?? false} />
            Bot activado (contesta a los clientes; nunca da precios ni confirma bolos)
          </label>
        </fieldset>

        {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}
        {state?.message ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p> : null}

        {canManage ? (
          <button
            type="submit"
            disabled={pending}
            className="w-fit rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {pending ? "Guardando..." : "Guardar"}
          </button>
        ) : (
          <p className="text-xs text-zinc-500">Tu rol no puede cambiar esta configuración.</p>
        )}
      </form>
    </div>
  );
}
