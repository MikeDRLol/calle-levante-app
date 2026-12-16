"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type QuoteState = {
  error?: string;
} | null;

/**
 * Guarda los extras marcados para el evento y recalcula el presupuesto
 * orientativo con fn_calculate_event_quote (ADR-012). El resultado se
 * guarda en el evento; no toca total_amount (eso lo decide una persona).
 */
export async function calculateQuote(
  eventId: string,
  organizationId: string,
  _prevState: QuoteState,
  formData: FormData,
): Promise<QuoteState> {
  const supabase = await createClient();
  const extraIds = formData.getAll("extra_ids").map(String).filter(Boolean);

  const { error: deleteError } = await supabase
    .from("event_price_extras")
    .delete()
    .eq("event_id", eventId);

  if (deleteError) {
    return { error: `No se pudieron actualizar los extras: ${deleteError.message}` };
  }

  if (extraIds.length > 0) {
    const rows = extraIds.map((extraId) => {
      const quantityRaw = Number(String(formData.get(`quantity_${extraId}`) ?? "1").replace(",", "."));
      return {
        organization_id: organizationId,
        event_id: eventId,
        price_extra_id: extraId,
        quantity: Number.isFinite(quantityRaw) && quantityRaw > 0 ? quantityRaw : 1,
      };
    });

    const { error: insertError } = await supabase.from("event_price_extras").insert(rows);
    if (insertError) {
      return { error: `No se pudieron guardar los extras: ${insertError.message}` };
    }
  }

  const { data: quote, error: quoteError } = await supabase.rpc("fn_calculate_event_quote", {
    p_event_id: eventId,
  });

  if (quoteError) {
    return { error: `No se pudo calcular: ${quoteError.message}` };
  }

  const result = quote as { matched: boolean; total?: number; reason?: string };

  await supabase
    .from("events")
    .update({
      quoted_amount: result.matched ? result.total : null,
      quote_breakdown: result,
      quoted_at: new Date().toISOString(),
    })
    .eq("id", eventId);

  revalidatePath(`/eventos/${eventId}`);

  if (!result.matched) {
    return { error: result.reason ?? "Ninguna tarifa encaja con este evento." };
  }

  return null;
}

/** Copia el presupuesto calculado al importe acordado del evento. */
export async function applyQuoteAsTotal(eventId: string) {
  const supabase = await createClient();

  const { data: event } = await supabase
    .from("events")
    .select("quoted_amount")
    .eq("id", eventId)
    .maybeSingle();

  if (event?.quoted_amount === null || event?.quoted_amount === undefined) return;

  await supabase.from("events").update({ total_amount: event.quoted_amount }).eq("id", eventId);
  revalidatePath(`/eventos/${eventId}`);
}
