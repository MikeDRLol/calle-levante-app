-- =========================================================
-- TESTS — pricing-schema.sql (ADR-012) + calendar-sync-schema.sql (ADR-013)
-- Ejecutar como un único bloque (mismo método que core-schema-tests.sql:
-- protocolo simple + escuchar RAISE NOTICE). Deja la BD como estaba (rollback).
-- Las cifras son de prueba, NO son la tarifa real de nadie.
-- =========================================================

begin;

do $$
declare
  v_org uuid;
  v_other_org uuid;
  v_owner uuid := '00000000-0000-0000-0000-0000000000a1';
  v_tech uuid := '00000000-0000-0000-0000-0000000000a2';
  v_event uuid;
  v_quote jsonb;
  v_extra uuid;
  v_count int;
begin
  insert into auth.users(id) values (v_owner), (v_tech);
  insert into organizations(name, slug) values ('Test pricing', 'test-pricing-' || substr(md5(random()::text), 1, 6))
    returning id into v_org;
  insert into organizations(name, slug) values ('Otra org', 'otra-org-' || substr(md5(random()::text), 1, 6))
    returning id into v_other_org;
  insert into organization_members(organization_id, user_id, role) values
    (v_org, v_owner, 'owner'), (v_org, v_tech, 'technician');

  -- TEST 1: la siembra de permisos del módulo corre al crear organización
  select count(*) into v_count from role_permissions
   where organization_id = v_org and permission_key in ('pricing.manage','calendar.manage_sync');
  assert v_count = 14, format('TEST 1: esperaba 14 filas de permisos, hay %s', v_count);
  raise notice 'TEST 1 OK: permisos pricing.manage y calendar.manage_sync sembrados';

  -- Reglas de prueba
  insert into price_rules(organization_id, name, base_amount) values
    (v_org, 'Genérica', 1000);
  insert into price_rules(organization_id, name, event_type, base_amount, included_hours, extra_hour_amount, price_per_km, free_km) values
    (v_org, 'Boda', 'boda', 2000, 3, 150, 0.5, 40);
  insert into price_rules(organization_id, name, event_type, season_months, base_amount) values
    (v_org, 'Boda verano', 'boda', array[6,7,8]::smallint[], 2500);
  insert into price_rules(organization_id, name, base_amount) values
    (v_other_org, 'De otra org', 1);

  -- TEST 2: sin evento que encaje en tipo → regla genérica
  insert into events(organization_id, event_type, name, start_at, end_at)
    values (v_org, 'concierto', 'Concierto test', '2027-03-10 20:00+01', '2027-03-10 22:00+01') returning id into v_event;
  v_quote := fn_calculate_event_quote(v_event);
  assert v_quote->>'rule_name' = 'Genérica', format('TEST 2: %s', v_quote);
  assert (v_quote->>'total')::numeric = 1000, format('TEST 2 total: %s', v_quote);
  raise notice 'TEST 2 OK: sin regla específica se usa la genérica';

  -- TEST 3: boda en marzo → regla Boda; 5 h (3 incluidas → 2 extra = 300); 60 km ida → 120 - 40 libres = 80 × 0,5 = 40
  insert into events(organization_id, event_type, name, start_at, end_at, distance_km)
    values (v_org, 'boda', 'Boda marzo', '2027-03-20 18:00+01', '2027-03-20 23:00+01', 60) returning id into v_event;
  v_quote := fn_calculate_event_quote(v_event);
  assert v_quote->>'rule_name' = 'Boda', format('TEST 3 regla: %s', v_quote);
  assert (v_quote->>'extra_hours_amount')::numeric = 300, format('TEST 3 horas: %s', v_quote);
  assert (v_quote->>'travel_amount')::numeric = 40, format('TEST 3 km: %s', v_quote);
  assert (v_quote->>'total')::numeric = 2340, format('TEST 3 total: %s', v_quote);
  raise notice 'TEST 3 OK: horas extra y kilómetros (ida y vuelta, con km libres)';

  -- TEST 4: extras fijos y por hora
  insert into price_extras(organization_id, name, amount, unit) values (v_org, 'Técnico', 50, 'per_hour') returning id into v_extra;
  insert into event_price_extras(organization_id, event_id, price_extra_id) values (v_org, v_event, v_extra);
  insert into price_extras(organization_id, name, amount, unit) values (v_org, 'Sonido ceremonia', 200, 'fixed') returning id into v_extra;
  insert into event_price_extras(organization_id, event_id, price_extra_id, quantity) values (v_org, v_event, v_extra, 1);
  v_quote := fn_calculate_event_quote(v_event);
  assert (v_quote->>'extras_amount')::numeric = 450, format('TEST 4 extras: %s', v_quote);
  assert (v_quote->>'total')::numeric = 2790, format('TEST 4 total: %s', v_quote);
  raise notice 'TEST 4 OK: extras fijos y por hora';

  -- TEST 5: boda en julio → gana la regla más específica (tipo + temporada)
  insert into events(organization_id, event_type, name, start_at, end_at)
    values (v_org, 'boda', 'Boda julio', '2027-07-10 18:00+02', '2027-07-10 22:00+02') returning id into v_event;
  v_quote := fn_calculate_event_quote(v_event);
  assert v_quote->>'rule_name' = 'Boda verano', format('TEST 5: %s', v_quote);
  raise notice 'TEST 5 OK: gana la regla más específica';

  -- TEST 6: regla desactivada no cuenta; sin reglas → matched=false
  update price_rules set is_active = false where organization_id = v_org;
  v_quote := fn_calculate_event_quote(v_event);
  assert (v_quote->>'matched')::boolean = false, format('TEST 6: %s', v_quote);
  raise notice 'TEST 6 OK: sin regla activa devuelve matched=false';
  update price_rules set is_active = true where organization_id = v_org;

  -- TEST 7: el estado nuevo 'inquiry' es válido y uno inventado no
  update events set status = 'inquiry' where id = v_event;
  update events set status = 'tentative' where id = v_event;
  begin
    update events set status = 'inventado' where id = v_event;
    raise exception 'TEST 7: aceptó un estado no válido';
  exception when check_violation then
    raise notice 'TEST 7 OK: estados inquiry/tentative válidos, otros rechazados';
  end;
end $$;

-- TEST 8 (RLS real): un técnico lee tarifas pero no puede crearlas; no ve otra org
grant usage on schema public to authenticated;
grant all on all tables in schema public to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$
declare v_count int; v_org uuid;
begin
  select count(*) into v_count from price_rules;
  assert v_count = 3, format('TEST 8: el técnico debería ver 3 reglas de su org, ve %s', v_count);
  select organization_id into v_org from price_rules limit 1;
  begin
    insert into price_rules(organization_id, name, base_amount) values (v_org, 'Intento técnico', 1);
    raise exception 'TEST 8: el técnico pudo crear una tarifa';
  exception when insufficient_privilege then
    raise notice 'TEST 8 OK: técnico lee tarifas, no puede crearlas, no ve otras orgs';
  end;
end $$;

-- TEST 9 (RLS real): el propietario sí puede crear tarifas y configurar calendario
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$
declare v_org uuid;
begin
  select organization_id into v_org from price_rules limit 1;
  insert into price_rules(organization_id, name, base_amount) values (v_org, 'Del propietario', 1);
  insert into calendar_sync_settings(organization_id, google_calendar_id, sync_enabled)
    values (v_org, 'test@group.calendar.google.com', true);
  raise notice 'TEST 9 OK: propietario crea tarifas y configura el calendario';
end $$;

rollback;
