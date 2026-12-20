-- Pruebas de la v0.24: «Esperando respuesta» (a quién se ha preguntado para cubrir un turno).
-- Dos empresas, datos inventados. Se aplica el archivo dos veces (ver pruebas/base.sh).
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
grant execute on function pg_temp.falla(text, text) to authenticated, anon;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon;
create function pg_temp.rol(p_slug text, p_nombre text) returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = p_slug and r.nombre = p_nombre $$;
grant execute on function pg_temp.rol(text, text) to authenticated;

select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_comunidad_turnos('{"nombre":"Edificio Sur"}') is not null;
select public.guardar_trabajador_turnos('{"nombre":"Ciro Tres"}') is not null;
select public.guardar_trabajador_turnos('{"nombre":"Dani Cuatro"}') is not null;
select public.guardar_trabajador_turnos('{"nombre":"Eva Cinco"}') is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'enc.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado'))) is not null;
reset role;
create temp table ids as select
  (select id from turnos.comunidades_turnos where nombre = 'Edificio Sur') sur,
  (select id from turnos.trabajadores_turnos where nombre = 'Ciro Tres') ciro,
  (select id from turnos.trabajadores_turnos where nombre = 'Dani Cuatro') dani,
  (select id from turnos.trabajadores_turnos where nombre = 'Eva Cinco') eva,
  date_trunc('month', current_date + 40)::date mes;
grant select on ids to authenticated;
-- Pruebas de la v0.25: historial de todos los cambios (lo de arriba es igual que en esperas.test.sql).
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', sur, 'desde', '7:00', 'hasta', '15:00', 'dias', '[1,2,3,4,5,6,7]'::jsonb,
  'personas', jsonb_build_object('1', ciro, '2', ciro, '3', ciro, '4', ciro, '5', ciro, '6', ciro, '7', ciro))) is not null from ids;
select public.preparar_mes_turnos(mes, null, '[]') is not null from ids;
reset role;
create temp table tt as select (select min(id) from turnos.turnos_dia_turnos) t1, (select min(id) + 1 from turnos.turnos_dia_turnos) t2,
  (select count(*) from turnos.turnos_dia_turnos) n;
grant select on tt to authenticated;

