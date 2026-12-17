import type { OutgoingMessage } from "./client";
import { formatSpanishDate, isValidEmail, parseSpanishDate, parseTimeRange } from "./parsing";

/**
 * Bot guiado de WhatsApp para clientes (ADR-014). Lógica PURA: recibe el
 * estado de la conversación y el mensaje, y devuelve el nuevo estado, las
 * respuestas y las acciones que el servicio debe ejecutar. No sabe nada de
 * Supabase ni de Meta, así que se prueba sin red.
 *
 * Reglas de negocio:
 *  - Nunca da precios: cada bolo tiene el suyo y lo decide la banda.
 *  - Nunca confirma un bolo: crea una solicitud y la banda decide.
 *  - En cualquier momento el cliente puede pedir hablar con una persona.
 */

export type BotState =
  | "start"
  | "ask_type"
  | "ask_date"
  | "date_busy"
  | "ask_place"
  | "ask_time"
  | "ask_name"
  | "ask_email"
  | "confirm"
  | "done";

export type Collected = {
  event_type?: string;
  event_type_label?: string;
  date?: string;
  place?: string;
  time_start?: string;
  time_end?: string;
  name?: string;
  email?: string;
  date_busy_ack?: boolean;
};

export type BotInput = { kind: "text"; text: string } | { kind: "reply"; id: string; title?: string };

export type BotContext = {
  today: Date;
  bandName: string;
  dossierUrl?: string | null;
  isDateBusy: (isoDate: string) => Promise<boolean>;
};

export type BotAction = "create_inquiry" | "handoff";

export type BotResult = {
  state: BotState;
  collected: Collected;
  replies: OutgoingMessage[];
  actions: BotAction[];
};

export const EVENT_TYPE_OPTIONS = [
  { id: "type:boda", value: "boda", title: "Boda" },
  { id: "type:empresa", value: "otro", title: "Evento de empresa" },
  { id: "type:fiestas", value: "verbena", title: "Fiestas / verbena" },
  { id: "type:concierto", value: "concierto", title: "Concierto / sala" },
  { id: "type:comunion", value: "comunion", title: "Comunión / familiar" },
  { id: "type:otro", value: "otro", title: "Otro" },
];

const HUMAN_WORDS = /\b(persona|humano|alguien|hablar con|llamad|llamame|llámame|telefono|teléfono)\b/i;
const PRICE_WORDS = /\b(precio|precios|cu[aá]nto|cuesta|tarifa|presupuesto|cach[eé])\b/i;
const RESTART_WORDS = /^(empezar|reiniciar|nueva consulta|men[uú])$/i;

const askType = (intro?: string): OutgoingMessage => ({
  type: "list",
  text: `${intro ? `${intro}\n\n` : ""}¿Qué tipo de evento es?`,
  button: "Elegir tipo",
  rows: EVENT_TYPE_OPTIONS.map((o) => ({ id: o.id, title: o.title })),
});

/** Primera reacción cercana según el tipo de evento (de tú a tú). */
const EVENT_TYPE_REACTION: Record<string, string> = {
  "type:boda": "¡Enhorabuena por la boda! 💍🥂 Qué ilusión que estéis pensando en nosotros para un día tan especial.",
  "type:empresa": "¡Qué buen plan! Nos encanta ponerle música a los eventos de empresa. 🎷",
  "type:fiestas": "¡Fiestas! 🎉 Eso es lo nuestro, vamos a darlo todo.",
  "type:concierto": "¡Genial! Tocar en directo es lo que más nos gusta. 🎸",
  "type:comunion": "¡Enhorabuena por la celebración! 🥳 Las fiestas en familia siempre son especiales.",
  "type:otro": "¡Genial! Seguro que lo pasamos en grande.",
};

const askDate: OutgoingMessage = {
  type: "text",
  text: "¿Qué día es? 📅 Escríbelo como te venga mejor, por ejemplo 12/06/2027 o 12 de junio.",
};

const askPlace: OutgoingMessage = {
  type: "text",
  text: "¿Y dónde lo celebráis? Dime la ciudad y, si ya lo tenéis, el sitio (finca, sala, restaurante…).",
};

const askTime: OutgoingMessage = {
  type: "buttons",
  text: "¿Sabes más o menos a qué hora tocaríamos? Por ejemplo «de 19:00 a 23:00». Si aún no lo sabes, no pasa nada.",
  buttons: [{ id: "time:unknown", title: "Aún no lo sé" }],
};

