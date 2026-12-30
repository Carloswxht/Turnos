-- v0.95 · Los fallos de la revisión: archivar personas y comunidades con su último día, no pisar el cambio de otra persona y
-- corregir un correo. Dentro de pruebas/base.sh → SEIS_FALLOS_OK
create temp table v (k text primary key, id bigint); grant all on v to authenticated;
create function pg_temp.v(p text) returns bigint language sql as $$ select id from v where k = p $$;
create function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALLA: %', t; end if; end $$;
create function pg_temp.falla(q text, cod text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm = cod then return; end if; raise exception 'FALLA: % dio %', q, sqlerrm; end; raise exception 'FALLA: % no dio error', q; end $$;
create function pg_temp.como(e text) returns void language plpgsql security definer as $$ begin perform set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = e), ''), false); end $$;
create function pg_temp.hoy(n int) returns date language sql as $$ select (now() at time zone 'Europe/Madrid')::date + n $$;
create function pg_temp.rol(n text) returns bigint language sql security definer as $$ select r.id from turnos.roles_turnos r join comun.negocios g on g.id = r.negocio_id where g.slug = 'seis-a' and r.nombre = n $$;
create function pg_temp.usu(e text) returns integer language sql security definer as $$ select id from comun.usuarios where email = e $$;
create function pg_temp.mira(q text) returns text language plpgsql security definer as $$ declare r text; begin execute q into r; return r; end $$;

select privado.alta_empresa_turnos('Seis A', 'seis-a', 'seis.a@prueba.es', 'Dueña') is not null, privado.alta_empresa_turnos('Seis B', 'seis-b', 'seis.b@prueba.es', 'Otro') is not null;
insert into v select 'a', id from comun.negocios where slug = 'seis-a';
with x as (insert into turnos.trabajadores_turnos (negocio_id, nombre) select pg_temp.v('a')::int, n from unnest(array['ana','luis','eva']) n returning id, nombre) insert into v select nombre, id from x;
with x as (insert into turnos.comunidades_turnos (negocio_id, nombre) select pg_temp.v('a')::int, n from unnest(array['sur','norte']) n returning id, nombre) insert into v select nombre, id from x;
with x as (insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id)
  select pg_temp.v('a')::int, pg_temp.v('sur'), pg_temp.hoy(n), '7:00', '15:00', pg_temp.v('ana') from generate_series(-1, 5) n returning id, fecha) insert into v select 't' || (fecha - pg_temp.hoy(0)), id from x;
insert into turnos.meses_turnos (negocio_id, mes, enviado) select distinct pg_temp.v('a')::int, date_trunc('month', pg_temp.hoy(n))::date, true from generate_series(-1, 31) n on conflict do nothing;

create function pg_temp.nuevo(f int, a text, b text, w text) returns bigint language sql security definer as $$
  insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id) values (pg_temp.v('a')::int, pg_temp.v('norte'), pg_temp.hoy(f), a::time, b::time, pg_temp.v(w)) returning id $$;
create function pg_temp.tiene(i bigint) returns text language sql security definer as $$ select w.nombre from turnos.turnos_dia_turnos t join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = i $$;
set role authenticated; select pg_temp.como('seis.a@prueba.es');
select public.dar_acceso_turnos(jsonb_build_object('email', 'ana@mal.es', 'rol_id', pg_temp.rol('Conserje'), 'trabajador_id', pg_temp.v('ana'))) is not null,
       public.dar_acceso_turnos(jsonb_build_object('email', 'admin@prueba.es', 'nombre', 'María', 'rol_id', pg_temp.rol('Administración'))) is not null;

