import type { SupabaseClient } from "@supabase/supabase-js";
import { describeOutgoing, sendWhatsAppGroupText, sendWhatsAppMessage, type OutgoingMessage } from "./client";
import { handleClientMessage, parseAvailabilityPayload, type BotInput, type BotState, type Collected } from "./bot";
import { formatSpanishDate, madridToIso, normalizePhone } from "./parsing";
import { syncEventToCalendar } from "@/lib/services/google-calendar";

/**
 * Orquestación del módulo WhatsApp (ADR-014): guarda mensajes, ejecuta el bot,
 * crea solicitudes y consulta la disponibilidad de la banda.
 * Todas las consultas filtran por organization_id: el cliente puede ser el de
 * service role (webhook) o el de la sesión del usuario (panel).
 */

export type WhatsAppSettings = {
  organization_id: string;
  phone_number_id: string | null;
  display_phone: string | null;
  bot_enabled: boolean;
  dossier_url: string | null;
  instagram_url: string | null;
  responsible_resource_id: string | null;
  availability_template: string | null;
  band_group_id?: string | null;
  band_group_invite_link?: string | null;
};

type Conversation = {
  id: string;
  organization_id: string;
  external_id: string;
  contact_name: string | null;
  client_id: string | null;
  event_id: string | null;
  mode: "bot" | "human";
  state: BotState;
  collected: Collected;
  unread_count: number;
  last_inbound_at?: string | null;
};

const BLOCKING_STATUSES = ["tentative", "draft", "confirmed", "in_progress"];

export async function getSettingsByPhoneNumberId(db: SupabaseClient, phoneNumberId: string) {
  const { data } = await db.from("whatsapp_settings").select("*").eq("phone_number_id", phoneNumberId).maybeSingle();
  return data as WhatsAppSettings | null;
}

async function getOrganizationName(db: SupabaseClient, organizationId: string) {
  const { data } = await db.from("organizations").select("name").eq("id", organizationId).maybeSingle();
  return (data?.name as string | undefined) ?? "la banda";
}

/** Envía un mensaje y lo guarda en el historial de la conversación. */
export async function sendAndLog(
  db: SupabaseClient,
  settings: WhatsAppSettings,
  to: string,
  message: OutgoingMessage,
  opts: { conversationId?: string | null; author?: "bot" | "team" } = {},
) {
  const result = settings.phone_number_id
    ? await sendWhatsAppMessage(settings.phone_number_id, to, message)
    : { ok: false as const, error: "Falta el número de WhatsApp en Configuración." };

  if (opts.conversationId) {
    await db.from("messages").insert({
      organization_id: settings.organization_id,
      conversation_id: opts.conversationId,
      direction: "out",
      author: opts.author ?? "bot",
      external_message_id: result.ok ? result.messageId : null,
      message_type: message.type,
      body: describeOutgoing(message),
      status: result.ok ? "sent" : "failed",
      error: result.ok ? null : result.error,
    });
    await db
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", opts.conversationId);
  }
  return result;
}

async function getPersonPhones(db: SupabaseClient, organizationId: string) {
  const { data } = await db
    .from("resources")
    .select("id, name, people_details(phone)")
    .eq("organization_id", organizationId)
    .eq("resource_type", "person");
  return (data ?? []).map((r) => {
    const details = r.people_details as unknown as { phone: string | null } | { phone: string | null }[] | null;
    const phone = Array.isArray(details) ? details[0]?.phone : details?.phone;
    return { id: r.id as string, name: r.name as string, phone: normalizePhone(phone) };
  });
}

// ---------------------------------------------------------------------------
// Entrada desde el webhook
// ---------------------------------------------------------------------------

export type IncomingMessage = {
  waMessageId: string;
  from: string;
  contactName?: string;
  type: string;
  text?: string;
  replyId?: string;
  replyTitle?: string;
  timestamp?: string;
  /** Presente si el mensaje se escribió en un grupo (Groups API). */
  groupId?: string;
};

/** Días sin escribir tras una solicitud cerrada para que el bot vuelva a empezar. */
const RESTART_AFTER_DAYS = 3;

