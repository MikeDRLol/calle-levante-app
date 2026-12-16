"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";

export type PricingFormState = {
  error?: string;
} | null;

type ParsedNumber = { value: number | null; error?: string };

function optionalNumber(raw: FormDataEntryValue | null, label: string): ParsedNumber {
  const value = String(raw ?? "").trim().replace(",", ".");
  if (!value) return { value: null };
  const parsed = Number(value);
  if (Number.isNaN(parsed) || parsed < 0) {
    return { value: null, error: `${label}: valor no válido.` };
  }
  return { value: parsed };
}

export async function createPriceRule(
  _prevState: PricingFormState,
  formData: FormData,
): Promise<PricingFormState> {
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  if (!organizationId) {
    return { error: "Tu usuario no pertenece a ninguna organización todavía." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const eventType = String(formData.get("event_type") ?? "").trim();
  const format = String(formData.get("performance_format") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const roundTrip = formData.get("round_trip") === "on";
  const months = formData
    .getAll("season_months")
    .map((m) => Number(m))
    .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12);

  if (!name) {
    return { error: "El nombre de la tarifa es obligatorio." };
  }

  const base = optionalNumber(formData.get("base_amount"), "Precio base");
  const includedHours = optionalNumber(formData.get("included_hours"), "Horas incluidas");
  const extraHour = optionalNumber(formData.get("extra_hour_amount"), "Hora extra");
  const perKm = optionalNumber(formData.get("price_per_km"), "€/km");
  const freeKm = optionalNumber(formData.get("free_km"), "Km incluidos");
  const priority = Number(String(formData.get("priority") ?? "0").trim() || "0");

  for (const field of [base, includedHours, extraHour, perKm, freeKm]) {
    if (field.error) return { error: field.error };
  }
  if (base.value === null) {
    return { error: "El precio base es obligatorio." };
  }
  if (!Number.isInteger(priority)) {
    return { error: "La prioridad debe ser un número entero." };
  }

  const { error } = await supabase.from("price_rules").insert({
    organization_id: organizationId,
    name,
    event_type: eventType || null,
    performance_format: format || null,
    season_months: months.length > 0 && months.length < 12 ? months : null,
    base_amount: base.value,
    included_hours: includedHours.value ?? null,
    extra_hour_amount: extraHour.value ?? 0,
    price_per_km: perKm.value ?? 0,
    free_km: freeKm.value ?? 0,
    round_trip: roundTrip,
    priority,
    notes: notes || null,
  });

  if (error) {
    return {
      error: error.code === "42501"
        ? "Tu rol no tiene permiso para gestionar tarifas."
        : `No se pudo guardar la tarifa: ${error.message}`,
    };
  }

  revalidatePath("/tarifas");
  return null;
}

export async function togglePriceRule(ruleId: string, isActive: boolean) {
  const supabase = await createClient();
  await supabase
    .from("price_rules")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", ruleId);
  revalidatePath("/tarifas");
}

export async function deletePriceRule(ruleId: string) {
  const supabase = await createClient();
  await supabase.from("price_rules").delete().eq("id", ruleId);
  revalidatePath("/tarifas");
}

export async function createPriceExtra(
  _prevState: PricingFormState,
  formData: FormData,
): Promise<PricingFormState> {
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  if (!organizationId) {
    return { error: "Tu usuario no pertenece a ninguna organización todavía." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const unit = String(formData.get("unit") ?? "fixed");
  const amount = optionalNumber(formData.get("amount"), "Importe");

  if (!name) return { error: "El nombre del extra es obligatorio." };
  if (amount.error) return { error: amount.error };
  if (amount.value === null) return { error: "El importe es obligatorio." };
  if (!["fixed", "per_hour"].includes(unit)) return { error: "Unidad no válida." };

  const { error } = await supabase.from("price_extras").insert({
    organization_id: organizationId,
    name,
    amount: amount.value,
    unit,
  });

  if (error) {
    return {
      error: error.code === "42501"
        ? "Tu rol no tiene permiso para gestionar tarifas."
        : `No se pudo guardar el extra: ${error.message}`,
    };
  }

  revalidatePath("/tarifas");
  return null;
}

export async function deletePriceExtra(extraId: string) {
  const supabase = await createClient();
  await supabase.from("price_extras").delete().eq("id", extraId);
  revalidatePath("/tarifas");
}
