-- Turnos v0.25 · Historial de todos los cambios: quién cambió qué y cuándo.
-- Carlos, 20 dic 2026: «haz la 1, la 3 y la 4; en esta haz un historial de todos los cambios».
-- La base apunta sola cada cambio (disparadores), venga de la pantalla que venga:
--   · turnos de un día: quién lo hace (antes y después) y turnos quitados;
--   · «Rellenar <mes>» (una línea por comunidad y mes, con cuántos turnos) y «Enviar a los conserjes»;
--   · novedades (nueva, cambiada, anulada) y los cambios de la pestaña Cambios de antes;
--   · turnos de siempre, personas (alta, nombre, baja, teléfono cambiado —sin guardar el número—) y comunidades.
-- Quién: la cuenta que hizo el cambio (auth.uid()); vacío si se hizo directamente en la base.
-- Solo lo ven el dueño y quien puede cambiar el cuadrante (Administración); nunca el encargado ni el conserje.
-- No se borra nada. No cambia ninguna función de antes: la web de antes sigue funcionando.
-- Se puede pegar entero en Supabase → SQL Editor → Run. Si se pega dos veces, no rompe nada. Sin DELETE ni DROP
-- (salvo «drop trigger if exists» para poder volver a crearlos).

begin;

create table if not exists turnos.historial_turnos (
  id            bigint generated always as identity primary key,
  negocio_id    integer not null references comun.negocios(id),
  cuando        timestamptz not null default now(),
  usuario_id    integer references comun.usuarios(id),
  que           text not null check (que in ('turno_persona', 'turno_quitado', 'mes_rellenado', 'mes_enviado',
                  'novedad_nueva', 'novedad_cambiada', 'novedad_anulada', 'cambio_nuevo', 'cambio_anulado',
                  'puesto_nuevo', 'puesto_cambiado', 'persona_nueva', 'persona_cambiada',
                  'comunidad_nueva', 'comunidad_cambiada')),
  comunidad_id  bigint,
  turno_id      bigint,
  trabajador_id bigint,
  fecha         date,
  detalle       jsonb not null default '{}'
);
create index if not exists historial_turnos_negocio on turnos.historial_turnos (negocio_id, id desc);
create index if not exists historial_turnos_turno on turnos.historial_turnos (turno_id, id desc) where turno_id is not null;
alter table turnos.historial_turnos enable row level security;
revoke all on turnos.historial_turnos from public;
do $$ begin
  execute 'revoke all on turnos.historial_turnos from anon, authenticated';
exception when undefined_object then null; end $$;

-- La cuenta que está haciendo el cambio (o nada si se hace directamente en la base).
create or replace function privado.usuario_actual_turnos() returns integer
language sql stable security definer set search_path = '' as
$$ select u.id from comun.usuarios u where auth.uid() is not null and u.auth_id = auth.uid() $$;

create or replace function privado.hora_txt_turnos(p time) returns text
language sql immutable set search_path = '' as $$ select to_char(p, 'FMHH24:MI') $$;

-- ---------------------------------------------------------------- disparadores
-- Turnos de un día: quién lo hace y quitarlo. Si es volver a poner a quien estaba justo antes (Deshacer),
-- se apunta igual y se marca «deshace».
create or replace function privado.hist_turno_dia_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_u integer := privado.usuario_actual_turnos(); v_des boolean := false;
begin
  if new.anulado and not old.anulado then
    insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, turno_id, trabajador_id, fecha, detalle)
    values (new.negocio_id, v_u, 'turno_quitado', new.comunidad_id, new.id, old.trabajador_id, new.fecha,
            jsonb_build_object('desde', privado.hora_txt_turnos(new.desde), 'hasta', privado.hora_txt_turnos(new.hasta)));
  elsif not new.anulado and new.trabajador_id is distinct from old.trabajador_id then
    select true into v_des from turnos.historial_turnos h
     where h.turno_id = new.id and h.que = 'turno_persona' and h.usuario_id is not distinct from v_u
       and h.cuando > now() - interval '5 minutes'
       and (h.detalle->>'despues') is not distinct from old.trabajador_id::text
       and (h.detalle->>'antes') is not distinct from new.trabajador_id::text
     order by h.id desc limit 1;
    insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, turno_id, trabajador_id, fecha, detalle)
    values (new.negocio_id, v_u, 'turno_persona', new.comunidad_id, new.id, new.trabajador_id, new.fecha,
            jsonb_build_object('desde', privado.hora_txt_turnos(new.desde), 'hasta', privado.hora_txt_turnos(new.hasta),
                               'antes', old.trabajador_id, 'despues', new.trabajador_id)
            || case when coalesce(v_des, false) then '{"deshace": true}'::jsonb else '{}'::jsonb end);
  end if;
  return null;
