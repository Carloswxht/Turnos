-- Turnos v0.89 · «Preguntar por la app» (29 dic 2026).
-- Carlos: «avisar por la app… el de que sí o que no acepta el turno y automáticamente se configura el turno»; «no se le puede
-- preguntar a alguien que no vale para el turno»; «sí, constrúyelo así, aplica la base y fusiona».
--   · Quien puede cambiar el cuadrante pregunta a una persona con acceso a la app, solo si está libre a esa hora.
--   · Esa persona lo ve al abrir la app y contesta «Sí, puedo» o «No puedo». Si acepta, la base vuelve a mirar que siga
--     libre y que el turno siga haciendo falta, y se lo pone; las demás preguntas de ese turno se cierran.
--   · Si deja de estar libre (otro turno, vacaciones…), el turno ya lo hace otra persona, se quita o empieza, la pregunta
--     se retira sola (al leer, y otra vez al contestar).
-- Se apoya en turnos.esperas_turnos (v0.24): columnas nuevas y funciones nuevas; no cambia ninguna función de antes, así que
-- la web de antes sigue funcionando. Se puede pegar dos veces. No borra nada.

begin;

alter table turnos.esperas_turnos add column if not exists por_app  boolean not null default false;  -- preguntado por la app
alter table turnos.esperas_turnos add column if not exists tenia_id bigint references turnos.trabajadores_turnos(id);  -- quién lo tenía al preguntar
alter table turnos.esperas_turnos add column if not exists motivo   text;       -- contesto · ocupada · cubierto · quitado · empezado
alter table turnos.esperas_turnos add column if not exists detalle  jsonb;      -- con qué está ocupada (nunca el motivo de una ausencia)
alter table turnos.esperas_turnos add column if not exists visto_en timestamptz; -- «Entendido» de quien preguntó
create index if not exists esperas_turnos_app on turnos.esperas_turnos (negocio_id, trabajador_id) where por_app and estado = 'esperando';

-- ---------------------------------------------------------------- ayudas
-- ¿Tiene esta persona una cuenta que entra en la pantalla de «mis turnos»? (Quien además lleva el cuadrante ve otra.)
create or replace function privado.con_app_turnos(p_negocio integer) returns setof bigint
language sql stable security definer set search_path = '' as $$
  select m.trabajador_id
    from turnos.miembros_turnos m
    join comun.usuarios u on u.id = m.usuario_id and u.active
    join turnos.roles_turnos r on r.id = m.rol_id and r.negocio_id = m.negocio_id and r.activo
    join turnos.trabajadores_turnos t on t.id = m.trabajador_id and t.negocio_id = m.negocio_id and t.activo
   where m.negocio_id = p_negocio and m.activo and not m.es_dueno and r.permisos ? 'mis_turnos'
     and not (r.permisos ?| array['preguntar', 'ver_cuadrante', 'editar_cuadrante', 'gestionar_equipo'])
$$;

create or replace function privado.ausente_turnos(p_negocio integer, p_trabajador bigint, p_fecha date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from turnos.cambios_turnos a
                  where a.negocio_id = p_negocio and not a.anulado and a.tipo = 'ausencia'
                    and a.trabajador_id = p_trabajador and p_fecha between a.desde and a.hasta)
$$;

