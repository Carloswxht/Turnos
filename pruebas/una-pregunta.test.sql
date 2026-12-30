-- v0.91 · Una sola pregunta por turno (se pasa después de preguntar-app.test.sql, en una base igual de nueva).
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if; return; end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$ begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
create function pg_temp.rol(p text) returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = 'una-a' and r.nombre = p $$;
create function pg_temp.turno(p_com bigint, p_dia integer, p_desde time, p_hasta time, p_tra bigint) returns bigint language sql security definer as $$
  insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id)
  select negocio_id, id, current_date + p_dia, p_desde, p_hasta, p_tra from turnos.comunidades_turnos where id = p_com returning id $$;
create function pg_temp.est(p_turno bigint, p_tra bigint) returns text language sql security definer as $$
  select estado || coalesce('/' || motivo, '') || coalesce('/' || medio, '') || case when por_app then '/app' else '' end
    from turnos.esperas_turnos where turno_id = p_turno and trabajador_id = p_tra order by id desc limit 1 $$;
create function pg_temp.v(p text) returns bigint language sql as $$ select current_setting('prueba.' || p)::bigint $$;
create function pg_temp.pon(p text, p_v bigint) returns text language sql as $$ select set_config('prueba.' || p, p_v::text, false) $$;
create function pg_temp.pre(p_t text, p_w text, p_m text, p_c text[] default null) returns text language sql as $$
  select public.preguntar_uno_turnos(pg_temp.v(p_t), case when p_w is not null then pg_temp.v(p_w) end, p_m, (select array_agg(pg_temp.v(c)) from unnest(p_c) c))->>'resultado' $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select privado.alta_empresa_turnos('Una A', 'una-a', 'una.a@prueba.es', 'Dora') is not null;
