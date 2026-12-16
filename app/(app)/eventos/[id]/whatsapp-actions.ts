"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";
import { requestAvailability, sendAndLog, type WhatsAppSettings } from "@/lib/whatsapp/service";
import { syncEventToCalendar } from "@/lib/services/google-calendar";

export type WhatsAppActionState = { error?: string; message?: string } | null;

async function load() {
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);
  const { data } = organizationId
    ? await supabase.from("whatsapp_settings").select("*").eq("organization_id", organizationId).maybeSingle()
    : { data: null };
  return { supabase, settings: data as WhatsAppSettings | null };
}

export async function askBandAvailability(eventId: string): Promise<WhatsAppActionState> {
  const { supabase, settings } = await load();
  if (!settings?.phone_number_id) return { error: "Configura antes WhatsApp en Configuración." };

  const { count } = await supabase
    .from("availability_recipients")
    .select("resource_id", { count: "exact", head: true });
  if (!count) return { error: "Elige en Configuración → WhatsApp a qué músicos se pregunta." };

  const result = await requestAvailability(supabase, settings, eventId);
  revalidatePath(`/eventos/${eventId}`);
  if (result.sent === 0 && result.failed === 0) {
    return { message: "Ya se había preguntado a todos. Las respuestas aparecen aquí." };
  }
  return result.failed > 0
    ? { error: `Enviado a ${result.sent}. ${result.failed} no se pudo enviar (mira el motivo en cada músico).` }
    : { message: `Pregunta enviada a ${result.sent} músico(s).` };
}

/**
 * Envía el presupuesto al cliente por WhatsApp. El importe lo decide la banda
 * (cada bolo tiene su precio): se guarda como importe acordado propuesto y el
 * bolo pasa a Provisional, que ya bloquea la fecha en el calendario.
 */
export async function sendQuoteToClient(
  eventId: string,
  _prev: WhatsAppActionState,
  formData: FormData,
): Promise<WhatsAppActionState> {
  const amount = Number(String(formData.get("amount") ?? "").replace(",", "."));
  const note = String(formData.get("note") ?? "").trim();
  if (!amount || amount <= 0) return { error: "Pon el importe del presupuesto." };

  const { supabase, settings } = await load();
  if (!settings?.phone_number_id) return { error: "Configura antes WhatsApp en Configuración." };

  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, external_id")
    .eq("event_id", eventId)
    .maybeSingle();
  if (!conversation) return { error: "Este bolo no viene de una conversación de WhatsApp." };

  const { data: event } = await supabase.from("events").select("name, status").eq("id", eventId).single();
  const price = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(amount);
  const text =
    `¡Hola! Ya tenemos la respuesta de la banda para «${event?.name}». 🎶\n\n` +
    `Presupuesto: ${price}` +
    (note ? `\n\n${note}` : "") +
    `\n\nSi te encaja, dinos y te reservamos la fecha.`;

  const result = await sendAndLog(supabase, settings, conversation.external_id as string, { type: "text", text }, {
    conversationId: conversation.id as string,
    author: "team",
  });
  if (!result.ok) return { error: result.error };

  await supabase
    .from("events")
    .update({
      total_amount: amount,
      status: event?.status === "inquiry" ? "tentative" : event?.status,
    })
    .eq("id", eventId);
  await supabase.from("conversations").update({ mode: "human" }).eq("id", conversation.id);
  await syncEventToCalendar(supabase, eventId);

  revalidatePath(`/eventos/${eventId}`);
  return { message: "Presupuesto enviado. El bolo pasa a Provisional y la conversación la seguís vosotros." };
}
