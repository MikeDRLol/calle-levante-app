-- =========================================================
-- CORREO ENTRANTE (ADR-016)
-- Un Google Apps Script en la cuenta de Gmail de la banda envía los correos
-- nuevos a /api/email/inbound. Aquí se guardan, se detecta si son una
-- petición de bolo y, si lo son, se enlazan con el cliente y el evento creados.
-- =========================================================

create table if not exists inbound_emails (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  gmail_message_id text not null,
  gmail_thread_id text,
  from_email text,
  from_name text,
  subject text,
  received_at timestamptz not null default now(),
  body_text text,
  is_lead boolean not null default false,
  detected jsonb,
  status text not null default 'new' check (status in ('new','converted','ignored')),
  client_id uuid references clients(id) on delete set null,
  event_id uuid references events(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, gmail_message_id)
);

create index if not exists idx_inbound_emails_org on inbound_emails(organization_id, received_at desc);

alter table inbound_emails enable row level security;

drop policy if exists inbound_emails_isolation on inbound_emails;
create policy inbound_emails_isolation on inbound_emails
  for all using (organization_id in (select fn_user_organization_ids()));