-- Con qué está ocupada esa persona a la hora de ese turno; vacío = libre. La misma regla que la pantalla: sus turnos de la
-- víspera, ese día y el siguiente que se pisan (los de noche acaban al día siguiente), y sus ausencias de ese día.
create or replace function privado.ocupada_turnos(p_negocio integer, p_trabajador bigint, p_turno bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t turnos.turnos_dia_turnos; v_ini timestamp; v_fin timestamp; r jsonb;
begin
  select * into t from turnos.turnos_dia_turnos where id = p_turno and negocio_id = p_negocio;
  if privado.ausente_turnos(p_negocio, p_trabajador, t.fecha) then return jsonb_build_object('ausente', true); end if;
  v_ini := t.fecha + t.desde;
  v_fin := t.fecha + t.hasta + case when t.hasta <= t.desde then interval '1 day' else interval '0' end;
  select jsonb_build_object('comunidad', co.nombre, 'fecha', x.fecha, 'desde', to_char(x.desde, 'FMHH24:MI'), 'hasta', to_char(x.hasta, 'FMHH24:MI'))
    into r
    from turnos.turnos_dia_turnos x join turnos.comunidades_turnos co on co.id = x.comunidad_id and co.activo
   where x.negocio_id = p_negocio and not x.anulado and x.id <> p_turno and x.trabajador_id = p_trabajador
     and x.fecha between t.fecha - 1 and t.fecha + 1
     and x.fecha + x.desde < v_fin
     and x.fecha + x.hasta + case when x.hasta <= x.desde then interval '1 day' else interval '0' end > v_ini
     and not privado.ausente_turnos(p_negocio, p_trabajador, x.fecha)
   order by x.fecha, x.desde limit 1;
  return r;
end $$;

-- ¿Sigue valiendo la pregunta? Vacío = sí; si no, por qué no.
create or replace function privado.pregunta_falla_turnos(p_espera bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e turnos.esperas_turnos; t turnos.turnos_dia_turnos; v_oc jsonb;
begin
  select * into e from turnos.esperas_turnos where id = p_espera;
  select * into t from turnos.turnos_dia_turnos where id = e.turno_id;
  if t.anulado or not exists (select 1 from turnos.comunidades_turnos c where c.id = t.comunidad_id and c.activo) then
    return jsonb_build_object('motivo', 'quitado'); end if;
  if t.trabajador_id is not null and t.trabajador_id is distinct from e.tenia_id
     and not privado.ausente_turnos(e.negocio_id, t.trabajador_id, t.fecha) then
    return jsonb_build_object('motivo', 'cubierto'); end if;
  if t.fecha + t.desde <= (now() at time zone 'Europe/Madrid') then return jsonb_build_object('motivo', 'empezado'); end if;
  if not exists (select 1 from turnos.trabajadores_turnos w where w.id = e.trabajador_id and w.activo) then
    return jsonb_build_object('motivo', 'quitado'); end if;
  v_oc := privado.ocupada_turnos(e.negocio_id, e.trabajador_id, e.turno_id);
  if v_oc is not null then return jsonb_build_object('motivo', 'ocupada', 'detalle', v_oc); end if;
  return null;
end $$;

-- Retira las preguntas que ya no valen (de toda la empresa, o solo de una persona).
create or replace function privado.repasar_preguntas_turnos(p_negocio integer, p_trabajador bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in select e.id, privado.pregunta_falla_turnos(e.id) f from turnos.esperas_turnos e
            where e.negocio_id = p_negocio and e.por_app and e.estado = 'esperando'
              and (p_trabajador is null or e.trabajador_id = p_trabajador) loop
    if x.f is not null then
      update turnos.esperas_turnos set estado = case when x.f->>'motivo' = 'cubierto' then 'cubierto' else 'anulada' end,
             motivo = x.f->>'motivo', detalle = x.f->'detalle', cerrado_en = now()
       where id = x.id and estado = 'esperando';
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- quien lleva el cuadrante
create or replace function public.preguntar_app_turnos(p_turno bigint, p_trabajador bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); t turnos.turnos_dia_turnos; v_tenia bigint; v_id bigint;
begin
  select * into t from turnos.turnos_dia_turnos where id = p_turno and negocio_id = y.negocio_id and not anulado;
  if not found or p_trabajador is null or t.trabajador_id = p_trabajador
     or not exists (select 1 from turnos.trabajadores_turnos w where w.id = p_trabajador and w.negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  if t.fecha + t.desde <= (now() at time zone 'Europe/Madrid') then raise exception 'TURNO_EMPEZADO'; end if;
  if not exists (select 1 from privado.con_app_turnos(y.negocio_id) c(id) where c.id = p_trabajador) then raise exception 'PERSONA_SIN_APP'; end if;
  if privado.ocupada_turnos(y.negocio_id, p_trabajador, p_turno) is not null then raise exception 'PERSONA_OCUPADA'; end if;
  v_tenia := case when t.trabajador_id is not null and not privado.ausente_turnos(y.negocio_id, t.trabajador_id, t.fecha) then t.trabajador_id end;
  insert into turnos.esperas_turnos as e (negocio_id, turno_id, trabajador_id, creado_por, por_app, tenia_id)
  values (y.negocio_id, p_turno, p_trabajador, y.usuario_id, true, v_tenia)
  on conflict (turno_id, trabajador_id) where estado = 'esperando'
  do update set por_app = true, tenia_id = excluded.tenia_id
  returning e.id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- Quién tiene la app, las preguntas sin contestar y lo que ha pasado con las demás (3 días o hasta «Entendido»): quién
-- aceptó, quién no puede y cuáles se retiraron porque esa persona ya no está libre, mientras el turno siga sin resolver.
create or replace function public.preguntas_app_turnos() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  perform privado.repasar_preguntas_turnos(y.negocio_id, null);
  return jsonb_build_object(
    'con_app', (select coalesce(jsonb_agg(c.id order by c.id), '[]') from privado.con_app_turnos(y.negocio_id) c(id)),
    'preguntas', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'turno_id', e.turno_id, 'trabajador_id', e.trabajador_id,
                    'estado', case when e.motivo = 'ocupada' then 'retirada' else e.estado end, 'detalle', e.detalle,
                    'creado_en', e.creado_en, 'cerrado_en', e.cerrado_en, 'fecha', t.fecha, 'comunidad_id', t.comunidad_id,
                    'desde', to_char(t.desde, 'FMHH24:MI'), 'hasta', to_char(t.hasta, 'FMHH24:MI'), 'lo_tiene', t.trabajador_id)
                    order by t.fecha, t.desde, e.id), '[]')
      from turnos.esperas_turnos e join turnos.turnos_dia_turnos t on t.id = e.turno_id and not t.anulado
     where e.negocio_id = y.negocio_id and e.por_app
       and (e.estado = 'esperando'
            or (e.visto_en is null and e.cerrado_en > now() - interval '3 days'
                and t.fecha + t.desde > (now() at time zone 'Europe/Madrid')
                and ((e.estado = 'si' and e.motivo = 'contesto' and t.trabajador_id = e.trabajador_id)
                     or (((e.estado = 'no' and e.motivo = 'contesto') or e.motivo = 'ocupada')
                         and (t.trabajador_id is null or t.trabajador_id = e.tenia_id
                              or privado.ausente_turnos(e.negocio_id, t.trabajador_id, t.fecha))
                         and not exists (select 1 from turnos.esperas_turnos o where o.turno_id = e.turno_id and o.estado = 'esperando')))))));
