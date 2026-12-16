// Fuente única de tipos y estados de evento para la UI y las Server Actions.
// La BD valida los estados con events_status_check (migración 00008).

export const EVENT_TYPES = [
  { value: "boda", label: "Boda" },
  { value: "concierto", label: "Concierto" },
  { value: "dj", label: "DJ" },
  { value: "verbena", label: "Verbena" },
  { value: "comunion", label: "Comunión" },
  { value: "otro", label: "Otro" },
] as const;

export const EVENT_STATUSES = [
  { value: "inquiry", label: "Solicitud" },
  { value: "tentative", label: "Provisional" },
  { value: "draft", label: "Borrador" },
  { value: "confirmed", label: "Confirmado" },
  { value: "in_progress", label: "En curso" },
  { value: "completed", label: "Completado" },
  { value: "cancelled", label: "Cancelado" },
] as const;

export const EVENT_STATUS_VALUES: string[] = EVENT_STATUSES.map((s) => s.value);

export const EVENT_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  EVENT_TYPES.map((t) => [t.value, t.label]),
);

export const MONTH_LABELS = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
] as const;
