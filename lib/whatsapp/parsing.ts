// Utilidades puras (sin red ni BD) para entender lo que escribe el cliente.

const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7,
  agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

function isValidDate(y: number, m: number, d: number) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Entiende "12/06/2027", "12-6-27", "12/06" y "12 de junio (de 2027)".
 * Sin año: la próxima vez que llegue esa fecha. Devuelve YYYY-MM-DD o null.
 * Rechaza fechas pasadas.
 */
export function parseSpanishDate(input: string, today: Date): string | null {
  const text = input.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  let day: number | undefined;
  let month: number | undefined;
  let year: number | undefined;

  const numeric = text.match(/\b(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\b/);
  if (numeric) {
    day = Number(numeric[1]);
    month = Number(numeric[2]);
    if (numeric[3]) year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
  } else {
    const words = text.match(/\b(\d{1,2})\s*(?:de\s+)?([a-z]+)(?:\s+(?:de\s+|del\s+)?(\d{4}))?/);
    if (words && MONTHS[words[2]]) {
      day = Number(words[1]);
      month = MONTHS[words[2]];
      if (words[3]) year = Number(words[3]);
    }
  }

  if (!day || !month) return null;

  const todayY = today.getFullYear();
  const todayStr = `${todayY}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  if (!year) {
    year = todayY;
    if (`${year}-${pad(month)}-${pad(day)}` < todayStr) year += 1;
  }

  if (!isValidDate(year, month, day)) return null;
  const result = `${year}-${pad(month)}-${pad(day)}`;
  return result < todayStr ? null : result;
}

/** "18:00 a 23:30", "de 18 a 23", "19h-2h". Devuelve [inicio, fin] en HH:MM o null. */
export function parseTimeRange(input: string): [string, string] | null {
  const matches = [...input.toLowerCase().matchAll(/\b(\d{1,2})(?:[:.h](\d{2}))?\s*h?\b/g)]
    .map((m) => [Number(m[1]), m[2] ? Number(m[2]) : 0] as const)
    .filter(([h, min]) => h <= 24 && min < 60);
  if (matches.length < 2) return null;
  const fmt = ([h, min]: readonly [number, number]) => `${pad(h % 24)}:${pad(min)}`;
  return [fmt(matches[0]), fmt(matches[1])];
}

/** Teléfono a formato wa_id (solo dígitos con prefijo). España por defecto. */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 9 && /^[6789]/.test(digits)) digits = `34${digits}`;
  return digits.length >= 10 ? digits : null;
}

export function isValidEmail(input: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
}

/** "2027-06-12" → "sábado 12 de junio de 2027" */
export function formatSpanishDate(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Convierte fecha local de Madrid + hora a ISO con zona correcta (verano/invierno). */
export function madridToIso(isoDate: string, time: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offsetMinutes = (instant: number) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid",
      hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date(instant));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
    return (asUtc - instant) / 60000;
  };
  return new Date(guess - offsetMinutes(guess) * 60000).toISOString();
}
