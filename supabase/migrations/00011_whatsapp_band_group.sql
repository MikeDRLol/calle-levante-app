-- 00011 — Grupo de WhatsApp de la banda (Groups API de Meta)
-- La disponibilidad se pregunta en un grupo en vez de por privado cuando band_group_id está definido.
alter table whatsapp_settings
  add column if not exists band_group_id text,
  add column if not exists band_group_invite_link text;
