"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Los correos estándar de Supabase (invitación, recuperar contraseña) devuelven
 * la sesión en el fragmento de la URL (#access_token=…&type=invite). El fragmento
 * no llega al servidor, así que se lee aquí, se guarda la sesión y se lleva al
 * usuario a elegir contraseña.
 */
export function InviteHandler() {
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    const type = hash.get("type");
    const errorDescription = hash.get("error_description");

    if (errorDescription) {
      void Promise.resolve().then(() => setStatus("error"));
      return;
    }
    if (!accessToken || !refreshToken || !["invite", "recovery", "signup", "magiclink"].includes(type ?? "")) {
      return;
    }

    const supabase = createClient();
    void Promise.resolve()
      .then(() => {
        setStatus("working");
        return supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      })
      .then(({ error }) => {
        // Quita los tokens de la barra de direcciones en cualquier caso
        window.history.replaceState(null, "", window.location.pathname);
        if (error) {
          setStatus("error");
          return;
        }
        window.location.replace(type === "magiclink" ? "/" : "/cuenta/contrasena");
      });
  }, []);

  if (status === "working") {
    return <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">Abriendo tu invitación…</p>;
  }
  if (status === "error") {
    return (
      <p className="mb-4 text-sm text-red-600 dark:text-red-400">
        El enlace ha caducado o ya se usó. Pide que te envíen una invitación nueva.
      </p>
    );
  }
  return null;
}