select privado.alta_empresa_turnos('Una B', 'una-b', 'una.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('una.a@prueba.es');
select pg_temp.pon(lower(n), (public.guardar_trabajador_turnos(jsonb_build_object('nombre', n || ' Una'))->>'id')::bigint) from unnest(array['Ana','Luis','Juan']) n;
select public.dar_acceso_turnos(jsonb_build_object('email', 'una.' || lower(n) || '@prueba.es', 'rol_id', pg_temp.rol('Conserje'), 'trabajador_id', pg_temp.v(lower(n)))) is not null from unnest(array['Ana','Luis']) n;
select public.dar_acceso_turnos(jsonb_build_object('email', 'una.admin@prueba.es', 'rol_id', pg_temp.rol('Administración'))) is not null;
select pg_temp.pon('c1', (public.guardar_comunidad_turnos('{"nombre":"Edificio Sur"}')->>'id')::bigint);
select pg_temp.pon('t1', pg_temp.turno(pg_temp.v('c1'), 3, '7:00', '15:00', null)), pg_temp.pon('t2', pg_temp.turno(pg_temp.v('c1'), 5, '7:00', '15:00', null)),
       pg_temp.pon('t3', pg_temp.turno(pg_temp.v('c1'), 7, '7:00', '15:00', null));
select pg_temp.como('una.admin@prueba.es');

-- WhatsApp a Ana; a Luis, por ningún medio; a Ana, otra vez por otros medios; el otro turno va por su cuenta.
select pg_temp.ok(pg_temp.pre('t1', 'ana', 'whatsapp') = 'ok' and pg_temp.est(pg_temp.v('t1'), pg_temp.v('ana')) = 'esperando/whatsapp', 'Ana por WhatsApp');
select pg_temp.ok((select x->>'medio' = 'whatsapp' and not (x->>'por_app')::boolean from jsonb_array_elements(public.esperas_turnos()) x), 'esperas_turnos dice el medio');
select pg_temp.ok(pg_temp.pre('t1', 'luis', m) = 'pendiente', 'Luis no: ' || m) from unnest(array['whatsapp', 'llamada', 'app']) m;
select pg_temp.como('una.a@prueba.es');
select pg_temp.ok(pg_temp.pre('t1', 'luis', 'whatsapp') = 'pendiente' and pg_temp.est(pg_temp.v('t1'), pg_temp.v('luis')) is null, 'tampoco desde la cuenta del dueño');
select pg_temp.como('una.admin@prueba.es');
select pg_temp.ok(pg_temp.pre('t1', 'ana', 'llamada') = 'ok' and pg_temp.pre('t1', 'ana', 'app') = 'ok' and pg_temp.est(pg_temp.v('t1'), pg_temp.v('ana')) = 'esperando/llamada/app', 'insistir a Ana');
select pg_temp.ok(pg_temp.pre('t2', 'luis', 'llamada') = 'ok', 'otro turno, sin límite');

-- Cancelar a Ana y preguntar a Luis, de una vez; si a la nueva no se le puede preguntar, Ana sigue.
select pg_temp.falla(format('select public.preguntar_uno_turnos(%s, %s, %L, array[%s]::bigint[])', pg_temp.v('t1'), pg_temp.v('juan'), 'app', pg_temp.v('ana')), 'PERSONA_SIN_APP');
select pg_temp.ok(pg_temp.est(pg_temp.v('t1'), pg_temp.v('ana')) like 'esperando%', 'si falla, no se cancela a Ana');
select pg_temp.ok(pg_temp.pre('t1', 'luis', 'app', array['ana']) = 'ok' and pg_temp.est(pg_temp.v('t1'), pg_temp.v('ana')) like 'anulada/cancelada%' and pg_temp.est(pg_temp.v('t1'), pg_temp.v('luis')) = 'esperando/app', 'cancelar y preguntar');
select pg_temp.como('una.ana@prueba.es');
select pg_temp.ok(public.mis_preguntas_turnos() = '[]', 'a Ana se le quita de la app');
select pg_temp.falla(format('select public.preguntar_uno_turnos(%s, %s, %L, null)', pg_temp.v('t1'), pg_temp.v('ana'), 'app'), 'SIN_PERMISO');

-- Luis acepta justo antes de cancelarle: el turno es suyo y no se pregunta a nadie.
select pg_temp.como('una.luis@prueba.es');
select pg_temp.ok(public.contestar_pregunta_turnos((public.mis_preguntas_turnos()->0->>'id')::bigint, true)->>'resultado' = 'puesto', 'Luis acepta');
select pg_temp.como('una.admin@prueba.es');
select pg_temp.ok(pg_temp.pre('t1', 'ana', 'whatsapp', array['luis']) = 'aceptado' and pg_temp.est(pg_temp.v('t1'), pg_temp.v('ana')) like 'anulada%', 'aceptado');
-- Solo cancelar; y si ya había dicho que no, se puede preguntar a otra persona sin más.
select pg_temp.ok(pg_temp.pre('t2', null, null, array['luis']) = 'ok' and pg_temp.est(pg_temp.v('t2'), pg_temp.v('luis')) = 'anulada/cancelada/llamada', 'solo cancelar');
select pg_temp.ok(pg_temp.pre('t2', 'ana', 'whatsapp') = 'ok', 'libre otra vez');
select public.cerrar_espera_turnos(pg_temp.v('t2'), pg_temp.v('ana'), 'no') is not null;
select pg_temp.ok(pg_temp.pre('t2', 'luis', 'whatsapp') = 'ok', 'tras un no, a otra persona');
-- Una pregunta por la app que ya no vale (Ana ya trabaja a esa hora) no frena.
select pg_temp.ok(pg_temp.pre('t3', 'ana', 'app') = 'ok', 'Ana por la app');
select pg_temp.turno(pg_temp.v('c1'), 7, '8:00', '10:00', pg_temp.v('ana')) is not null;
select pg_temp.ok(pg_temp.pre('t3', 'luis', 'app') = 'ok' and pg_temp.est(pg_temp.v('t3'), pg_temp.v('ana')) = 'anulada/ocupada/app', 'la que no vale no frena');

-- Lo que no se puede: medio raro, nada que hacer, cancelar y preguntar a la misma, otra empresa, sin cuenta.
select pg_temp.falla(format('select public.preguntar_uno_turnos(%s, %s, %L, null)', pg_temp.v('t3'), pg_temp.v('luis'), 'paloma'), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.preguntar_uno_turnos(%s, null, null, null)', pg_temp.v('t3')), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.preguntar_uno_turnos(%s, %s, %L, array[%s]::bigint[])', pg_temp.v('t3'), pg_temp.v('luis'), 'app', pg_temp.v('luis')), 'DATOS_NO_VALIDOS');
select pg_temp.como('una.b@prueba.es');
select pg_temp.falla(format('select public.preguntar_uno_turnos(%s, null, null, array[%s]::bigint[])', pg_temp.v('t3'), pg_temp.v('luis')), 'DATOS_NO_VALIDOS');
reset role;
select pg_temp.ok(pg_temp.est(pg_temp.v('t3'), pg_temp.v('luis')) = 'esperando/app', 'otra empresa no cancela nada');
select pg_temp.ok(not has_function_privilege('anon', 'public.preguntar_uno_turnos(bigint, bigint, text, bigint[])', 'execute')
  and not has_function_privilege('anon', 'public.esperas_turnos()', 'execute'), 'anon sin permiso');
select 'UNA_PREGUNTA_OK';