-- 6 · El correo mal escrito
select public.guardar_tarea_turnos(jsonb_build_object('miembro_id', pg_temp.usu('admin@prueba.es'), 'texto', 'Una tarea')) is not null;
select pg_temp.ok(public.corregir_correo_turnos(pg_temp.usu('ana@mal.es'), ' Ana@Bien.es. ')->>'email' = 'ana@bien.es', 'correo nuevo');
select pg_temp.ok((select jsonb_agg(m->>'email') from jsonb_array_elements(public.equipo_turnos()->'miembros') m where (m->>'trabajador_id')::bigint = pg_temp.v('ana') and (m->>'activo')::boolean) = '["ana@bien.es"]', 'solo el nuevo, activo');
select pg_temp.falla('select public.corregir_correo_turnos(pg_temp.usu(''ana@bien.es''), ''admin@prueba.es'')', 'EMAIL_EN_USO');
select pg_temp.falla('select public.corregir_correo_turnos(pg_temp.usu(''ana@bien.es''), ''seis.b@prueba.es'')', 'EMAIL_EN_USO');
select pg_temp.falla('select public.corregir_correo_turnos(pg_temp.usu(''ana@bien.es''), ''nada'')', 'EMAIL_NO_VALIDO');
select pg_temp.falla('select public.corregir_correo_turnos(pg_temp.usu(''seis.a@prueba.es''), ''yo@prueba.es'')', 'DATOS_NO_VALIDOS');
select pg_temp.falla('select public.corregir_correo_turnos(pg_temp.usu(''seis.b@prueba.es''), ''yo@prueba.es'')', 'DATOS_NO_VALIDOS');
select public.corregir_correo_turnos(pg_temp.usu('ana@bien.es'), 'ana@mal.es') is not null, public.corregir_correo_turnos(pg_temp.usu('ana@mal.es'), 'ana@bien.es') is not null;   -- ir y volver
select public.corregir_correo_turnos(pg_temp.usu('admin@prueba.es'), 'admin2@prueba.es') is not null;
select pg_temp.ok(pg_temp.mira('select u.email from turnos.tareas_turnos t join comun.usuarios u on u.id = t.miembro_id') = 'admin2@prueba.es', 'la tarea le sigue');
select pg_temp.como('ana@mal.es'); select pg_temp.falla('select public.mis_turnos_turnos(pg_temp.hoy(0), pg_temp.hoy(5))', 'CUENTA_DESACTIVADA');
select pg_temp.como('admin2@prueba.es'); select pg_temp.falla('select public.corregir_correo_turnos(pg_temp.usu(''ana@bien.es''), ''z@prueba.es'')', 'SIN_PERMISO');

-- 5 · Dos personas cambiando el mismo turno (María y la dueña)
select pg_temp.ok(public.cambiar_turnos_si_turnos(array[pg_temp.v('t2')], pg_temp.v('luis'), array[pg_temp.v('ana')])->>'resultado' = 'ok', 'María pone a Luis');
select pg_temp.como('seis.a@prueba.es');
select pg_temp.ok(public.cambiar_turnos_si_turnos(array[pg_temp.v('t2')], pg_temp.v('eva'), array[pg_temp.v('ana')]) @> '{"resultado":"cambiado","lo_tiene":"luis","por":"María","quitado":false}', 'no se pisa');
select pg_temp.ok(public.cambiar_turnos_si_turnos(array[pg_temp.v('t2')], null, array[pg_temp.v('ana')])->>'resultado' = 'cambiado', 'tampoco al dejarlo sin cubrir');
select pg_temp.ok(public.cambiar_turnos_si_turnos(array[pg_temp.v('t2')], pg_temp.v('luis'), array[pg_temp.v('ana')])->>'resultado' = 'ok', 'el mismo: vale');
select pg_temp.ok(public.cambiar_turnos_si_turnos(array[pg_temp.v('t2')], null, array[pg_temp.v('luis')])->>'resultado' = 'ok' and public.cambiar_turnos_si_turnos(array[pg_temp.v('t2')], pg_temp.v('ana'), array[null]::bigint[])->>'resultado' = 'ok', 'sin cubrir y volver');
select public.quitar_turnos_dia_turnos(array[pg_temp.v('t5')]) is not null;
select pg_temp.ok((public.cambiar_turnos_si_turnos(array[pg_temp.v('t5')], pg_temp.v('eva'), array[pg_temp.v('ana')])->>'quitado')::boolean, 'quitado');
select pg_temp.falla('select public.cambiar_turnos_si_turnos(array[pg_temp.v(''t2'')], null, ''{}'')', 'DATOS_NO_VALIDOS');

