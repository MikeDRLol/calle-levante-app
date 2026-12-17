"use client";

import { useTransition } from "react";
import { setEmailStatus } from "@/app/(app)/correos/actions";

export function StatusButton({ id, ignored }: { id: string; ignored: boolean }) {
  const [isPending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(() => setEmailStatus(id, ignored ? "new" : "ignored"))}
      className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
    >
      {ignored ? "Recuperar" : "Archivar"}
    </button>
  );
}
