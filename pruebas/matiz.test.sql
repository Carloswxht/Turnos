-- Pruebas de la v0.54: «Permiso sin sueldo» y «Falta sin justificar» (novedad con matiz).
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

select privado.alta_empresa_turnos('Conserjería A', 'm-a', 'dueno.ma@prueba.es', 'Ana');
select privado.alta_empresa_turnos('Conserjería B', 'm-b', 'dueno.mb@prueba.es', 'Beto');
set role authenticated;
select pg_temp.como('dueno.ma@prueba.es');
select public.guardar_trabajador_turnos('{"nombre":"Ciro Tres"}');
select public.guardar_trabajador_turnos('{"nombre":"Dora Cuatro"}');
select public.dar_acceso_turnos(jsonb_build_object('email', 'enc.ma@prueba.es', 'nombre', 'Eva', 'rol_id', pg_temp.rol('m-a', 'Encargado')));
reset role;
create temp table ids as select
  (select id from turnos.trabajadores_turnos where nombre = 'Ciro Tres') ciro,
  (select id from turnos.trabajadores_turnos where nombre = 'Dora Cuatro') dora;
grant select on ids to authenticated;
set role authenticated;
select pg_temp.como('dueno.ma@prueba.es');
-- Una de antes sigue igual y sin matiz.
create temp table r0 as select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', dora, 'novedad', 'permiso', 'desde', '2026-12-01')) r from ids;
-- Las dos nuevas.
create temp table r1 as select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'permiso_sin_sueldo', 'desde', '2026-12-10', 'hasta', '2026-12-12')) r from ids;
create temp table r2 as select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', dora, 'novedad', 'falta', 'desde', '2026-12-15')) r from ids;
select pg_temp.ok(public.matices_turnos() = jsonb_build_object((select r->>'id' from r1), 'sin_sueldo', (select r->>'id' from r2), 'injustificada'), 'los dos matices');
select pg_temp.ok((select x->>'novedad' from jsonb_array_elements(public.datos_turnos('2026-12-01', '2026-12-31')->'cambios') x where x->>'id' = (select r->>'id' from r1)) = 'permiso', 'sin sueldo es un permiso');
select pg_temp.ok((select x->>'novedad' from jsonb_array_elements(public.datos_turnos('2026-12-01', '2026-12-31')->'cambios') x where x->>'id' = (select r->>'id' from r2)) = 'otra', 'la falta es otra ausencia');
select pg_temp.ok((select x->>'motivo' from jsonb_array_elements(public.datos_turnos('2026-12-01', '2026-12-31')->'cambios') x where x->>'id' = (select r->>'id' from r2)) = 'ausencia', 'la falta, motivo ausencia');
-- Cambiar la falta a vacaciones quita el matiz.
select public.guardar_novedad_turnos(jsonb_build_object('id', (select r->>'id' from r2), 'trabajador_id', dora, 'novedad', 'vacaciones', 'desde', '2026-12-15')) from ids;
select pg_temp.ok(public.matices_turnos() = jsonb_build_object((select r->>'id' from r1), 'sin_sueldo'), 'vacaciones sin matiz');
select pg_temp.falla($$select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', ciro, 'novedad', 'sin_sueldo', 'desde', '2027-01-10')) from ids$$, 'DATOS_NO_VALIDOS');
-- El encargado no puede leer los matices; la otra empresa no ve los de A.
select pg_temp.como('enc.ma@prueba.es');
select pg_temp.falla($$select public.matices_turnos()$$, 'SIN_PERMISO');
select pg_temp.como('dueno.mb@prueba.es');
select pg_temp.ok(public.matices_turnos() = '{}'::jsonb, 'B no ve los de A');
reset role;
select pg_temp.ok(not has_function_privilege('anon', 'public.matices_turnos()', 'execute'), 'anon no puede');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
                    where s.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.proname like '%turnos') = 2, 'anon sigue con dos');
select 'MATIZ_OK';
