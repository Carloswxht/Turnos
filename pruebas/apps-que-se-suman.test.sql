-- Pruebas de la v0.99 (bases v30): Turnos mira si la empresa lo tiene contratado, no su tipo. Datos inventados.
-- A = de Turnos. F = de otra app («prueba») que suma Turnos. G = de otra app sin Turnos.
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
create function pg_temp.neg(p_slug text) returns integer language sql security definer as $$ select id from comun.negocios where slug = p_slug $$;
create function pg_temp.app(p_slug text, p_app text, p_si boolean) returns void language sql security definer as $$
  insert into comun.productos_contratados (negocio_id, producto, activo) values (pg_temp.neg(p_slug), p_app, p_si)
  on conflict (negocio_id, producto) do update set activo = excluded.activo $$;
create function pg_temp.cuentas() returns bigint language sql security definer as $$ select count(*) from comun.usuarios $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- La otra app: su dueño lo dice ella.
create table comun.duenos_prueba (id integer primary key);
create function public.es_dueno_prueba(p_usuario integer) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from comun.duenos_prueba where id = p_usuario) $$;
insert into comun.negocios (slug, nombre, tipo) values ('empresa-f', 'Empresa F', 'prueba'), ('empresa-g', 'Empresa G', 'prueba'), ('autonomialab', 'autonomIA Lab', 'plataforma');
insert into comun.usuarios (negocio_id, email, name, password_hash)
select pg_temp.neg(s), e, n, 'x' from (values ('empresa-f', 'dueno.f@prueba.es', 'Fina'), ('empresa-f', 'leo.f@prueba.es', 'Leo Uno'), ('empresa-f', 'mar.f@prueba.es', 'Mar Dos'),
  ('empresa-g', 'dueno.g@prueba.es', 'Gema'), ('autonomialab', 'plataforma@prueba.es', 'Carlos')) v(s, e, n);
insert into comun.duenos_prueba select id from comun.usuarios where email in ('dueno.f@prueba.es', 'dueno.g@prueba.es');
select pg_temp.app('empresa-f', 'prueba', true), pg_temp.app('empresa-g', 'prueba', true);
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;

set role authenticated;
-- 1 · Sin contratar: nadie entra, ni el dueño, y su enlace no enseña nada.
select pg_temp.como('dueno.f@prueba.es');
select pg_temp.ok(public.yo_turnos() = '{"otra_cuenta": true, "motivo": "sin_app"}', 'sin la app no entra');
select pg_temp.falla('select public.equipo_turnos()', 'SESION_CADUCADA');
select pg_temp.ok(public.marca_publica_turnos('empresa-f') is null, 'sin la app, sin imagen');
-- 2 · Encendida: un empleado que llega antes que el dueño no entra, y se le dice por qué.
select pg_temp.app('empresa-f', 'turnos', true);
select pg_temp.como('leo.f@prueba.es');
select pg_temp.ok(public.yo_turnos()->>'motivo' = 'sin_acceso', 'empleado sin acceso');
select pg_temp.falla('select public.equipo_turnos()', 'SESION_CADUCADA');
-- 3 · El dueño entra como dueño, dos veces sin repetir, y la empresa queda lista.
select pg_temp.como('dueno.f@prueba.es');
select pg_temp.ok((public.yo_turnos()->>'es_dueno')::boolean and public.yo_turnos()->'empresa'->>'slug' = 'empresa-f', 'el dueño entra como dueño');
select pg_temp.ok(jsonb_array_length(public.equipo_turnos()->'roles') = 5 and jsonb_array_length(public.equipo_turnos()->'miembros') = 1, 'roles por defecto y solo él');
select pg_temp.ok((select string_agg(x->>'email', ',') from jsonb_array_elements(public.equipo_turnos()->'personas') x) = 'leo.f@prueba.es,mar.f@prueba.es', 'personas de su empresa');
select pg_temp.ok(public.marca_publica_turnos('empresa-f')->>'nombre' = 'Empresa F' and public.manifiesto_turnos('empresa-f')->>'name' = 'Empresa F', 'su imagen con el enlace');
-- 4 · Dar acceso a Leo: su misma cuenta, ninguna nueva.
create temp table antes as select pg_temp.cuentas() n;
select pg_temp.ok((public.dar_acceso_turnos(jsonb_build_object('email', ' Leo.F@prueba.es. ', 'rol_id', pg_temp.rol('empresa-f', 'Conserje'),
  'trabajador_id', public.guardar_trabajador_turnos('{"nombre":"Leo Uno"}')->>'id'))->>'ya')::boolean, 'ya tenía cuenta');