-- 4 · Nadie en dos sitios a la vez, venga de donde venga (Ana tiene Sur de 7 a 15 cada día)
insert into v values ('n1', pg_temp.nuevo(3, '14:00', '22:00', 'eva')), ('n2', pg_temp.nuevo(3, '15:00', '23:00', 'eva')), ('n3', pg_temp.nuevo(2, '23:00', '7:30', 'luis')), ('n4', pg_temp.nuevo(3, '23:00', '7:00', 'luis'));
select pg_temp.ok(pg_temp.tiene(pg_temp.v('n1')) = 'eva' and pg_temp.tiene(pg_temp.v('n2')) is null, 'al crear, el segundo queda sin cubrir');
select pg_temp.falla('select public.cambiar_turnos_dia_turnos(array[pg_temp.v(''n1'')], pg_temp.v(''ana''))', 'PERSONA_OCUPADA');
select pg_temp.falla('select public.cambiar_turnos_si_turnos(array[pg_temp.v(''n1'')], pg_temp.v(''ana''), array[pg_temp.v(''eva'')])', 'PERSONA_OCUPADA');
select pg_temp.falla('select public.cambiar_turnos_dia_turnos(array[pg_temp.v(''n3'')], pg_temp.v(''ana''))', 'PERSONA_OCUPADA');   -- la noche de antes
select pg_temp.falla('select public.cambiar_turnos_dia_turnos(array[pg_temp.v(''n2''), pg_temp.v(''n1'')], pg_temp.v(''luis''))', 'PERSONA_OCUPADA');   -- los dos de una vez
select pg_temp.ok(pg_temp.tiene(pg_temp.v('n1')) = 'eva' and pg_temp.tiene(pg_temp.v('n2')) is null, 'no se guarda ninguno');
select public.cambiar_turnos_dia_turnos(array[pg_temp.v('n2'), pg_temp.v('n4')], null) is not null, public.cambiar_turnos_dia_turnos(array[pg_temp.v('n2')], pg_temp.v('ana')) is not null, public.cambiar_turnos_dia_turnos(array[pg_temp.v('n4')], pg_temp.v('ana')) is not null;   -- tocarse sin pisarse, sí
select public.quitar_turnos_dia_turnos(array[pg_temp.v('n1')]) is not null, public.cambiar_turnos_dia_turnos(array[pg_temp.v('n2')], pg_temp.v('eva')) is not null, public.recuperar_turnos_dia_turnos(array[pg_temp.v('n1')]) is not null;
select pg_temp.ok(pg_temp.tiene(pg_temp.v('n1')) is null and pg_temp.tiene(pg_temp.v('n2')) = 'eva', 'recuperado, sin cubrir');
select public.quitar_turnos_dia_turnos(array[pg_temp.v('n1'), pg_temp.v('n2'), pg_temp.v('n3'), pg_temp.v('n4')]) is not null;
select public.guardar_puesto_turnos(jsonb_build_object('comunidad_id', pg_temp.v(c), 'desde', a, 'hasta', b, 'dias', '[1]'::jsonb, 'personas', jsonb_build_object('1', pg_temp.v('eva')))) is not null from (values ('sur', '7:00', '15:00'), ('norte', '14:00', '22:00'), ('norte', '22:00', '6:00')) x(c, a, b);
insert into v select 'sol', jsonb_array_length(public.preparar_mes_turnos((pg_temp.hoy(0) + interval '3 months')::date, null, null)->'solapes');
select pg_temp.ok(pg_temp.v('sol') in (4, 5), 'al rellenar, los lunes de un sitio quedan sin cubrir');

