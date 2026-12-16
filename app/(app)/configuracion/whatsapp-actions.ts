"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type WhatsAppFormState = { error?: string; message?: string } | null;

export async function saveWhatsAppSettings(
  organizationId: string,
  _prev: WhatsAppFormState,
  formData: FormData,
): Promise<WhatsAppFormState> {
  const supabase = await createClient();
  const value = (key: string) => String(formData.get(key) ?? "").trim() || null;

  const phoneNumberId = value("phone_number_id");
  const botEnabled = formData.get("bot_enabled") === "on";
  const dossierUrl = value("dossier_url");
  const recipients = formData.getAll("recipients").map(String).filter(Boolean);

  if (botEnabled && !phoneNumberId) {
    return { error: "Para activar el bot hace falta el Phone number ID de Meta." };
  }
  if (phoneNumberId && !/^\d{6,20}$/.test(phoneNumberId)) {
    return { error: "El Phone number ID son solo números (lo ves en Meta → WhatsApp → Configuración de la API)." };
  }
  if (dossierUrl && !/^https?:\/\//.test(dossierUrl)) {
    return { error: "El enlace del dossier debe empezar por https://" };
  }

  const { error } = await supabase.from("whatsapp_settings").upsert({
    organization_id: organizationId,
    phone_number_id: phoneNumberId,
    display_phone: value("display_phone"),
    bot_enabled: botEnabled,
    dossier_url: dossierUrl,
    instagram_url: value("instagram_url"),
    responsible_resource_id: value("responsible_resource_id"),
    availability_template: value("availability_template"),
    updated_at: new Date().toISOString(),
  });

  if (error) {
    return {
      error:
        error.code === "42501"
          ? "Tu rol no tiene permiso para configurar WhatsApp."
          : error.code === "23505"
            ? "Ese número ya está conectado a otra organización."
            : `No se pudo guardar: ${error.message}`,
    };
  }

  await supabase.from("availability_recipients").delete().eq("organization_id", organizationId);
  if (recipients.length > 0) {
    const { error: recipientsError } = await supabase
      .from("availability_recipients")
      .insert(recipients.map((resource_id) => ({ organization_id: organizationId, resource_id })));
    if (recipientsError) return { error: `Ajustes guardados, pero no la lista de músicos: ${recipientsError.message}` };
  }

  revalidatePath("/configuracion");
  return { message: botEnabled ? "Guardado. El bot contestará a los clientes." : "Guardado. El bot está apagado." };
}
