-- =========================================================
-- PRICING (Tarifas) + estados de solicitud — v0.1
-- Implementa ADR-012. Requiere 00001 (Core), 00002 (Events) y 00006 aplicados.
-- Copia ejecutable de docs/architecture/pricing-schema.sql.
--
-- Reglas del proyecto que respeta:
--  - Toda tabla lleva organization_id + RLS (ADR-001).
--  - Las tarifas son DATOS, no números en TypeScript (regla 6 de CLAUDE.md).
--  - Los permisos se consultan con fn_user_has_permission (ADR-006).
--  - No toca el Core: la siembra de permisos de este módulo vive aquí,
--    en un trigger propio, no en fn_seed_default_permissions.
-- =========================================================

-- =========================================================
-- 1. ESTADOS NUEVOS EN EVENTS
--    inquiry   = solicitud recibida, aún sin decidir (no bloquea calendario)
--    tentative = provisional: fecha apartada mientras se negocia
-- =========================================================

alter table events drop constraint if exists events_status_check;
alter table events add constraint events_status_check check (
  status in ('inquiry','tentative','draft','confirmed','in_progress','completed','cancelled')
);

alter table events
  add column performance_format text,
  add column distance_km numeric(7,1) check (distance_km is null or distance_km >= 0),
  add column quoted_amount numeric(10,2),
  add column quote_breakdown jsonb,
  add column quoted_at timestamptz;

-- =========================================================
-- 2. TARIFAS
-- =========================================================

create table price_rules (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,

  -- Filtros: null = "cualquiera". La regla más específica gana.
  event_type text,
  performance_format text,
  season_months smallint[] check (
    season_months is null
    or season_months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]
  ),

  base_amount numeric(10,2) not null check (base_amount >= 0),
  included_hours numeric(4,1) check (included_hours is null or included_hours >= 0), -- null = sin límite de horas
  extra_hour_amount numeric(10,2) not null default 0 check (extra_hour_amount >= 0),
  price_per_km numeric(6,2) not null default 0 check (price_per_km >= 0),
  free_km numeric(7,1) not null default 0 check (free_km >= 0),
  round_trip boolean not null default true,

  priority integer not null default 0,
  is_active boolean not null default true,
  notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_price_rules_org on price_rules(organization_id, is_active);

create table price_extras (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  amount numeric(10,2) not null check (amount >= 0),
  unit text not null default 'fixed' check (unit in ('fixed','per_hour')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index idx_price_extras_org on price_extras(organization_id);

create table event_price_extras (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  price_extra_id uuid not null references price_extras(id) on delete cascade,
  quantity numeric(6,2) not null default 1 check (quantity > 0),
  unique (event_id, price_extra_id)
);

create index idx_event_price_extras_event on event_price_extras(event_id);

-- =========================================================
-- 3. RLS
--    Leer: cualquier miembro de la organización.
--    Escribir tarifas y extras: solo con 'pricing.manage'.
--    Elegir extras de un evento: cualquier miembro (igual que editar el evento).
-- =========================================================

alter table price_rules enable row level security;
alter table price_extras enable row level security;
alter table event_price_extras enable row level security;

create policy price_rules_select on price_rules
  for select using (organization_id in (select fn_user_organization_ids()));

create policy price_rules_write on price_rules
  for all using (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'pricing.manage')
  )
  with check (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'pricing.manage')
  );

create policy price_extras_select on price_extras
  for select using (organization_id in (select fn_user_organization_ids()));

create policy price_extras_write on price_extras
  for all using (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'pricing.manage')
  )
  with check (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'pricing.manage')
  );

create policy event_price_extras_isolation on event_price_extras
  for all using (organization_id in (select fn_user_organization_ids()));

-- =========================================================
-- 4. PERMISOS DEL MÓDULO (siembra propia, sin tocar el Core)
-- =========================================================

create or replace function fn_seed_pricing_permissions(p_organization_id uuid)
returns void as $$
  insert into role_permissions (organization_id, role, permission_key, allowed)
  select p_organization_id, r.role, 'pricing.manage', r.allowed
  from (values
    ('owner', true), ('admin', true), ('manager', true),
    ('commercial', false), ('technician', false), ('accounting', false), ('client', false)
  ) as r(role, allowed)
  on conflict (organization_id, role, permission_key) do nothing;
