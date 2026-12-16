-- =========================================================
-- TESTS — whatsapp-schema.sql (ADR-014). Rollback al final.
-- =========================================================
begin;

do $$
declare
  v_org uuid; v_other uuid; v_person uuid; v_event uuid; v_conv uuid; v_count int;
  v_owner uuid := '00000000-0000-0000-0000-0000000000b1';
  v_tech uuid := '00000000-0000-0000-0000-0000000000b2';
begin
  insert into auth.users(id) values (v_owner), (v_tech);
  insert into organizations(name, slug) values ('WA test', 'wa-' || substr(md5(random()::text),1,6)) returning id into v_org;
  insert into organizations(name, slug) values ('Otra', 'otra-' || substr(md5(random()::text),1,6)) returning id into v_other;
  insert into organization_members(organization_id, user_id, role) values (v_org, v_owner, 'owner'), (v_org, v_tech, 'technician');

  select count(*) into v_count from role_permissions where organization_id = v_org and permission_key = 'whatsapp.manage';
  assert v_count = 7, 'TEST 1: permisos whatsapp.manage no sembrados';
  raise notice 'TEST 1 OK: permiso whatsapp.manage sembrado';

  insert into resources(organization_id, resource_type, name) values (v_org, 'person', 'Músico test') returning id into v_person;
  insert into events(organization_id, event_type, name, start_at, end_at, status, source)
    values (v_org, 'boda', 'Solicitud WA', '2027-05-01 18:00+02', '2027-05-01 23:00+02', 'inquiry', 'whatsapp') returning id into v_event;

  insert into conversations(organization_id, external_id) values (v_org, '34600000000') returning id into v_conv;
  begin
    insert into conversations(organization_id, external_id) values (v_org, '34600000000');
    raise exception 'TEST 2: permitió conversación duplicada';
  exception when unique_violation then
    raise notice 'TEST 2 OK: una conversación por número y canal';
  end;

  insert into messages(organization_id, conversation_id, direction, author, external_message_id, body)
    values (v_org, v_conv, 'in', 'client', 'wamid.1', 'hola');
  begin
    insert into messages(organization_id, conversation_id, direction, author, external_message_id, body)
      values (v_org, v_conv, 'in', 'client', 'wamid.1', 'hola otra vez');
    raise exception 'TEST 3: procesó dos veces el mismo mensaje';
  exception when unique_violation then
    raise notice 'TEST 3 OK: un mensaje de Meta solo se guarda una vez';
  end;

  insert into availability_requests(organization_id, event_id, resource_id) values (v_org, v_event, v_person);
  begin
    insert into availability_requests(organization_id, event_id, resource_id) values (v_org, v_event, v_person);
    raise exception 'TEST 4: doble consulta al mismo músico';
  exception when unique_violation then
    raise notice 'TEST 4 OK: una consulta por músico y bolo';
  end;

  insert into whatsapp_settings(organization_id, phone_number_id) values (v_org, 'PNID-1');
  begin
    insert into whatsapp_settings(organization_id, phone_number_id) values (v_other, 'PNID-1');
    raise exception 'TEST 5: dos organizaciones con el mismo número';
  exception when unique_violation then
    raise notice 'TEST 5 OK: un número de WhatsApp pertenece a una sola organización';
  end;
end $$;

grant usage on schema public to authenticated;
grant all on all tables in schema public to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
do $$
declare v_count int; v_org uuid;
begin
  select count(*) into v_count from conversations;
  assert v_count = 1, format('TEST 6: el técnico debería ver 1 conversación, ve %s', v_count);
  select organization_id into v_org from conversations limit 1;
  begin
    update whatsapp_settings set bot_enabled = true where organization_id = v_org;
    get diagnostics v_count = row_count;
    assert v_count = 0, 'TEST 6: el técnico pudo cambiar los ajustes de WhatsApp';
    raise notice 'TEST 6 OK: técnico ve conversaciones pero no cambia los ajustes';
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$
declare v_count int;
begin
  update whatsapp_settings set bot_enabled = true;
  get diagnostics v_count = row_count;
  assert v_count = 1, 'TEST 7: el propietario no pudo activar el bot';
  raise notice 'TEST 7 OK: el propietario activa el bot';
end $$;

rollback;
