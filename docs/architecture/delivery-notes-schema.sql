-- =========================================================
-- ALBARANES Y NOTAS DE ABONO (devolución de material) — ADR-015
-- Un albarán de salida ('delivery') recoge el material reservado para un
-- evento en el momento en que sale. La nota de abono ('return') recoge lo
-- que vuelve, con el estado de cada pieza (ok / dañado / falta).
-- Numeración correlativa por organización, tipo y año: ALB-2026-0001, ABO-2026-0001.
-- =========================================================

create table if not exists delivery_notes (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  client_id uuid references clients(id),
  kind text not null check (kind in ('delivery','return')),
  series_year integer not null,
  seq integer not null,
  number text not null,
  related_note_id uuid references delivery_notes(id) on delete set null,
  issued_at timestamptz not null default now(),
  notes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (organization_id, kind, series_year, seq)
);

create index if not exists idx_delivery_notes_org on delivery_notes(organization_id);
create index if not exists idx_delivery_notes_event on delivery_notes(event_id);

create table if not exists delivery_note_items (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  delivery_note_id uuid not null references delivery_notes(id) on delete cascade,
  resource_id uuid references resources(id) on delete set null,
  description text not null,
  category text,
  serial_number text,
  quantity integer not null default 1 check (quantity > 0),
  condition text check (condition in ('ok','damaged','missing')),
  position integer not null default 0
);

create index if not exists idx_delivery_note_items_note on delivery_note_items(delivery_note_id);

alter table delivery_notes enable row level security;
alter table delivery_note_items enable row level security;

drop policy if exists delivery_notes_isolation on delivery_notes;
create policy delivery_notes_isolation on delivery_notes
  for all using (organization_id in (select fn_user_organization_ids()));

drop policy if exists delivery_note_items_isolation on delivery_note_items;
create policy delivery_note_items_isolation on delivery_note_items
  for all using (organization_id in (select fn_user_organization_ids()));

-- Crea el albarán (o la nota de abono) de un evento a partir de su material.
-- Salida: todo el material (no personas) con reserva no cancelada en el evento.
-- Abono: las mismas líneas del último albarán de salida, con estado 'ok' por defecto.
create or replace function fn_create_delivery_note(p_event_id uuid, p_kind text)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_client uuid;
  v_year integer := extract(year from now())::integer;
  v_seq integer;
  v_id uuid;
  v_related uuid;
  v_count integer;
begin
  if p_kind not in ('delivery','return') then
    raise exception 'Tipo de documento no válido';
  end if;

  select organization_id, client_id into v_org, v_client from events where id = p_event_id;
  if v_org is null then
    raise exception 'Evento no encontrado';
  end if;

  if p_kind = 'return' then
    select id into v_related from delivery_notes
      where event_id = p_event_id and kind = 'delivery'
      order by issued_at desc limit 1;
    if v_related is null then
      raise exception 'Primero hay que generar el albarán de salida';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext(v_org::text || p_kind || v_year::text));
  select coalesce(max(seq), 0) + 1 into v_seq from delivery_notes
    where organization_id = v_org and kind = p_kind and series_year = v_year;

  insert into delivery_notes (organization_id, event_id, client_id, kind, series_year, seq, number, related_note_id)
  values (
    v_org, p_event_id, v_client, p_kind, v_year, v_seq,
    (case when p_kind = 'delivery' then 'ALB-' else 'ABO-' end) || v_year || '-' || lpad(v_seq::text, 4, '0'),
    v_related
  )
  returning id into v_id;

  if p_kind = 'delivery' then
    insert into delivery_note_items (organization_id, delivery_note_id, resource_id, description, category, serial_number, quantity, position)
    select v_org, v_id, r.id, r.name, md.category, md.serial_number, 1,
           row_number() over (order by md.category nulls last, r.name)
    from resource_bookings b
    join resources r on r.id = b.resource_id
    left join materials_details md on md.resource_id = r.id
    where b.event_id = p_event_id and b.status <> 'cancelled' and r.resource_type <> 'person';
  else
    insert into delivery_note_items (organization_id, delivery_note_id, resource_id, description, category, serial_number, quantity, condition, position)
    select v_org, v_id, i.resource_id, i.description, i.category, i.serial_number, i.quantity, 'ok', i.position
    from delivery_note_items i where i.delivery_note_id = v_related;
  end if;

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'El evento no tiene material asignado';
  end if;

  return v_id;
end;
$$;
