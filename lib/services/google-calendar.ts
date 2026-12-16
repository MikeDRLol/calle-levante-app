import { createSign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Sincronización app → Google Calendar (ADR-013).
 *
 * Una cuenta de servicio de Google para toda la app (variables de entorno
 * GOOGLE_SERVICE_ACCOUNT_EMAIL y GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) y un
 * calendario por organización (calendar_sync_settings.google_calendar_id),
 * que la organización comparte con esa cuenta con permiso "Hacer cambios en eventos".
 *
 * Sentido único: la app escribe en Google. Nunca lanza: devuelve el resultado
 * y guarda el error en events.calendar_sync_error para que se vea en la ficha.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_BASE = "https://www.googleapis.com/calendar/v3";
const SCOPE = "https://www.googleapis.com/auth/calendar";
const TIME_ZONE = "Europe/Madrid";

const FIRM_STATUSES = ["confirmed", "in_progress", "completed"];
const PROVISIONAL_STATUSES = ["tentative", "draft"];
// inquiry y cancelled no ocupan el calendario: si estaban, se quitan.

let cachedToken: { token: string; expiresAt: number } | null = null;

function getCredentials() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) return null;
  return { email, key };
}

export function isCalendarConfigured() {
  return getCredentials() !== null;
}

export function getServiceAccountEmail() {
  return process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? null;
}

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const credentials = getCredentials();
  if (!credentials) {
    throw new Error("Faltan las credenciales de Google en el servidor.");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      iss: credentials.email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  ).toString("base64url");

  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(credentials.key).toString("base64url");

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
  });

  if (!response.ok) {
    throw new Error(`Google rechazó las credenciales de la cuenta de servicio (${response.status}).`);
  }

  const json = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

async function calendarRequest(method: string, path: string, body?: unknown) {
  const token = await getAccessToken();
  return fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
}

async function describeError(response: Response) {
  if (response.status === 403 || response.status === 404) {
    return "Google no deja escribir en ese calendario. Comprueba el ID y que esté compartido con la cuenta de servicio con permiso para hacer cambios.";
  }
  const text = await response.text().catch(() => "");
  return `Google respondió ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}`;
}

type CalendarSettings = {
  google_calendar_id: string | null;
  sync_enabled: boolean;
  include_tentative: boolean;
};

async function getSettings(supabase: SupabaseClient, organizationId: string) {
  const { data } = await supabase
    .from("calendar_sync_settings")
    .select("google_calendar_id, sync_enabled, include_tentative")
    .eq("organization_id", organizationId)
    .maybeSingle();
  return data as CalendarSettings | null;
}

export type SyncResult =
  | { status: "synced" | "removed" | "skipped"; message?: string }
  | { status: "error"; message: string };

type EventRow = {
  id: string;
  organization_id: string;
  name: string;
  event_type: string;
  status: string;
  start_at: string;
  end_at: string;
  venue_name: string | null;
  venue_address: string | null;
  performance_format: string | null;
  notes: string | null;
  google_calendar_event_id: string | null;
  clients: { name: string; phone: string | null } | null;
};

