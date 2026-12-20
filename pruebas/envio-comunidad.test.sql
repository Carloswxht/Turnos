-- Pruebas de la v0.22: cada comunidad se envía a los conserjes por separado.
-- Dos empresas, datos inventados. Diciembre se envió entero (sigue enviado en todas); enero se prepara en dos
-- comunidades y se envía solo una. Se aplica el archivo dos veces.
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

select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana');
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto');

set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_comunidad_turnos('{"nombre":"Residencial Norte"}');
select public.guardar_comunidad_turnos('{"nombre":"Edificio Sur"}');
select public.guardar_trabajador_turnos('{"nombre":"Ciro Tres"}');
select public.guardar_trabajador_turnos('{"nombre":"Dani Cuatro"}');
reset role;
create temp table ids as select
  (select id from turnos.comunidades_turnos where nombre = 'Residencial Norte') norte,
  (select id from turnos.comunidades_turnos where nombre = 'Edificio Sur') sur,
  (select id from turnos.trabajadores_turnos where nombre = 'Ciro Tres') ciro,
  (select id from turnos.trabajadores_turnos where nombre = 'Dani Cuatro') dani;
grant select on ids to authenticated;
set role authenticated;
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', norte, 'desde', '23:00', 'hasta', '7:00', 'dias', '[1,2,3,4,5,6,7]'::jsonb,
  'personas', jsonb_build_object('1', ciro, '2', ciro, '3', ciro, '4', ciro, '5', ciro, '6', ciro, '7', ciro))) from ids;
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', sur, 'desde', '7:00', 'hasta', '19:00', 'dias', '[1,2,3,4,5,6,7]'::jsonb,
  'personas', jsonb_build_object('1', dani, '2', dani, '3', dani, '4', dani, '5', dani, '6', dani, '7', dani))) from ids;
select public.preparar_mes_turnos('2026-12-01', null, '[]');
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'nombre', 'Adri', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración')));
select public.dar_acceso_turnos(jsonb_build_object('email', 'encargado.a@prueba.es', 'nombre', 'Eva', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado')));
select public.dar_acceso_turnos(jsonb_build_object('email', 'ciro@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'), 'trabajador_id', ciro)) from ids;
select public.dar_acceso_turnos(jsonb_build_object('email', 'dani@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'), 'trabajador_id', dani)) from ids;
reset role;

-- Como en Supabase: diciembre ya enviado entero; después el cambio, dos veces.
\i datos/cambios/2026-12-18-turnos-borrador.sql
\i datos/cambios/2026-12-18-turnos-novedades.sql
\i datos/cambios/2026-12-20-turnos-envio-comunidad.sql
\i datos/cambios/2026-12-20-turnos-envio-comunidad.sql

set role authenticated;
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2026-12-01', '2026-12-31')->'turnos') = 31, 'Ciro sigue viendo diciembre');
select pg_temp.como('dani@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2026-12-01', '2026-12-31')->'turnos') = 31, 'Dani sigue viendo diciembre');
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2026-12-01', '2026-12-31')->'dia') = 62, 'el encargado ve diciembre entero');

-- Administración prepara enero en las dos: borrador en las dos.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok((public.preparar_mes_turnos('2027-01-01', null, '[]')->>'creados')::int = 62, 'enero preparado en las dos');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') x where (x->>'borrador')::boolean) = 62, 'las dos en borrador');

-- Permisos y errores.
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.falla(format('select public.enviar_mes_comunidad_turnos(%L, %s)', '2027-01-01', norte), 'SIN_PERMISO') from ids;
select pg_temp.como('ciro@prueba.es');
select pg_temp.falla(format('select public.enviar_mes_comunidad_turnos(%L, %s)', '2027-01-01', norte), 'SIN_PERMISO') from ids;
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.falla(format('select public.enviar_mes_comunidad_turnos(%L, %s)', '2027-01-01', norte), 'NO_EXISTE') from ids;
select pg_temp.como('admin.a@prueba.es');
select pg_temp.falla(format('select public.enviar_mes_comunidad_turnos(%L, %s)', '2027-02-01', norte), 'MES_VACIO') from ids;
select pg_temp.falla($$select public.enviar_mes_comunidad_turnos(null, null)$$, 'DATOS_NO_VALIDOS');

-- Se envía solo Residencial Norte.
select pg_temp.ok((public.enviar_mes_comunidad_turnos('2027-01-20', norte)->>'mes') = '2027-01-01', 'Norte enviado') from ids;
select pg_temp.ok((public.enviar_mes_comunidad_turnos('2027-01-01', norte)->>'enviado')::boolean, 'enviar otra vez no rompe') from ids;
select pg_temp.ok((select count(*) from jsonb_array_elements(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') x
                    where (x->>'borrador')::boolean and (x->>'comunidad_id')::bigint = sur) = 31
              and (select count(*) from jsonb_array_elements(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') x
                    where (x->>'borrador')::boolean and (x->>'comunidad_id')::bigint = norte) = 0, 'Norte enviado, Sur en borrador') from ids;
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'meses_com') = 1
              and jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'meses') = 1, 'meses_com con Norte; meses solo diciembre');
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') = 31, 'el encargado ve solo enero de Norte');
select pg_temp.como('ciro@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2027-01-01', '2027-01-31')->'turnos') = 31, 'Ciro (Norte) ve enero');
select pg_temp.como('dani@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2027-01-01', '2027-01-31')->'turnos') = 0, 'Dani (Sur) aún no ve enero');
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'meses_com') = 0, 'la otra empresa no ve los envíos de A');

-- Después, Sur: ya lo ven todos.
select pg_temp.como('dueno.a@prueba.es');
select public.enviar_mes_comunidad_turnos('2027-01-01', sur) from ids;
select pg_temp.como('dani@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2027-01-01', '2027-01-31')->'turnos') = 31, 'Dani ve enero');
select pg_temp.como('encargado.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.datos_turnos('2027-01-01', '2027-01-31')->'dia') = 62, 'el encargado ve enero entero');

-- Enviar el mes entero (web de antes) sigue funcionando.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok((public.preparar_mes_turnos('2027-02-01', null, '[]')->>'creados')::int = 56, 'febrero preparado');
select pg_temp.ok((public.enviar_mes_turnos('2027-02-01')->>'enviado')::boolean, 'febrero enviado entero');
select pg_temp.como('dani@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos('2027-02-01', '2027-02-28')->'turnos') = 28, 'Dani ve febrero');

reset role;
set role anon;
select pg_temp.como('nadie');
select pg_temp.falla($$select public.enviar_mes_comunidad_turnos('2027-01-01', 1)$$, 'permission denied for function enviar_mes_comunidad_turnos');
reset role;
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.mes_enviado_turnos(integer, date, bigint)', 'execute')
  and not has_table_privilege('authenticated', 'turnos.envios_comunidad_turnos', 'select'), 'ayuda y tabla cerradas');
select 'ENVIO_COMUNIDAD_OK';
