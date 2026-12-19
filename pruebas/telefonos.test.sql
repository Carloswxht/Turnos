-- v0.20.13 · El teléfono de cada persona (Postgres local: ver pruebas/base.sh).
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

-- Dos empresas; en A, el dueño da acceso a Administración y a un Encargado.
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'enc.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado'))) is not null;
select set_config('prueba.p1', (public.guardar_trabajador_turnos('{"nombre":"Pepe Uno"}')->>'id'), false);
select set_config('prueba.p2', (public.guardar_trabajador_turnos('{"nombre":"Lola Dos"}')->>'id'), false);

-- El dueño: sin teléfonos; pone uno dictado con espacios y otro con 00; lo ve; lo quita.
select pg_temp.ok(public.telefonos_turnos() = '{}'::jsonb, 'vacío al principio');
select pg_temp.ok(public.guardar_telefono_turnos(current_setting('prueba.p1')::bigint, ' 612 34-56.78 ')->>'telefono' = '612345678', 'limpia el número');
select pg_temp.ok(public.guardar_telefono_turnos(current_setting('prueba.p2')::bigint, '0034 699 000 111')->>'telefono' = '+34699000111', '00 pasa a +');
select pg_temp.ok(public.telefonos_turnos()->>current_setting('prueba.p1') = '612345678', 'lo ve');
select pg_temp.falla(format('select public.guardar_telefono_turnos(%s, %L)', current_setting('prueba.p1'), 'llámame'), 'TELEFONO_NO_VALIDO');
select pg_temp.falla(format('select public.guardar_telefono_turnos(%s, %L)', current_setting('prueba.p1'), '123'), 'TELEFONO_NO_VALIDO');
select pg_temp.ok(public.guardar_telefono_turnos(current_setting('prueba.p2')::bigint, '')->>'telefono' is null, 'quitar');
select pg_temp.ok(not (public.telefonos_turnos() ? current_setting('prueba.p2')), 'quitado');

-- Administración también puede.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok(public.telefonos_turnos()->>current_setting('prueba.p1') = '612345678', 'Administración lo ve');
select pg_temp.ok(public.guardar_telefono_turnos(current_setting('prueba.p2')::bigint, '611222333')->>'telefono' = '611222333', 'Administración lo pone');

-- El encargado no ve ni cambia teléfonos, ni los recibe en datos_turnos.
select pg_temp.como('enc.a@prueba.es');
select pg_temp.falla($$select public.telefonos_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla(format('select public.guardar_telefono_turnos(%s, %L)', current_setting('prueba.p1'), '600000000'), 'SIN_PERMISO');
select pg_temp.ok(public.datos_turnos(current_date, current_date + 1)::text not like '%612345678%', 'datos_turnos sin teléfonos');

-- Otra empresa no ve ni cambia los de A.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(public.telefonos_turnos() = '{}'::jsonb, 'B no ve los de A');
select pg_temp.falla(format('select public.guardar_telefono_turnos(%s, %L)', current_setting('prueba.p1'), '600000000'), 'DATOS_NO_VALIDOS');
-- Sin sesión, tampoco.
select pg_temp.como('nadie@prueba.es');
select pg_temp.falla($$select public.telefonos_turnos()$$, 'SESION_CADUCADA');
reset role;

-- La web no puede usar la ayuda de privado; anon sigue con solo dos funciones.
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.telefono_turnos(text)', 'execute'), 'ayuda cerrada');
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
select 'TELEFONOS_OK';
