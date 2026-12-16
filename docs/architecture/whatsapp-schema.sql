-- =========================================================
-- WHATSAPP (bot de clientes + consulta de disponibilidad) — v0.1
-- Implementa ADR-014. Requiere 00001…00009 aplicados.
-- Copia ejecutable de docs/architecture/whatsapp-schema.sql.
--
-- El webhook de Meta llega sin sesión de usuario: el servidor lo procesa con
-- la service role key y SIEMPRE filtra por la organización dueña del número
-- (whatsapp_settings.phone_number_id). El panel lee estas tablas con RLS normal.
-- =========================================================

-- 1. AJUSTES POR ORGANIZACIÓN (sin secretos: los tokens viven en el servidor)
create table whatsapp_settings (
  organization_id uuid primary key references organizations(id) on delete cascade,
  phone_number_id text unique,            -- id del número en WhatsApp Cloud API
  display_phone text,                     -- el número tal y como lo ve el cliente
  bot_enabled boolean not null default false,
  dossier_url text,
  instagram_url text,
  responsible_resource_id uuid references resources(id),  -- quien recibe resúmenes
  availability_template text,             -- nombre de la plantilla aprobada por Meta
  updated_at timestamptz not null default now()
);

-- Músicos a los que se pregunta la disponibilidad de cada bolo
create table availability_recipients (
  organization_id uuid not null references organizations(id) on delete cascade,
  resource_id uuid not null references resources(id) on delete cascade,
  primary key (organization_id, resource_id)
);

-- 2. CONVERSACIONES Y MENSAJES
create table conversations (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  channel text not null default 'whatsapp' check (channel in ('whatsapp','instagram','email')),
  external_id text not null,              -- wa_id (teléfono) del cliente
  contact_name text,
  client_id uuid references clients(id) on delete set null,
  event_id uuid references events(id) on delete set null,
  mode text not null default 'bot' check (mode in ('bot','human')),
  state text not null default 'start',    -- paso del bot (ver lib/whatsapp/bot.ts)
  collected jsonb not null default '{}'::jsonb,
  last_inbound_at timestamptz,
  last_message_at timestamptz,
  unread_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (organization_id, channel, external_id)
);

create index idx_conversations_org on conversations(organization_id, last_message_at desc);

create table messages (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  conversation_id uuid references conversations(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  author text not null default 'bot' check (author in ('client','bot','team','member')),
  external_message_id text,               -- wamid de Meta (evita procesar dos veces)
  message_type text not null default 'text',
  body text,
  payload jsonb,
  status text,                            -- sent / delivered / read / failed (salientes)
  error text,
  created_at timestamptz not null default now()
);

create unique index idx_messages_external on messages(organization_id, external_message_id)
  where external_message_id is not null;
create index idx_messages_conversation on messages(conversation_id, created_at);

-- 3. CONSULTAS DE DISPONIBILIDAD A LA BANDA
create table availability_requests (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  resource_id uuid not null references resources(id) on delete cascade,
  answer text not null default 'pending' check (answer in ('pending','yes','no','maybe')),
  requested_at timestamptz not null default now(),
  answered_at timestamptz,
  send_error text,
  unique (event_id, resource_id)
);

create index idx_availability_event on availability_requests(event_id);

-- 4. ORIGEN DEL EVENTO
alter table events add column source text not null default 'panel'
  check (source in ('panel','whatsapp','instagram','email'));

-- 5. RLS
alter table whatsapp_settings enable row level security;
alter table availability_recipients enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table availability_requests enable row level security;

create policy whatsapp_settings_select on whatsapp_settings
  for select using (organization_id in (select fn_user_organization_ids()));
create policy whatsapp_settings_write on whatsapp_settings
  for all using (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'whatsapp.manage')
  )
  with check (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'whatsapp.manage')
  );

create policy availability_recipients_select on availability_recipients
  for select using (organization_id in (select fn_user_organization_ids()));
create policy availability_recipients_write on availability_recipients
  for all using (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'whatsapp.manage')
  )
  with check (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'whatsapp.manage')
  );

create policy conversations_isolation on conversations
  for all using (organization_id in (select fn_user_organization_ids()));
create policy messages_isolation on messages
  for all using (organization_id in (select fn_user_organization_ids()));
create policy availability_requests_isolation on availability_requests
  for all using (organization_id in (select fn_user_organization_ids()));

-- 6. PERMISOS DEL MÓDULO (siembra propia, sin tocar el Core)
create or replace function fn_seed_whatsapp_permissions(p_organization_id uuid)
returns void as $$
  insert into role_permissions (organization_id, role, permission_key, allowed)
  select p_organization_id, r.role, 'whatsapp.manage', r.allowed
  from (values
    ('owner', true), ('admin', true), ('manager', false),
    ('commercial', false), ('technician', false), ('accounting', false), ('client', false)
  ) as r(role, allowed)
  on conflict (organization_id, role, permission_key) do nothing;
$$ language sql;

create or replace function fn_trg_seed_whatsapp_permissions()
returns trigger as $$
begin
  perform fn_seed_whatsapp_permissions(new.id);
  return new;
end;
$$ language plpgsql;

create trigger trg_seed_whatsapp_permissions
after insert on organizations
for each row execute function fn_trg_seed_whatsapp_permissions();

select fn_seed_whatsapp_permissions(id) from organizations;
