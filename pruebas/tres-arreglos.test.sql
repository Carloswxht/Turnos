-- v0.97 · Baja en mitad de unas vacaciones, festivo con el mes ya relleno y 60 accesos por hora.
-- Dentro de pruebas/base.sh → TRES_ARREGLOS_OK
create temp table v (k text primary key, id bigint); grant all on v to authenticated;
create temp table j (k text primary key, d jsonb); grant all on j to authenticated;
create function pg_temp.v(p text) returns bigint language sql as $$ select id from v where k = p $$;
create function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALLA: %', t; end if; end $$;
create function pg_temp.falla(q text, cod text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm = cod then return; end if; raise exception 'FALLA: % dio %', q, sqlerrm; end; raise exception 'FALLA: % no dio error', q; end $$;
create function pg_temp.como(e text) returns void language plpgsql security definer as $$ begin perform set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = e), ''), false); end $$;
create function pg_temp.rol(n text) returns bigint language sql security definer as $$ select r.id from turnos.roles_turnos r join comun.negocios g on g.id = r.negocio_id where g.slug = 'tres-a' and r.nombre = n $$;
create function pg_temp.mira(q text) returns text language plpgsql security definer as $$ declare r text; begin execute q into r; return r; end $$;
select privado.alta_empresa_turnos('Tres A', 'tres-a', 'tres.a@prueba.es', 'Dueña') is not null, privado.alta_empresa_turnos('Tres B', 'tres-b', 'tres.b@prueba.es', 'Otro') is not null;
insert into v select 'a', id from comun.negocios where slug = 'tres-a';
with x as (insert into turnos.trabajadores_turnos (negocio_id, nombre) select pg_temp.v('a')::int, n from unnest(array['ana','luis','eva','paco','rosa']) n returning id, nombre) insert into v select nombre, id from x;
with x as (insert into turnos.comunidades_turnos (negocio_id, nombre) select pg_temp.v('a')::int, n from unnest(array['norte','sur','vacia']) n returning id, nombre) insert into v select nombre, id from x;
-- El primer miércoles del mes que viene (nunca domingo) y su mes.
create temp table f as select d::date d, date_trunc('month', d)::date m from generate_series(date_trunc('month', now() at time zone 'Europe/Madrid') + interval '1 month', date_trunc('month', now() at time zone 'Europe/Madrid') + interval '1 month 6 days', interval '1 day') d where extract(isodow from d) = 3; grant all on f to authenticated;
create function pg_temp.d(n int) returns date language sql as $$ select d + n from f $$;
create function pg_temp.novs() returns text language sql security definer as $$
  select string_agg(novedad || ' ' || (desde - pg_temp.d(0)) || '..' || (hasta - pg_temp.d(0)), ', ' order by desde) from turnos.cambios_turnos where trabajador_id = pg_temp.v('ana') and not anulado $$;
