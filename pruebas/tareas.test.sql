-- Pruebas de la v0.43: tareas que el dueño apunta a una persona de su equipo («Su equipo», paso 2).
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
create function pg_temp.miembro(p_email text) returns integer language sql security definer as $$
  select m.usuario_id from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id where u.email = p_email $$;
grant execute on function pg_temp.miembro(text) to authenticated;

-- Una empresa que ya existía antes de este cambio también tiene el rol Contabilidad (sin repetirlo).
select pg_temp.ok((select count(*) from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id
                    where n.slug = 'vieja-t' and r.nombre = 'Contabilidad' and r.permisos = '["tareas"]'::jsonb) = 1, 'la empresa vieja tiene Contabilidad');

select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;
set role authenticated;
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok(pg_temp.rol('conserjeria-a', 'Contabilidad') is not null, 'empresa nueva con Contabilidad');
select public.guardar_trabajador_turnos('{"nombre":"Ciro Tres"}') is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'admin.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Administración'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'enc.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Encargado'))) is not null;
select public.dar_acceso_turnos(jsonb_build_object('email', 'conta.a@prueba.es', 'rol_id', pg_temp.rol('conserjeria-a', 'Contabilidad'))) is not null;
select pg_temp.ok(public.tareas_turnos() = '[]'::jsonb, 'vacío al principio');

