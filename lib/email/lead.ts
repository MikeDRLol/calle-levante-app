// Detecta si un correo es una petición de bolo y saca lo que pueda (tipo, fecha,
// horario, teléfono). Sin red ni BD: solo texto.
import { normalizePhone, parseSpanishDate, parseTimeRange } from "@/lib/whatsapp/parsing";

export type EmailAnalysis = {
  isLead: boolean;
  eventType: string | null;
  eventTypeLabel: string | null;
  date: string | null; // YYYY-MM-DD
  timeRange: [string, string] | null;
  phone: string | null;
};

const TYPE_RULES: { value: string; label: string; words: RegExp }[] = [
  { value: "boda", label: "Boda", words: /\b(boda|casamos|nos casamos|enlace|novios?|novias?|coctel|cocktail|ceremonia)\b/ },
  { value: "comunion", label: "Comunión", words: /\b(comunion|bautizo)\b/ },
  { value: "verbena", label: "Verbena", words: /\b(verbena|fiestas? (patronales|del pueblo|mayores)|comision de fiestas|falla)\b/ },
  { value: "concierto", label: "Concierto", words: /\b(concierto|festival|sala|bolo)\b/ },
  { value: "otro", label: "Evento de empresa", words: /\b(empresa|cena de navidad|aniversario|inauguracion|evento corporativo)\b/ },
];

const LEAD_WORDS =
  /\b(disponib\w*|presupuesto|precio|tarifa|contratar|actuar|actuacion|tocar|cantar|amenizar|musica en directo|os gustaria|estariais|podriais|informacion)\b/;

const IGNORE_SENDERS = /(no-?reply|noreply|mailer-daemon|notifications?@|newsletter|facebookmail|instagram\.com|google\.com|accounts\.)/i;

function plain(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Quita lo citado de correos anteriores ("> ..." y "El ... escribió:"). */
export function stripQuoted(body: string) {
  const lines = body.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    if (/^\s*>/.test(line)) break;
    if (/^(El|On) .{5,120}(escribi[oó]|wrote):\s*$/i.test(line.trim())) break;
    if (/^-{2,}\s*(Mensaje original|Original Message)/i.test(line.trim())) break;
    out.push(line);
  }
  return out.join("\n").trim();
}

function findDate(text: string, today: Date): string | null {
  const t = plain(text);
  const wordDates = t.match(/\b\d{1,2}\s*(?:de\s+)?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+|del\s+)?\d{4})?/g) ?? [];
  for (const candidate of wordDates) {
    const d = parseSpanishDate(candidate, today);
    if (d) return d;
  }
  const numericDates = t.match(/\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/g) ?? [];
  for (const candidate of numericDates) {
    const d = parseSpanishDate(candidate, today);
    if (d) return d;
  }
  return null;
}

function findPhone(text: string): string | null {
  const m = text.match(/(?:\+|00)?\d[\d\s.-]{7,15}\d/g) ?? [];
  for (const raw of m) {
    const phone = normalizePhone(raw);
    if (phone && /^34[6789]\d{8}$/.test(phone)) return `+${phone}`;
  }
  return null;
}

function findTimes(text: string): [string, string] | null {
  const t = plain(text);
  const m = t.match(/\b(?:de|desde)\s+(?:las\s+)?\d{1,2}(?:[:.h]\d{2})?\s*h?\s*(?:a|hasta)\s+(?:las\s+)?\d{1,2}(?:[:.h]\d{2})?\s*h?\b/);
  return m ? parseTimeRange(m[0]) : null;
}

export function analyzeEmail(
  fromEmail: string | null,
  subject: string | null,
  body: string | null,
  today = new Date(),
): EmailAnalysis {
  const own = stripQuoted(body ?? "");
  const text = `${subject ?? ""}\n${own}`;
  const t = plain(text);

  const type = TYPE_RULES.find((r) => r.words.test(t)) ?? null;
  const ignored = fromEmail ? IGNORE_SENDERS.test(fromEmail) : false;
  const isLead = !ignored && (LEAD_WORDS.test(t) || Boolean(type && type.value !== "concierto"));

  return {
    isLead,
    eventType: type?.value ?? null,
    eventTypeLabel: type?.label ?? null,
    date: isLead ? findDate(text, today) : null,
    timeRange: isLead ? findTimes(own) : null,
    phone: isLead ? findPhone(own) : null,
  };
}