select pg_temp.ok(pg_temp.cuentas() = (select n from antes), 'ninguna cuenta nueva');
select pg_temp.ok((select string_agg(x->>'email', ',') from jsonb_array_elements(public.equipo_turnos()->'personas') x) = 'mar.f@prueba.es', 'Leo ya no sale sin acceso');
select pg_temp.falla(format('select public.dar_acceso_turnos(jsonb_build_object(''email'', ''leo.f@prueba.es'', ''rol_id'', %s))', pg_temp.rol('empresa-f', 'Encargado')), 'EMAIL_EN_USO');
select pg_temp.como('leo.f@prueba.es');
select pg_temp.ok(public.yo_turnos()->'permisos' = '["mis_turnos"]' and not (public.yo_turnos()->>'es_dueno')::boolean, 'Leo entra y solo ve sus turnos');
select pg_temp.falla('select public.equipo_turnos()', 'SIN_PERMISO');
-- 5 · Nadie mete a alguien de otra empresa; el dueño de G (sin Turnos) no entra; A no ve nada de F.
select pg_temp.como('dueno.f@prueba.es');
select pg_temp.falla(format('select public.dar_acceso_turnos(jsonb_build_object(''email'', ''dueno.g@prueba.es'', ''rol_id'', %s))', pg_temp.rol('empresa-f', 'Encargado')), 'EMAIL_EN_USO');
select pg_temp.como('dueno.g@prueba.es'); select pg_temp.ok(public.yo_turnos()->>'motivo' = 'sin_app', 'G no tiene Turnos');
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok((public.yo_turnos()->>'es_dueno')::boolean and public.equipo_turnos()->'personas' = '[]', 'A, como siempre');
select pg_temp.falla(format('select public.dar_acceso_turnos(jsonb_build_object(''email'', ''mar.f@prueba.es'', ''rol_id'', %s))', pg_temp.rol('conserjeria-a', 'Encargado')), 'EMAIL_EN_USO');
-- 6 · Apagar Turnos corta Turnos y nada más; al encenderla, todo sigue.
select pg_temp.app('empresa-f', 'turnos', false);
select pg_temp.como('leo.f@prueba.es'); select pg_temp.ok(public.yo_turnos()->>'motivo' = 'sin_app', 'apagada, no entra'); select pg_temp.falla('select public.mis_turnos_turnos(current_date, current_date)', 'SESION_CADUCADA');
select pg_temp.app('empresa-f', 'turnos', true); select pg_temp.ok(public.yo_turnos()->'permisos' = '["mis_turnos"]', 'encendida otra vez, igual que antes');
-- 7 · Panel de plataforma: salen las dos; la baja de F no apaga la empresa; la de A, con otra app encendida, tampoco; sin ella, sí.
select pg_temp.como('plataforma@prueba.es');
select pg_temp.ok(public.yo_turnos()->>'motivo' = 'sin_app', 'la cuenta de plataforma no es de Turnos');
select pg_temp.ok((select string_agg(x->>'slug' || ':' || (x->>'principal') || ':' || (x->>'activo'), ',' order by x->>'slug') from jsonb_array_elements(public.plataforma_empresas_turnos()) x)
  = 'conserjeria-a:turnos:true,empresa-f:prueba:true', 'las dos, y G no');
select pg_temp.ok(not (public.plataforma_estado_empresa_turnos(pg_temp.neg('empresa-f'), false)->>'activo')::boolean, 'F de baja en Turnos');
select pg_temp.falla(format('select public.plataforma_estado_empresa_turnos(%s, false)', pg_temp.neg('empresa-g')), 'NO_EXISTE');
select pg_temp.app('conserjeria-a', 'prueba', true); select public.plataforma_estado_empresa_turnos(pg_temp.neg('conserjeria-a'), false) is not null;
reset role;
select pg_temp.ok((select bool_and(activo) from comun.negocios) and (select activo from comun.productos_contratados where negocio_id = pg_temp.neg('empresa-f') and producto = 'prueba'), 'las empresas y sus otras apps siguen');
set role authenticated;
select pg_temp.como('plataforma@prueba.es'); select pg_temp.app('conserjeria-a', 'prueba', false); select public.plataforma_estado_empresa_turnos(pg_temp.neg('conserjeria-a'), false) is not null;
reset role; select pg_temp.ok(not (select activo from comun.negocios where slug = 'conserjeria-a'), 'A entera de baja');
set role authenticated; select pg_temp.como('plataforma@prueba.es'); select pg_temp.ok((public.plataforma_estado_empresa_turnos(pg_temp.neg('conserjeria-a'), true)->>'activo')::boolean, 'A otra vez de alta');
-- 8 · Empresa entera de baja: no entra en ninguna. Ayudas cerradas y anon con sus dos funciones.
reset role; update comun.negocios set activo = false where slug = 'empresa-f'; update comun.productos_contratados set activo = true where negocio_id = pg_temp.neg('empresa-f'); set role authenticated;
select pg_temp.como('dueno.f@prueba.es'); select pg_temp.ok(public.yo_turnos()->>'motivo' = 'sin_app', 'empresa de baja');
reset role;
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon, dos');
select pg_temp.ok(not exists (select 1 from pg_proc p where p.proname in ('con_turnos', 'cliente_turnos', 'dueno_otra_app_turnos', 'preparar_turnos') and has_function_privilege('authenticated', p.oid, 'execute')), 'ayudas cerradas');
select 'SUMAN_OK';
