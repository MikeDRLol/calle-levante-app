import { NextResponse, type NextRequest } from "next/server";
import { findKey, getWhatsAppGroupInviteLink, verifyWebhookSignature } from "@/lib/whatsapp/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettingsByPhoneNumberId, handleIncomingMessage, type IncomingMessage } from "@/lib/whatsapp/service";

/**
 * Webhook de WhatsApp Cloud API (ADR-014).
 * GET: verificación que hace Meta al configurar la URL.
 * POST: mensajes y estados. Solo se procesa si la firma X-Hub-Signature-256 es válida.
 * Es pública en el middleware: la protege la firma, no la sesión.
 */

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (
    expected &&
    params.get("hub.mode") === "subscribe" &&
    params.get("hub.verify_token") === expected
  ) {
    return new NextResponse(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

type WebhookBody = {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: {
          id: string;
          from: string;
          group_id?: string;
          timestamp?: string;
          type: string;
          text?: { body?: string };
          interactive?: {
            type?: string;
            button_reply?: { id: string; title?: string };
            list_reply?: { id: string; title?: string };
          };
          button?: { payload?: string; text?: string };
        }[];
        statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[];
      };
    }[];
  }[];
};

export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  if (!verifyWebhookSignature(rawBody, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(rawBody) as WebhookBody;
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }

  const db = createAdminClient();

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!value || !phoneNumberId) continue;

      const settings = await getSettingsByPhoneNumberId(db, phoneNumberId);
      if (!settings) continue; // número que no pertenece a ninguna organización

      // Grupo de la banda creado por la Groups API: guardar id y enlace de invitación
      if (change.field === "group_lifecycle_update") {
        const groupId = findKey(value, "group_id") ?? findKey(value, "id");
        let inviteLink = findKey(value, "invite_link") ?? findKey(value, "link");
        if (groupId && !settings.band_group_id) {
          if (!inviteLink) {
            const res = await getWhatsAppGroupInviteLink(groupId);
            inviteLink = findKey(res.json, "invite_link") ?? findKey(res.json, "link");
          }
          await db
            .from("whatsapp_settings")
            .update({ band_group_id: groupId, band_group_invite_link: inviteLink ?? null })
            .eq("organization_id", settings.organization_id);
        }
        console.log("[whatsapp] group_lifecycle_update", JSON.stringify(value).slice(0, 500));
        continue;
      }

      // Estados de mensajes enviados (entregado, leído, fallido)
      for (const status of value.statuses ?? []) {
        await db
          .from("messages")
          .update({
            status: status.status,
            error: status.errors?.[0]?.message ?? status.errors?.[0]?.title ?? null,
          })
          .eq("organization_id", settings.organization_id)
          .eq("external_message_id", status.id);
      }

      for (const message of value.messages ?? []) {
        const contact = value.contacts?.find((c) => c.wa_id === message.from) ?? value.contacts?.[0];
        const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
        const incoming: IncomingMessage = {
          waMessageId: message.id,
          from: message.from,
          contactName: contact?.profile?.name,
          type: message.type,
          text: message.text?.body,
          replyId: reply?.id ?? message.button?.payload,
          replyTitle: reply?.title ?? message.button?.text,
          timestamp: message.timestamp,
          groupId: message.group_id,
        };
        try {
          await handleIncomingMessage(db, settings, incoming);
        } catch (error) {
          // Se responde 200 igualmente: si no, Meta reintenta y repetiría respuestas.
          console.error("[whatsapp] error procesando mensaje", message.id, error);
        }
      }
    }
  }

  return NextResponse.json({ ok: true });
}
