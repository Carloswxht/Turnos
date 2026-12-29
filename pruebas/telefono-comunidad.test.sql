-- v0.83 · El teléfono de cada comunidad (Postgres local: ver pruebas/base.sh).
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

-- Dos empresas; en A, Administración, un Encargado y un Conserje.
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select set_config('prueba.p', (public.guardar_trabajador_turnos('{"nombre":"Pepe Uno"}')->>'id'), false);
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'enc.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'con.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'), 'trabajador_id', current_setting('prueba.p')::bigint)) is not null;
select set_config('prueba.c', (public.guardar_comunidad_turnos('{"nombre":"Edificio Uno","direccion":"Calle Uno 1"}')->>'id'), false);

-- El dueño lo pone (limpio), lo ve, y guardar los demás datos no lo pierde.
select pg_temp.ok(public.telefonos_comunidades_turnos() = '{}'::jsonb, 'vacío al principio');
select pg_temp.ok(public.guardar_telefono_comunidad_turnos(current_setting('prueba.c')::bigint, ' 612 34-56.78 ')->>'telefono' = '612345678', 'limpia el número');
select public.guardar_comunidad_turnos(jsonb_build_object('id', current_setting('prueba.c'), 'nombre', 'Edificio Uno', 'direccion', 'Calle Dos 2')) is not null;
select pg_temp.ok(public.telefonos_comunidades_turnos()->>current_setting('prueba.c') = '612345678', 'sigue al cambiar la dirección');
select pg_temp.falla(format('select public.guardar_telefono_comunidad_turnos(%s, %L)', current_setting('prueba.c'), 'portería'), 'TELEFONO_NO_VALIDO');

-- El historial dice que cambió, sin el número.
select pg_temp.ok((select count(*) from jsonb_array_elements(public.historial_turnos('{}')->'entradas') e where e->>'que' = 'comunidad_cambiada' and (e->'detalle'->>'telefono')::boolean) = 1, 'historial: una vez');
select pg_temp.ok(public.historial_turnos('{}')::text not like '%612345678%', 'historial sin el número');

-- Administración también; vacío lo quita.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok(public.telefonos_comunidades_turnos()->>current_setting('prueba.c') = '612345678', 'Administración lo ve');
select pg_temp.ok(public.guardar_telefono_comunidad_turnos(current_setting('prueba.c')::bigint, '')->>'telefono' is null, 'quitar');
select pg_temp.ok(public.telefonos_comunidades_turnos() = '{}'::jsonb, 'quitado');
select pg_temp.ok(public.guardar_telefono_comunidad_turnos(current_setting('prueba.c')::bigint, '0034 612345678')->>'telefono' = '+34612345678', 'Administración lo pone');

-- Encargado y conserje, no.
select pg_temp.como('enc.a@prueba.es');
select pg_temp.falla($$select public.telefonos_comunidades_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla(format('select public.guardar_telefono_comunidad_turnos(%s, %L)', current_setting('prueba.c'), '600000000'), 'SIN_PERMISO');
select pg_temp.ok(public.datos_turnos(current_date, current_date + 1)::text not like '%612345678%', 'datos_turnos sin teléfonos');
select pg_temp.como('con.a@prueba.es');
select pg_temp.falla($$select public.telefonos_comunidades_turnos()$$, 'SIN_PERMISO');
select pg_temp.ok(public.mis_turnos_turnos(current_date, current_date + 1)::text not like '%612345678%', 'mis turnos sin teléfonos');

-- Otra empresa, no. Sin sesión, tampoco.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(public.telefonos_comunidades_turnos() = '{}'::jsonb, 'B no ve los de A');
select pg_temp.falla(format('select public.guardar_telefono_comunidad_turnos(%s, %L)', current_setting('prueba.c'), '600000000'), 'DATOS_NO_VALIDOS');
select pg_temp.como('nadie@prueba.es');
select pg_temp.falla($$select public.telefonos_comunidades_turnos()$$, 'SESION_CADUCADA');
reset role;

select pg_temp.ok(not has_table_privilege('authenticated', 'turnos.comunidades_turnos', 'select'), 'tabla cerrada');
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
select 'TELEFONO_COMUNIDAD_OK';