-- 2 · Archivar a Ana: trabaja hasta mañana
select public.guardar_trabajador_turnos(jsonb_build_object('id', pg_temp.v('ana'), 'nombre', 'ana', 'activo', false, 'baja_desde', pg_temp.hoy(1))) is not null;
select pg_temp.ok((select t->>'baja_desde' = pg_temp.hoy(1)::text and not (t->>'activo')::boolean from jsonb_array_elements(public.datos_turnos(pg_temp.hoy(0), pg_temp.hoy(5))->'trabajadores') t where t->>'nombre' = 'ana'), 'su último día');
select pg_temp.falla(format('select public.guardar_trabajador_turnos(%L::jsonb)', jsonb_build_object('id', pg_temp.v('ana'), 'nombre', 'ana', 'activo', false, 'baja_desde', 'ayer')), 'DATOS_NO_VALIDOS');
select pg_temp.como('ana@bien.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos(pg_temp.hoy(0), pg_temp.hoy(5))->'turnos') = 2, 'aún entra y ve hoy y mañana');
select pg_temp.como('seis.a@prueba.es');
select public.guardar_trabajador_turnos(jsonb_build_object('id', pg_temp.v('ana'), 'nombre', 'ana', 'activo', false, 'baja_desde', pg_temp.hoy(-1))) is not null;
select public.guardar_trabajador_turnos(jsonb_build_object('id', pg_temp.v('ana'), 'nombre', 'ana maría')) is not null;   -- cambiarle el nombre no mueve la fecha
select pg_temp.como('ana@bien.es');
select pg_temp.falla('select public.mis_turnos_turnos(pg_temp.hoy(0), pg_temp.hoy(5))', 'CUENTA_DESACTIVADA'), pg_temp.ok(not (public.yo_turnos()->>'activo')::boolean, 'yo: no activa');
select pg_temp.como('seis.a@prueba.es');
select public.guardar_trabajador_turnos(jsonb_build_object('id', pg_temp.v('ana'), 'nombre', 'ana', 'activo', true)) is not null;
select pg_temp.como('ana@bien.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos(pg_temp.hoy(0), pg_temp.hoy(5))->'turnos') = 5, 'recuperada: todo vuelve');

-- 1 · Archivar una comunidad
select pg_temp.como('seis.a@prueba.es');
select pg_temp.falla(format('select public.guardar_comunidad_turnos(%L::jsonb)', jsonb_build_object('id', pg_temp.v('sur'), 'nombre', 'sur', 'activo', false, 'baja_desde', pg_temp.hoy(1))), 'DATOS_NO_VALIDOS');
select public.guardar_comunidad_turnos(jsonb_build_object('id', pg_temp.v('sur'), 'nombre', 'sur', 'activo', false)) is not null;   -- la web de antes: hoy
select pg_temp.ok((select c->>'baja_desde' = pg_temp.hoy(0)::text from jsonb_array_elements(public.datos_turnos(pg_temp.hoy(0), pg_temp.hoy(5))->'comunidades') c where c->>'nombre' = 'sur'), 'último día de servicio');
select pg_temp.como('ana@bien.es');
select pg_temp.ok(jsonb_array_length(public.mis_turnos_turnos(pg_temp.hoy(0), pg_temp.hoy(5))->'turnos') = 1, 'el de hoy sigue');
-- Otra empresa, nada; ni la web directamente
select pg_temp.como('seis.b@prueba.es');
select pg_temp.falla('select public.cambiar_turnos_dia_turnos(array[pg_temp.v(''t2'')], null)', 'DATOS_NO_VALIDOS');
select pg_temp.falla('select public.cambiar_turnos_si_turnos(array[pg_temp.v(''t2'')], null, array[pg_temp.v(''ana'')])', 'DATOS_NO_VALIDOS');
reset role;
select pg_temp.ok(not has_function_privilege('anon', 'public.cambiar_turnos_si_turnos(bigint[],bigint,bigint[])', 'execute') and not has_function_privilege('anon', 'public.corregir_correo_turnos(integer,text)', 'execute'), 'anon');
select 'SEIS_FALLOS_OK';
