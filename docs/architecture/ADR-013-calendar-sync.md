# ADR-013 — Sincronización con Google Calendar

**Estado:** Aceptado
**Fecha:** 2026-12-16
**Módulo:** Calendar sync
**Depende de:** ADR-001, ADR-005, ADR-006, ADR-009, ADR-012

---

## Contexto

La banda usa un calendario de Google compartido. Cada bolo creado o editado en la app debe aparecer ahí sin copiarlo a mano, y los provisionales deben distinguirse de los confirmados.

## Decisión

1. **Una cuenta de servicio de Google para toda la app** (credenciales en variables de entorno del servidor) y **un calendario por organización** (`calendar_sync_settings.google_calendar_id`), que cada organización comparte con esa cuenta. No se guardan secretos en la base de datos y el diseño sigue siendo multi-organización.
2. **Sentido único (app → Google).** Lo que se cambie a mano en Google no vuelve a la app. Si alguien borra el evento en Google, la siguiente edición lo vuelve a crear.
3. **Qué se envía según el estado:**

| Estado | En Google Calendar |
|---|---|
| `confirmed`, `in_progress`, `completed` | Evento normal (color verde) |
| `tentative`, `draft` | "[PROVISIONAL] …", estado tentativo (color amarillo), si `include_tentative` |
| `inquiry`, `cancelled` | Se quita si estaba |

4. **Nunca bloquea al usuario:** si Google falla, el evento se guarda igual, el error queda en `events.calendar_sync_error` y la ficha lo muestra.
5. **Sin dependencias nuevas:** el token se firma con `node:crypto` (JWT RS256) y se usa la API REST.
6. **Permiso `calendar.manage_sync`** (owner y admin por defecto), sembrado por trigger propio del módulo.

## Puesta en marcha (una vez)

1. En Google Cloud Console: crear un proyecto, activar **Google Calendar API**, crear una **cuenta de servicio** y una clave JSON.
2. En `.env.local` (y en Vercel): `GOOGLE_SERVICE_ACCOUNT_EMAIL` = `client_email` del JSON; `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` = `private_key` del JSON, entre comillas, con los `\n` tal cual. Opcional: `NEXT_PUBLIC_APP_URL` para poner el enlace a la ficha en cada evento.
3. En Google Calendar: compartir el calendario de la banda con el email de la cuenta de servicio, permiso "Hacer cambios en eventos". Copiar el ID del calendario.
4. En la app: Configuración → Google Calendar → pegar el ID, activar y guardar (comprueba el acceso antes de guardar). Después, "Sincronizar todos los eventos ahora".

## Alternativas descartadas

- **OAuth con la cuenta de un miembro:** el calendario dependería de la sesión de una persona y habría que guardar tokens de refresco por usuario.
- **Sincronización bidireccional:** exige webhooks de Google y resolver conflictos. Se valorará si la banda edita a menudo desde Google.

## Registro de validación

2026-12-16 — Lógica de `lib/services/google-calendar.ts` probada contra una API de Google simulada: firma JWT verificada con la clave pública; borrador → crea "[PROVISIONAL]" tentativo; confirmado → actualiza; borrado a mano en Google → se recrea; cancelado y solicitud → se quita. **Pendiente:** prueba real con la cuenta de servicio de la banda.
