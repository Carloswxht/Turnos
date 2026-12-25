-- Pruebas de la v0.60: cada conserje guarda la última foto de sus turnos que vio (aviso «Tiene un cambio en sus turnos»).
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
select public.dar_acceso_turnos(jsonb_build_object('email', 'luis.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'),
  'trabajador_id', public.guardar_trabajador_turnos('{"nombre":"Luis Uno"}')->>'id')) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'enc.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado'))) is not null;
select pg_temp.como('dueno.b@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'pepa.b@prueba.es', 'rol_id', pg_temp.rol('conserjeria-b', 'Conserje'),
  'trabajador_id', public.guardar_trabajador_turnos('{"nombre":"Pepa Dos"}')->>'id')) is not null;

-- El conserje empieza sin foto, guarda la suya y la lee; la vuelve a guardar y se sobrescribe.
select pg_temp.como('luis.a@prueba.es');
select pg_temp.ok(public.mis_vistos_turnos() is null, 'sin foto al principio');
select public.guardar_vistos_turnos('{"hasta":"2027-01-05","dias":{"2026-12-31":"Edificio Sur 7:00-15:00"}}');
select pg_temp.ok(public.mis_vistos_turnos()->'dias'->>'2026-12-31' = 'Edificio Sur 7:00-15:00', 'lee su foto');
select public.guardar_vistos_turnos('{"hasta":"2027-01-05","dias":{"2026-12-31":"libre"}}');
select pg_temp.ok(public.mis_vistos_turnos()->'dias'->>'2026-12-31' = 'libre', 'se sobrescribe');
select pg_temp.falla($$select public.guardar_vistos_turnos('[]')$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.guardar_vistos_turnos('{"dias":[]}')$$, 'DATOS_NO_VALIDOS');
select pg_temp.falla($$select public.guardar_vistos_turnos(jsonb_build_object('dias', jsonb_build_object('x', repeat('a', 21000))))$$, 'DATOS_NO_VALIDOS');

-- Otra empresa no ve la foto de Luis; el encargado (sin «mis_turnos») y sin cuenta, nada.
select pg_temp.como('pepa.b@prueba.es');
select pg_temp.ok(public.mis_vistos_turnos() is null, 'la otra empresa no ve la foto de Luis');
select public.guardar_vistos_turnos('{"dias":{"2026-12-31":"Torre 8:00-16:00"}}');
select pg_temp.como('luis.a@prueba.es');
select pg_temp.ok(public.mis_vistos_turnos()->'dias'->>'2026-12-31' = 'libre', 'la de Pepa no pisa la de Luis');
select pg_temp.como('enc.a@prueba.es');
select pg_temp.falla($$select public.mis_vistos_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_vistos_turnos('{"dias":{}}')$$, 'SIN_PERMISO');
select pg_temp.como('');
select pg_temp.falla($$select public.mis_vistos_turnos()$$, 'SESION_CADUCADA');
-- La web no toca la tabla.
select pg_temp.falla($$select * from turnos.vistos_turnos$$, 'permission denied for schema turnos');
reset role;
select pg_temp.ok((select count(*) from turnos.vistos_turnos) = 2, 'dos fotos');
select pg_temp.ok(not has_function_privilege('anon', 'public.mis_vistos_turnos()', 'execute'), 'anon no lee');
select pg_temp.ok(not has_function_privilege('anon', 'public.guardar_vistos_turnos(jsonb)', 'execute'), 'anon no guarda');
select 'VISTOS_OK';
