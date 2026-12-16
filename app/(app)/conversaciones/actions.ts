"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";
import { sendAndLog, type WhatsAppSettings } from "@/lib/whatsapp/service";

export type ReplyState = { error?: string } | null;

async function loadSettings() {
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);
  if (!organizationId) return { supabase, settings: null };
  const { data } = await supabase
    .from("whatsapp_settings")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  return { supabase, settings: data as WhatsAppSettings | null };
}

export async function sendTeamReply(
  conversationId: string,
  _prev: ReplyState,
  formData: FormData,
): Promise<ReplyState> {
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return { error: "Escribe un mensaje." };

  const { supabase, settings } = await loadSettings();
  if (!settings?.phone_number_id) return { error: "Configura antes el número de WhatsApp en Configuración." };

  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, external_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conversation) return { error: "Conversación no encontrada." };

  const result = await sendAndLog(
    supabase,
    settings,
    conversation.external_id as string,
    { type: "text", text },
    { conversationId, author: "team" },
  );

  revalidatePath("/conversaciones");
  return result.ok ? null : { error: result.error };
}

export async function setConversationMode(conversationId: string, mode: "bot" | "human") {
  const supabase = await createClient();
  await supabase.from("conversations").update({ mode }).eq("id", conversationId);
  revalidatePath("/conversaciones");
}

export async function markConversationRead(conversationId: string) {
  const supabase = await createClient();
  await supabase.from("conversations").update({ unread_count: 0 }).eq("id", conversationId);
}
