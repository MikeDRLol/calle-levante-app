# ADR-014 — WhatsApp: bot guiado para clientes y consulta de disponibilidad a la banda

**Estado:** Aceptado
**Fecha:** 2026-12-16
**Módulo:** WhatsApp (canal de clientes)
**Depende de:** ADR-001, ADR-005, ADR-006, ADR-009, ADR-013

---

## Contexto

Los clientes escriben al WhatsApp Business del grupo para pedir información y fechas. Hoy se contesta a mano y la disponibilidad se pregunta en el grupo de la banda. La banda quiere que el primer contacto se automatice sin perder el control: **cada bolo tiene su propio precio** y lo decide la banda, nunca un bot.

## Decisión

1. **Bot guiado, sin IA de pago.** Máquina de estados en `lib/whatsapp/bot.ts` (lógica pura, probada sin red): tipo de evento → fecha (comprueba la agenda) → lugar → horario → nombre → email → resumen → solicitud. Coste cero por mensaje de cliente (conversaciones de servicio). La capa está aislada para poder sustituir el paso de "entender el texto" por un modelo de IA más adelante sin tocar el resto.
2. **Reglas fijas del bot:** nunca da precios (contesta que cada evento tiene su presupuesto), nunca confirma un bolo, y en cualquier paso el cliente puede pedir "hablar con una persona" → la conversación pasa a `mode = 'human'` y se avisa al responsable.
3. **La solicitud es un evento con `status = 'inquiry'` y `source = 'whatsapp'`**, con cliente creado o reutilizado por teléfono. `inquiry` no ocupa Google Calendar (ADR-013).
4. **Disponibilidad por privado, no en el grupo.** La API de grupos de Meta exige cuenta oficial verificada y solo sirve para grupos creados por la API (máx. 8). Se escribe a cada músico de `availability_recipients` con botones *Puedo / No puedo / Lo miro* (payload `avail:<request_id>:<answer>`). Cuando contestan todos, el responsable recibe el recuento.
5. **Fuera de la ventana de 24 h** WhatsApp solo permite plantillas aprobadas. Si `whatsapp_settings.availability_template` tiene nombre, la consulta se envía con esa plantilla (4 variables: músico, bolo, cuándo, dónde; 3 botones de respuesta rápida). Sin plantilla, se envían botones normales, que solo llegan si el músico escribió al número en las últimas 24 h.
6. **Presupuesto desde el panel:** la banda escribe importe y nota en la ficha del bolo → se envía al cliente, se guarda en `total_amount`, el bolo pasa a `tentative` (bloquea la fecha en el calendario) y la conversación pasa a manos de la banda.
7. **Webhook sin sesión:** `/api/whatsapp/webhook` es pública en el middleware y la protege la firma `X-Hub-Signature-256` (HMAC con el app secret). Usa `SUPABASE_SERVICE_ROLE_KEY` (salta RLS), así que **cada consulta filtra por la organización dueña del `phone_number_id`**. Los mensajes de Meta se guardan con índice único por `external_message_id`: un reintento de Meta no genera respuestas duplicadas.
8. **Coexistencia:** el número sigue en la app WhatsApp Business del móvil; la API se conecta encima (coexistence). Lo que la banda escribe desde el móvil es gratis y no pasa por el bot.
9. **Permiso** `whatsapp.manage` (owner y admin) para cambiar ajustes y destinatarios; ver conversaciones, cualquier miembro.

## Variables de entorno (servidor)

| Variable | De dónde sale |
|---|---|
| `WHATSAPP_ACCESS_TOKEN` | Meta Business → Usuarios del sistema → token permanente con `whatsapp_business_messaging` |
| `WHATSAPP_APP_SECRET` | developers.facebook.com → la app → Configuración → Básica |
| `WHATSAPP_VERIFY_TOKEN` | Texto aleatorio que se pone igual en Meta al configurar el webhook |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → service_role |
| `WHATSAPP_GRAPH_VERSION` | Opcional, por defecto `v23.0` |

## Alternativas descartadas

- **Bot con IA desde el primer día:** coste por mensaje y riesgo de que invente precios o condiciones. Se deja preparado para más adelante.
- **Encuesta en el grupo de WhatsApp de la banda:** no lo permite la API sin cuenta oficial verificada.
- **Plataforma de terceros (Wati, Respond.io…):** cuota mensual y los datos fuera del ERP.

## Registro de validación

2026-12-16 — `00010_whatsapp.sql` aplicada en PostgreSQL local sobre 00001…00009; `whatsapp-schema-tests.sql`: 7 tests OK (unicidad de conversación, de mensaje de Meta, de consulta por músico y de número por organización; RLS real con técnico y propietario). Bot: 27 comprobaciones OK (fechas en español, horarios que cruzan medianoche, horario de verano/invierno de Madrid, fecha ocupada, preguntas de precio sin cifras, paso a persona, límites de botones). **Pendiente:** prueba real con Meta.