end $$;

-- «Rellenar <mes>»: una línea por comunidad y mes con cuántos turnos se crearon (los de la misma operación se suman).
create or replace function privado.hist_turno_dia_nuevo_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_mes date := date_trunc('month', new.fecha)::date; v_tx bigint := txid_current();
begin
  update turnos.historial_turnos h set detalle = jsonb_set(h.detalle, '{turnos}', to_jsonb((h.detalle->>'turnos')::int + 1))
   where h.negocio_id = new.negocio_id and h.que = 'mes_rellenado' and h.comunidad_id = new.comunidad_id and h.fecha = v_mes
     and (h.detalle->>'tx')::bigint = v_tx;
  if not found then
    insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, fecha, detalle)
    values (new.negocio_id, coalesce(privado.usuario_actual_turnos(), new.creado_por), 'mes_rellenado', new.comunidad_id, v_mes,
            jsonb_build_object('turnos', 1, 'tx', v_tx));
  end if;
  return null;
end $$;

create or replace function privado.hist_envio_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'meses_turnos' then
    if new.enviado and (tg_op = 'INSERT' or not old.enviado) and new.enviado_por is not null then
      insert into turnos.historial_turnos (negocio_id, usuario_id, que, fecha)
      values (new.negocio_id, coalesce(privado.usuario_actual_turnos(), new.enviado_por), 'mes_enviado', new.mes);
    end if;
  else
    insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, fecha)
    values (new.negocio_id, coalesce(privado.usuario_actual_turnos(), new.enviado_por), 'mes_enviado', new.comunidad_id, new.mes);
  end if;
  return null;
end $$;

-- Novedades (ausencias con clase) y los cambios de la pestaña Cambios de antes.
create or replace function privado.hist_cambio_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_u integer := privado.usuario_actual_turnos(); v_nov boolean := new.tipo = 'ausencia'; v_que text; v_det jsonb;
begin
  v_det := jsonb_build_object('tipo', new.tipo, 'novedad', coalesce(new.novedad, new.motivo), 'desde', new.desde, 'hasta', new.hasta,
                              'sin_fin', new.sin_fin, 'franja', new.franja);
  if tg_op = 'INSERT' then
    v_que := case when v_nov then 'novedad_nueva' else 'cambio_nuevo' end;
    v_u := coalesce(v_u, new.creado_por);
  elsif new.anulado and not old.anulado then
    v_que := case when v_nov then 'novedad_anulada' else 'cambio_anulado' end;
    v_u := coalesce(v_u, new.anulado_por);
  elsif (new.trabajador_id, new.novedad, new.motivo, new.desde, new.hasta, new.sin_fin)
        is distinct from (old.trabajador_id, old.novedad, old.motivo, old.desde, old.hasta, old.sin_fin) then
    v_que := 'novedad_cambiada';
    v_det := v_det || jsonb_build_object('previo', jsonb_build_object('novedad', coalesce(old.novedad, old.motivo),
               'desde', old.desde, 'hasta', old.hasta, 'sin_fin', old.sin_fin, 'trabajador_id', old.trabajador_id));
  else
    return null;
  end if;
  insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, trabajador_id, fecha, detalle)
  values (new.negocio_id, v_u, v_que, new.comunidad_id, new.trabajador_id, new.desde, v_det);
  return null;
end $$;