create function pg_temp.nov(n text, a int, b int, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('trabajador_id', pg_temp.v('ana'), 'novedad', n, 'desde', pg_temp.d(a), 'hasta', pg_temp.d(b)) || extra $$;
create function pg_temp.sobre() returns jsonb language sql security definer as $$ select jsonb_build_object('id', id, 'desde', desde, 'hasta', hasta) from turnos.cambios_turnos where trabajador_id = pg_temp.v('ana') and not anulado order by desde limit 1 $$;
create function pg_temp.limpia() returns void language sql security definer as $$ update turnos.cambios_turnos set anulado = true where trabajador_id = pg_temp.v('ana') $$;
create function pg_temp.dia(c text) returns text language sql security definer as $$
  select string_agg(to_char(t.desde, 'HH24') || ' ' || coalesce(w.nombre, '-'), ', ' order by t.desde, t.puesto_id) from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.comunidad_id = pg_temp.v(c) and t.fecha = pg_temp.d(0) and not t.anulado $$;
set role authenticated; select pg_temp.como('tres.a@prueba.es');

-- 1 · Baja en mitad de las vacaciones
select public.guardar_novedad_turnos(pg_temp.nov('vacaciones', 0, 14)) is not null;
select pg_temp.falla('select public.guardar_novedad_turnos(pg_temp.nov(''baja'', 7, 9))', 'NOVEDAD_SOLAPADA');
select pg_temp.ok((select jsonb_array_length(n) = 1 and n->0->>'novedad' = 'vacaciones' and (n->0->>'desde')::date = pg_temp.d(0) from public.novedades_en_turnos(pg_temp.v('ana'), pg_temp.d(7), pg_temp.d(9), null) n), 'dice cuál hay');
select pg_temp.ok(public.partir_novedad_turnos(pg_temp.nov('baja', 7, 9), pg_temp.sobre(), true) ? 'sin_cubrir' and pg_temp.novs() = 'vacaciones 0..6, baja 7..9, vacaciones 10..14', 'parte y sigue: ' || pg_temp.novs());
select pg_temp.limpia(); select public.guardar_novedad_turnos(pg_temp.nov('vacaciones', 0, 14)) is not null;
select public.partir_novedad_turnos(pg_temp.nov('baja', 7, 9), pg_temp.sobre(), false) is not null;
select pg_temp.ok(pg_temp.novs() = 'vacaciones 0..6, baja 7..9', 'sin seguir: ' || pg_temp.novs());
select pg_temp.limpia(); select public.guardar_novedad_turnos(pg_temp.nov('vacaciones', 0, 14)) is not null;
select public.partir_novedad_turnos(pg_temp.nov('baja', 7, 7, '{"sin_fin": true}'), pg_temp.sobre(), true) is not null;
select pg_temp.ok(pg_temp.novs() = 'vacaciones 0..6, baja 7..372', 'baja sin fecha de vuelta: ' || pg_temp.novs());
select pg_temp.limpia(); select public.guardar_novedad_turnos(pg_temp.nov('vacaciones', 0, 14)) is not null;
select public.partir_novedad_turnos(pg_temp.nov('baja', -2, 5), pg_temp.sobre(), true) is not null;
select pg_temp.ok(pg_temp.novs() = 'baja -2..5, vacaciones 6..14', 'empieza antes: ' || pg_temp.novs());
select pg_temp.limpia(); select public.guardar_novedad_turnos(pg_temp.nov('vacaciones', 0, 4)) is not null, public.guardar_novedad_turnos(pg_temp.nov('permiso', 8, 9)) is not null;
select pg_temp.falla('select public.partir_novedad_turnos(pg_temp.nov(''baja'', 3, 8), pg_temp.sobre(), false)', 'NOVEDAD_SOLAPADA');
select pg_temp.ok(pg_temp.novs() = 'vacaciones 0..4, permiso 8..9', 'con dos no se toca nada: ' || pg_temp.novs());
select pg_temp.falla('select public.partir_novedad_turnos(pg_temp.nov(''baja'', 3, 4), pg_temp.sobre() || ''{"hasta":"2020-01-01"}'', false)', 'NOVEDAD_SOLAPADA');
select pg_temp.falla('select public.partir_novedad_turnos(pg_temp.nov(''baja'', 3, 4) || jsonb_build_object(''trabajador_id'', pg_temp.v(''luis'')), pg_temp.sobre(), false)', 'DATOS_NO_VALIDOS');
insert into j values ('sobre', pg_temp.sobre()); select pg_temp.como('tres.b@prueba.es');
select pg_temp.falla('select public.partir_novedad_turnos(pg_temp.nov(''baja'', 3, 4), (select d from j where k = ''sobre''), false)', 'DATOS_NO_VALIDOS');
select pg_temp.ok(public.novedades_en_turnos(pg_temp.v('ana'), pg_temp.d(0), pg_temp.d(9), null) = '[]', 'otra empresa no ve nada');
select pg_temp.como('tres.a@prueba.es'); select pg_temp.limpia();

-- 2 · Festivo con el mes ya relleno. Sur: P1 de 7 a 15 todos (Ana; festivos Luis), P2 de 15 a 23 laborables (Eva), P3 de 9 a 21 festivos (Eva).
-- Norte: dos que se cambian entre sí (Paco y Rosa), y P6 de 7 a 15, festivos, con Luis, que ya está en Sur a esa hora.
create function pg_temp.puesto(c text, a text, b text, dias jsonb, l text, fe text) returns bigint language sql as $$
  select (public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', pg_temp.v(c), 'desde', a, 'hasta', b, 'dias', dias,
    'personas', (select coalesce(jsonb_object_agg(d, pg_temp.v(case when d = '7' then fe else l end)), '{}') from jsonb_array_elements_text(dias) d where (case when d = '7' then fe else l end) is not null)))->>'id')::bigint $$;