export async function handleIncomingMessage(
  db: SupabaseClient,
  settings: WhatsAppSettings,
  msg: IncomingMessage,
) {
  const org = settings.organization_id;
  const from = normalizePhone(msg.from) ?? msg.from;

  // 0. Mensajes del grupo de la banda: respuestas de disponibilidad
  if (msg.groupId) {
    if (msg.groupId === settings.band_group_id) await handleBandGroupMessage(db, settings, from, msg);
    return;
  }

  // 1. ¿Es un músico respondiendo a una consulta de disponibilidad?
  const people = await getPersonPhones(db, org);
  // Solo las respuestas a botones de disponibilidad van al flujo de músicos;
  // cualquier otro mensaje de un músico se trata como el de un cliente (permite probar el bot).
  const member = people.find((p) => p.phone === from);
  if (member && msg.replyId && parseAvailabilityPayload(msg.replyId)) {
    await handleMemberMessage(db, settings, member, msg);
    return;
  }

  // 2. Cliente: conversación (una por número)
  const now = new Date().toISOString();
  const { data: existing } = await db
    .from("conversations")
    .select("id, organization_id, external_id, contact_name, client_id, event_id, mode, state, collected, unread_count, last_inbound_at")
    .eq("organization_id", org)
    .eq("channel", "whatsapp")
    .eq("external_id", from)
    .maybeSingle();

  let conversation = existing as Conversation | null;
  if (!conversation) {
    const { data: created, error } = await db
      .from("conversations")
      .insert({ organization_id: org, external_id: from, contact_name: msg.contactName ?? null })
      .select("id, organization_id, external_id, contact_name, client_id, event_id, mode, state, collected, unread_count")
      .single();
    if (error || !created) throw new Error(`No se pudo crear la conversación: ${error?.message}`);
    conversation = created as Conversation;
  }

  // 3. Guardar el mensaje (el índice único evita procesarlo dos veces si Meta reintenta)
  const body = msg.text ?? msg.replyTitle ?? `[${msg.type}]`;
  const { error: insertError } = await db.from("messages").insert({
    organization_id: org,
    conversation_id: conversation.id,
    direction: "in",
    author: "client",
    external_message_id: msg.waMessageId,
    message_type: msg.type,
    body,
    payload: msg.replyId ? { reply_id: msg.replyId } : null,
  });
  if (insertError?.code === "23505") return; // ya procesado

  await db
    .from("conversations")
    .update({
      last_inbound_at: now,
      last_message_at: now,
      unread_count: conversation.unread_count + 1,
      contact_name: conversation.contact_name ?? msg.contactName ?? null,
    })
    .eq("id", conversation.id);

  // 3b. Empezar de cero: la solicitud anterior ya se cerró y el cliente vuelve a
  // escribir pasados unos días (otra consulta), o un músico escribe "reiniciar" para probar.
  const previousInbound = conversation.last_inbound_at ? Date.parse(conversation.last_inbound_at) : 0;
  const staleDone =
    conversation.state === "done" &&
    previousInbound > 0 &&
    Date.now() - previousInbound > RESTART_AFTER_DAYS * 86400000;
  const testerRestart = Boolean(member) && /^#?\s*(reiniciar|reset|empezar de nuevo)\s*$/i.test((msg.text ?? "").trim());
  if (staleDone || testerRestart) {
    await db
      .from("conversations")
      .update({ mode: "bot", state: "start", collected: {}, event_id: null })
      .eq("id", conversation.id);
    conversation = { ...conversation, mode: "bot", state: "start" as BotState, collected: {}, event_id: null };
  }

  // 4. Si una persona lleva la conversación o el bot está apagado, no contesta el bot
  if (conversation.mode === "human" || !settings.bot_enabled) return;

  const input: BotInput = msg.replyId
    ? { kind: "reply", id: msg.replyId, title: msg.replyTitle }
    : { kind: "text", text: msg.text ?? "" };

  const bandName = await getOrganizationName(db, org);
  const result = await handleClientMessage(conversation.state, conversation.collected ?? {}, input, {
    today: new Date(),
    bandName,
    dossierUrl: settings.dossier_url,
    isDateBusy: async (isoDate) => {
      const { count } = await db
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", org)
        .in("status", BLOCKING_STATUSES)
        .lt("start_at", madridToIso(isoDate, "23:59"))
        .gt("end_at", madridToIso(isoDate, "00:00"));
      return (count ?? 0) > 0;
    },
  });

  await db
    .from("conversations")
    .update({ state: result.state, collected: result.collected })
    .eq("id", conversation.id);

  for (const reply of result.replies) {
    await sendAndLog(db, settings, from, reply, { conversationId: conversation.id });
  }

  if (result.actions.includes("create_inquiry")) {
    await createInquiryFromConversation(db, settings, { ...conversation, collected: result.collected });
  }
  if (result.actions.includes("handoff")) {
    await db.from("conversations").update({ mode: "human" }).eq("id", conversation.id);
    await notifyResponsible(
      db,
      settings,
      `🙋 ${conversation.contact_name ?? from} quiere hablar con una persona por WhatsApp (+${from}). El bot se ha parado en esa conversación.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Solicitud de bolo + consulta a la banda
// ---------------------------------------------------------------------------

async function createInquiryFromConversation(
  db: SupabaseClient,
  settings: WhatsAppSettings,
  conversation: Conversation,
) {
  const org = settings.organization_id;
  const c = conversation.collected;
  if (!c.date || !c.event_type) return;

  // Cliente: reutiliza el que tenga este teléfono
  let clientId = conversation.client_id;
  if (!clientId) {
    const { data: existingClients } = await db
      .from("clients")
      .select("id, phone")
      .eq("organization_id", org);
    const match = (existingClients ?? []).find((cl) => normalizePhone(cl.phone as string | null) === conversation.external_id);
    if (match) {
      clientId = match.id as string;
    } else {
      const { data: newClient } = await db
        .from("clients")
        .insert({
          organization_id: org,
          name: c.name ?? conversation.contact_name ?? `WhatsApp +${conversation.external_id}`,
          contact_name: c.name ?? null,
          phone: `+${conversation.external_id}`,
          email: c.email ?? null,
          notes: "Creado por el bot de WhatsApp",
        })
        .select("id")
        .single();
      clientId = (newClient?.id as string | undefined) ?? null;
    }
  }

  const start = c.time_start ?? "19:00";
  let end = c.time_end ?? "23:00";
  if (end <= start) {
    // Termina después de medianoche: se guarda al día siguiente
    const [y, m, d] = c.date.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    end = `${next}T${end}`;
  }
  const endIso = end.includes("T") ? madridToIso(end.slice(0, 10), end.slice(11)) : madridToIso(c.date, end);

  const notes = [
    "Solicitud recibida por WhatsApp.",
    c.time_start ? null : "Horario por concretar (se ha puesto 19:00-23:00 provisional).",
    c.date_busy_ack ? "Ojo: ese día ya había otro compromiso en la agenda." : null,
    c.email ? `Email: ${c.email}` : null,
  ].filter(Boolean).join("\n");

  const { data: event, error } = await db
    .from("events")
    .insert({
      organization_id: org,
      client_id: clientId,
      event_type: c.event_type,
      name: `${c.event_type_label ?? "Evento"} · ${c.name ?? conversation.contact_name ?? "WhatsApp"}`,
      status: "inquiry",
      source: "whatsapp",
      start_at: madridToIso(c.date, start),
      end_at: endIso,
      venue_name: c.place ?? null,
      notes,
    })
    .select("id")
    .single();

  if (error || !event) {
    await notifyResponsible(db, settings, `⚠️ No se pudo crear la solicitud de +${conversation.external_id}: ${error?.message}`);
    return;
  }

  await db.from("conversations").update({ event_id: event.id, client_id: clientId }).eq("id", conversation.id);
  await syncEventToCalendar(db, event.id); // inquiry: no ocupa calendario, pero deja el estado coherente
  await requestAvailability(db, settings, event.id);
}

/** Pregunta a cada músico de la lista si puede ir. Se puede repetir sin duplicar. */
export async function requestAvailability(db: SupabaseClient, settings: WhatsAppSettings, eventId: string) {
  const org = settings.organization_id;

  const [{ data: event }, { data: recipients }, people] = await Promise.all([
    db.from("events").select("id, name, event_type, start_at, end_at, venue_name").eq("id", eventId).eq("organization_id", org).single(),
    db.from("availability_recipients").select("resource_id").eq("organization_id", org),
    getPersonPhones(db, org),
  ]);
  if (!event) return { sent: 0, failed: 0 };

  const ids = new Set((recipients ?? []).map((r) => r.resource_id as string));
  const targets = people.filter((p) => ids.has(p.id));
  const isoDate = new Date(event.start_at as string).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const time = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });
  const when = `${formatSpanishDate(isoDate)}, ${time(event.start_at as string)}-${time(event.end_at as string)}`;
  const where = (event.venue_name as string | null) ?? "lugar por confirmar";

  let sent = 0;
  let failed = 0;

  // Modo grupo: una sola publicación en el grupo de la banda; cada uno contesta sí / no / no sé.
  if (settings.band_group_id && settings.phone_number_id) {
    for (const person of targets) {
      await db
        .from("availability_requests")
        .upsert(
          { organization_id: org, event_id: eventId, resource_id: person.id, requested_at: new Date().toISOString() },
          { onConflict: "event_id,resource_id", ignoreDuplicates: true },
        );
    }
    const code = eventCode(eventId);
    const result = await sendWhatsAppGroupText(
      settings.phone_number_id,
      settings.band_group_id,
      `🎸 ¡Nueva consulta! (#${code})\n\n🎵 ${event.name}\n📅 ${when}\n📍 ${where}\n\n¿Podéis? Contestad aquí con *sí*, *no* o *no sé*.\nSi hay varias consultas abiertas, añadid el código, por ejemplo «sí #${code}».`,
    );
    if (!result.ok) {
      await db.from("availability_requests").update({ send_error: result.error }).eq("event_id", eventId).eq("answer", "pending");
      return { sent: 0, failed: targets.length };
    }
    return { sent: targets.length, failed: 0 };
  }

  for (const person of targets) {
    const { data: request } = await db
      .from("availability_requests")
      .upsert(
        { organization_id: org, event_id: eventId, resource_id: person.id },
        { onConflict: "event_id,resource_id", ignoreDuplicates: false },
      )
      .select("id, answer")
      .single();
    if (!request || request.answer !== "pending") continue;

    if (!person.phone) {
      await db.from("availability_requests").update({ send_error: "Sin teléfono en Personal" }).eq("id", request.id);
      failed += 1;
      continue;
    }

    const payload = (answer: string) => `avail:${request.id}:${answer}`;
    const message: OutgoingMessage = settings.availability_template
      ? {
          type: "template",
          name: settings.availability_template,
          bodyParams: [person.name, event.name as string, when, where],
          quickReplyPayloads: [payload("yes"), payload("no"), payload("maybe")],
        }
      : {
          type: "buttons",
          text: `Hola ${person.name} 👋 ¿Puedes este bolo?\n\n🎵 ${event.name}\n📅 ${when}\n📍 ${where}`,
          buttons: [
            { id: payload("yes"), title: "Puedo" },
            { id: payload("no"), title: "No puedo" },
            { id: payload("maybe"), title: "Lo miro" },
          ],
        };

    const result = await sendAndLog(db, settings, person.phone, message);
    await db
      .from("availability_requests")
      .update({ send_error: result.ok ? null : result.error, requested_at: new Date().toISOString() })
      .eq("id", request.id);
    if (result.ok) sent += 1;
    else failed += 1;
  }

  return { sent, failed };
}

/** Código corto de un bolo para distinguir consultas en el grupo. */
function eventCode(eventId: string) {
  return eventId.replace(/-/g, "").slice(0, 4).toUpperCase();
}

/** Interpreta una respuesta libre en el grupo: «sí», «no», «no sé» (con código opcional «#AB12»). */
export function parseGroupAnswer(text: string): { answer: "yes" | "no" | "maybe"; code?: string } | null {
  const clean = text.trim().toLowerCase();
  const code = clean.match(/#([0-9a-f]{4})/i)?.[1]?.toUpperCase();
  const body = clean.replace(/#[0-9a-f]{4}/i, "").trim();
  if (/^(no s[eé]|nose|quiz[aá]s?|lo miro|igual|depende|no lo s[eé])\b/.test(body)) return { answer: "maybe", code };
  if (/^(no|nop|imposible|no puedo)\b/.test(body)) return { answer: "no", code };
  if (/^(s[ií]|si+|yes|puedo|ok|vale|claro|dale|👍|✅)/.test(body)) return { answer: "yes", code };
  return null;
}

async function handleBandGroupMessage(db: SupabaseClient, settings: WhatsAppSettings, from: string, msg: IncomingMessage) {
  if (!msg.text || !settings.phone_number_id || !settings.band_group_id) return;
  const parsed = parseGroupAnswer(msg.text);
  if (!parsed) return; // conversación normal del grupo: el bot no interviene

  const people = await getPersonPhones(db, settings.organization_id);
  const member = people.find((p) => p.phone === from);
  if (!member) return;

  const { data: pending } = await db
    .from("availability_requests")
    .select("id, event_id, requested_at")
    .eq("organization_id", settings.organization_id)
    .eq("resource_id", member.id)
    .order("requested_at", { ascending: false })
    .limit(20);
  const candidates = (pending ?? []).filter((r) => !parsed.code || eventCode(r.event_id as string) === parsed.code);
  const target = candidates[0];
  if (!target) return;

  await db
    .from("availability_requests")
    .update({ answer: parsed.answer, answered_at: new Date().toISOString() })
    .eq("id", target.id);

  const label = { yes: "puede ✅", no: "no puede ❌", maybe: "lo mira 🤔" }[parsed.answer];
  const code = eventCode(target.event_id as string);
  await sendWhatsAppGroupText(settings.phone_number_id, settings.band_group_id, `Apuntado: ${member.name} ${label} (#${code})`);

  const { data: all } = await db
    .from("availability_requests")
    .select("answer, resources(name)")
    .eq("event_id", target.event_id);
  const rows = all ?? [];
  if (rows.length > 0 && rows.every((r) => r.answer !== "pending")) {
    const { data: event } = await db.from("events").select("name").eq("id", target.event_id).single();
    const by = (a: string) =>
      rows.filter((r) => r.answer === a).map((r) => (r.resources as unknown as { name: string } | null)?.name).join(", ") || "—";
    await sendWhatsAppGroupText(
      settings.phone_number_id,
      settings.band_group_id,
      `📋 Ya habéis contestado todos a «${event?.name}» (#${code}):\n✅ Pueden: ${by("yes")}\n❌ No pueden: ${by("no")}\n🤔 Lo miran: ${by("maybe")}\n\nPoned el precio y enviad el presupuesto desde la ficha del bolo en la app.`,
    );
  }
}

async function handleMemberMessage(
  db: SupabaseClient,
  settings: WhatsAppSettings,
  member: { id: string; name: string; phone: string | null },
  msg: IncomingMessage,
) {
  const parsed = msg.replyId ? parseAvailabilityPayload(msg.replyId) : null;
  if (!parsed) return; // mensajes libres de la banda: no los procesa el bot

  const { data: request } = await db
    .from("availability_requests")
    .update({ answer: parsed.answer, answered_at: new Date().toISOString() })
    .eq("id", parsed.requestId)
    .eq("organization_id", settings.organization_id)
    .eq("resource_id", member.id)
    .select("event_id")
    .maybeSingle();
  if (!request || !member.phone) return;

  const thanks = { yes: "¡Genial! Apuntado que puedes. 🎸", no: "Apuntado que no puedes. ¡Gracias por avisar!", maybe: "Vale, apuntado como «lo miro». Contesta cuando lo sepas." };
  await sendAndLog(db, settings, member.phone, { type: "text", text: thanks[parsed.answer] });

  // ¿Han contestado todos? Avisar al responsable con el recuento
  const { data: all } = await db
    .from("availability_requests")
    .select("answer, resources(name)")
    .eq("event_id", request.event_id);
  const rows = all ?? [];
  if (rows.length > 0 && rows.every((r) => r.answer !== "pending")) {
    const { data: event } = await db.from("events").select("name").eq("id", request.event_id).single();
    const by = (a: string) =>
      rows.filter((r) => r.answer === a).map((r) => (r.resources as unknown as { name: string } | null)?.name).join(", ") || "—";
    await notifyResponsible(
      db,
      settings,
      `📋 Disponibilidad completa para «${event?.name}»:\n✅ Pueden: ${by("yes")}\n❌ No pueden: ${by("no")}\n🤔 Lo miran: ${by("maybe")}\n\nPon el precio y envía el presupuesto desde la ficha del bolo.`,
    );
  }
}

export async function notifyResponsible(db: SupabaseClient, settings: WhatsAppSettings, text: string) {
  if (!settings.responsible_resource_id) return;
  const people = await getPersonPhones(db, settings.organization_id);
  const responsible = people.find((p) => p.id === settings.responsible_resource_id);
  if (!responsible?.phone) return;
  await sendAndLog(db, settings, responsible.phone, { type: "text", text });
}
