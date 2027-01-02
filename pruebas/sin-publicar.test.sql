-- Pruebas de la v0.99: qué días aún no están publicados para cada conserje. Datos inventados, dos empresas.
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
create function pg_temp.rol(p_slug text, p_nombre text) returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = p_slug and r.nombre = p_nombre $$;
create function pg_temp.com(p text) returns bigint language sql security definer as $$ select id from turnos.comunidades_turnos where nombre = p $$;
create function pg_temp.tra(p text) returns bigint language sql security definer as $$ select id from turnos.trabajadores_turnos where nombre = p $$;
-- «primero a último (cuántos)» de los días sin publicar de quien ha entrado, del 20 de enero al 10 de febrero.
create function pg_temp.sin() returns text language sql as $$
  select coalesce(min(x) || ' a ' || max(x), 'nada') || ' (' || count(x) || ')' from jsonb_array_elements_text(public.mis_turnos_turnos('2027-01-20', '2027-02-10')->'sin_publicar') x $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.guardar_comunidad_turnos('{"nombre":"Norte"}'), public.guardar_comunidad_turnos('{"nombre":"Sur"}');
select public.guardar_trabajador_turnos('{"nombre":"Ciro Uno"}'), public.guardar_trabajador_turnos('{"nombre":"Dani Dos"}'), public.guardar_trabajador_turnos('{"nombre":"Eva Suplente"}');
-- Ciro: Norte entre semana y Sur los sábados. Dani: solo Sur. Eva: en ningún turno de siempre.
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', pg_temp.com('Norte'), 'desde', '7:00', 'hasta', '15:00', 'dias', '[1,2,3]'::jsonb,
  'personas', jsonb_build_object('1', pg_temp.tra('Ciro Uno'), '2', pg_temp.tra('Ciro Uno'), '3', pg_temp.tra('Ciro Uno'))));
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', pg_temp.com('Sur'), 'desde', '7:00', 'hasta', '15:00', 'dias', '[4,5,6]'::jsonb,
  'personas', jsonb_build_object('4', pg_temp.tra('Dani Dos'), '5', pg_temp.tra('Dani Dos'), '6', pg_temp.tra('Ciro Uno'))));
select public.dar_acceso_turnos(jsonb_build_object('email', e || '@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Conserje'), 'trabajador_id', pg_temp.tra(n)))
  from (values ('ciro', 'Ciro Uno'), ('dani', 'Dani Dos'), ('eva', 'Eva Suplente')) v(e, n);
-- 1 · Nada preparado: todo sin publicar, para los tres.
select pg_temp.como(x), pg_temp.ok(pg_temp.sin() = '2027-01-20 a 2027-02-10 (22)', 'nada preparado ' || x) from unnest(array['ciro@prueba.es', 'dani@prueba.es', 'eva@prueba.es']) x;
-- 2 · Enero preparado pero en borrador: igual, y sin decir nada del borrador.
select pg_temp.como('dueno.a@prueba.es'); select public.preparar_mes_turnos('2027-01-01', null, '[]') is not null;
select pg_temp.como('ciro@prueba.es'); select pg_temp.ok(pg_temp.sin() = '2027-01-20 a 2027-02-10 (22)' and public.mis_turnos_turnos('2027-01-20', '2027-02-10')->'turnos' = '[]', 'borrador');
-- 3 · Enviado solo Sur: Dani ya tiene enero; a Ciro le falta Norte aunque vea su sábado; a Eva, también.
select pg_temp.como('dueno.a@prueba.es'); select public.enviar_mes_comunidad_turnos('2027-01-01', pg_temp.com('Sur')) is not null;
select pg_temp.como('dani@prueba.es'); select pg_temp.ok(pg_temp.sin() = '2027-02-01 a 2027-02-10 (10)', 'Dani, enero publicado');
select pg_temp.como('ciro@prueba.es'); select pg_temp.ok(pg_temp.sin() = '2027-01-20 a 2027-02-10 (22)' and jsonb_array_length(public.mis_turnos_turnos('2027-01-20', '2027-02-10')->'turnos') = 2, 'Ciro, a medias');
select pg_temp.como('eva@prueba.es'); select pg_temp.ok(pg_temp.sin() = '2027-01-20 a 2027-02-10 (22)', 'Eva, a medias');
-- 4 · Enviadas las dos: enero completo para todos. El dueño, en «Ver como», lo mismo.
select pg_temp.como('dueno.a@prueba.es'); select public.enviar_mes_comunidad_turnos('2027-01-01', pg_temp.com('Norte')) is not null;
select pg_temp.como(x), pg_temp.ok(pg_temp.sin() = '2027-02-01 a 2027-02-10 (10)', 'enero completo ' || x) from unnest(array['ciro@prueba.es', 'dani@prueba.es', 'eva@prueba.es']) x;
select pg_temp.como('dueno.a@prueba.es'); select pg_temp.ok(jsonb_array_length(public.sin_publicar_persona_turnos(pg_temp.tra('Ciro Uno'), '2027-01-20', '2027-02-10')) = 10, 'ver como');
-- 5 · Un mes vacío no se puede enviar, y sigue sin publicar.
select pg_temp.falla(format('select public.enviar_mes_comunidad_turnos(''2027-02-01'', %s)', pg_temp.com('Sur')), 'MES_VACIO');
select pg_temp.como('dani@prueba.es'); select pg_temp.ok(pg_temp.sin() = '2027-02-01 a 2027-02-10 (10)', 'febrero vacío');
-- 6 · Permisos: un conserje no mira los de otro; otra empresa, tampoco; anon, nada.
select pg_temp.falla(format('select public.sin_publicar_persona_turnos(%s, ''2027-01-20'', ''2027-02-10'')', pg_temp.tra('Ciro Uno')), 'SIN_PERMISO');
select pg_temp.como('dueno.b@prueba.es'); select pg_temp.falla(format('select public.sin_publicar_persona_turnos(%s, ''2027-01-20'', ''2027-02-10'')', pg_temp.tra('Ciro Uno')), 'DATOS_NO_VALIDOS');
-- 7 · Empresa sin turnos de siempre (horario fijo de antes): como hasta ahora.
select public.dar_acceso_turnos(jsonb_build_object('email', 'pepa@prueba.es', 'rol_id', pg_temp.rol('conserjeria-b', 'Conserje'), 'trabajador_id', public.guardar_trabajador_turnos('{"nombre":"Pepa"}')->>'id')) is not null;
select pg_temp.como('pepa@prueba.es'); select pg_temp.ok(pg_temp.sin() = 'nada (0)', 'sin turnos de siempre');
reset role;
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon, dos');
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.sin_publicar_turnos(integer,bigint,date,date)', 'execute'), 'ayuda cerrada');
select 'SIN_PUBLICAR_OK';
