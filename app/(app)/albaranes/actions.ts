"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type DeliveryNoteKind = "delivery" | "return";
export type ItemCondition = "ok" | "damaged" | "missing";

const STATUS_BY_CONDITION: Record<ItemCondition, string> = {
  ok: "available",
  damaged: "in_repair",
  missing: "out_of_service",
};

export async function createDeliveryNote(
  eventId: string,
  kind: DeliveryNoteKind,
): Promise<{ error: string } | void> {
  const supabase = await createClient();
  const { data: noteId, error } = await supabase.rpc("fn_create_delivery_note", {
    p_event_id: eventId,
    p_kind: kind,
  });

  if (error || !noteId) {
    return { error: error?.message ?? "No se pudo crear el documento." };
  }

  // El material que sale pasa a "en uso"; el que vuelve, a "disponible"
  // (si algo vuelve dañado o falta, se cambia desde la nota de abono).
  const { data: items } = await supabase
    .from("delivery_note_items")
    .select("resource_id")
    .eq("delivery_note_id", noteId as string)
    .not("resource_id", "is", null);

  const ids = (items ?? []).map((i) => i.resource_id as string);
  if (ids.length > 0) {
    await supabase
      .from("resources")
      .update({ status: kind === "delivery" ? "in_use" : "available" })
      .in("id", ids);
  }

  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/albaranes");
  revalidatePath("/material");
  redirect(`/albaranes/${noteId as string}`);
}

export async function setItemCondition(
  itemId: string,
  noteId: string,
  condition: ItemCondition,
) {
  const supabase = await createClient();
  const { data: item } = await supabase
    .from("delivery_note_items")
    .update({ condition })
    .eq("id", itemId)
    .select("resource_id")
    .maybeSingle();

  if (item?.resource_id) {
    await supabase
      .from("resources")
      .update({ status: STATUS_BY_CONDITION[condition] })
      .eq("id", item.resource_id);
  }

  revalidatePath(`/albaranes/${noteId}`);
  revalidatePath("/material");
}

export async function updateDeliveryNoteNotes(noteId: string, notes: string) {
  const supabase = await createClient();
  await supabase
    .from("delivery_notes")
    .update({ notes: notes.trim() || null })
    .eq("id", noteId);
  revalidatePath(`/albaranes/${noteId}`);
}
