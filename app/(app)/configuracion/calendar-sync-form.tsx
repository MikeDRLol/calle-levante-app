"use client";

import { useActionState, useState, useTransition } from "react";
import {
  saveCalendarSettings,
  syncAllEventsNow,
  type CalendarFormState,
} from "@/app/(app)/configuracion/calendar-actions";

const inputClass =
  "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-600";

export function CalendarSyncForm({
  organizationId,
  settings,
  serviceAccountEmail,
  serverConfigured,
  canManage,
}: {
  organizationId: string;
  settings: {
    google_calendar_id: string | null;
    sync_enabled: boolean;
    include_tentative: boolean;
    last_full_sync_at: string | null;
  } | null;
  serviceAccountEmail: string | null;
  serverConfigured: boolean;
  canManage: boolean;
}) {
  const action = saveCalendarSettings.bind(null, organizationId);
  const [state, formAction, pending] = useActionState(action, null as CalendarFormState);
  const [syncState, setSyncState] = useState<CalendarFormState>(null);
  const [syncing, startSync] = useTransition();

  if (!serverConfigured) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-4 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/30 dark:text-zinc-400">
        Falta configurar la cuenta de servicio de Google en el servidor
        (<code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> y <code>GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY</code>).
        Los pasos están en <code>docs/architecture/ADR-013-calendar-sync.md</code>.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
        Comparte vuestro calendario de Google con{" "}
        <span className="font-medium text-zinc-900 dark:text-zinc-50">{serviceAccountEmail}</span>{" "}
        con el permiso &quot;Hacer cambios en eventos&quot; y pega aquí su ID (Configuración del calendario → Integrar el calendario).
      </p>

      <form action={formAction} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="google_calendar_id" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            ID del calendario
          </label>
          <input
            id="google_calendar_id"
            name="google_calendar_id"
            defaultValue={settings?.google_calendar_id ?? ""}
            placeholder="xxxxxxxx@group.calendar.google.com"
            disabled={!canManage}
            className={inputClass}
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input type="checkbox" name="sync_enabled" defaultChecked={settings?.sync_enabled ?? false} disabled={!canManage} />
          Enviar los eventos a Google Calendar
        </label>

        <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input
            type="checkbox"
            name="include_tentative"
            defaultChecked={settings?.include_tentative ?? true}
            disabled={!canManage}
          />
          Incluir provisionales y borradores (aparecen como &quot;[PROVISIONAL]&quot;)
        </label>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Las solicitudes y los cancelados no ocupan el calendario.
        </p>

        {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}
        {state?.message ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p> : null}

        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {pending ? "Comprobando..." : "Guardar"}
            </button>
            {settings?.sync_enabled ? (
              <button
                type="button"
                disabled={syncing}
                onClick={() =>
                  startSync(async () => {
                    setSyncState(await syncAllEventsNow(organizationId));
                  })
                }
                className="rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {syncing ? "Sincronizando..." : "Sincronizar todos los eventos ahora"}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-zinc-500">Tu rol no puede cambiar esta configuración.</p>
        )}

        {syncState?.error ? <p className="text-sm text-red-600 dark:text-red-400">{syncState.error}</p> : null}
        {syncState?.message ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{syncState.message}</p> : null}
        {settings?.last_full_sync_at ? (
          <p className="text-xs text-zinc-400">
            Última sincronización completa: {new Date(settings.last_full_sync_at).toLocaleString("es-ES")}
          </p>
        ) : null}
      </form>
    </div>
  );
}
