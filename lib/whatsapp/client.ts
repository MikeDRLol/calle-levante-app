import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Cliente mínimo de WhatsApp Cloud API (ADR-014). Sin dependencias.
 * Secretos solo en el servidor: WHATSAPP_ACCESS_TOKEN, WHATSAPP_APP_SECRET,
 * WHATSAPP_VERIFY_TOKEN. El número (phone_number_id) es por organización.
 */

const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION ?? "v23.0";

export type OutgoingMessage =
  | { type: "text"; text: string }
  | { type: "buttons"; text: string; buttons: { id: string; title: string }[] }
  | {
      type: "list";
      text: string;
      button: string;
      rows: { id: string; title: string; description?: string }[];
    }
  | {
      type: "template";
      name: string;
      language?: string;
      bodyParams: string[];
      quickReplyPayloads?: string[];
    };

export type SendResult = { ok: true; messageId: string } | { ok: false; error: string; code?: number };

export function isWhatsAppConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN);
}

/** Comprueba la firma X-Hub-Signature-256 que Meta añade a cada webhook. */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !signatureHeader?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const received = Buffer.from(signatureHeader.slice("sha256=".length), "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

// Límites de WhatsApp: título de botón 20 caracteres, de fila 24, máximo 3 botones y 10 filas.
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function buildPayload(to: string, message: OutgoingMessage) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to };

  switch (message.type) {
    case "text":
      return { ...base, type: "text", text: { body: message.text, preview_url: true } };
    case "buttons":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: message.text },
          action: {
            buttons: message.buttons.slice(0, 3).map((b) => ({
              type: "reply",
              reply: { id: b.id, title: cut(b.title, 20) },
            })),
          },
        },
      };
    case "list":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "list",
          body: { text: message.text },
          action: {
            button: cut(message.button, 20),
            sections: [
              {
                title: "Opciones",
                rows: message.rows.slice(0, 10).map((r) => ({
                  id: r.id,
                  title: cut(r.title, 24),
                  description: r.description ? cut(r.description, 72) : undefined,
                })),
              },
            ],
          },
        },
      };
    case "template":
      return {
        ...base,
        type: "template",
        template: {
          name: message.name,
          language: { code: message.language ?? "es" },
          components: [
            {
              type: "body",
              parameters: message.bodyParams.map((text) => ({ type: "text", text })),
            },
            ...(message.quickReplyPayloads ?? []).map((payload, index) => ({
              type: "button",
              sub_type: "quick_reply",
              index: String(index),
              parameters: [{ type: "payload", payload }],
            })),
          ],
        },
      };
  }
}

export async function sendWhatsAppMessage(
  phoneNumberId: string,
  to: string,
  message: OutgoingMessage,
): Promise<SendResult> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) return { ok: false, error: "Falta WHATSAPP_ACCESS_TOKEN en el servidor." };

  try {
    const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildPayload(to, message)),
      cache: "no-store",
    });
    const json = (await response.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!response.ok || !json.messages?.[0]?.id) {
      const code = json.error?.code;
      const error =
        code === 131047
          ? "Han pasado más de 24 h desde su último mensaje: WhatsApp solo deja escribirle con una plantilla aprobada."
          : json.error?.message ?? `WhatsApp respondió ${response.status}`;
      return { ok: false, error, code };
    }
    return { ok: true, messageId: json.messages[0].id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Error de red con WhatsApp." };
  }
}

/** Texto legible de un mensaje saliente, para guardarlo en el historial. */
export function describeOutgoing(message: OutgoingMessage) {
  switch (message.type) {
    case "text":
      return message.text;
    case "buttons":
      return `${message.text}\n[${message.buttons.map((b) => b.title).join("] [")}]`;
    case "list":
      return `${message.text}\n(${message.rows.map((r) => r.title).join(", ")})`;
    case "template":
      return `Plantilla ${message.name}: ${message.bodyParams.join(" · ")}`;
  }
}
