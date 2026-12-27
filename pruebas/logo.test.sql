-- v0.69 · El dueño sube el logo de su empresa (Postgres local: ver pruebas/base.sh).
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
grant execute on function pg_temp.falla(text, text) to authenticated, anon, service_role;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon, service_role;
create function pg_temp.auth(p_email text) returns uuid language sql security definer as $$
  select auth_id from comun.usuarios where email = p_email $$;
grant execute on function pg_temp.auth(text) to service_role;
create function pg_temp.neg(p_slug text) returns integer language sql security definer as $$
  select id from comun.negocios where slug = p_slug $$;
grant execute on function pg_temp.neg(text) to service_role;
create function pg_temp.marca(p_slug text) returns jsonb language sql security definer as $$
  select a.marca from turnos.ajustes_turnos a join comun.negocios n on n.id = a.negocio_id where n.slug = p_slug $$;
grant execute on function pg_temp.marca(text) to authenticated;
create function pg_temp.url(p_slug text, p_fin text default 'aaaaaaaaaaaaaaaaaaaaaaaa.png') returns text language sql security definer as $$
  select 'https://dorunbacwnkwdatfscri.supabase.co/storage/v1/object/public/logos-turnos/' || id || '/' || p_fin from comun.negocios where slug = p_slug $$;
grant execute on function pg_temp.url(text, text) to authenticated;
create function pg_temp.rol(p_slug text, p_nombre text) returns bigint language sql security definer as $$
  select r.id from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id where n.slug = p_slug and r.nombre = p_nombre $$;
grant execute on function pg_temp.rol(text, text) to authenticated;

-- Dos empresas; en A, además del dueño, una cuenta de Administración.
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es',
  'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;

reset role;
grant execute on function pg_temp.neg(text) to authenticated;
insert into comun.negocios (slug, nombre, tipo) values ('autonomialab', 'autonomIA Lab', 'plataforma');
insert into comun.usuarios (negocio_id, email, name, password_hash) values (pg_temp.neg('autonomialab'), 'plataforma@prueba.es', 'P', 'x');
-- A ya tenía un logo de antes, con una dirección de fuera; B, ninguno.
update turnos.ajustes_turnos set marca = '{"nombre":"Mi App","color":"#8a1c2b","logo":"https://viejo.es/logo.png"}' where negocio_id = pg_temp.neg('conserjeria-a');

set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
-- El de antes sigue valiendo: la web vieja lo manda tal cual y la nueva no manda «logo».
select pg_temp.ok(public.guardar_marca_turnos('{"nombre":"Mi App","color":"#8a1c2b","logo":"https://viejo.es/logo.png"}')->>'logo' = 'https://viejo.es/logo.png', 'el de antes, web vieja');
select pg_temp.ok(public.guardar_marca_turnos('{"nombre":"Mi App","color":"#0b6e4f"}')->>'logo' = 'https://viejo.es/logo.png', 'sin clave logo se queda');
select pg_temp.ok(public.manifiesto_turnos('conserjeria-a')->'icons'->0->>'src' like '%/icons/icono-192.png', 'un logo de fuera no es icono');
-- Subir: solo cambia el logo; el nombre y el color se quedan.
select pg_temp.ok(public.guardar_logo_turnos(pg_temp.url('conserjeria-a')) = jsonb_build_object('nombre', 'Mi App', 'color', '#0b6e4f', 'logo', pg_temp.url('conserjeria-a')), 'pone el logo');
select pg_temp.ok(pg_temp.marca('conserjeria-b')->>'logo' is null, 'B sin tocar');
select pg_temp.ok(public.marca_publica_turnos('conserjeria-a')->>'logo' = pg_temp.url('conserjeria-a'), 'sale al entrar con el enlace');
select pg_temp.ok(public.manifiesto_turnos('conserjeria-a')->'icons' = jsonb_build_array(jsonb_build_object('src', pg_temp.url('conserjeria-a'), 'sizes', '512x512', 'type', 'image/png', 'purpose', 'any')), 'y de icono al instalar');
select pg_temp.ok(public.guardar_logo_turnos(pg_temp.url('conserjeria-a', 'bbbbbbbbbbbbbbbbbbbbbbbb.jpg'))->>'logo' like '%.jpg', 'jpg vale');
select pg_temp.ok(public.manifiesto_turnos('conserjeria-a')->'icons'->0->>'src' like '%/icons/icono-192.png', 'un jpg no es icono');
select public.guardar_logo_turnos(pg_temp.url('conserjeria-a')) is not null;
-- Nada de fuera, ni «data:», ni de la carpeta de otra empresa, ni nombres raros. Tampoco por guardar_marca.
select pg_temp.falla(format('select public.guardar_logo_turnos(%L)', x), 'LOGO_NO_VALIDO') from unnest(array['https://mal.es/a.png', 'http://mal.es/a.png',
  'data:image/png;base64,AAAA', 'javascript:alert(1)', 'https://viejo.es/logo.png', pg_temp.url('conserjeria-b'), pg_temp.url('conserjeria-a', '../2/aaaaaaaaaaaaaaaaaaaaaaaa.png'),
  pg_temp.url('conserjeria-a', 'x.svg'), pg_temp.url('conserjeria-a') || '?x=1', 'https://mal.es/?' || pg_temp.url('conserjeria-a')]) x;