const askName: OutgoingMessage = { type: "text", text: "¡Genial! ¿Y cómo te llamas? 😊" };

const askEmail: OutgoingMessage = {
  type: "buttons",
  text: "¿Nos dejas un email para mandarte el presupuesto por escrito? Si lo prefieres, seguimos por aquí.",
  buttons: [{ id: "email:skip", title: "Mejor por WhatsApp" }],
};

const priceAnswer: OutgoingMessage = {
  type: "text",
  text: "Cada evento es un mundo y le preparamos un presupuesto a medida (depende del formato, la fecha, el sitio y las horas). En cuanto tengamos tus datos, te lo pasamos nosotros personalmente. 😉",
};

function summary(c: Collected) {
  const lines = [
    `• Evento: ${c.event_type_label ?? "—"}`,
    `• Fecha: ${c.date ? formatSpanishDate(c.date) : "—"}`,
    `• Lugar: ${c.place ?? "—"}`,
    `• Horario: ${c.time_start ? `${c.time_start} a ${c.time_end}` : "por concretar"}`,
    `• Nombre: ${c.name ?? "—"}`,
  ];
  if (c.email) lines.push(`• Email: ${c.email}`);
  return lines.join("\n");
}

function confirmMessage(c: Collected): OutgoingMessage {
  return {
    type: "buttons",
    text: `${c.name ? `Perfecto, ${c.name}. ` : ""}Te resumo lo que me has contado:\n\n${summary(c)}\n\n¿Está todo bien?`,
    buttons: [
      { id: "confirm:yes", title: "Sí, enviar" },
      { id: "confirm:restart", title: "Empezar de nuevo" },
      { id: "human", title: "Hablar con alguien" },
    ],
  };
}

