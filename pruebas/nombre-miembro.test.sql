-- Pruebas de la v0.65: poner o cambiar el nombre de una cuenta del equipo.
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
-- Sin nombre al dar acceso: se guardaba el trozo del correo. El dueño le pone nombre.
select pg_temp.ok((select (m->>'nombre') = 'enc.a' from jsonb_array_elements(public.equipo_turnos()->'miembros') m where m->>'email' = 'enc.a@prueba.es'), 'nombre = trozo del correo');
select public.nombre_miembro_turnos(pg_temp.id('enc.a@prueba.es'), '  María   Pérez ');
select pg_temp.ok((select (m->>'nombre') = 'María Pérez' from jsonb_array_elements(public.equipo_turnos()->'miembros') m where m->>'email' = 'enc.a@prueba.es'), 'nombre nuevo');
select public.nombre_miembro_turnos(pg_temp.id('dueno.a@prueba.es'), 'Ana García');
select pg_temp.falla($$select public.nombre_miembro_turnos(pg_temp.id('enc.a@prueba.es'), '   ')$$, 'FALTAN_DATOS');
select pg_temp.falla($$select public.nombre_miembro_turnos(pg_temp.id('pepa.b@prueba.es'), 'Otra')$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.nombre_miembro_turnos(null, 'Otra')$$, 'DATOS_NO_VALIDOS');
-- Administración (no gestiona el equipo), el encargado y el conserje, nada.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.falla($$select public.nombre_miembro_turnos(pg_temp.id('luis.a@prueba.es'), 'Otro')$$, 'SIN_PERMISO');
select pg_temp.como('enc.a@prueba.es');
select pg_temp.falla($$select public.nombre_miembro_turnos(pg_temp.id('luis.a@prueba.es'), 'X')$$, 'SIN_PERMISO');
select pg_temp.como('luis.a@prueba.es');
select pg_temp.falla($$select public.nombre_miembro_turnos(pg_temp.id('luis.a@prueba.es'), 'X')$$, 'SIN_PERMISO');
select pg_temp.como('');
select pg_temp.falla($$select public.nombre_miembro_turnos(1, 'X')$$, 'SESION_CADUCADA');
reset role;
select pg_temp.ok((select name from comun.usuarios where email = 'dueno.a@prueba.es') = 'Ana García', 'dueño con nombre');
select pg_temp.ok((select name from comun.usuarios where email = 'pepa.b@prueba.es') <> 'Otra', 'la otra empresa no cambia');
select pg_temp.ok(not has_function_privilege('anon', 'public.nombre_miembro_turnos(integer, text)', 'execute'), 'anon no');
select 'NOMBRE_MIEMBRO_OK';
