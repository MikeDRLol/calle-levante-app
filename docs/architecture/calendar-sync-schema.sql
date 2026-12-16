-- =========================================================
-- CALENDAR SYNC (Google Calendar) — v0.1
-- Implementa ADR-013. Requiere 00001, 00002 y 00008 aplicados.
-- Copia ejecutable de docs/architecture/calendar-sync-schema.sql.
--
-- Diseño: UNA cuenta de servicio de Google para toda la app (credenciales
-- en variables de entorno del servidor) y UN calendario por organización,
-- que cada organización comparte con esa cuenta de servicio. Así el módulo
-- sigue siendo multi-organización (ADR-001) sin guardar secretos en la BD.
-- Sentido único por ahora: la app escribe en Google, Google no escribe en la app.
-- =========================================================

create table calendar_sync_settings (
  organization_id uuid primary key references organizations(id) on delete cascade,
  google_calendar_id text,
  sync_enabled boolean not null default false,
  include_tentative boolean not null default true,
  last_full_sync_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table events
  add column calendar_synced_at timestamptz,
  add column calendar_sync_error text;

alter table calendar_sync_settings enable row level security;

create policy calendar_sync_settings_select on calendar_sync_settings
  for select using (organization_id in (select fn_user_organization_ids()));

create policy calendar_sync_settings_write on calendar_sync_settings
  for all using (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'calendar.manage_sync')
  )
  with check (
    organization_id in (select fn_user_organization_ids())
    and fn_user_has_permission(organization_id, 'calendar.manage_sync')
  );

-- Permisos del módulo (siembra propia, sin tocar el Core)
create or replace function fn_seed_calendar_permissions(p_organization_id uuid)
returns void as $$
  insert into role_permissions (organization_id, role, permission_key, allowed)
  select p_organization_id, r.role, 'calendar.manage_sync', r.allowed
  from (values
    ('owner', true), ('admin', true), ('manager', false),
    ('commercial', false), ('technician', false), ('accounting', false), ('client', false)
  ) as r(role, allowed)
  on conflict (organization_id, role, permission_key) do nothing;
$$ language sql;

create or replace function fn_trg_seed_calendar_permissions()
returns trigger as $$
begin
  perform fn_seed_calendar_permissions(new.id);
  return new;
end;
$$ language plpgsql;

create trigger trg_seed_calendar_permissions
after insert on organizations
for each row execute function fn_trg_seed_calendar_permissions();

select fn_seed_calendar_permissions(id) from organizations;