function buildCalendarEvent(event: EventRow, provisional: boolean) {
  const location = [event.venue_name, event.venue_address].filter(Boolean).join(", ");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;

  const description = [
    `Tipo: ${event.event_type}`,
    event.performance_format ? `Formato: ${event.performance_format}` : null,
    event.clients ? `Cliente: ${event.clients.name}${event.clients.phone ? ` (${event.clients.phone})` : ""}` : null,
    provisional ? "Estado: PROVISIONAL, pendiente de confirmar" : null,
    event.notes ? `\n${event.notes}` : null,
    appUrl ? `\nFicha: ${appUrl}/eventos/${event.id}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    summary: `${provisional ? "[PROVISIONAL] " : ""}${event.name}`,
    location: location || undefined,
    description,
    start: { dateTime: new Date(event.start_at).toISOString(), timeZone: TIME_ZONE },
    end: { dateTime: new Date(event.end_at).toISOString(), timeZone: TIME_ZONE },
    status: provisional ? "tentative" : "confirmed",
    colorId: provisional ? "5" : "10",
    extendedProperties: { private: { appEventId: event.id } },
  };
}

async function saveSyncState(
  supabase: SupabaseClient,
  eventId: string,
  googleId: string | null,
  error: string | null,
) {
  await supabase
    .from("events")
    .update({
      google_calendar_event_id: googleId,
      calendar_synced_at: error ? undefined : new Date().toISOString(),
      calendar_sync_error: error,
    })
    .eq("id", eventId);
}

/**
 * Crea, actualiza o quita el evento en Google Calendar según su estado.
 * Llamar después de crear o editar un evento.
 */
export async function syncEventToCalendar(
  supabase: SupabaseClient,
  eventId: string,
): Promise<SyncResult> {
  const { data } = await supabase
    .from("events")
    .select(
      "id, organization_id, name, event_type, status, start_at, end_at, venue_name, venue_address, performance_format, notes, google_calendar_event_id, clients(name, phone)",
    )
    .eq("id", eventId)
    .maybeSingle();

  const event = data as unknown as EventRow | null;
  if (!event) return { status: "error", message: "Evento no encontrado." };

  const settings = await getSettings(supabase, event.organization_id);
  if (!settings?.sync_enabled || !settings.google_calendar_id) {
    return { status: "skipped", message: "Sincronización con Google Calendar desactivada." };
  }
  if (!isCalendarConfigured()) {
    return { status: "skipped", message: "Faltan las credenciales de Google en el servidor." };
  }

  const calendarPath = `/calendars/${encodeURIComponent(settings.google_calendar_id)}/events`;
  const isFirm = FIRM_STATUSES.includes(event.status);
  const isProvisional = PROVISIONAL_STATUSES.includes(event.status) && settings.include_tentative;

  try {
    if (!isFirm && !isProvisional) {
      if (event.google_calendar_event_id) {
        const response = await calendarRequest(
          "DELETE",
          `${calendarPath}/${encodeURIComponent(event.google_calendar_event_id)}`,
        );
        if (!response.ok && response.status !== 404 && response.status !== 410) {
          const message = await describeError(response);
          await saveSyncState(supabase, event.id, event.google_calendar_event_id, message);
          return { status: "error", message };
        }
      }
      await saveSyncState(supabase, event.id, null, null);
      return { status: "removed" };
    }

    const body = buildCalendarEvent(event, !isFirm);
    let response: Response | null = null;

    if (event.google_calendar_event_id) {
      response = await calendarRequest(
        "PATCH",
        `${calendarPath}/${encodeURIComponent(event.google_calendar_event_id)}`,
        body,
      );
      // Si lo borraron a mano en Google, se vuelve a crear.
      if (response.status === 404 || response.status === 410) response = null;
    }

    if (!response) {
      response = await calendarRequest("POST", calendarPath, body);
    }

    if (!response.ok) {
      const message = await describeError(response);
      await saveSyncState(supabase, event.id, event.google_calendar_event_id, message);
      return { status: "error", message };
    }

    const created = (await response.json()) as { id: string };
    await saveSyncState(supabase, event.id, created.id, null);
    return { status: "synced" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido con Google Calendar.";
    await saveSyncState(supabase, event.id, event.google_calendar_event_id, message);
    return { status: "error", message };
  }
}

/** Comprueba que la cuenta de servicio puede escribir en el calendario indicado. */
export async function testCalendarAccess(calendarId: string): Promise<{ ok: boolean; message: string }> {
  if (!isCalendarConfigured()) {
    return { ok: false, message: "Faltan las credenciales de Google en el servidor." };
  }
  try {
    const response = await calendarRequest("GET", `/calendars/${encodeURIComponent(calendarId)}`);
    if (!response.ok) {
      return { ok: false, message: await describeError(response) };
    }
    const json = (await response.json()) as { summary?: string };
    return { ok: true, message: `Conectado con el calendario "${json.summary ?? calendarId}".` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Error desconocido." };
  }
}

/** Sincroniza todos los eventos desde hace 30 días en adelante. */
export async function syncUpcomingEvents(supabase: SupabaseClient, organizationId: string) {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data: events } = await supabase
    .from("events")
    .select("id")
    .eq("organization_id", organizationId)
    .gte("end_at", since)
    .order("start_at", { ascending: true });

  let synced = 0;
  let removed = 0;
  const errors: string[] = [];

  for (const event of events ?? []) {
    const result = await syncEventToCalendar(supabase, event.id);
    if (result.status === "synced") synced += 1;
    else if (result.status === "removed") removed += 1;
    else if (result.status === "error") errors.push(result.message);
    else if (result.status === "skipped") return { synced, removed, errors: [result.message ?? "Desactivada."] };
  }

  await supabase
    .from("calendar_sync_settings")
    .update({ last_full_sync_at: new Date().toISOString() })
    .eq("organization_id", organizationId);

  return { synced, removed, errors };
}
