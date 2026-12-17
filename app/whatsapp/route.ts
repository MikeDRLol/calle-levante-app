import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Enlace fijo para Instagram, la web, la bio, tarjetas, QR...:
//   https://calle-levante-app.vercel.app/whatsapp?desde=instagram
// Siempre lleva al número de WhatsApp configurado en la app, así que si
// cambia el número no hay que tocar ninguno de los sitios donde está el enlace.
export const dynamic = "force-dynamic";

const ORIGIN_TEXT: Record<string, string> = {
  instagram: "¡Hola! Os escribo desde Instagram 👋",
  web: "¡Hola! Os escribo desde vuestra web 👋",
  qr: "¡Hola! 👋",
};

export async function GET(request: NextRequest) {
  const db = createAdminClient();
  const { data } = await db
    .from("whatsapp_settings")
    .select("display_phone")
    .not("display_phone", "is", null)
    .limit(1)
    .maybeSingle();

  const digits = (data?.display_phone ?? "").replace(/\D/g, "");
  if (!digits) {
    return new NextResponse("WhatsApp todavía no está configurado.", { status: 503 });
  }

  const origin = request.nextUrl.searchParams.get("desde") ?? "";
  const text = ORIGIN_TEXT[origin] ?? "¡Hola! 👋";
  const target = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  return NextResponse.redirect(target, 302);
}
