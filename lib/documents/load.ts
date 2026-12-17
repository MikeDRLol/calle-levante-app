import { createClient } from "@/lib/supabase/server";
import { EVENT_TYPES } from "@/lib/events/constants";

export type DocBreakdown = {
  matched?: boolean;
  rule_name?: string;
  base_amount?: number;
  duration_hours?: number;
  extra_hours?: number;
  extra_hours_amount?: number;
  km_charged?: number;
  travel_amount?: number;
  extras?: { name: string; unit: string; quantity: number; amount: number }[];
  total?: number;
};

export type DocData = {
  org: {
    name: string;
    legal_name: string | null;
    tax_id: string | null;
    address: string | null;
    contact_email: string | null;
    contact_phone: string | null;
    iban: string | null;
    deposit_percent: number;
    contract_terms: string | null;
  };
  event: {
    id: string;
    name: string;
    event_type: string;
    typeLabel: string;
    start_at: string;
    end_at: string;
    venue_name: string | null;
    venue_address: string | null;
    performance_format: string | null;
    price: number | null;
    breakdown: DocBreakdown | null;
  };
  client: {
    name: string;
    contact_name: string | null;
    phone: string | null;
    email: string | null;
    tax_id: string | null;
    billing_address: string | null;
  } | null;
  paid: number;
};

export async function loadDocData(eventId: string): Promise<DocData | null> {
  const supabase = await createClient();
  const { data: e } = await supabase
    .from("events")
    .select(
      "id, name, event_type, start_at, end_at, venue_name, venue_address, performance_format, total_amount, quoted_amount, quote_breakdown, organization_id, clients(name, contact_name, phone, email, tax_id, billing_address), event_payments(amount)",
    )
    .eq("id", eventId)
    .maybeSingle();
  if (!e) return null;

  const { data: org } = await supabase
    .from("organizations")
    .select("name, legal_name, tax_id, address, contact_email, contact_phone, iban, deposit_percent, contract_terms")
    .eq("id", e.organization_id)
    .single();
  if (!org) return null;

  const price = e.total_amount ?? e.quoted_amount ?? null;
  const payments = (e.event_payments as unknown as { amount: number }[] | null) ?? [];

  return {
    org: { ...(org as DocData["org"]), deposit_percent: Number(org.deposit_percent ?? 30) },
    event: {
      id: e.id as string,
      name: e.name as string,
      event_type: e.event_type as string,
      typeLabel: EVENT_TYPES.find((t) => t.value === e.event_type)?.label ?? (e.event_type as string),
      start_at: e.start_at as string,
      end_at: e.end_at as string,
      venue_name: e.venue_name as string | null,
      venue_address: e.venue_address as string | null,
      performance_format: e.performance_format as string | null,
      price: price === null ? null : Number(price),
      breakdown: (e.quote_breakdown as DocBreakdown | null) ?? null,
    },
    client: (e.clients as unknown as DocData["client"]) ?? null,
    paid: payments.reduce((s, p) => s + Number(p.amount), 0),
  };
}

export const docDate = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Madrid",
});
export const docShortDate = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Madrid",
});
export const docTime = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});