set role authenticated;
-- Administración pone a Dani en un turno y luego lo deshace; quita otro turno.
select pg_temp.como('admin.a@prueba.es');
select public.cambiar_turnos_dia_turnos(array[t1], dani) is not null from tt, ids;
select public.cambiar_turnos_dia_turnos(array[t1], ciro) is not null from tt, ids;
select public.cambiar_turnos_dia_turnos(array[t1], ciro) is not null from tt, ids;   -- sin cambio: no apunta nada
select public.quitar_turnos_dia_turnos(array[t2]) is not null from tt;
-- Novedad nueva, cambiada y anulada; persona nueva, renombrada y teléfono; comunidad renombrada; mes enviado.
select pg_temp.como('dueno.a@prueba.es');
create temp table nov as select (public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', eva, 'novedad', 'baja', 'desde', mes, 'hasta', mes + 3))->>'id')::bigint id from ids;
select public.guardar_novedad_turnos(jsonb_build_object('id', n.id, 'trabajador_id', eva, 'novedad', 'baja', 'desde', mes, 'hasta', mes + 5)) is not null from ids, nov n;
select public.anular_cambio_turnos(n.id) is not null from nov n;
select public.guardar_trabajador_turnos(jsonb_build_object('id', eva, 'nombre', 'Eva Cinco')) is not null from ids;   -- igual: nada
select public.guardar_trabajador_turnos(jsonb_build_object('id', eva, 'nombre', 'Eva Seis')) is not null from ids;
select public.guardar_telefono_turnos(eva, '600 111 222') is not null from ids;
select public.guardar_comunidad_turnos(jsonb_build_object('id', sur, 'nombre', 'Edificio Sur II')) is not null from ids;
select public.enviar_mes_comunidad_turnos(mes, sur) is not null from ids;
select public.enviar_mes_comunidad_turnos(mes, sur) is not null from ids;   -- dos veces: una línea

create temp table h as select public.historial_turnos('{"limite": 200}') r;
select pg_temp.ok(not (r->>'mas')::boolean, 'cabe todo') from h;
create temp table q as select string_agg(x->>'que', ',' order by (x->>'id')::bigint) que from h, jsonb_array_elements(r->'entradas') x;
select pg_temp.ok(que = 'comunidad_nueva,persona_nueva,persona_nueva,persona_nueva,puesto_nuevo,mes_rellenado,turno_persona,turno_persona,turno_quitado,'
  || 'novedad_nueva,novedad_cambiada,novedad_anulada,persona_cambiada,persona_cambiada,comunidad_cambiada,mes_enviado', 'todo en orden: ' || que) from q;
-- La primera (la más nueva) es el envío; el relleno dice cuántos turnos; quién lo hizo.
select pg_temp.ok((r->'entradas'->0->>'que') = 'mes_enviado' and (r->'entradas'->0->>'yo')::boolean and (r->'entradas'->0->>'quien') = 'Ana', 'envío, yo, Ana') from h;
select pg_temp.ok(((select x from h, jsonb_array_elements(r->'entradas') x where x->>'que' = 'mes_rellenado')->'detalle'->>'turnos')::int
  = (select n from tt), 'rellenado con su número');
-- Cambiar persona: antes, después, nombres, horas; el segundo es el «Deshacer».
create temp table tp as select x from h, jsonb_array_elements(r->'entradas') x where x->>'que' = 'turno_persona' order by (x->>'id')::bigint;
select pg_temp.ok((select (x->'detalle'->>'antes_nombre') = 'Ciro Tres' and x->>'persona' = 'Dani Cuatro' and x->'detalle'->>'desde' = '7:00'
  and x->'detalle'->>'hasta' = '15:00' and not (x->'detalle' ? 'deshace') and not (x->>'yo')::boolean from tp limit 1), 'puso a Dani, antes Ciro');
select pg_temp.ok((select (x->'detalle'->>'deshace')::boolean and x->'detalle'->>'antes_nombre' = 'Dani Cuatro' from tp offset 1 limit 1), 'deshacer marcado');
select pg_temp.ok((select x->>'comunidad' = 'Edificio Sur II' and x->>'fecha' is not null from tp limit 1), 'comunidad y fecha');
-- Novedad cambiada: antes y después; teléfono sin número.
select pg_temp.ok((select x->'detalle'->>'novedad' = 'baja' and x->'detalle'#>>'{previo,hasta}' is not null and x->'detalle'->>'persona_antes' = 'Eva Seis'
  from h, jsonb_array_elements(r->'entradas') x where x->>'que' = 'novedad_cambiada'), 'novedad cambiada');

select pg_temp.ok((select count(*) from h, jsonb_array_elements(r->'entradas') x where x->>'que' = 'persona_cambiada' and (x->'detalle'->>'telefono')::boolean) = 1, 'teléfono cambiado');
-- Por turno y por páginas.
select pg_temp.ok(jsonb_array_length(public.historial_turnos(jsonb_build_object('turno', t1))->'entradas') = 2, 'historial del turno') from tt;
create temp table p1 as select public.historial_turnos('{"limite": 5}') r;
select pg_temp.ok((r->>'mas')::boolean and jsonb_array_length(r->'entradas') = 5, 'página 1') from p1;
select pg_temp.ok(jsonb_array_length(public.historial_turnos(jsonb_build_object('antes', r->'entradas'->4->'id', 'limite', 200))->'entradas') = 11, 'página 2') from p1;
select pg_temp.falla($$select public.historial_turnos('{"limite": 500}')$$, 'DATOS_NO_VALIDOS');
-- El encargado no lo ve; otra empresa no ve nada de A.
select pg_temp.como('enc.a@prueba.es');
select pg_temp.falla($$select public.historial_turnos('{}')$$, 'SIN_PERMISO');
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(public.historial_turnos('{}')->'entradas' = '[]'::jsonb, 'B no ve lo de A');
select pg_temp.como('nadie@prueba.es');
select pg_temp.falla($$select public.historial_turnos('{}')$$, 'SESION_CADUCADA');
reset role;
-- Un cambio hecho directamente en la base se apunta sin quién.
select set_config('prueba.uid', '', false);
update turnos.turnos_dia_turnos set trabajador_id = (select eva from ids) where id = (select t1 from tt);
select pg_temp.ok((select usuario_id is null from turnos.historial_turnos order by id desc limit 1), 'sin cuenta: sin quién');
select pg_temp.ok(not exists (select 1 from turnos.historial_turnos where detalle::text like '%600%111%'), 'sin el teléfono');
select pg_temp.ok(not has_table_privilege('authenticated', 'turnos.historial_turnos', 'select'), 'tabla cerrada');
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
select 'HISTORIAL_OK';