end $$;

create or replace function public.ver_preguntas_turnos(p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  if p_ids is null or cardinality(p_ids) not between 1 and 50 then raise exception 'DATOS_NO_VALIDOS'; end if;
  update turnos.esperas_turnos set visto_en = now()
   where id = any (p_ids) and negocio_id = y.negocio_id and por_app and estado <> 'esperando' and visto_en is null;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- la persona a la que se pregunta
create or replace function privado.mi_persona_turnos(p_negocio integer, p_usuario integer) returns bigint
language sql stable security definer set search_path = '' as $$
  select m.trabajador_id from turnos.miembros_turnos m where m.usuario_id = p_usuario and m.negocio_id = p_negocio
$$;

create or replace function public.mis_preguntas_turnos() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['mis_turnos']); v_yo bigint := privado.mi_persona_turnos(y.negocio_id, y.usuario_id);
begin
  if v_yo is null then return '[]'::jsonb; end if;
  perform privado.repasar_preguntas_turnos(y.negocio_id, v_yo);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'fecha', t.fecha, 'desde', to_char(t.desde, 'FMHH24:MI'),
                   'hasta', to_char(t.hasta, 'FMHH24:MI'), 'comunidad', co.nombre) order by t.fecha, t.desde, e.id), '[]')
            from turnos.esperas_turnos e join turnos.turnos_dia_turnos t on t.id = e.turno_id
            join turnos.comunidades_turnos co on co.id = t.comunidad_id
           where e.negocio_id = y.negocio_id and e.trabajador_id = v_yo and e.por_app and e.estado = 'esperando');