insert into v values ('p1', pg_temp.puesto('sur', '07:00', '15:00', '[1,2,3,4,5,6,7]', 'ana', 'luis')), ('p2', pg_temp.puesto('sur', '15:00', '23:00', '[1,2,3,4,5]', 'eva', null)),
  ('p3', pg_temp.puesto('sur', '09:00', '21:00', '[7]', null, 'eva')), ('p4', pg_temp.puesto('norte', '10:00', '14:00', '[1,2,3,4,5,6,7]', 'paco', 'rosa')),
  ('p5', pg_temp.puesto('norte', '10:00', '14:00', '[1,2,3,4,5,6,7]', 'rosa', 'paco')), ('p7', pg_temp.puesto('vacia', '10:00', '14:00', '[7]', null, 'paco'));
select public.preparar_mes_turnos((select m from f), pg_temp.v('sur'), '[]') is not null, public.preparar_mes_turnos((select m from f), pg_temp.v('norte'), null) is not null;
insert into v values ('p6', pg_temp.puesto('norte', '07:00', '15:00', '[7]', null, 'luis'));
select pg_temp.ok(pg_temp.dia('sur') = '07 ana, 15 eva' and pg_temp.dia('norte') = '10 paco, 10 rosa', 'antes');
insert into j select 'hist', to_jsonb(pg_temp.mira('select count(*) from turnos.historial_turnos'));
insert into j select 'mira', public.festivo_turnos(pg_temp.d(0), 'Patrona', true, 'mirar', null);
select pg_temp.ok(pg_temp.dia('sur') = '07 ana, 15 eva' and pg_temp.dia('norte') = '10 paco, 10 rosa' and pg_temp.mira('select count(*) from turnos.historial_turnos') = (select d #>> '{}' from j where k = 'hist')
  and pg_temp.mira('select count(*) from turnos.festivos_turnos where activo') = '0', 'mirar no guarda nada');
select pg_temp.ok((select string_agg(e->>'que', ',' order by e->>'que') from j, jsonb_array_elements(d->'turnos') e where k = 'mira') = 'cambia,cambia,cambia,pone,pone,quita', 'lo que cambiaría');
select pg_temp.ok((select count(*) = 1 from j, jsonb_array_elements(d->'turnos') e where k = 'mira' and e->>'motivo' = 'ocupado' and (e->>'quiere')::bigint = pg_temp.v('luis')), 'Luis no puede en dos sitios');
select pg_temp.ok(public.festivo_turnos(pg_temp.d(0), 'Patrona', true, 'turnos', 'otra')->>'resultado' = 'cambiado' and pg_temp.dia('sur') = '07 ana, 15 eva', 'si cambió algo, no guarda');
select pg_temp.ok(public.festivo_turnos(pg_temp.d(0), 'Patrona', true, 'turnos', (select d->>'vista' from j where k = 'mira'))->>'resultado' = 'ok', 'guarda');
select pg_temp.ok(pg_temp.dia('sur') = '07 luis, 09 eva' and pg_temp.dia('norte') = '07 -, 10 rosa, 10 paco' and pg_temp.dia('vacia') is null, 'como un domingo: ' || pg_temp.dia('sur') || ' / ' || pg_temp.dia('norte'));
select pg_temp.ok(pg_temp.mira('select nombre from turnos.festivos_turnos where activo') = 'Patrona' and pg_temp.mira('select count(*) from turnos.historial_turnos where detalle ? ''festivo''') = '2', 'festivo e historial');
select pg_temp.ok(jsonb_array_length(public.festivo_turnos(pg_temp.d(0), 'Patrona', true, 'mirar', null)->'turnos') = 0, 'otra vez: nada que cambiar');
-- Volver atrás: todo como estaba.
select pg_temp.ok(public.festivo_turnos(pg_temp.d(0), null, false, 'turnos', public.festivo_turnos(pg_temp.d(0), null, false, 'mirar', null)->>'vista')->>'resultado' = 'ok', 'quitar el festivo');
select pg_temp.ok(pg_temp.dia('sur') = '07 ana, 15 eva' and pg_temp.dia('norte') = '10 paco, 10 rosa' and pg_temp.mira('select count(*) from turnos.festivos_turnos where activo') = '0', 'como estaba: ' || pg_temp.dia('sur') || ' / ' || pg_temp.dia('norte'));
-- Lo cambiado a mano no se toca; solo el festivo, sin turnos.
select public.cambiar_turnos_dia_turnos(array[pg_temp.mira('select t.id from turnos.turnos_dia_turnos t where not t.anulado and t.puesto_id = ' || pg_temp.v('p1') || ' and t.fecha = ''' || pg_temp.d(0) || '''')::bigint], pg_temp.v('eva')) is not null;
select pg_temp.ok((select count(*) = 1 from jsonb_array_elements(public.festivo_turnos(pg_temp.d(0), null, true, 'mirar', null)->'turnos') e where e->>'que' = 'a_mano' and (e->>'antes')::bigint = pg_temp.v('eva')), 'a mano: no se toca');
select pg_temp.ok(public.festivo_turnos(pg_temp.d(0), 'Patrona', true, 'solo', null)->>'resultado' = 'ok' and pg_temp.dia('sur') = '07 eva, 15 eva', 'solo el festivo');
select pg_temp.ok(jsonb_array_length(public.festivo_turnos(pg_temp.d(4), null, true, 'mirar', null)->'turnos') = 0, 'un domingo no cambia nada');
select pg_temp.falla('select public.festivo_turnos(''2020-01-01'', null, true, ''solo'', null)', 'DATOS_NO_VALIDOS');

-- 3 · 60 accesos en una hora, y los permisos
select count(public.dar_acceso_turnos(jsonb_build_object('email', 'c' || n || '@prueba.es', 'nombre', 'C', 'rol_id', pg_temp.rol('Encargado')))) from generate_series(1, 59) n;
select pg_temp.falla('select public.dar_acceso_turnos(jsonb_build_object(''email'', ''z@prueba.es'', ''nombre'', ''C'', ''rol_id'', pg_temp.rol(''Encargado'')))', 'MUCHOS_ACCESOS');
select pg_temp.como('c1@prueba.es');
select pg_temp.falla('select public.festivo_turnos(pg_temp.d(0), null, true, ''mirar'', null)', 'SIN_PERMISO'), pg_temp.falla('select public.novedades_en_turnos(1, pg_temp.d(0), pg_temp.d(0), null)', 'SIN_PERMISO'),
  pg_temp.falla('select public.partir_novedad_turnos(''{}'', ''{}'', false)', 'SIN_PERMISO');
select pg_temp.como('tres.b@prueba.es'); select pg_temp.ok(public.festivo_turnos(pg_temp.d(0), null, true, 'mirar', null)->'turnos' = '[]', 'otra empresa, lo suyo');
reset role;
select pg_temp.ok(not has_function_privilege('anon', 'public.festivo_turnos(date, text, boolean, text, text)', 'execute') and not has_function_privilege('authenticated', 'privado.cambiar_festivo_turnos(integer, integer, date, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.partir_novedad_turnos(jsonb, jsonb, boolean)', 'execute'), 'permisos');
select 'TRES_ARREGLOS_OK';
