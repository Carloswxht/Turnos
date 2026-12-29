-- v0.89 · «Preguntar por la app» (Postgres local: ver pruebas/base.sh).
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

-- Dos empresas; en A, Administración, un Encargado y un Conserje.
create function pg_temp.turno(p_com bigint, p_dia integer, p_desde time, p_hasta time, p_tra bigint) returns bigint language sql security definer as $$
  insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id)
  select negocio_id, id, current_date + p_dia, p_desde, p_hasta, p_tra from turnos.comunidades_turnos where id = p_com returning id $$;
create function pg_temp.quien(p_turno bigint) returns bigint language sql security definer as $$ select trabajador_id from turnos.turnos_dia_turnos where id = p_turno $$;
create function pg_temp.estado(p_turno bigint, p_tra bigint) returns text language sql security definer as $$
  select estado || coalesce('/' || motivo, '') from turnos.esperas_turnos where turno_id = p_turno and trabajador_id = p_tra order by id desc limit 1 $$;
create function pg_temp.v(p text) returns bigint language sql as $$ select current_setting('prueba.' || p)::bigint $$;
create function pg_temp.pon(p text, p_v bigint) returns text language sql as $$ select set_config('prueba.' || p, p_v::text, false) $$;
create function pg_temp.mia(p_n integer default 0) returns bigint language sql as $$ select (public.mis_preguntas_turnos()->p_n->>'id')::bigint $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Dos empresas. En A: Ana, Luis (conserjes con cuenta), Eva (limpiadora con cuenta), Juan (sin cuenta), Marta (encargada).
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Dora') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.pon(lower(n), (public.guardar_trabajador_turnos(jsonb_build_object('nombre', n || ' Prueba'))->>'id')::bigint) from unnest(array['Ana','Luis','Eva','Juan','Marta']) n;
select public.dar_acceso_turnos(jsonb_build_object('email', lower(n) || '@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', r), 'trabajador_id', pg_temp.v(lower(n)))) is not null
  from (values ('Ana', 'Conserje'), ('Luis', 'Conserje'), ('Eva', 'Limpiadora'), ('Marta', 'Encargado')) x(n, r);
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;
select pg_temp.pon('c1', (public.guardar_comunidad_turnos('{"nombre":"Edificio Sur"}')->>'id')::bigint);
select pg_temp.pon('c2', (public.guardar_comunidad_turnos('{"nombre":"Edificio Norte"}')->>'id')::bigint);
select pg_temp.pon('t1', pg_temp.turno(pg_temp.v('c1'), 3, '20:00', '8:00', null));      -- noche, sin cubrir
select pg_temp.pon('t2', pg_temp.turno(pg_temp.v('c1'), 4, '7:00', '15:00', pg_temp.v('juan')));   -- lo tiene Juan

-- Quién tiene la app: las tres cuentas de «mis turnos»; ni la encargada (ve otra pantalla) ni quien no tiene cuenta.
select pg_temp.como('admin@prueba.es');
select pg_temp.ok(public.preguntas_app_turnos()->'con_app' = to_jsonb(array[pg_temp.v('ana'), pg_temp.v('luis'), pg_temp.v('eva')]), 'con_app');
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.v('t1'), pg_temp.v('juan')), 'PERSONA_SIN_APP');
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.v('t1'), pg_temp.v('marta')), 'PERSONA_SIN_APP');

-- A quien está ocupado no se le puede preguntar: la noche de la víspera que se pisa, el día siguiente, y una ausencia.
select pg_temp.pon('x', pg_temp.turno(pg_temp.v('c2'), 4, '7:00', '15:00', pg_temp.v('ana')));   -- pisa 7–8 del día 4
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.v('t1'), pg_temp.v('ana')), 'PERSONA_OCUPADA');
select public.quitar_turnos_dia_turnos(array[pg_temp.v('x')]) is not null;
select pg_temp.pon('x', pg_temp.turno(pg_temp.v('c2'), 2, '22:00', '8:00', pg_temp.v('ana')));   -- víspera: acaba el día 3 a las 8, no pisa
select pg_temp.pon('x', pg_temp.turno(pg_temp.v('c2'), 4, '8:00', '10:00', pg_temp.v('ana')));   -- empieza justo al salir: no pisa
select public.preguntar_app_turnos(pg_temp.v('t1'), pg_temp.v('ana')) is not null;
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.v('t2'), pg_temp.v('ana')), 'PERSONA_OCUPADA');
select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', pg_temp.v('eva'), 'novedad', 'vacaciones', 'desde', current_date + 3, 'hasta', current_date + 3)) is not null;
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.v('t1'), pg_temp.v('eva')), 'PERSONA_OCUPADA');
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.turno(pg_temp.v('c1'), -1, '7:00', '8:00', null), pg_temp.v('ana')), 'TURNO_EMPEZADO');
select public.preguntar_app_turnos(pg_temp.v('t1'), pg_temp.v('luis')) is not null;
select public.preguntar_app_turnos(pg_temp.v('t1'), pg_temp.v('luis')) is not null;   -- dos veces: una sola pregunta
select pg_temp.ok(jsonb_array_length(public.preguntas_app_turnos()->'preguntas') = 2, 'dos esperando');
select pg_temp.ok(jsonb_array_length(public.esperas_turnos()) = 2, 'la web de antes también las ve');

