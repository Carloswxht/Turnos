-- v0.79 · Recuperar un turno quitado («Deshacer»). Lo ejecuta pruebas/base.sh detrás de historial.test.sql, en la misma sesión.
set role authenticated;
select pg_temp.como('admin.a@prueba.es');
create temp table rt as select fecha, (select count(*) from jsonb_array_elements(public.datos_turnos(fecha, fecha)->'dia')) n from (select (public.historial_turnos(jsonb_build_object('turno', t2))->'entradas'->0->>'fecha')::date fecha from tt) q;
select pg_temp.ok((public.recuperar_turnos_dia_turnos(array[t2])->>'recuperados')::int = 1, 'recupera uno') from tt;
select pg_temp.ok((select count(*) from jsonb_array_elements(public.datos_turnos(fecha, fecha)->'dia')) = n + 1, 'el turno vuelve a salir') from rt;
select pg_temp.ok(e->>'que' = 'turno_persona' and (e#>>'{detalle,recuperado}')::boolean and e->>'persona' = 'Ciro Tres' and (e->>'yo')::boolean, 'apuntado en el historial: ' || e::text)
  from (select public.historial_turnos(jsonb_build_object('turno', t2))->'entradas'->0 e from tt) q;
select pg_temp.falla(format('select public.recuperar_turnos_dia_turnos(array[%s])', t2), 'DATOS_NO_VALIDOS') from tt;   -- ya está puesto
select pg_temp.falla('select public.recuperar_turnos_dia_turnos(array[]::bigint[])', 'DATOS_NO_VALIDOS');
select public.quitar_turnos_dia_turnos(array[t2]) is not null from tt;
-- Uno quitado y otro no: no se recupera ninguno.
select pg_temp.falla(format('select public.recuperar_turnos_dia_turnos(array[%s,%s])', t2, t1), 'DATOS_NO_VALIDOS') from tt;
select pg_temp.falla(format('select public.cambiar_turnos_dia_turnos(array[%s], null)', t2), 'DATOS_NO_VALIDOS') from tt;   -- sigue quitado
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.falla(format('select public.recuperar_turnos_dia_turnos(array[%s])', t2), 'DATOS_NO_VALIDOS') from tt;   -- otra empresa
select pg_temp.como('enc.a@prueba.es');
select pg_temp.falla(format('select public.recuperar_turnos_dia_turnos(array[%s])', t2), 'SIN_PERMISO') from tt;
reset role;
-- Si en su lugar ya hay otro turno del mismo puesto, no se duplica.
insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, puesto_id, fecha, desde, hasta) select negocio_id, comunidad_id, puesto_id, fecha, desde, hasta from turnos.turnos_dia_turnos, tt where id = t2;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.falla(format('select public.recuperar_turnos_dia_turnos(array[%s])', t2), 'DATOS_NO_VALIDOS') from tt;
reset role;
select pg_temp.ok(not has_function_privilege('anon', 'public.recuperar_turnos_dia_turnos(bigint[])', 'execute'), 'anon no');
select 'RECUPERAR_OK';