export async function handleClientMessage(
  state: BotState,
  collected: Collected,
  input: BotInput,
  ctx: BotContext,
): Promise<BotResult> {
  const text = input.kind === "text" ? input.text.trim() : "";
  const replyId = input.kind === "reply" ? input.id : "";
  const result = (
    nextState: BotState,
    nextCollected: Collected,
    replies: OutgoingMessage[],
    actions: BotAction[] = [],
  ): BotResult => ({ state: nextState, collected: nextCollected, replies, actions });

  // --- Atajos válidos en cualquier paso ---
  if (replyId === "human" || (text && HUMAN_WORDS.test(text))) {
    return result(state, collected, [
      { type: "text", text: "¡Claro que sí! Aviso a la banda y uno de nosotros te escribe por aquí en cuanto pueda. Gracias por contar con nosotros 🙌" },
    ], ["handoff"]);
  }

  if (replyId === "confirm:restart" || replyId === "restart" || RESTART_WORDS.test(text)) {
    return result("ask_type", {}, [askType("¡Sin problema! Empezamos de nuevo.")]);
  }

  if (text && PRICE_WORDS.test(text) && state !== "start") {
    // Contesta y repite la pregunta pendiente.
    const pending = await handleClientMessage(state, collected, { kind: "text", text: "" }, ctx);
    return result(pending.state, pending.collected, [priceAnswer, ...pending.replies]);
  }

  switch (state) {
    case "start": {
      const intro =
        `¡Hola! 👋 Somos ${ctx.bandName}. Muchísimas gracias por escribirnos y por pensar en nosotros 🙏\n\nTe hago unas preguntas rápidas (es un minuto) y enseguida te decimos si estamos libres y te pasamos presupuesto.` +
        (ctx.dossierUrl ? `\n\nAquí tienes nuestro dossier: ${ctx.dossierUrl}` : "");
      const replies: OutgoingMessage[] = [askType(intro)];
      if (text && PRICE_WORDS.test(text)) replies.splice(1, 0, priceAnswer);
      return result("ask_type", {}, replies);
    }

    case "ask_type": {
      const option = EVENT_TYPE_OPTIONS.find(
        (o) => o.id === replyId || (text && o.title.toLowerCase().startsWith(text.toLowerCase().slice(0, 4))),
      );
      if (!option) return result("ask_type", collected, [askType()]);
      return result("ask_date", { ...collected, event_type: option.value, event_type_label: option.title }, [
        { type: "text", text: EVENT_TYPE_REACTION[option.id] ?? "¡Genial! Cuéntame un poco más." },
        askDate,
      ]);
    }

    case "ask_date": {
      if (!text) return result("ask_date", collected, [askDate]);
      const date = parseSpanishDate(text, ctx.today);
      if (!date) {
        return result("ask_date", collected, [
          { type: "text", text: "Uy, no he pillado la fecha (o ya ha pasado). ¿Me la pones así: 12/06/2027?" },
        ]);
      }
      const next = { ...collected, date, date_busy_ack: false };
      if (await ctx.isDateBusy(date)) {
        return result("date_busy", next, [{
          type: "buttons",
          text: `Para el ${formatSpanishDate(date)} ya tenemos un compromiso en la agenda. ¿Lo consultamos igualmente con la banda o prefieres otra fecha?`,
          buttons: [
            { id: "busy:ask", title: "Consultadlo igual" },
            { id: "busy:other", title: "Otra fecha" },
          ],
        }]);
      }
      return result("ask_place", next, [
        { type: "text", text: `¡Apuntado el ${formatSpanishDate(date)}! ✍️` },
        askPlace,
      ]);
    }

    case "date_busy": {
      if (replyId === "busy:other") return result("ask_date", { ...collected, date: undefined }, [askDate]);
      if (replyId === "busy:ask") return result("ask_place", { ...collected, date_busy_ack: true }, [askPlace]);
      return result("date_busy", collected, [{
        type: "buttons",
        text: "¿Lo consultamos igualmente o prefieres otra fecha?",
        buttons: [
          { id: "busy:ask", title: "Consultadlo igual" },
          { id: "busy:other", title: "Otra fecha" },
        ],
      }]);
    }

    case "ask_place": {
      if (text.length < 2) return result("ask_place", collected, [askPlace]);
      return result("ask_time", { ...collected, place: text.slice(0, 200) }, [askTime]);
    }

    case "ask_time": {
      if (replyId === "time:unknown") return result("ask_name", collected, [askName]);
      if (!text) return result("ask_time", collected, [askTime]);
      const range = parseTimeRange(text);
      if (!range) {
        return result("ask_time", collected, [{
          type: "buttons",
          text: "Perdona, no he pillado el horario. ¿Me lo escribes así: «de 19:00 a 23:00»?",
          buttons: [{ id: "time:unknown", title: "Aún no lo sé" }],
        }]);
      }
      return result("ask_name", { ...collected, time_start: range[0], time_end: range[1] }, [askName]);
    }

    case "ask_name": {
      if (text.length < 2) return result("ask_name", collected, [askName]);
      return result("ask_email", { ...collected, name: text.slice(0, 120) }, [
        { type: "text", text: `¡Encantados, ${text.slice(0, 40)}! 🤝` },
        askEmail,
      ]);
    }

    case "ask_email": {
      if (replyId === "email:skip") return result("confirm", collected, [confirmMessage(collected)]);
      if (!text) return result("ask_email", collected, [askEmail]);
      if (!isValidEmail(text)) {
        return result("ask_email", collected, [{
          type: "buttons",
          text: "Creo que a ese email le falta algo. ¿Lo revisas?",
          buttons: [{ id: "email:skip", title: "Mejor por WhatsApp" }],
        }]);
      }
      const next = { ...collected, email: text.trim().toLowerCase() };
      return result("confirm", next, [confirmMessage(next)]);
    }

    case "confirm": {
      if (replyId === "confirm:yes" || /^(s[ií]|ok|vale|perfecto|correcto)\b/i.test(text)) {
        return result("done", collected, [{
          type: "text",
          text: `¡Hecho${collected.name ? `, ${collected.name}` : ""}! Muchísimas gracias por contar con nosotros 🙏 Ahora lo hablamos con toda la banda y te escribimos por aquí con la disponibilidad y el presupuesto lo antes posible. 🎶`,
        }], ["create_inquiry"]);
      }
      return result("confirm", collected, [confirmMessage(collected)]);
    }

    case "done":
    default: {
      return result("done", collected, [{
        type: "buttons",
        text: "Tu consulta ya está con la banda y te escribimos muy pronto. ¡Gracias de nuevo por contar con nosotros! ¿Necesitas algo más?",
        buttons: [
          { id: "human", title: "Hablar con alguien" },
          { id: "restart", title: "Nueva consulta" },
        ],
      }]);
    }
  }
}

/** Respuesta de un músico a la consulta de disponibilidad: "avail:<requestId>:yes|no|maybe". */
export function parseAvailabilityPayload(payload: string) {
  const match = payload.match(/^avail:([0-9a-f-]{36}):(yes|no|maybe)$/);
  return match ? { requestId: match[1], answer: match[2] as "yes" | "no" | "maybe" } : null;
}