-- Turnos de siempre.
create or replace function privado.hist_puesto_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_det jsonb;
begin
  v_det := jsonb_build_object('desde', privado.hora_txt_turnos(new.desde), 'hasta', privado.hora_txt_turnos(new.hasta),
                              'nombre', new.nombre, 'activo', new.activo);
  if tg_op = 'UPDATE' then
    if (new.desde, new.hasta, new.dias, new.personas, new.activo, new.nombre)
       is not distinct from (old.desde, old.hasta, old.dias, old.personas, old.activo, old.nombre) then return null; end if;
    v_det := v_det || jsonb_build_object('horas_antes', case when (new.desde, new.hasta) is distinct from (old.desde, old.hasta)
                 then privado.hora_txt_turnos(old.desde) || ' a ' || privado.hora_txt_turnos(old.hasta) end,
               'dias', new.dias is distinct from old.dias, 'personas', new.personas is distinct from old.personas,
               'activo_antes', old.activo);
  end if;
  insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, detalle)
  values (new.negocio_id, privado.usuario_actual_turnos(), case when tg_op = 'INSERT' then 'puesto_nuevo' else 'puesto_cambiado' end,
          new.comunidad_id, v_det);
  return null;
end $$;

-- Personas (sin guardar nunca el teléfono: solo que cambió).
create or replace function privado.hist_persona_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_det jsonb := jsonb_build_object('nombre', new.nombre); v_tel boolean := false;
begin
  if tg_op = 'UPDATE' then
    begin v_tel := (to_jsonb(new)->>'telefono') is distinct from (to_jsonb(old)->>'telefono'); exception when others then v_tel := false; end;
    if new.nombre is not distinct from old.nombre and new.activo is not distinct from old.activo and not v_tel then return null; end if;
    v_det := v_det || jsonb_build_object('nombre_antes', case when new.nombre is distinct from old.nombre then old.nombre end,
               'activo', new.activo, 'activo_antes', old.activo, 'telefono', v_tel);
  end if;
  insert into turnos.historial_turnos (negocio_id, usuario_id, que, trabajador_id, detalle)
  values (new.negocio_id, privado.usuario_actual_turnos(), case when tg_op = 'INSERT' then 'persona_nueva' else 'persona_cambiada' end,
          new.id, v_det);
  return null;
end $$;

create or replace function privado.hist_comunidad_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_det jsonb := jsonb_build_object('nombre', new.nombre);
begin
  if tg_op = 'UPDATE' then
    if new.nombre is not distinct from old.nombre and new.activo is not distinct from old.activo
       and new.direccion is not distinct from old.direccion then return null; end if;
    v_det := v_det || jsonb_build_object('nombre_antes', case when new.nombre is distinct from old.nombre then old.nombre end,
               'activo', new.activo, 'activo_antes', old.activo, 'direccion', new.direccion is distinct from old.direccion);
  end if;
  insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, detalle)
  values (new.negocio_id, privado.usuario_actual_turnos(), case when tg_op = 'INSERT' then 'comunidad_nueva' else 'comunidad_cambiada' end,
          new.id, v_det);
  return null;
end $$;

drop trigger if exists historial_turno_dia on turnos.turnos_dia_turnos;
create trigger historial_turno_dia after update on turnos.turnos_dia_turnos
  for each row execute function privado.hist_turno_dia_turnos();
drop trigger if exists historial_turno_dia_nuevos on turnos.turnos_dia_turnos;
create trigger historial_turno_dia_nuevos after insert on turnos.turnos_dia_turnos
  for each row execute function privado.hist_turno_dia_nuevo_turnos();
drop trigger if exists historial_envio on turnos.envios_comunidad_turnos;
create trigger historial_envio after insert on turnos.envios_comunidad_turnos
  for each row execute function privado.hist_envio_turnos();
drop trigger if exists historial_mes on turnos.meses_turnos;
create trigger historial_mes after insert or update on turnos.meses_turnos
  for each row execute function privado.hist_envio_turnos();
drop trigger if exists historial_cambio on turnos.cambios_turnos;
create trigger historial_cambio after insert or update on turnos.cambios_turnos
  for each row execute function privado.hist_cambio_turnos();