-- El dueño apunta tareas; la de Contabilidad con fecha.
select pg_temp.ok((public.guardar_tarea_turnos(jsonb_build_object('miembro_id', pg_temp.miembro('admin.a@prueba.es'), 'texto', '  Llamar a la comunidad  ')))->>'id' is not null, 'tarea para Administración');
select pg_temp.ok((public.guardar_tarea_turnos(jsonb_build_object('miembro_id', pg_temp.miembro('conta.a@prueba.es'), 'texto', 'Subir los datos del mes', 'para', current_date + 3)))->>'id' is not null, 'tarea para Contabilidad');
select pg_temp.ok(jsonb_array_length(public.tareas_turnos()) = 2, 'el dueño ve las dos');
select pg_temp.ok((select x->>'texto' from jsonb_array_elements(public.tareas_turnos()) x where x->>'nombre' is not null and (x->>'para') is null) = 'Llamar a la comunidad', 'texto limpio');
select pg_temp.falla(format('select public.guardar_tarea_turnos(%L)', jsonb_build_object('miembro_id', pg_temp.miembro('admin.a@prueba.es'), 'texto', '  ')), 'FALTAN_DATOS');
select pg_temp.falla(format('select public.guardar_tarea_turnos(%L)', jsonb_build_object('miembro_id', pg_temp.miembro('dueno.a@prueba.es'), 'texto', 'Yo')), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.guardar_tarea_turnos(%L)', jsonb_build_object('miembro_id', pg_temp.miembro('dueno.b@prueba.es'), 'texto', 'Otra empresa')), 'DATOS_NO_VALIDOS');
select pg_temp.falla(format('select public.guardar_tarea_turnos(%L)', jsonb_build_object('miembro_id', pg_temp.miembro('admin.a@prueba.es'), 'texto', 'x', 'para', 'mañana')), 'DATOS_NO_VALIDOS');

-- Contabilidad solo ve la suya, la marca hecha y la puede reabrir; no apunta ni anula.
select pg_temp.como('conta.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.tareas_turnos()) = 1 and (public.tareas_turnos()->0->>'mia')::boolean, 'Contabilidad ve solo la suya');
select pg_temp.falla($$select public.guardar_tarea_turnos('{"texto":"x"}')$$, 'SIN_PERMISO');
select pg_temp.falla(format('select public.cerrar_tarea_turnos(%s, %L)', (public.tareas_turnos()->0->>'id'), 'anulada'), 'SIN_PERMISO');
select pg_temp.ok(public.cerrar_tarea_turnos((public.tareas_turnos()->0->>'id')::bigint, 'hecha')->>'estado' = 'hecha', 'la marca hecha');
select pg_temp.ok(public.tareas_turnos()->0->>'estado' = 'hecha' and public.tareas_turnos()->0->>'cerrado_por' is not null, 'sigue viéndola hecha');
select pg_temp.ok(public.cerrar_tarea_turnos((public.tareas_turnos()->0->>'id')::bigint, 'abierta')->>'estado' = 'abierta', 'la reabre');
select pg_temp.ok(public.cerrar_tarea_turnos((public.tareas_turnos()->0->>'id')::bigint, 'hecha') is not null, 'otra vez hecha');
select pg_temp.falla(format('select public.cerrar_tarea_turnos(%s, %L)', (public.tareas_turnos()->0->>'id'), 'hecha'), 'DATOS_NO_VALIDOS');

-- Administración no toca la tarea de otro, ni ve las de los demás; el encargado no tiene ninguna.
select pg_temp.como('admin.a@prueba.es');
select pg_temp.ok(jsonb_array_length(public.tareas_turnos()) = 1 and public.tareas_turnos()->0->>'texto' = 'Llamar a la comunidad', 'Administración ve solo la suya');
reset role;
create temp table tc as select id from turnos.tareas_turnos where texto = 'Subir los datos del mes';
grant select on tc to authenticated;
set role authenticated;
select pg_temp.falla(format('select public.cerrar_tarea_turnos(%s, %L)', id, 'abierta'), 'SIN_PERMISO') from tc;
select pg_temp.como('enc.a@prueba.es');
select pg_temp.ok(public.tareas_turnos() = '[]'::jsonb, 'el encargado no tiene');

-- El dueño ve la hecha, cambia y anula la otra; una anulada ya no se cambia.
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok((select count(*) from jsonb_array_elements(public.tareas_turnos()) x where x->>'estado' = 'hecha') = 1, 'el dueño ve la hecha');
select pg_temp.ok(public.guardar_tarea_turnos(jsonb_build_object('id', (select x->>'id' from jsonb_array_elements(public.tareas_turnos()) x where x->>'estado' = 'abierta'), 'miembro_id', pg_temp.miembro('enc.a@prueba.es'), 'texto', 'Revisar las llaves')) is not null, 'la cambia y la pasa al encargado');
select pg_temp.como('enc.a@prueba.es');
select pg_temp.ok(public.tareas_turnos()->0->>'texto' = 'Revisar las llaves', 'ahora la ve el encargado');
select pg_temp.como('dueno.a@prueba.es');
select pg_temp.ok(public.cerrar_tarea_turnos((select (x->>'id')::bigint from jsonb_array_elements(public.tareas_turnos()) x where x->>'estado' = 'abierta'), 'anulada') is not null, 'la anula');
select pg_temp.falla(format('select public.guardar_tarea_turnos(%L)', jsonb_build_object('id', (select x->>'id' from jsonb_array_elements(public.tareas_turnos()) x where x->>'estado' = 'anulada'), 'miembro_id', pg_temp.miembro('enc.a@prueba.es'), 'texto', 'otra')), 'DATOS_NO_VALIDOS');
select pg_temp.como('enc.a@prueba.es');
select pg_temp.ok(public.tareas_turnos() = '[]'::jsonb, 'la anulada no le sale');

-- Otra empresa no ve ni toca las de A; sin cuenta, nada.
select pg_temp.como('dueno.b@prueba.es');
select pg_temp.ok(public.tareas_turnos() = '[]'::jsonb, 'B no ve las de A');
select pg_temp.falla(format('select public.cerrar_tarea_turnos(%s, %L)', id, 'anulada'), 'DATOS_NO_VALIDOS') from tc;
select pg_temp.como('nadie@prueba.es');
select pg_temp.falla($$select public.tareas_turnos()$$, 'SESION_CADUCADA');
reset role;

-- No se borra nada; la tabla está cerrada a la web; anon sigue con solo dos funciones.
select pg_temp.ok((select count(*) from turnos.tareas_turnos) = 2, 'no se borra nada');
select pg_temp.ok(not has_table_privilege('authenticated', 'turnos.tareas_turnos', 'select'), 'tabla cerrada');
select pg_temp.ok((select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%\_turnos' and has_function_privilege('anon', p.oid, 'execute')) = 'manifiesto_turnos,marca_publica_turnos', 'anon: solo dos');
select 'TAREAS_OK';
