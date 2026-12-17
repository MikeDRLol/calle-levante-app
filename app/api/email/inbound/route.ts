import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { analyzeEmail, stripQuoted } from "@/lib/email/lead";
import { madridToIso, formatSpanishDate } from "@/lib/whatsapp/parsing";
import { notifyResponsible, requestAvailability, type WhatsAppSettings } from "@/lib/whatsapp/service";
import { syncEventToCalendar } from "@/lib/services/google-calendar";

// Recibe los correos nuevos que envía el Apps Script de la cuenta de Gmail.
// Autenticación: cabecera x-inbound-secret = EMAIL_INBOUND_SECRET.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type InboundMessage = {
  id: string;
  threadId?: string;
  from?: string; // "Nombre <correo@x.com>"
  subject?: string;
  date?: string;
  body?: string;
};

function parseFrom(from: string | undefined) {
  if (!from) return { email: null, name: null };
  const m = from.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || null, email: m[2].trim().toLowerCase() };
  return { name: null, email: from.trim().toLowerCase() };
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// La cuenta de Gmail cuyo Apps Script puede enviar correos a la app.
const ALLOWED_ACCOUNT = (process.env.EMAIL_INBOUND_ACCOUNT ?? "callelevante@gmail.com").toLowerCase();

/**
 * El Apps Script se identifica con un token de Google (ScriptApp.getIdentityToken()),
 * firmado por Google para la cuenta que lo ejecuta. Lo valida Google y se comprueba
 * que es de la cuenta de la banda. Alternativa: cabecera x-inbound-secret.
 */
async function isAuthorized(request: NextRequest) {
  const secret = process.env.EMAIL_INBOUND_SECRET;
  const given = request.headers.get("x-inbound-secret") ?? "";
  if (secret && given && safeEqual(given, secret)) return true;

  const auth = request.headers.get("authorization") ?? "";
  const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!idToken) return false;

  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, {
    cache: "no-store",
  });
  if (!res.ok) return false;
  const claims = (await res.json()) as {
    iss?: string;
    email?: string;
    email_verified?: string | boolean;
    exp?: string;
    aud?: string;
  };
  const issOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  const emailOk = (claims.email ?? "").toLowerCase() === ALLOWED_ACCOUNT && String(claims.email_verified) === "true";
  const notExpired = Number(claims.exp ?? 0) * 1000 > Date.now();
  const audOk = !process.env.EMAIL_INBOUND_AUD || claims.aud === process.env.EMAIL_INBOUND_AUD;
  return issOk && emailOk && notExpired && audOk;
}

