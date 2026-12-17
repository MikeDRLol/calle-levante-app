"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type BusinessState = { error?: string; ok?: boolean } | null;

export async function updateBusinessData(
  organizationId: string,
  _prev: BusinessState,
  formData: FormData,
): Promise<BusinessState> {
  const text = (k: string) => {
    const v = String(formData.get(k) ?? "").trim();
    return v || null;
  };
  const depositRaw = String(formData.get("deposit_percent") ?? "30").replace(",", ".").trim();
  const deposit = Number(depositRaw);
  if (Number.isNaN(deposit) || deposit < 0 || deposit > 100) {
    return { error: "El % de señal debe estar entre 0 y 100." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({
      legal_name: text("legal_name"),
      tax_id: text("tax_id"),
      address: text("address"),
      contact_email: text("contact_email"),
      contact_phone: text("contact_phone"),
      iban: text("iban"),
      deposit_percent: deposit,
      contract_terms: text("contract_terms"),
    })
    .eq("id", organizationId);

  if (error) return { error: `No se pudo guardar: ${error.message}` };
  revalidatePath("/configuracion");
  return { ok: true };
}