-- Cada una ve solo lo suyo y solo contesta lo suyo.
select pg_temp.como('ana@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_preguntas_turnos()) = 1 and public.mis_preguntas_turnos()->0->>'comunidad' = 'Edificio Sur' and public.mis_preguntas_turnos()->0->>'desde' = '20:00', 'Ana ve la suya');
select pg_temp.pon('pa', pg_temp.mia());
select pg_temp.falla($$select public.preguntas_app_turnos()$$, 'SIN_PERMISO');
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.v('t1'), pg_temp.v('ana')), 'SIN_PERMISO');
select pg_temp.falla($$select public.ver_preguntas_turnos(array[1])$$, 'SIN_PERMISO');
select pg_temp.como('luis@prueba.es');
select pg_temp.pon('pl', pg_temp.mia());
select pg_temp.falla(format('select public.contestar_pregunta_turnos(%s, true)', pg_temp.v('pa')), 'DATOS_NO_VALIDOS');

-- «No puedo»: el turno sigue sin cubrir; el aviso sale cuando ya no se espera a nadie más.
select pg_temp.ok(public.contestar_pregunta_turnos(pg_temp.v('pl'), false)->>'resultado' = 'no', 'Luis no');
select pg_temp.ok(jsonb_array_length(public.mis_preguntas_turnos()) = 0, 'ya no la ve');
select pg_temp.como('admin@prueba.es');
select pg_temp.ok(jsonb_array_length(public.preguntas_app_turnos()->'preguntas') = 1, 'mientras se espera a Ana, solo Ana');

-- Ana deja de estar libre: la pregunta se retira sola y Administración ve por qué.
select pg_temp.pon('y', pg_temp.turno(pg_temp.v('c2'), 3, '16:00', '21:00', pg_temp.v('ana')));
select pg_temp.como('ana@prueba.es');
select pg_temp.ok(public.contestar_pregunta_turnos(pg_temp.v('pa'), true)->>'resultado' = 'quitada', 'ocupada al contestar');
select pg_temp.ok(jsonb_array_length(public.mis_preguntas_turnos()) = 0, 'retirada');
select pg_temp.como('admin@prueba.es');
select pg_temp.ok(pg_temp.quien(pg_temp.v('t1')) is null, 'sigue sin cubrir');
select pg_temp.ok((select e->'detalle'->>'comunidad' = 'Edificio Norte' and e->'detalle'->>'desde' = '16:00' from jsonb_array_elements(public.preguntas_app_turnos()->'preguntas') e where e->>'estado' = 'retirada'), 'con su motivo');
select pg_temp.ok(jsonb_array_length(public.preguntas_app_turnos()->'preguntas') = 2, 'la retirada y el «no» de Luis');