select pg_temp.falla(format('select public.guardar_marca_turnos(%L)', jsonb_build_object('color', '#000000', 'logo', pg_temp.url('conserjeria-b'))), 'LOGO_NO_VALIDO');
select pg_temp.falla($$select public.guardar_marca_turnos('{"color":"#000000","logo":"https://mal.es/a.png"}')$$, 'LOGO_NO_VALIDO');
select pg_temp.falla('select public.guardar_marca_turnos(null)', 'DATOS_NO_VALIDOS');
-- El icono propio manda sobre el logo; al quitarlo, vuelve el logo.
select public.guardar_icono_turnos('https://x.supabase.co/storage/v1/object/public/turnos/iconos/1-abc.png') is not null;
select pg_temp.ok(public.manifiesto_turnos('conserjeria-a')->'icons'->0->>'src' like '%/iconos/1-abc.png', 'manda el icono propio');
select public.guardar_icono_turnos(null) is not null;
select pg_temp.ok(public.manifiesto_turnos('conserjeria-a')->'icons'->0->>'src' = pg_temp.url('conserjeria-a'), 'vuelve el logo');
-- El dueño no puede usar la función de la plataforma ni la del permiso.
select pg_temp.falla(format('select public.plataforma_logo_turnos(%s, null)', pg_temp.neg('conserjeria-b')), 'SIN_PERMISO');
select pg_temp.falla($$select public.logo_permiso_turnos(null, null)$$, 'permission denied for function logo_permiso_turnos');
select pg_temp.falla($$select privado.poner_logo_turnos(1, null)$$, 'permission denied for schema privado');
-- Administración y sin sesión, no.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.falla($$select public.guardar_logo_turnos(null)$$, 'SIN_PERMISO');
select pg_temp.falla($$select public.guardar_marca_turnos('{"color":"#000000"}')$$, 'SIN_PERMISO');
select pg_temp.como('nadie@prueba.es');
select pg_temp.falla($$select public.guardar_logo_turnos(null)$$, 'SESION_CADUCADA');
-- La plataforma, el de cualquiera (pero de la carpeta de esa empresa).
select pg_temp.como('plataforma@prueba.es');
select pg_temp.ok(public.plataforma_logo_turnos(pg_temp.neg('conserjeria-b'), pg_temp.url('conserjeria-b'))->>'logo' = pg_temp.url('conserjeria-b'), 'plataforma pone el de B');
select pg_temp.ok(public.plataforma_guardar_empresa_turnos(pg_temp.neg('conserjeria-b'), '{"marca":{"nombre":"B","color":"#000000"}}')->'marca'->>'logo' = pg_temp.url('conserjeria-b'), 'guardar la ficha no quita el logo');
select pg_temp.falla(format('select public.plataforma_logo_turnos(%s, %L)', pg_temp.neg('conserjeria-b'), pg_temp.url('conserjeria-a')), 'LOGO_NO_VALIDO');
select pg_temp.falla('select public.plataforma_logo_turnos(999999, null)', 'NO_EXISTE');
select pg_temp.falla(format('select public.plataforma_logo_turnos(%s, null)', pg_temp.neg('autonomialab')), 'NO_EXISTE');
-- Quitar.
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok(public.guardar_logo_turnos('  ') = '{"nombre":"Mi App","color":"#0b6e4f","logo":null}', 'quitar: se quedan nombre y color');
select pg_temp.ok(public.manifiesto_turnos('conserjeria-a')->'icons'->0->>'src' like '%/icons/icono-192.png', 'vuelve la T');
reset role;
select pg_temp.ok(public.marca_correo_turnos(pg_temp.neg('conserjeria-b'))->>'logo' like '%/logos-turnos/%', 'sale en los correos');

-- El permiso de subida (lo llama la Edge Function con service_role).
set role service_role;
select pg_temp.ok(public.logo_permiso_turnos(pg_temp.auth('dueno.a@prueba.es'), null) = pg_temp.neg('conserjeria-a'), 'dueño A: la suya');
select pg_temp.falla(format('select public.logo_permiso_turnos(%L, %s)', pg_temp.auth('dueno.a@prueba.es'), pg_temp.neg('conserjeria-b')), 'SIN_PERMISO');
select pg_temp.falla(format('select public.logo_permiso_turnos(%L, null)', pg_temp.auth('admin.a@prueba.es')), 'SIN_PERMISO');
select pg_temp.ok(public.logo_permiso_turnos(pg_temp.auth('plataforma@prueba.es'), pg_temp.neg('conserjeria-b')) = pg_temp.neg('conserjeria-b'), 'plataforma: la que diga');
select pg_temp.falla(format('select public.logo_permiso_turnos(%L, null)', pg_temp.auth('plataforma@prueba.es')), 'SESION_CADUCADA');
select pg_temp.falla(format('select public.logo_permiso_turnos(%L, 999999)', pg_temp.auth('plataforma@prueba.es')), 'NO_EXISTE');
select pg_temp.falla('select public.logo_permiso_turnos(null, null)', 'SESION_CADUCADA');
reset role;
update comun.negocios set activo = false where slug = 'conserjeria-a';
set role service_role;
select pg_temp.falla(format('select public.logo_permiso_turnos(%L, null)', pg_temp.auth('dueno.a@prueba.es')), 'SESION_CADUCADA');
reset role;
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
select 'LOGO_OK';
