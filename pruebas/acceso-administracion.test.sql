-- v0.93 · Administración da acceso solo a conserjes y limpiadoras.
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if; return; end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$ begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
create function pg_temp.rol(p text, p_slug text default 'acc-a') returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = p_slug and r.nombre = p $$;
create function pg_temp.v(p text) returns bigint language sql as $$ select current_setting('prueba.' || p)::bigint $$;
create function pg_temp.pon(p text, p_v bigint) returns text language sql as $$ select set_config('prueba.' || p, p_v::text, false) $$;
create function pg_temp.dar(p_email text, p_rol bigint, p_t bigint) returns text language sql as $$
  select format('select public.dar_acceso_turnos(%L::jsonb)', jsonb_build_object('email', p_email, 'rol_id', p_rol, 'trabajador_id', p_t)) $$;
create function pg_temp.cuenta(p text) returns text language sql as $$ select public.acceso_persona_turnos(pg_temp.v(p))->>'cuenta' $$;
create function pg_temp.apagar(p_email text) returns void language sql security definer as $$
  update turnos.miembros_turnos set activo = false where usuario_id = (select id from comun.usuarios where email = p_email) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select privado.alta_empresa_turnos('Acc A', 'acc-a', 'acc.a@prueba.es', 'Dora') is not null;
select privado.alta_empresa_turnos('Acc B', 'acc-b', 'acc.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('acc.b@prueba.es');
select pg_temp.pon('ajena', (public.guardar_trabajador_turnos('{"nombre":"Ajena Acc"}')->>'id')::bigint);
select pg_temp.como('acc.a@prueba.es');
select pg_temp.pon(lower(n), (public.guardar_trabajador_turnos(jsonb_build_object('nombre', n || ' Acc'))->>'id')::bigint) from unnest(array['Ana','Luis','Juan','Eva']) n;
select public.dar_acceso_turnos(jsonb_build_object('email', 'acc.admin@prueba.es', 'rol_id', pg_temp.rol('Administración'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'acc.enc@prueba.es', 'rol_id', pg_temp.rol('Encargado'), 'trabajador_id', pg_temp.v('juan'))) is not null;   -- el dueño, como siempre
select pg_temp.pon('mezcla', (public.guardar_rol_turnos('{"nombre":"Mezcla","permisos":["mis_turnos","editar_cuadrante"],"activo":true}')->>'id')::bigint);
select pg_temp.pon('apagado', (public.guardar_rol_turnos('{"nombre":"Apagado","permisos":["mis_turnos"],"activo":false}')->>'id')::bigint);

select public.guardar_rol_turnos(jsonb_build_object('id', pg_temp.v('apagado'), 'nombre', 'Apagado', 'permisos', array['mis_turnos'], 'activo', false)) is not null;

select pg_temp.como('acc.admin@prueba.es');
select pg_temp.ok(pg_temp.cuenta('ana') = 'no' and pg_temp.cuenta('juan') = 'otro_rol', 'quién tiene cuenta');
select pg_temp.ok((select array_agg(x->>'nombre' order by x->>'nombre') from jsonb_array_elements(public.acceso_persona_turnos(pg_temp.v('ana'))->'roles') x) = array['Conserje','Limpiadora'], 'solo Conserje y Limpiadora');
select public.dar_acceso_turnos(jsonb_build_object('email', 'acc.ana@prueba.es', 'rol_id', pg_temp.rol('Conserje'), 'trabajador_id', pg_temp.v('ana'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'acc.eva@prueba.es', 'rol_id', pg_temp.rol('Limpiadora'), 'trabajador_id', pg_temp.v('eva'))) is not null;
select pg_temp.ok(pg_temp.cuenta('ana') = 'si' and pg_temp.cuenta('eva') = 'si', 'con acceso');
-- Ningún otro rol, ni apagado, ni sin persona, ni de otra empresa; ni el resto del equipo.
select pg_temp.falla(pg_temp.dar('x1@prueba.es', pg_temp.rol(r), pg_temp.v('luis')), 'SIN_PERMISO') from unnest(array['Administración','Encargado','Contabilidad','Mezcla','Apagado']) r;
select pg_temp.falla(pg_temp.dar('x1@prueba.es', pg_temp.rol('Conserje'), null), 'FALTA_PERSONA');
select pg_temp.falla(pg_temp.dar('x1@prueba.es', pg_temp.rol('Conserje', 'acc-b'), pg_temp.v('luis')), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.acceso_persona_turnos(%s)', pg_temp.v('ajena')), 'DATOS_NO_VALIDOS');
select pg_temp.falla('select public.equipo_turnos()', 'SIN_PERMISO');
select pg_temp.falla(format('select public.guardar_miembro_turnos(%L::jsonb)', jsonb_build_object('id', 1, 'rol_id', pg_temp.rol('Administración'), 'activo', true)), 'SIN_PERMISO');
select pg_temp.apagar('acc.ana@prueba.es');
select pg_temp.ok(pg_temp.cuenta('ana') = 'apagada', 'apagada');
-- El encargado y el conserje, nada.
select pg_temp.como(c), pg_temp.falla(pg_temp.dar('x1@prueba.es', pg_temp.rol('Conserje'), pg_temp.v('luis')), 'SIN_PERMISO'),
       pg_temp.falla(format('select public.acceso_persona_turnos(%s)', pg_temp.v('luis')), 'SIN_PERMISO') from unnest(array['acc.enc@prueba.es', 'acc.eva@prueba.es']) c;
reset role;
select pg_temp.ok(not exists (select 1 from comun.usuarios where email = 'x1@prueba.es'), 'no se creó ninguna');
select pg_temp.ok(not has_function_privilege('anon', 'public.dar_acceso_turnos(jsonb)', 'execute') and not has_function_privilege('anon', 'public.acceso_persona_turnos(bigint)', 'execute'), 'anon');
select 'ACCESO_ADMIN_OK';