$$ language sql;

create or replace function fn_trg_seed_pricing_permissions()
returns trigger as $$
begin
  perform fn_seed_pricing_permissions(new.id);
  return new;
end;
$$ language plpgsql;

create trigger trg_seed_pricing_permissions
after insert on organizations
for each row execute function fn_trg_seed_pricing_permissions();

-- Organizaciones ya existentes (hoy: Calle Levante)
select fn_seed_pricing_permissions(id) from organizations;

-- =========================================================
-- 5. CÁLCULO DE PRESUPUESTO ORIENTATIVO
--    Solo lee: no guarda nada. SECURITY INVOKER → respeta RLS.
--    Devuelve jsonb con el desglose; matched=false si ninguna regla encaja.
-- =========================================================

create or replace function fn_calculate_event_quote(p_event_id uuid)
returns jsonb as $$
declare
  v_event events%rowtype;
  v_rule price_rules%rowtype;
  v_month integer;
  v_hours numeric;
  v_extra_hours numeric := 0;
  v_hours_amount numeric := 0;
  v_km numeric := 0;
  v_travel numeric := 0;
  v_extras_amount numeric := 0;
  v_extras jsonb := '[]'::jsonb;
  v_line record;
  v_line_amount numeric;
begin
  select * into v_event from events where id = p_event_id;
  if not found then
    raise exception 'Evento no encontrado';
  end if;

  v_month := extract(month from v_event.start_at at time zone 'Europe/Madrid');

  select * into v_rule
  from price_rules r
  where r.organization_id = v_event.organization_id
    and r.is_active
    and (r.event_type is null or r.event_type = v_event.event_type)
    and (r.performance_format is null or r.performance_format = v_event.performance_format)
    and (r.season_months is null or v_month = any(r.season_months))
  order by
    ((r.event_type is not null)::int
      + (r.performance_format is not null)::int
      + (r.season_months is not null)::int) desc,
    r.priority desc,
    r.created_at asc
  limit 1;

  if not found then
    return jsonb_build_object(
      'matched', false,
      'reason', 'No hay ninguna tarifa activa que encaje con el tipo, formato y fecha de este evento.'
    );
  end if;

  v_hours := extract(epoch from (v_event.end_at - v_event.start_at)) / 3600.0;

  if v_rule.included_hours is not null then
    v_extra_hours := greatest(0, v_hours - v_rule.included_hours);
    v_hours_amount := v_extra_hours * v_rule.extra_hour_amount;
  end if;

  if v_event.distance_km is not null then
    v_km := v_event.distance_km * (case when v_rule.round_trip then 2 else 1 end);
    v_travel := greatest(0, v_km - v_rule.free_km) * v_rule.price_per_km;
  end if;

  for v_line in
    select pe.name, pe.amount, pe.unit, epe.quantity
    from event_price_extras epe
    join price_extras pe on pe.id = epe.price_extra_id
    where epe.event_id = p_event_id
    order by pe.name
  loop
    v_line_amount := v_line.amount * v_line.quantity
      * (case when v_line.unit = 'per_hour' then v_hours else 1 end);
    v_extras_amount := v_extras_amount + v_line_amount;
    v_extras := v_extras || jsonb_build_object(
      'name', v_line.name,
      'unit', v_line.unit,
      'quantity', v_line.quantity,
      'amount', round(v_line_amount, 2)
    );
  end loop;

  return jsonb_build_object(
    'matched', true,
    'rule_id', v_rule.id,
    'rule_name', v_rule.name,
    'base_amount', round(v_rule.base_amount, 2),
    'duration_hours', round(v_hours, 2),
    'included_hours', v_rule.included_hours,
    'extra_hours', round(v_extra_hours, 2),
    'extra_hours_amount', round(v_hours_amount, 2),
    'km_charged', round(v_km, 1),
    'free_km', v_rule.free_km,
    'travel_amount', round(v_travel, 2),
    'extras', v_extras,
    'extras_amount', round(v_extras_amount, 2),
    'total', round(v_rule.base_amount + v_hours_amount + v_travel + v_extras_amount, 2)
  );
end;
$$ language plpgsql stable;
