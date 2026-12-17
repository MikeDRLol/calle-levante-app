import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createWhatsAppGroup,
  findKey,
  getWhatsAppGroupInviteLink,
  listWhatsAppGroups,
  sendWhatsAppGroupText,
} from "@/lib/whatsapp/client";

/**
 * Tareas administrativas puntuales de WhatsApp, protegidas con WHATSAPP_VERIFY_TOKEN
 * (cabecera x-admin-token):
 *   ?action=subscribe&waba=<id>   suscribe la cuenta de mensajes a esta app
 *   ?action=create_group          crea el grupo de la banda y guarda id + enlace
 *   ?action=group_status          consulta el grupo guardado / lista grupos
 *   ?action=group_hello           manda un saludo de prueba al grupo
 */
export const dynamic = "force-dynamic";

const GRAPH = process.env.WHATSAPP_GRAPH_VERSION ?? "v23.0";

export async function POST(request: NextRequest) {
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!expected || request.headers.get("x-admin-token") !== expected) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const params = request.nextUrl.searchParams;
  const action = params.get("action") ?? "subscribe";
  if (!token) return NextResponse.json({ error: "missing token" }, { status: 400 });

  if (action === "subscribe") {
    const waba = params.get("waba");
    if (!waba || !/^\d+$/.test(waba)) return NextResponse.json({ error: "missing waba" }, { status: 400 });
    const url = `https://graph.facebook.com/${GRAPH}/${waba}/subscribed_apps`;
    const post = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const get = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    return NextResponse.json({
      subscribe: { status: post.status, body: await post.json().catch(() => ({})) },
      current: await get.json().catch(() => ({})),
    });
  }

  const db = createAdminClient();
  const { data: settings } = await db
    .from("whatsapp_settings")
    .select("organization_id, phone_number_id, band_group_id, band_group_invite_link")
    .not("phone_number_id", "is", null)
    .limit(1)
    .maybeSingle();
  if (!settings?.phone_number_id) return NextResponse.json({ error: "no whatsapp settings" }, { status: 400 });
  const pnid = settings.phone_number_id as string;

  if (action === "create_group") {
    if (settings.band_group_id) return NextResponse.json({ already: true, settings });
    const res = await createWhatsAppGroup(
      pnid,
      "Calle Levante – Bolos",
      "Aquí el bot publica cada consulta nueva. Contestad sí / no / no sé.",
    );
    // Algunas versiones devuelven el id al momento; si no, llega por webhook.
    const groupId = findKey(res.json, "group_id") ?? (res.ok ? findKey(res.json, "id") : undefined);
    let inviteLink = findKey(res.json, "invite_link");
    if (groupId && !inviteLink) {
      const link = await getWhatsAppGroupInviteLink(groupId);
      inviteLink = findKey(link.json, "invite_link") ?? findKey(link.json, "link");
    }
    if (groupId) {
      await db
        .from("whatsapp_settings")
        .update({ band_group_id: groupId, band_group_invite_link: inviteLink ?? null })
        .eq("organization_id", settings.organization_id);
    }
    return NextResponse.json({ create: { status: res.status, body: res.json }, groupId, inviteLink });
  }

  if (action === "group_status") {
    const groups = await listWhatsAppGroups(pnid);
    let link: unknown = null;
    if (settings.band_group_id) link = (await getWhatsAppGroupInviteLink(settings.band_group_id as string)).json;
    return NextResponse.json({ settings, groups: groups.json, link });
  }

  if (action === "group_hello") {
    if (!settings.band_group_id) return NextResponse.json({ error: "no group" }, { status: 400 });
    const res = await sendWhatsAppGroupText(pnid, settings.band_group_id as string, "¡Hola, banda! 🎸 Soy el bot de Calle Levante. Por aquí os pasaré cada consulta nueva para que digáis si podéis.");
    return NextResponse.json(res);
  }

  if (action === "create_template" || action === "templates") {
    const account = params.get("account");
    if (!account || !/^\d+$/.test(account)) return NextResponse.json({ error: "missing account" }, { status: 400 });
    const url = `https://graph.facebook.com/${GRAPH}/${account}/message_templates`;
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    let created: unknown = null;
    if (action === "create_template") {
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "disponibilidad_bolo",
          language: "es",
          category: "UTILITY",
          components: [
            {
              type: "BODY",
              text: "Hola {{1}} 👋 Ha entrado una consulta nueva para Calle Levante:\n\n🎵 {{2}}\n📅 {{3}}\n📍 {{4}}\n\n¿Puedes ir?",
              example: { body_text: [["Salva", "Boda de Ana y Pablo", "sábado 12 de junio de 2027, 19:00-23:00", "Finca La Alquería, Valencia"]] },
            },
            {
              type: "BUTTONS",
              buttons: [
                { type: "QUICK_REPLY", text: "Puedo" },
                { type: "QUICK_REPLY", text: "No puedo" },
                { type: "QUICK_REPLY", text: "Lo miro" },
              ],
            },
          ],
        }),
      });
      created = { status: res.status, body: await res.json().catch(() => ({})) };
    }
    const list = await fetch(`${url}?fields=name,status,language,rejected_reason`, { headers });
    return NextResponse.json({ created, templates: await list.json().catch(() => ({})) });
  }

  if (action === "set_template") {
    const name = params.get("name");
    if (!name || !/^[a-z0-9_]+$/.test(name)) return NextResponse.json({ error: "bad name" }, { status: 400 });
    await db.from("whatsapp_settings").update({ availability_template: name }).eq("organization_id", settings.organization_id);
    return NextResponse.json({ ok: true, availability_template: name });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
