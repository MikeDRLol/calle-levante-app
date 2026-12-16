"use client";

import { useActionState } from "react";
import { setPassword, type PasswordState } from "@/app/cuenta/contrasena/actions";

const inputClass =
  "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50";

export function PasswordForm() {
  const [state, formAction, pending] = useActionState(setPassword, null as PasswordState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Nueva contraseña
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="repeat" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Repítela
        </label>
        <input id="repeat" name="repeat" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
      </div>
      {state?.error ? <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        {pending ? "Guardando..." : "Guardar y entrar"}
      </button>
    </form>
  );
}
