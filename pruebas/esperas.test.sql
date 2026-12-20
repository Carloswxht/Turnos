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
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
-- Un turno de siempre sin persona habitual: el mes que viene queda sin cubrir.
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', sur, 'desde', '20:00', 'hasta', '8:00', 'dias', '[1,2,3,4,5,6,7]'::jsonb, 'personas', '{}'::jsonb)) is not null from ids;
select public.preparar_mes_turnos(mes, null, '[]') is not null from ids;
reset role;
create temp table tt as select
  (select min(id) from turnos.turnos_dia_turnos) t1,
  (select min(id) + 1 from turnos.turnos_dia_turnos) t2;
grant select on tt to authenticated;
-- Un turno de ayer (no se puede esperar) y uno quitado.
insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta)
  select negocio_id, comunidad_id, current_date - 1, '9:00', '10:00' from turnos.turnos_dia_turnos where id = (select t1 from tt);
create temp table viejo as select max(id) id from turnos.turnos_dia_turnos;
grant select on viejo to authenticated;

set role authenticated;
-- Empieza vacío. Se pregunta a Ciro y a Dani por el primer turno; repetir no duplica.
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok(public.esperas_turnos() = '[]'::jsonb, 'vacío al principio');
select pg_temp.ok((public.esperar_respuesta_turnos(t1, ciro)->>'estado') = 'esperando', 'espera Ciro') from tt, (select * from ids limit 1) i;
select pg_temp.ok((public.esperar_respuesta_turnos(t1, ciro)->>'id') = (public.esperar_respuesta_turnos(t1, ciro)->>'id'), 'no duplica') from tt, (select * from ids limit 1) i;
select public.esperar_respuesta_turnos(t1, dani) is not null from tt, (select * from ids limit 1) i;
select public.esperar_respuesta_turnos(t2, eva) is not null from tt, (select * from ids limit 1) i;
select pg_temp.ok(jsonb_array_length(public.esperas_turnos()) = 3, 'tres esperas');
select pg_temp.ok((public.esperas_turnos()->0) ?& array['turno_id', 'trabajador_id', 'creado_en', 'fecha', 'comunidad_id', 'desde', 'hasta'], 'campos');
select pg_temp.ok((public.esperas_turnos()->0->>'desde') = '20:00' and (public.esperas_turnos()->0->>'hasta') = '8:00', 'horas');
-- No se puede esperar por un día pasado, un turno quitado, una persona de otra empresa o un turno que no existe.
select pg_temp.falla(format('select public.esperar_respuesta_turnos(%s, %s)', v.id, i.ciro), 'DATOS_NO_VALIDOS') from viejo v, (select * from ids limit 1) i;
select pg_temp.falla(format('select public.esperar_respuesta_turnos(%s, %s)', 999999, i.ciro), 'DATOS_NO_VALIDOS') from (select * from ids limit 1) i;
select pg_temp.falla(format('select public.cerrar_espera_turnos(%s, null, %L)', t1, 'si'), 'DATOS_NO_VALIDOS') from tt;
select pg_temp.falla(format('select public.cerrar_espera_turnos(%s, null, %L)', t1, 'quizá'), 'DATOS_NO_VALIDOS') from tt;

-- Administración también: Dani dice que no; luego Ciro dice que sí y se cierran las demás del turno.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.esperas_turnos()) = 3, 'Administración las ve');
select pg_temp.ok((public.cerrar_espera_turnos(t1, dani, 'no')->>'cerradas')::int = 1, 'Dani no') from tt, (select * from ids limit 1) i;
select pg_temp.ok(jsonb_array_length(public.esperas_turnos()) = 2, 'quedan dos');
select public.esperar_respuesta_turnos(t1, eva) is not null from tt, (select * from ids limit 1) i;
select pg_temp.ok((public.cerrar_espera_turnos(t1, ciro, 'si')->>'cerradas')::int = 2, 'Ciro sí cierra también a Eva en ese turno') from tt, (select * from ids limit 1) i;
select pg_temp.ok(jsonb_array_length(public.esperas_turnos()) = 1 and (public.esperas_turnos()->0->>'turno_id')::bigint = t2, 'solo la del segundo turno') from tt;
-- Cerrar sin esperas abiertas no falla. Al quitar el turno, su espera deja de salir.
select pg_temp.ok((public.cerrar_espera_turnos(t1, null, 'cubierto')->>'cerradas')::int = 0, 'nada que cerrar') from tt;
select public.quitar_turnos_dia_turnos(array[t2]) is not null from tt;
select pg_temp.ok(public.esperas_turnos() = '[]'::jsonb, 'turno quitado: no sale');

-- El encargado no ve ni apunta esperas; otra empresa no ve las de A ni puede tocarlas.
select pg_temp.como('enc.a@prueba.es');
select pg_temp.falla($$select public.esperas_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla(format('select public.esperar_respuesta_turnos(%s, %s)', t1, i.ciro), 'SIN_PERMISO') from tt, (select * from ids limit 1) i;
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(public.esperas_turnos() = '[]'::jsonb, 'B no ve las de A');
select pg_temp.falla(format('select public.esperar_respuesta_turnos(%s, %s)', t1 + 2, i.ciro), 'DATOS_NO_VALIDOS') from tt, (select * from ids limit 1) i;
select pg_temp.falla(format('select public.cerrar_espera_turnos(%s, null, %L)', t1, 'anulada'), 'DATOS_NO_VALIDOS') from tt;
select pg_temp.como('nadie@prueba.es');
select pg_temp.falla($$select public.esperas_turnos()$$, 'SESION_CADUCADA');
reset role;

-- La historia no se borra; la tabla está cerrada a la web; anon sigue con solo dos funciones.
select pg_temp.ok((select count(*) from turnos.esperas_turnos) = 4, 'no se borra nada');
select pg_temp.ok(not has_table_privilege('authenticated', 'turnos.esperas_turnos', 'select'), 'tabla cerrada');
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
select 'ESPERAS_OK';
