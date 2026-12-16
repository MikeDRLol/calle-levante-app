"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { Bot, Send, UserRound } from "lucide-react";
import {
  markConversationRead,
  sendTeamReply,
  setConversationMode,
  type ReplyState,
} from "@/app/(app)/conversaciones/actions";

export function ModeToggle({ conversationId, mode }: { conversationId: string; mode: "bot" | "human" }) {
  const [pending, start] = useTransition();
  const isBot = mode === "bot";
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => setConversationMode(conversationId, isBot ? "human" : "bot"))}
      className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      {isBot ? <UserRound className="size-4" aria-hidden /> : <Bot className="size-4" aria-hidden />}
      {isBot ? "Contestar yo (parar el bot)" : "Devolver al bot"}
    </button>
  );
}

export function MarkRead({ conversationId, unread }: { conversationId: string; unread: number }) {
  useEffect(() => {
    if (unread > 0) void markConversationRead(conversationId);
  }, [conversationId, unread]);
  return null;
}

export function ReplyForm({ conversationId, canSend }: { conversationId: string; canSend: boolean }) {
  const action = sendTeamReply.bind(null, conversationId);
  const [state, formAction, pending] = useActionState(action, null as ReplyState);
  const formRef = useRef<HTMLFormElement>(null);
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending && !state?.error) formRef.current?.reset();
    wasPending.current = pending;
  }, [pending, state]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex gap-2">
        <textarea
          name="text"
          rows={2}
          required
          disabled={!canSend}
          placeholder={canSend ? "Escribe como la banda…" : "Configura WhatsApp para poder responder desde aquí"}
          className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
        />
        <button
          type="submit"
          disabled={pending || !canSend}
          aria-label="Enviar"
          className="self-end rounded-lg bg-zinc-900 p-2.5 text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
        >
          <Send className="size-4" aria-hidden />
        </button>
      </div>
      {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}
    </form>
  );
}