-- Vuelve a estar libre y se le pregunta otra vez; también a Luis. Ana acepta: se pone sola y lo de Luis se cierra.
select public.quitar_turnos_dia_turnos(array[pg_temp.v('y')]) is not null;
select public.preguntar_app_turnos(pg_temp.v('t1'), pg_temp.v('ana')) is not null, public.preguntar_app_turnos(pg_temp.v('t1'), pg_temp.v('luis')) is not null;
select pg_temp.pon('t3', pg_temp.turno(pg_temp.v('c2'), 3, '23:00', '7:00', null));   -- otro a la misma hora
select public.preguntar_app_turnos(pg_temp.v('t3'), pg_temp.v('ana')) is not null;
select pg_temp.como('luis@prueba.es'); select pg_temp.pon('pl', pg_temp.mia());
select pg_temp.como('ana@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_preguntas_turnos()) = 2, 'dos preguntas');
select pg_temp.pon('pa', pg_temp.mia());
select pg_temp.ok(public.contestar_pregunta_turnos(pg_temp.v('pa'), true) = '{"resultado":"puesto","enviado":false}'::jsonb, 'puesto, mes en borrador');
select pg_temp.ok(public.contestar_pregunta_turnos(pg_temp.v('pa'), true)->>'resultado' = 'puesto', 'doble toque');
select pg_temp.ok(jsonb_array_length(public.mis_preguntas_turnos()) = 0, 'la otra, a la misma hora, se retira');
select pg_temp.ok(pg_temp.quien(pg_temp.v('t1')) = pg_temp.v('ana') and pg_temp.estado(pg_temp.v('t3'), pg_temp.v('ana')) = 'anulada/ocupada', 'Ana lo tiene');
select pg_temp.como('luis@prueba.es');
select pg_temp.ok(public.contestar_pregunta_turnos(pg_temp.v('pl'), true)->>'resultado' = 'cubierto', 'Luis llega tarde');
select pg_temp.ok(pg_temp.quien(pg_temp.v('t1')) = pg_temp.v('ana'), 'sigue siendo de Ana');
select pg_temp.como('admin@prueba.es');
select pg_temp.ok((select count(*) = 1 from jsonb_array_elements(public.preguntas_app_turnos()->'preguntas') e where (e->>'turno_id')::bigint = pg_temp.v('t1') and e->>'estado' = 'si'), 'aceptó, una sola vez');
select pg_temp.ok((public.historial_turnos(jsonb_build_object('turno', pg_temp.v('t1')))->'entradas'->0->>'que') = 'turno_persona', 'en el historial');
-- «Entendido»: deja de salir.
select public.ver_preguntas_turnos(array[pg_temp.v('pa')]) is not null;
select pg_temp.ok((select count(*) = 0 from jsonb_array_elements(public.preguntas_app_turnos()->'preguntas') e where (e->>'turno_id')::bigint = pg_temp.v('t1')), 'visto');

-- Un turno que tiene Juan: si Luis acepta, pasa a Luis. Si antes se lo dan a otra persona, «cubierto».
select public.preguntar_app_turnos(pg_temp.v('t2'), pg_temp.v('luis')) is not null, public.preguntar_app_turnos(pg_temp.v('t2'), pg_temp.v('eva')) is not null;
select pg_temp.como('eva@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_preguntas_turnos()) = 1, 'Eva, ya de vuelta, la ve');
select pg_temp.como('luis@prueba.es');
select public.contestar_pregunta_turnos(pg_temp.mia(), true) is not null;
select pg_temp.ok(pg_temp.quien(pg_temp.v('t2')) = pg_temp.v('luis'), 'pasa de Juan a Luis');
select pg_temp.como('admin@prueba.es');
select pg_temp.pon('t4', pg_temp.turno(pg_temp.v('c1'), 6, '7:00', '15:00', pg_temp.v('juan')));
select public.preguntar_app_turnos(pg_temp.v('t4'), pg_temp.v('eva')) is not null;
select public.cambiar_turnos_dia_turnos(array[pg_temp.v('t4')], pg_temp.v('marta')) is not null;
select pg_temp.como('eva@prueba.es');
select pg_temp.ok(jsonb_array_length(public.mis_preguntas_turnos()) = 0 and pg_temp.estado(pg_temp.v('t4'), pg_temp.v('eva')) = 'cubierto/cubierto', 'se lo dieron a Marta');
-- Turno quitado y ausencia: también se retiran.
select pg_temp.como('admin@prueba.es');
select pg_temp.pon('t5', pg_temp.turno(pg_temp.v('c1'), 8, '7:00', '15:00', null)); select pg_temp.pon('t6', pg_temp.turno(pg_temp.v('c1'), 9, '7:00', '15:00', null));
select public.preguntar_app_turnos(pg_temp.v('t5'), pg_temp.v('eva')) is not null, public.preguntar_app_turnos(pg_temp.v('t6'), pg_temp.v('eva')) is not null;
select public.quitar_turnos_dia_turnos(array[pg_temp.v('t5')]) is not null;
select public.guardar_novedad_turnos(jsonb_build_object('trabajador_id', pg_temp.v('eva'), 'novedad', 'baja', 'desde', current_date + 9, 'hasta', current_date + 9)) is not null;
select pg_temp.ok((select e->'detalle' = '{"ausente": true}'::jsonb from jsonb_array_elements(public.preguntas_app_turnos()->'preguntas') e where (e->>'turno_id')::bigint = pg_temp.v('t6')), 'ausente, sin decir de qué');
select pg_temp.ok(pg_temp.estado(pg_temp.v('t5'), pg_temp.v('eva')) = 'anulada/quitado', 'turno quitado');
-- Con el mes enviado, lo dice.
select pg_temp.pon('t7', pg_temp.turno(pg_temp.v('c1'), 10, '7:00', '15:00', null));
select public.enviar_mes_comunidad_turnos(current_date + 10, pg_temp.v('c1')) is not null;
select public.preguntar_app_turnos(pg_temp.v('t7'), pg_temp.v('eva')) is not null;
select pg_temp.como('eva@prueba.es');
select pg_temp.ok((public.contestar_pregunta_turnos(pg_temp.mia(), true)->>'enviado')::boolean, 'mes enviado');

-- Otra empresa no ve ni toca nada; sin sesión, tampoco. La tabla y las ayudas, cerradas.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(public.preguntas_app_turnos() = '{"con_app":[],"preguntas":[]}'::jsonb, 'B vacía');
select pg_temp.falla(format('select public.preguntar_app_turnos(%s, %s)', pg_temp.v('t3'), pg_temp.v('ana')), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.contestar_pregunta_turnos(%s, true)', pg_temp.v('pa')), 'DATOS_NO_VALIDOS');
reset role;
select pg_temp.ok(not has_function_privilege('anon', p.oid, 'execute') and (n.nspname = 'privado') = (not has_function_privilege('authenticated', p.oid, 'execute')), p.proname)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where p.proname in ('con_app_turnos','ausente_turnos','ocupada_turnos','pregunta_falla_turnos','repasar_preguntas_turnos','mi_persona_turnos','preguntar_app_turnos','preguntas_app_turnos','ver_preguntas_turnos','mis_preguntas_turnos','contestar_pregunta_turnos');
select 'PREGUNTAR_APP_OK';