drop trigger if exists historial_puesto on turnos.puestos_turnos;
create trigger historial_puesto after insert or update on turnos.puestos_turnos
  for each row execute function privado.hist_puesto_turnos();
drop trigger if exists historial_persona on turnos.trabajadores_turnos;
create trigger historial_persona after insert or update on turnos.trabajadores_turnos
  for each row execute function privado.hist_persona_turnos();
drop trigger if exists historial_comunidad on turnos.comunidades_turnos;
create trigger historial_comunidad after insert or update on turnos.comunidades_turnos
  for each row execute function privado.hist_comunidad_turnos();

-- ---------------------------------------------------------------- lectura
-- p: {"antes": id (para ver más), "turno": id (solo ese turno), "limite": 1–200 (60)}.
-- Devuelve {entradas: [...], mas: true/false}; cada entrada con el nombre de quién lo hizo, la comunidad y las personas.
create or replace function public.historial_turnos(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_antes bigint; v_turno bigint; v_lim integer; v jsonb;
begin
  begin
    v_antes := nullif(p->>'antes', '')::bigint; v_turno := nullif(p->>'turno', '')::bigint;
    v_lim := coalesce(nullif(p->>'limite', '')::integer, 60);
  exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if v_lim < 1 or v_lim > 200 then raise exception 'DATOS_NO_VALIDOS'; end if;
  select coalesce(jsonb_agg(e order by (e->>'id')::bigint desc), '[]'::jsonb) into v from (
    select jsonb_build_object('id', h.id, 'cuando', h.cuando, 'que', h.que, 'yo', h.usuario_id = y.usuario_id,
             'quien', u.name, 'comunidad_id', h.comunidad_id, 'comunidad', c.nombre, 'turno_id', h.turno_id,
             'trabajador_id', h.trabajador_id, 'persona', w.nombre, 'fecha', h.fecha,
             'detalle', (h.detalle - 'tx') || jsonb_build_object(
               'antes_nombre', (select a.nombre from turnos.trabajadores_turnos a where a.negocio_id = h.negocio_id and h.que = 'turno_persona' and a.id = nullif(h.detalle->>'antes', '')::bigint),
               'persona_antes', (select a.nombre from turnos.trabajadores_turnos a where a.negocio_id = h.negocio_id and a.id = nullif(h.detalle#>>'{previo,trabajador_id}', '')::bigint))) e
      from turnos.historial_turnos h
      left join comun.usuarios u on u.id = h.usuario_id
      left join turnos.comunidades_turnos c on c.id = h.comunidad_id and c.negocio_id = h.negocio_id
      left join turnos.trabajadores_turnos w on w.id = h.trabajador_id and w.negocio_id = h.negocio_id
     where h.negocio_id = y.negocio_id and (v_antes is null or h.id < v_antes) and (v_turno is null or h.turno_id = v_turno)
     order by h.id desc limit v_lim + 1) s;
  return jsonb_build_object('entradas', coalesce((select jsonb_agg(x) from (select x from jsonb_array_elements(v) with ordinality t(x, n) where n <= v_lim order by n) q), '[]'::jsonb),
                            'mas', jsonb_array_length(v) > v_lim);
end $$;

revoke all on function privado.usuario_actual_turnos() from public, anon, authenticated;
revoke all on function privado.hora_txt_turnos(time) from public, anon, authenticated;
revoke all on function privado.hist_turno_dia_turnos() from public, anon, authenticated;
revoke all on function privado.hist_turno_dia_nuevo_turnos() from public, anon, authenticated;
revoke all on function privado.hist_envio_turnos() from public, anon, authenticated;
revoke all on function privado.hist_cambio_turnos() from public, anon, authenticated;
revoke all on function privado.hist_puesto_turnos() from public, anon, authenticated;
revoke all on function privado.hist_persona_turnos() from public, anon, authenticated;
revoke all on function privado.hist_comunidad_turnos() from public, anon, authenticated;
revoke all on function public.historial_turnos(jsonb) from public, anon, authenticated;
grant execute on function public.historial_turnos(jsonb) to authenticated;

commit;