end $$;

-- «Sí, puedo» / «No puedo». resultado: puesto · no · cubierto · quitada. Primero se bloquea a la persona y luego el turno,
-- para que dos respuestas a la vez no pongan a dos personas en un turno ni a una en dos que se pisan.
create or replace function public.contestar_pregunta_turnos(p_id bigint, p_si boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['mis_turnos']); v_yo bigint := privado.mi_persona_turnos(y.negocio_id, y.usuario_id);
        e turnos.esperas_turnos; v_f jsonb;
begin
  if p_si is null or v_yo is null then raise exception 'DATOS_NO_VALIDOS'; end if;
  select * into e from turnos.esperas_turnos where id = p_id and negocio_id = y.negocio_id and trabajador_id = v_yo and por_app;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  perform 1 from turnos.trabajadores_turnos where id = v_yo for update;
  perform 1 from turnos.turnos_dia_turnos where id = e.turno_id for update;
  select * into e from turnos.esperas_turnos where id = p_id for update;
  if e.estado <> 'esperando' then   -- ya contestada (doble toque) o cerrada mientras la miraba
    return jsonb_build_object('resultado', case when e.estado = 'si' then 'puesto' when e.estado = 'no' then 'no'
                                                when e.estado = 'cubierto' then 'cubierto' else 'quitada' end,
      'enviado', (select privado.mes_enviado_turnos(t.negocio_id, t.fecha, t.comunidad_id) from turnos.turnos_dia_turnos t where t.id = e.turno_id));
  end if;
  if not p_si then
    update turnos.esperas_turnos set estado = 'no', motivo = 'contesto', cerrado_en = now(), cerrado_por = y.usuario_id where id = p_id;
    return jsonb_build_object('resultado', 'no');
  end if;
  v_f := privado.pregunta_falla_turnos(p_id);
  if v_f is not null then
    perform privado.repasar_preguntas_turnos(y.negocio_id, v_yo);
    return jsonb_build_object('resultado', case when v_f->>'motivo' = 'cubierto' then 'cubierto' else 'quitada' end);
  end if;
  update turnos.turnos_dia_turnos set trabajador_id = v_yo, updated_at = now() where id = e.turno_id;
  update turnos.esperas_turnos set estado = 'si', motivo = 'contesto', cerrado_en = now(), cerrado_por = y.usuario_id where id = p_id;
  update turnos.esperas_turnos set estado = 'cubierto', motivo = 'cubierto', cerrado_en = now(), cerrado_por = y.usuario_id
   where turno_id = e.turno_id and estado = 'esperando';
  perform privado.repasar_preguntas_turnos(y.negocio_id, v_yo);   -- otras preguntas suyas a la misma hora
  return jsonb_build_object('resultado', 'puesto', 'enviado',
    (select privado.mes_enviado_turnos(t.negocio_id, t.fecha, t.comunidad_id) from turnos.turnos_dia_turnos t where t.id = e.turno_id));
end $$;

do $$
declare f text;
begin
  foreach f in array array['privado.con_app_turnos(integer)', 'privado.ausente_turnos(integer, bigint, date)', 'privado.ocupada_turnos(integer, bigint, bigint)',
      'privado.pregunta_falla_turnos(bigint)', 'privado.repasar_preguntas_turnos(integer, bigint)', 'privado.mi_persona_turnos(integer, integer)',
      'public.preguntar_app_turnos(bigint, bigint)', 'public.preguntas_app_turnos()', 'public.ver_preguntas_turnos(bigint[])',
      'public.mis_preguntas_turnos()', 'public.contestar_pregunta_turnos(bigint, boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f like 'public.%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;

commit;
