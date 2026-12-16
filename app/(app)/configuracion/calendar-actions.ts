"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { syncUpcomingEvents, testCalendarAccess } from "@/lib/services/google-calendar";

export type CalendarFormState = {
  error?: string;
  message?: string;
} | null;

export async function saveCalendarSettings(
  organizationId: string,
  _prevState: CalendarFormState,
  formData: FormData,
): Promise<CalendarFormState> {
  const supabase = await createClient();
  const calendarId = String(formData.get("google_calendar_id") ?? "").trim();
  const syncEnabled = formData.get("sync_enabled") === "on";
  const includeTentative = formData.get("include_tentative") === "on";

  if (syncEnabled && !calendarId) {
    return { error: "Para activar la sincronización hace falta el ID del calendario." };
  }

  if (syncEnabled) {
    const test = await testCalendarAccess(calendarId);
    if (!test.ok) return { error: test.message };
  }

  const { error } = await supabase.from("calendar_sync_settings").upsert({
    organization_id: organizationId,
    google_calendar_id: calendarId || null,
    sync_enabled: syncEnabled,
    include_tentative: includeTentative,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    return {
      error: error.code === "42501"
        ? "Tu rol no tiene permiso para configurar el calendario."
        : `No se pudo guardar: ${error.message}`,
    };
  }

  revalidatePath("/configuracion");
  return { message: syncEnabled ? "Guardado. Los cambios en eventos ya se envían a Google Calendar." : "Guardado." };
}

export async function syncAllEventsNow(organizationId: string): Promise<CalendarFormState> {
  const supabase = await createClient();
  const result = await syncUpcomingEvents(supabase, organizationId);
  revalidatePath("/configuracion");

  if (result.errors.length > 0 && result.synced === 0 && result.removed === 0) {
    return { error: result.errors[0] };
  }

  const summary = `${result.synced} evento(s) en el calendario, ${result.removed} quitado(s).`;
  return result.errors.length > 0
    ? { error: `${summary} ${result.errors.length} con error: ${result.errors[0]}` }
    : { message: summary };
}
