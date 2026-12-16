# ADR-012 — Tarifas y presupuesto orientativo

**Estado:** Aceptado
**Fecha:** 2026-12-16
**Módulo:** Pricing
**Depende de:** ADR-001, ADR-005, ADR-006, ADR-009, ADR-011

---

## Contexto

El asistente de WhatsApp/Instagram (fase siguiente del plan) necesita poder dar un precio orientativo a la banda para que lo apruebe. Hoy el precio de cada bolo se escribe a mano en `events.total_amount` y no hay ningún sitio donde viva la tarifa. Además, hacen falta dos estados nuevos del bolo antes de confirmarse: la solicitud recién llegada y la fecha apartada mientras se negocia.

## Decisión

1. **Las tarifas son datos** (regla 6 de CLAUDE.md): tabla `price_rules` con filtros opcionales (`event_type`, `performance_format`, `season_months`) y los importes (base, horas incluidas y hora extra, €/km, km incluidos, ida y vuelta). `price_extras` para conceptos sueltos (fijos o por hora) y `event_price_extras` para los marcados en cada evento.
2. **Elección de tarifa:** la regla activa más específica (cuenta de filtros no nulos), luego mayor `priority`, luego la más antigua. Sin regla que encaje → `matched=false`, nunca un precio inventado.
3. **`fn_calculate_event_quote(event_id)` solo lee** y devuelve el desglose en `jsonb`. Es `SECURITY INVOKER`, así que respeta RLS. La Server Action guarda el resultado en `events.quoted_amount` / `quote_breakdown` / `quoted_at`. **Nunca toca `total_amount`**: copiarlo es un clic explícito de una persona ("Usar como importe acordado").
4. **Estados nuevos en `events.status`:** `inquiry` (Solicitud) y `tentative` (Provisional), además de los existentes.
5. **Permisos:** leer, cualquier miembro; escribir tarifas y extras, `pricing.manage` (owner, admin y manager por defecto). La siembra de esta clave vive en un trigger propio del módulo (`fn_seed_pricing_permissions`), no en `fn_seed_default_permissions` del Core (ADR-005).

## Alternativas descartadas

- **Fórmula en TypeScript:** viola la regla 6 y obliga a desplegar para cambiar un precio.
- **Motor de reglas genérico con condiciones arbitrarias:** innecesario hoy; tres filtros cubren tipo, formato y temporada. Si aparece otra dimensión (día de la semana, ciudad), se añade una columna.
- **Que el cálculo escriba directamente el importe acordado:** el precio final siempre lo decide una persona.

## Consecuencias

- El asistente de IA podrá llamar a `fn_calculate_event_quote` como herramienta y proponer el precio, sin poder fijarlo.
- `quote_breakdown` guarda el nombre de la tarifa usada: si luego se borra o cambia la tarifa, el presupuesto ya calculado no cambia.

## Registro de validación

2026-12-16 — `00001`…`00009` aplicadas en orden sobre PostgreSQL 16 local (con `auth.users`/`auth.uid()` simulados) y `pricing-schema-tests.sql` ejecutado: 9 tests OK, incluidos TEST 8 y 9 con `SET ROLE authenticated` (RLS real). **Pendiente:** repetirlo contra el proyecto Supabase remoto al aplicar la migración.
