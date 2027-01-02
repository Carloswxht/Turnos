-- Pruebas de la v0.98: equipo_turnos dice quién no ha entrado nunca (sí o no, nunca cuándo).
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

create function pg_temp.id(p_email text) returns integer language sql security definer as $$ select id from comun.usuarios where email = p_email $$;
grant execute on function pg_temp.id(text) to authenticated;

select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'luis.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'),
  'trabajador_id', public.guardar_trabajador_turnos('{"nombre":"Luis Uno"}')->>'id')) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'enc.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado'))) is not null;
select pg_temp.como('dueno.b@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'pepa.b@prueba.es', 'rol_id', pg_temp.rol('conserjeria-b', 'Conserje'),
  'trabajador_id', public.guardar_trabajador_turnos('{"nombre":"Pepa Dos"}')->>'id')) is not null;
select pg_temp.como('dueno.a@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;

reset role;   -- la crea postgres: auth.users está cerrada para la web
create function pg_temp.entra(p_email text) returns void language sql security definer as $$
  update auth.users set last_sign_in_at = now() where email = p_email $$;
grant execute on function pg_temp.entra(text) to authenticated;
set role authenticated;
create function pg_temp.entro(p_email text) returns text language sql as $$
  select m->>'entro' from jsonb_array_elements(public.equipo_turnos()->'miembros') m where m->>'email' = p_email $$;
grant execute on function pg_temp.entro(text) to authenticated;
select pg_temp.ok(pg_temp.entro('luis.a@prueba.es') = 'false', 'aún no ha entrado');
select pg_temp.entra('luis.a@prueba.es');
select pg_temp.ok(pg_temp.entro('luis.a@prueba.es') = 'true' and pg_temp.entro('enc.a@prueba.es') = 'false', 'solo el que entró');
select pg_temp.ok(pg_temp.entro('pepa.b@prueba.es') is null, 'nada de la otra empresa');
select pg_temp.ok(not (public.equipo_turnos()::text like '%sign_in%'), 'no dice cuándo');
-- Quien no lleva el equipo no lo ve; sin cuenta, tampoco.
select pg_temp.como('admin.a@prueba.es'); select pg_temp.falla('select public.equipo_turnos()', 'SIN_PERMISO');
select pg_temp.como('luis.a@prueba.es'); select pg_temp.falla('select public.equipo_turnos()', 'SIN_PERMISO');
reset role; set role anon;
select pg_temp.falla('select public.equipo_turnos()', 'permission denied for function equipo_turnos');
reset role;
select 'INVITAR_OK';
