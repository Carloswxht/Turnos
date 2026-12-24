-- Turnos v0.43 · «Su equipo», paso 2: tareas que el dueño apunta a una persona de su equipo.
-- Carlos, 24 dic 2026: «él debiera ver simplemente tareas pendientes… María, pendiente de cubrir tales plazas…
-- Mari Carmen, pendiente de subir datos del último mes»; tras el paso 1 (v0.42), «Sí, hazlo».
-- El dueño (quien puede gestionar el equipo) apunta una tarea a una persona con cuenta, con fecha si quiere; esa persona
-- la ve en su app y la marca hecha. Las tareas no se borran: se cierran (hecha) o se anulan; una hecha se puede reabrir.
-- Nuevo permiso «tareas» (solo ver y cerrar sus tareas) y rol por defecto «Contabilidad» con ese permiso, también en las
-- empresas que ya existen (si ya tienen uno con ese nombre, se queda el suyo). No cambia ninguna función de la web de antes.
-- Se puede pegar dos veces sin romper nada.

create table if not exists turnos.tareas_turnos (
  id          bigint generated always as identity primary key,
  negocio_id  integer not null references comun.negocios(id),
  miembro_id  integer not null references turnos.miembros_turnos(usuario_id),
  texto       text not null check (length(texto) between 1 and 200),
  para        date,
  estado      text not null default 'abierta' check (estado in ('abierta', 'hecha', 'anulada')),
  creado_en   timestamptz not null default now(),
  creado_por  integer references comun.usuarios(id),
  cerrado_en  timestamptz,
  cerrado_por integer references comun.usuarios(id)
);
create index if not exists tareas_turnos_negocio on turnos.tareas_turnos (negocio_id, estado);
create index if not exists tareas_turnos_miembro on turnos.tareas_turnos (miembro_id, estado);
alter table turnos.tareas_turnos enable row level security;
revoke all on turnos.tareas_turnos from public;
do $$ begin
  execute 'revoke all on turnos.tareas_turnos from anon, authenticated';
exception when undefined_object then null; end $$;

-- ---------------------------------------------------------------- permiso «tareas» y rol «Contabilidad»
create or replace function privado.permisos_turnos() returns text[]
language sql immutable set search_path = '' as
$$ select array['preguntar', 'ver_cuadrante', 'editar_cuadrante', 'gestionar_equipo', 'mis_turnos', 'tareas'] $$;

create or replace function privado.roles_por_defecto_turnos(p_negocio integer) returns void
language sql security definer set search_path = '' as $$
  insert into turnos.roles_turnos (negocio_id, nombre, permisos) values
    (p_negocio, 'Encargado', '["preguntar","ver_cuadrante"]'),
    (p_negocio, 'Administración', '["preguntar","ver_cuadrante","editar_cuadrante"]'),
    (p_negocio, 'Conserje', '["mis_turnos"]'),
    (p_negocio, 'Contabilidad', '["tareas"]')
  on conflict (negocio_id, nombre) do nothing;
$$;
revoke all on function privado.permisos_turnos() from public, anon, authenticated;
revoke all on function privado.roles_por_defecto_turnos(integer) from public, anon, authenticated;
do $$ begin perform privado.roles_por_defecto_turnos(n.id) from comun.negocios n where n.tipo = 'turnos'; end $$;

-- ---------------------------------------------------------------- funciones de la web
-- Las tareas: quien gestiona el equipo ve las de todos (abiertas y las cerradas de los últimos 30 días);
-- los demás, solo las suyas (abiertas y las hechas de los últimos 7 días). Solo de cuentas activas.
create or replace function public.tareas_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.yo_turnos(); v_todas boolean; v_yo integer := y.usuario_id;
begin
  v_todas := y.es_dueno or y.permisos ? 'gestionar_equipo';
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'miembro_id', t.miembro_id, 'nombre', u.name,
            'texto', t.texto, 'para', t.para, 'estado', t.estado, 'creado_en', t.creado_en, 'cerrado_en', t.cerrado_en,
            'cerrado_por', uc.name, 'mia', t.miembro_id = v_yo)
            order by (t.estado = 'abierta') desc, t.para nulls last, t.creado_en)
     from turnos.tareas_turnos t
     join turnos.miembros_turnos m on m.usuario_id = t.miembro_id
     join comun.usuarios u on u.id = m.usuario_id
     left join comun.usuarios uc on uc.id = t.cerrado_por
    where t.negocio_id = y.negocio_id and m.activo and u.active
      and (v_todas or t.miembro_id = v_yo)
      and (t.estado = 'abierta'
           or (v_todas and t.cerrado_en > now() - interval '30 days')
           or (not v_todas and t.estado = 'hecha' and t.cerrado_en > now() - interval '7 days'))), '[]'::jsonb);
