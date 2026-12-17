"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function setEmailStatus(id: string, status: "new" | "ignored") {
  const supabase = await createClient();
  await supabase.from("inbound_emails").update({ status }).eq("id", id);
  revalidatePath("/correos");
}