export async function POST(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const payload = (await request.json().catch(() => null)) as { account?: string; messages?: InboundMessage[] } | null;
  const messages = (payload?.messages ?? []).slice(0, 50);
  const ownAccount = (payload?.account ?? "").toLowerCase();

  const db = createAdminClient();
  const { data: org } = await db.from("organizations").select("id").order("created_at").limit(1).maybeSingle();
  if (!org) return NextResponse.json({ error: "no organization" }, { status: 500 });
  const organizationId = org.id as string;

  const { data: settingsRow } = await db
    .from("whatsapp_settings")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  const settings = settingsRow as WhatsAppSettings | null;

  const result = { received: messages.length, stored: 0, leads: 0, events: 0, duplicates: 0 };

  for (const msg of messages) {
    if (!msg?.id) continue;
    const { email, name } = parseFrom(msg.from);
    if (email && ownAccount && email === ownAccount) continue; // correos enviados por la banda

    const analysis = analyzeEmail(email, msg.subject ?? null, msg.body ?? null);
    const receivedAt = msg.date && !Number.isNaN(Date.parse(msg.date)) ? new Date(msg.date).toISOString() : new Date().toISOString();

    const { data: row, error } = await db
      .from("inbound_emails")
      .insert({
        organization_id: organizationId,
        gmail_message_id: msg.id,
        gmail_thread_id: msg.threadId ?? null,
        from_email: email,
        from_name: name,
        subject: msg.subject?.slice(0, 500) ?? null,
        received_at: receivedAt,
        body_text: (msg.body ?? "").slice(0, 20000),
        is_lead: analysis.isLead,
        detected: analysis,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") result.duplicates++;
      continue;
    }
    result.stored++;
    if (!analysis.isLead) continue;
    result.leads++;

    try {
      const converted = await convertLead(db, organizationId, settings, {
        emailRowId: row.id as string,
        threadId: msg.threadId ?? null,
        email,
        name,
        subject: msg.subject ?? "",
        body: stripQuoted(msg.body ?? ""),
        analysis,
      });
      if (converted.eventId) result.events++;
    } catch (e) {
      console.error("email lead conversion failed", e);
    }
  }

  return NextResponse.json(result);
}

async function convertLead(
  db: SupabaseClient,
  organizationId: string,
  settings: WhatsAppSettings | null,
  lead: {
    emailRowId: string;
    threadId: string | null;
    email: string | null;
    name: string | null;
    subject: string;
    body: string;
    analysis: ReturnType<typeof analyzeEmail>;
  },
) {
  // Si este hilo de correo ya generó un cliente o un evento, se enlaza al mismo
  // y no se vuelve a crear nada ni a avisar.
  if (lead.threadId) {
    const { data: previous } = await db
      .from("inbound_emails")
      .select("client_id, event_id")
      .eq("organization_id", organizationId)
      .eq("gmail_thread_id", lead.threadId)
      .neq("id", lead.emailRowId)
      .not("client_id", "is", null)
      .order("received_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (previous) {
      await db
        .from("inbound_emails")
        .update({ client_id: previous.client_id, event_id: previous.event_id, status: previous.event_id ? "converted" : "new" })
        .eq("id", lead.emailRowId);
      return { clientId: previous.client_id as string, eventId: null };
    }
  }

  const clientId = await findOrCreateClient(db, organizationId, lead.email, lead.name, lead.analysis.phone);

  const { analysis } = lead;
  let eventId: string | null = null;

  if (analysis.date) {
    const [start, endRaw] = analysis.timeRange ?? ["19:00", "23:00"];
    let endIso: string;
    if (endRaw <= start) {
      const [y, m, d] = analysis.date.split("-").map(Number);
      const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
      endIso = madridToIso(next, endRaw);
    } else {
      endIso = madridToIso(analysis.date, endRaw);
    }

    const notes = [
      `Solicitud recibida por email${lead.email ? ` (${lead.email})` : ""}.`,
      lead.subject ? `Asunto: ${lead.subject}` : null,
      analysis.timeRange ? null : "Horario por concretar (se ha puesto 19:00-23:00 provisional).",
      analysis.eventType ? null : "Tipo de evento por confirmar.",
      "",
      lead.body.slice(0, 1500),
    ].filter((v) => v !== null).join("\n");

    const label = analysis.eventTypeLabel ?? "Evento";
    const { data: event } = await db
      .from("events")
      .insert({
        organization_id: organizationId,
        client_id: clientId,
        event_type: analysis.eventType ?? "otro",
        name: `${label} · ${lead.name ?? lead.email ?? "Email"}`,
        status: "inquiry",
        source: "email",
        start_at: madridToIso(analysis.date, start),
        end_at: endIso,
        notes,
      })
      .select("id")
      .single();
    eventId = (event?.id as string | undefined) ?? null;
  }

  await db
    .from("inbound_emails")
    .update({ client_id: clientId, event_id: eventId, status: eventId ? "converted" : "new" })
    .eq("id", lead.emailRowId);

  if (eventId) {
    await syncEventToCalendar(db, eventId).catch(() => undefined);
    if (settings?.phone_number_id) {
      await requestAvailability(db, settings, eventId).catch(() => undefined);
    }
  }

  if (settings?.phone_number_id) {
    const who = lead.name ?? lead.email ?? "alguien";
    const what = analysis.eventTypeLabel ? analysis.eventTypeLabel.toLowerCase() : "evento";
    const when = analysis.date ? ` para el ${formatSpanishDate(analysis.date)}` : " (sin fecha clara)";
    await notifyResponsible(
      db,
      settings,
      `📧 Nueva petición por email de ${who}: ${what}${when}.\nAsunto: ${lead.subject || "(sin asunto)"}\nMírala en la app → Correos.`,
    ).catch(() => undefined);
  }

  return { clientId, eventId };
}

async function findOrCreateClient(
  db: SupabaseClient,
  organizationId: string,
  email: string | null,
  name: string | null,
  phone: string | null,
) {
  if (email) {
    const { data: existing } = await db
      .from("clients")
      .select("id, phone")
      .eq("organization_id", organizationId)
      .ilike("email", email)
      .limit(1)
      .maybeSingle();
    if (existing) {
      if (phone && !existing.phone) await db.from("clients").update({ phone }).eq("id", existing.id);
      return existing.id as string;
    }
  }
  const { data: created } = await db
    .from("clients")
    .insert({
      organization_id: organizationId,
      name: name ?? email ?? "Cliente por email",
      contact_name: name,
      email,
      phone,
      notes: "Creado a partir de un correo",
    })
    .select("id")
    .single();
  return (created?.id as string | undefined) ?? null;
}
