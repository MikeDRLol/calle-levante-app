-- =========================================================
-- DATOS FISCALES Y DOCUMENTOS (presupuesto y contrato) — ADR-017
-- =========================================================
alter table organizations
  add column if not exists legal_name text,
  add column if not exists tax_id text,
  add column if not exists address text,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists iban text,
  add column if not exists deposit_percent numeric(5,2) not null default 30
    check (deposit_percent >= 0 and deposit_percent <= 100),
  add column if not exists contract_terms text;

alter table clients
  add column if not exists tax_id text,
  add column if not exists billing_address text;