end $$;

-- Apunta (sin id) o cambia (con id, solo si sigue abierta) una tarea. Solo quien gestiona el equipo.
-- p: {id?, miembro_id, texto, para?}. La persona debe tener cuenta activa en la empresa y no ser el dueño.
create or replace function public.guardar_tarea_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_m integer := nullif(p->>'miembro_id', '')::integer;
        v_txt text := privado.texto_turnos(p->>'texto', 200); v_para date;
begin
  if v_txt is null or v_m is null then raise exception 'FALTAN_DATOS'; end if;
  begin v_para := nullif(p->>'para', '')::date; exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if not exists (select 1 from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id
                  where m.usuario_id = v_m and m.negocio_id = y.negocio_id and m.activo and u.active and not m.es_dueno) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_id is null then
    if (select count(*) from turnos.tareas_turnos where negocio_id = y.negocio_id and estado = 'abierta') >= 300 then
      raise exception 'DEMASIADOS'; end if;
    insert into turnos.tareas_turnos (negocio_id, miembro_id, texto, para, creado_por)
    values (y.negocio_id, v_m, v_txt, v_para, y.usuario_id) returning id into v_id;
  else
    update turnos.tareas_turnos set miembro_id = v_m, texto = v_txt, para = v_para
     where id = v_id and negocio_id = y.negocio_id and estado = 'abierta';
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- Cierra o reabre una tarea.
--   'hecha'   : la persona de la tarea o quien gestiona el equipo.
--   'abierta' : deshacer una hecha (los mismos).
--   'anulada' : solo quien gestiona el equipo.
create or replace function public.cerrar_tarea_turnos(p_id bigint, p_estado text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.yo_turnos(); v_jefe boolean; v_yo integer := y.usuario_id; t turnos.tareas_turnos;
begin
  if p_estado is null or p_estado not in ('hecha', 'abierta', 'anulada') then raise exception 'DATOS_NO_VALIDOS'; end if;
  v_jefe := y.es_dueno or y.permisos ? 'gestionar_equipo';
  select * into t from turnos.tareas_turnos where id = p_id and negocio_id = y.negocio_id;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not v_jefe and (t.miembro_id <> v_yo or p_estado = 'anulada') then raise exception 'SIN_PERMISO'; end if;
  if p_estado = 'abierta' then
    if t.estado <> 'hecha' then raise exception 'DATOS_NO_VALIDOS'; end if;
    update turnos.tareas_turnos set estado = 'abierta', cerrado_en = null, cerrado_por = null where id = p_id;
  else
    if t.estado <> 'abierta' then raise exception 'DATOS_NO_VALIDOS'; end if;
    update turnos.tareas_turnos set estado = p_estado, cerrado_en = now(), cerrado_por = y.usuario_id where id = p_id;
  end if;
  return jsonb_build_object('id', p_id, 'estado', p_estado);
end $$;

revoke all on function public.tareas_turnos() from public, anon, authenticated;
revoke all on function public.guardar_tarea_turnos(jsonb) from public, anon, authenticated;
revoke all on function public.cerrar_tarea_turnos(bigint, text) from public, anon, authenticated;
grant execute on function public.tareas_turnos() to authenticated;
grant execute on function public.guardar_tarea_turnos(jsonb) to authenticated;
grant execute on function public.cerrar_tarea_turnos(bigint, text) to authenticated;
