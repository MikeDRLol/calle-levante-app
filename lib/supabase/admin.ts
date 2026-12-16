import { createClient } from "@supabase/supabase-js";

/**
 * Cliente con service role: SALTA RLS. Solo para procesos de servidor sin
 * usuario (webhooks de Meta). Quien lo use debe filtrar SIEMPRE por la
 * organización correcta (ADR-014). Nunca importarlo desde un componente cliente.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en el servidor.");
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
