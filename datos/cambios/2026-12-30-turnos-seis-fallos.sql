-- Turnos v0.95 · Los fallos de la revisión a fondo (30 dic 2026). Carlos: «Si arreglalos».
--   1 · Archivar una comunidad ya no quita sus horas de los informes: se guarda el último día de servicio (baja_desde) y
--       cuentan los turnos hasta ese día.
--   2 · Archivar a una persona: se guarda su último día; sus turnos de después quedan sin cubrir (sin borrarla de ellos: si se
--       recupera, vuelven solos) y su cuenta, si solo ve sus turnos, deja de entrar.
--   5 · Dos personas cambiando el mismo turno: cambiar_turnos_si_turnos solo guarda si el turno sigue como se veía; si no, dice
--       quién lo tiene ahora y quién lo cambió.
--   6 · Correo mal escrito: corregir_correo_turnos da el mismo acceso con otro correo y apaga el de antes.
-- (3 y 4 son solo de la web.) Columnas nuevas y dos funciones nuevas; las demás, misma firma: la web de antes sigue funcionando.
-- Se puede pegar dos veces. No borra nada.

begin;

alter table turnos.trabajadores_turnos add column if not exists baja_desde date;   -- último día que trabaja (solo si está archivada)
alter table turnos.comunidades_turnos add column if not exists baja_desde date;    -- último día de servicio (solo si está archivada)
update turnos.trabajadores_turnos set baja_desde = (updated_at at time zone 'Europe/Madrid')::date where not activo and baja_desde is null;
update turnos.comunidades_turnos set baja_desde = (updated_at at time zone 'Europe/Madrid')::date where not activo and baja_desde is null;

-- Ausente ese día: con una novedad, o archivada y después de su último día.
create or replace function privado.ausente_turnos(p_negocio integer, p_trabajador bigint, p_fecha date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from turnos.cambios_turnos a
                  where a.negocio_id = p_negocio and not a.anulado and a.tipo = 'ausencia'
                    and a.trabajador_id = p_trabajador and p_fecha between a.desde and a.hasta)
    or exists (select 1 from turnos.trabajadores_turnos w
    where w.id = p_trabajador and w.negocio_id = p_negocio and not w.activo and p_fecha > w.baja_desde)
$$;

create or replace function public.guardar_trabajador_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_baja date; y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_nombre text := privado.texto_turnos(p->>'nombre', 80);
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  begin v_baja := coalesce(nullif(p->>'baja_desde', '')::date, v_hoy); exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if v_baja not between v_hoy - 366 and v_hoy + 366 then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_id is null then
    if (select count(*) from turnos.trabajadores_turnos where negocio_id = y.negocio_id) >= 1000 then raise exception 'DEMASIADOS'; end if;
    insert into turnos.trabajadores_turnos (negocio_id, nombre, alias)
    values (y.negocio_id, v_nombre, privado.alias_turnos(p->'alias')) returning id into v_id;
  else
    update turnos.trabajadores_turnos
       set nombre = v_nombre, alias = privado.alias_turnos(p->'alias'),
           activo = coalesce((p->>'activo')::boolean, activo), updated_at = now(),
           baja_desde = case when coalesce((p->>'activo')::boolean, activo) then null when activo or p ? 'baja_desde' then v_baja else baja_desde end
     where id = v_id and negocio_id = y.negocio_id;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.guardar_comunidad_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_baja date; y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint; v_nombre text := privado.texto_turnos(p->>'nombre', 80);
        v_lat numeric; v_lng numeric;
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  begin v_baja := coalesce(nullif(p->>'baja_desde', '')::date, v_hoy); exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if v_baja not between v_hoy - 366 and v_hoy then raise exception 'DATOS_NO_VALIDOS'; end if;
  begin
    v_lat := round(nullif(p->>'lat', '')::numeric, 6); v_lng := round(nullif(p->>'lng', '')::numeric, 6);
  exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if (v_lat is null) <> (v_lng is null) or v_lat not between -90 and 90 or v_lng not between -180 and 180 then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_id is null then
    if (select count(*) from turnos.comunidades_turnos where negocio_id = y.negocio_id) >= 500 then raise exception 'DEMASIADOS'; end if;
    insert into turnos.comunidades_turnos (negocio_id, nombre, alias, direccion, lat, lng)
    values (y.negocio_id, v_nombre, privado.alias_turnos(p->'alias'), privado.texto_turnos(p->>'direccion', 160), v_lat, v_lng)
    returning id into v_id;
  else
    update turnos.comunidades_turnos
       set nombre = v_nombre, alias = privado.alias_turnos(p->'alias'), direccion = privado.texto_turnos(p->>'direccion', 160),
           -- la web anterior no manda la ubicación: entonces se queda la que había
           lat = case when p ? 'lat' then v_lat else lat end, lng = case when p ? 'lat' then v_lng else lng end,
           activo = coalesce((p->>'activo')::boolean, activo), updated_at = now(),
           baja_desde = case when coalesce((p->>'activo')::boolean, activo) then null when activo or p ? 'baja_desde' then v_baja else baja_desde end
     where id = v_id and negocio_id = y.negocio_id;
    if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.datos_turnos(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['preguntar', 'ver_cuadrante', 'editar_cuadrante']);
        v_borr boolean;
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 93 then raise exception 'DATOS_NO_VALIDOS'; end if;
  v_borr := y.es_dueno or y.permisos ? 'editar_cuadrante';
  return jsonb_build_object(
    'negocio', (select n.nombre from comun.negocios n where n.id = y.negocio_id),
    'marca', privado.marca_turnos(y.negocio_id),
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'franjas', coalesce((select a.franjas from turnos.ajustes_turnos a where a.negocio_id = y.negocio_id), '{}'::jsonb),
    'comunidades', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'alias', c.alias,
                                    'direccion', c.direccion, 'lat', c.lat, 'lng', c.lng, 'activo', c.activo, 'baja_desde', c.baja_desde) order by c.nombre), '[]')
                      from turnos.comunidades_turnos c where c.negocio_id = y.negocio_id),
    'trabajadores', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'alias', t.alias,
                                     'activo', t.activo, 'baja_desde', t.baja_desde) order by t.nombre), '[]')
                       from turnos.trabajadores_turnos t where t.negocio_id = y.negocio_id),
    'fijos', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'comunidad_id', f.comunidad_id, 'franja', f.franja,
                              'dias', f.dias, 'trabajador_id', f.trabajador_id, 'desde', f.desde, 'hasta', f.hasta) order by f.id), '[]')
                from turnos.turnos_fijos_turnos f
               where f.negocio_id = y.negocio_id and f.activo and f.desde <= p_hasta and (f.hasta is null or f.hasta >= p_desde)),
    'cambios', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'trabajador_id', x.trabajador_id,
                                'comunidad_id', x.comunidad_id, 'franja', x.franja, 'motivo', x.motivo,
                                'novedad', case when v_borr then coalesce(x.novedad, x.motivo) end,
                                'sin_fin', case when v_borr then x.sin_fin end,
                                'desde', x.desde, 'hasta', x.hasta) order by x.created_at, x.id), '[]')
                  from turnos.cambios_turnos x
                 where x.negocio_id = y.negocio_id and not x.anulado and x.desde <= p_hasta and x.hasta >= p_desde),
    'puestos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'comunidad_id', p.comunidad_id, 'nombre', p.nombre,
                                'desde', to_char(p.desde, 'FMHH24:MI'), 'hasta', to_char(p.hasta, 'FMHH24:MI'),
                                'dias', p.dias, 'personas', p.personas, 'orden', p.orden) order by p.comunidad_id, p.orden, p.desde, p.id), '[]')
                  from turnos.puestos_turnos p where p.negocio_id = y.negocio_id and p.activo),
    'dia', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'comunidad_id', t.comunidad_id, 'puesto_id', t.puesto_id,
                            'fecha', t.fecha, 'desde', to_char(t.desde, 'FMHH24:MI'), 'hasta', to_char(t.hasta, 'FMHH24:MI'),
                            'trabajador_id', t.trabajador_id, 'borrador', not t.env) order by t.fecha, t.desde, t.id), '[]')
              from (select x.*, privado.mes_enviado_turnos(x.negocio_id, x.fecha, x.comunidad_id) env from turnos.turnos_dia_turnos x
                     where x.negocio_id = y.negocio_id and not x.anulado and x.fecha between p_desde and p_hasta) t
             where v_borr or t.env),
    'meses', (select coalesce(jsonb_agg(jsonb_build_object('mes', m.mes, 'enviado_en', m.enviado_en) order by m.mes), '[]')
                from turnos.meses_turnos m
               where m.negocio_id = y.negocio_id and m.enviado and m.mes between date_trunc('month', p_desde)::date - 31 and p_hasta + 62),
    'meses_com', (select coalesce(jsonb_agg(jsonb_build_object('mes', e.mes, 'comunidad_id', e.comunidad_id, 'enviado_en', e.enviado_en)
                                   order by e.mes, e.comunidad_id), '[]')
                    from turnos.envios_comunidad_turnos e
                   where e.negocio_id = y.negocio_id and e.mes between date_trunc('month', p_desde)::date - 31 and p_hasta + 62),
    'festivos', (select coalesce(jsonb_agg(jsonb_build_object('fecha', f.fecha, 'nombre', f.nombre) order by f.fecha), '[]')
                   from turnos.festivos_turnos f
                  where f.negocio_id = y.negocio_id and f.activo and f.fecha between p_desde - 31 and p_hasta + 62));
end $$;

create or replace function privado.mis_turnos_calc(p_negocio integer, p_trabajador bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c record; d date; i integer; v_n integer;
  v_fecha date[]; v_com bigint[]; v_franja text[]; v_tra bigint[];
begin
  -- 1) horario fijo (comunidades en uso), 2) sin los días sin turno y 3) quien falta deja el turno sin cubrir
  select coalesce(array_agg(x.fecha order by x.fecha, x.fid), '{}'), coalesce(array_agg(x.com order by x.fecha, x.fid), '{}'),
         coalesce(array_agg(x.franja order by x.fecha, x.fid), '{}'), coalesce(array_agg(x.tra order by x.fecha, x.fid), '{}')
    into v_fecha, v_com, v_franja, v_tra
    from (select g::date fecha, f.id fid, f.comunidad_id com, f.franja,
                 case when exists (select 1 from turnos.cambios_turnos a
                                    where a.negocio_id = p_negocio and not a.anulado and a.tipo = 'ausencia'
                                      and a.trabajador_id = f.trabajador_id and g::date between a.desde and a.hasta)
                      then null else f.trabajador_id end tra
            from generate_series(p_desde, p_hasta, interval '1 day') g
            join turnos.turnos_fijos_turnos f on f.negocio_id = p_negocio and f.activo
             and extract(isodow from g)::smallint = any (f.dias) and f.desde <= g::date and (f.hasta is null or f.hasta >= g::date)
            join turnos.comunidades_turnos co on co.id = f.comunidad_id and (co.activo or g::date <= co.baja_desde)
           where not exists (select 1 from turnos.cambios_turnos s
                              where s.negocio_id = p_negocio and not s.anulado and s.tipo = 'sin_turno' and s.comunidad_id = f.comunidad_id
                                and (s.franja is null or s.franja = f.franja) and g::date between s.desde and s.hasta)) x;
  -- 4 y 5) quién cubre y turnos extra, en el orden en que se apuntaron
  for c in select x.* from turnos.cambios_turnos x join turnos.comunidades_turnos co on co.id = x.comunidad_id and co.activo
            where x.negocio_id = p_negocio and not x.anulado and x.tipo in ('cubre', 'extra')
              and x.desde <= p_hasta and x.hasta >= p_desde
            order by x.created_at, x.id loop
    d := greatest(c.desde, p_desde);
    while d <= least(c.hasta, p_hasta) loop
      v_n := null;
      for i in 1 .. coalesce(array_length(v_fecha, 1), 0) loop
        if v_fecha[i] = d and v_com[i] = c.comunidad_id and v_franja[i] = c.franja then v_n := i; exit; end if;
      end loop;
      if v_n is not null and (c.tipo = 'cubre' or v_tra[v_n] is null) then
        v_tra[v_n] := c.trabajador_id;
      elsif c.tipo = 'extra' then
        v_fecha := v_fecha || d; v_com := v_com || c.comunidad_id; v_franja := v_franja || c.franja; v_tra := v_tra || c.trabajador_id;
      end if;
      d := d + 1;
    end loop;
  end loop;
  return (select coalesce(jsonb_agg(jsonb_build_object('fecha', t.fecha, 'franja', t.franja,
                                     'desde', t.desde, 'hasta', t.hasta,
                                     'comunidad', co.nombre, 'direccion', co.direccion, 'lat', co.lat, 'lng', co.lng)
                                     order by t.fecha, case t.franja when 'manana' then 1 when 'tarde' then 2 else 3 end, t.desde nulls first), '[]')
            from (select distinct u.fecha, u.com, u.franja, null::text desde, null::text hasta
                    from unnest(v_fecha, v_com, v_franja, v_tra) as u(fecha, com, franja, tra)
                   where u.tra = p_trabajador
                  union all
                  select t.fecha, t.comunidad_id, privado.franja_hora_turnos(t.desde, t.hasta),
                         to_char(t.desde, 'FMHH24:MI'), to_char(t.hasta, 'FMHH24:MI')
                    from turnos.turnos_dia_turnos t join turnos.comunidades_turnos co on co.id = t.comunidad_id and (co.activo or t.fecha <= co.baja_desde)
                   where t.negocio_id = p_negocio and not t.anulado and t.trabajador_id = p_trabajador
                     and t.fecha between p_desde and p_hasta
                     and privado.mes_enviado_turnos(p_negocio, t.fecha, t.comunidad_id)
                     and not privado.ausente_turnos(p_negocio, p_trabajador, t.fecha)) t
            join turnos.comunidades_turnos co on co.id = t.com);
end $$;

-- Quien ya no está y solo veía sus turnos, no entra (su cuenta se queda; si se recupera a la persona, vuelve a entrar).
create or replace function privado.yo_turnos() returns turnos.yo_turnos
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos; v_activo boolean; v_rol_ok boolean;
begin
  if auth.uid() is null then raise exception 'SESION_CADUCADA'; end if;
  select m.negocio_id, m.usuario_id, m.es_dueno,
         case when m.es_dueno then to_jsonb(privado.permisos_turnos())
              else coalesce(case when r.activo then r.permisos end, '[]'::jsonb) end,
         (m.activo and u.active and not exists (select 1 from turnos.trabajadores_turnos w where w.id = m.trabajador_id and not w.activo
                      and w.baja_desde < (now() at time zone 'Europe/Madrid')::date and not m.es_dueno and r.permisos = '["mis_turnos"]'::jsonb)), (m.es_dueno or r.id is not null)
    into y.negocio_id, y.usuario_id, y.es_dueno, y.permisos, v_activo, v_rol_ok
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
    left join turnos.roles_turnos r on r.id = m.rol_id and r.negocio_id = m.negocio_id
   where u.auth_id = auth.uid() and n.activo and n.tipo = 'turnos';
  if not found then raise exception 'SESION_CADUCADA'; end if;
  if not v_activo then raise exception 'CUENTA_DESACTIVADA'; end if;
  if not v_rol_ok then raise exception 'SIN_ROL'; end if;
  return y;
end $$;

create or replace function public.yo_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_res jsonb;
begin
  if auth.uid() is null then return null; end if;
  select jsonb_build_object(
           'nombre', u.name, 'email', u.email, 'es_dueno', m.es_dueno,
           'activo', (m.activo and u.active and not exists (select 1 from turnos.trabajadores_turnos w where w.id = m.trabajador_id and not w.activo
                      and w.baja_desde < (now() at time zone 'Europe/Madrid')::date and not m.es_dueno and r.permisos = '["mis_turnos"]'::jsonb)),
           'rol', case when m.es_dueno then 'Dueño' else r.nombre end,
           'permisos', case when m.es_dueno then to_jsonb(privado.permisos_turnos())
                            when r.activo then r.permisos else '[]'::jsonb end,
           'empresa', jsonb_build_object('nombre', n.nombre, 'slug', n.slug),
           'marca', privado.marca_turnos(n.id))
    into v_res
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
    left join turnos.roles_turnos r on r.id = m.rol_id and r.negocio_id = m.negocio_id
   where u.auth_id = auth.uid() and n.activo and n.tipo = 'turnos';
  if v_res is not null then return v_res; end if;
  if exists (select 1 from comun.usuarios u where u.auth_id = auth.uid()) then
    return jsonb_build_object('otra_cuenta', true);
  end if;
  return null;
end $$;

-- p_tenian: quién tenía cada turno en la pantalla (en el mismo orden; vacío = sin cubrir). Si alguno ya no está así, no se guarda
-- nada y se dice quién lo tiene y quién lo cambió. Si ya lo tiene la persona elegida, vale (doble toque).
create or replace function public.cambiar_turnos_si_turnos(p_ids bigint[], p_trabajador bigint, p_tenian bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); x record;
begin
  if p_ids is null or cardinality(p_ids) not between 1 and 62 or cardinality(p_ids) is distinct from cardinality(p_tenian) then raise exception 'DATOS_NO_VALIDOS'; end if;
  perform 1 from turnos.trabajadores_turnos where id = p_trabajador and negocio_id = y.negocio_id for no key update;
  perform 1 from turnos.turnos_dia_turnos where id = any (p_ids) and negocio_id = y.negocio_id order by id for update;
  select t.id, t.trabajador_id, t.anulado, w.nombre into x
    from unnest(p_ids, p_tenian) as v(id, tenia)
    join turnos.turnos_dia_turnos t on t.id = v.id and t.negocio_id = y.negocio_id
    left join turnos.trabajadores_turnos w on w.id = t.trabajador_id
   where t.anulado or (t.trabajador_id is distinct from v.tenia and t.trabajador_id is distinct from p_trabajador)
   order by t.fecha, t.id limit 1;
  if found then
    return jsonb_build_object('resultado', 'cambiado', 'turno_id', x.id, 'quitado', x.anulado, 'lo_tiene', x.nombre,
      'por', (select u.name from (select h.usuario_id from turnos.historial_turnos h where h.negocio_id = y.negocio_id and h.turno_id = x.id
                order by h.id desc limit 1) h join comun.usuarios u on u.id = h.usuario_id and u.id <> y.usuario_id));
  end if;
  return public.cambiar_turnos_dia_turnos(p_ids, p_trabajador) || '{"resultado": "ok"}'::jsonb;
end $$;

-- El mismo acceso (rol, persona, nombre, tareas) con otro correo. El de antes se apaga y suelta a la persona; no se borra.
create or replace function public.corregir_correo_turnos(p_id integer, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo']); m turnos.miembros_turnos; v_email text := privado.limpiar_correo(p_email); v_nombre text; v_id integer;
begin
  select * into m from turnos.miembros_turnos where usuario_id = p_id and negocio_id = y.negocio_id and not es_dueno for update;
  if not found or p_id = y.usuario_id then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 254 then raise exception 'EMAIL_NO_VALIDO'; end if;
  if exists (select 1 from comun.usuarios where id = p_id and lower(email) = v_email) then return jsonb_build_object('id', p_id, 'email', v_email); end if;
  if (select count(*) from turnos.miembros_turnos where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 40 then raise exception 'DEMASIADOS_INTENTOS'; end if;
  select name into v_nombre from comun.usuarios where id = p_id;
  -- Un correo que ya se cambió antes en esta empresa (apagado y sin persona) se vuelve a usar.
  select u.id into v_id from comun.usuarios u join turnos.miembros_turnos x on x.usuario_id = u.id
   where lower(u.email) = v_email and x.negocio_id = y.negocio_id and not x.activo and not x.es_dueno and x.trabajador_id is null and u.active;
  if v_id is null then
    if exists (select 1 from comun.usuarios where lower(email) = v_email) then raise exception 'EMAIL_EN_USO'; end if;
    begin
      insert into comun.usuarios (negocio_id, email, name, password_hash, must_change_password)
      values (y.negocio_id, v_email, v_nombre, privado.crypt(encode(privado.gen_random_bytes(24), 'hex'), privado.gen_salt('bf', 10)), false) returning id into v_id;
    exception when raise_exception then
      if sqlerrm = 'CORREO_EN_USO' then raise exception 'EMAIL_EN_USO'; end if;
      raise;
    end;
    insert into turnos.miembros_turnos (usuario_id, negocio_id, rol_id, activo) values (v_id, y.negocio_id, m.rol_id, false);
  else
    update comun.usuarios set name = v_nombre where id = v_id;
  end if;
  update turnos.miembros_turnos set activo = false, trabajador_id = null where usuario_id = p_id;
  update turnos.miembros_turnos set activo = m.activo, rol_id = m.rol_id, trabajador_id = m.trabajador_id where usuario_id = v_id;
  update turnos.tareas_turnos set miembro_id = v_id where miembro_id = p_id and negocio_id = y.negocio_id;
  return jsonb_build_object('id', v_id, 'email', v_email);
end $$;

revoke all on function public.cambiar_turnos_si_turnos(bigint[], bigint, bigint[]) from public, anon, authenticated;
revoke all on function public.corregir_correo_turnos(integer, text) from public, anon, authenticated;
grant execute on function public.cambiar_turnos_si_turnos(bigint[], bigint, bigint[]) to authenticated;
grant execute on function public.corregir_correo_turnos(integer, text) to authenticated;

-- Nadie en dos sitios a la vez (Carlos, 30 dic: «Eso es ilógico»). Lo impide la base, venga de donde venga el cambio:
-- al poner a alguien que ya trabaja a esa hora, error PERSONA_OCUPADA; al rellenar el mes o recuperar un turno quitado, ese
-- turno queda sin cubrir. Acabar a la hora a la que empieza el otro no es pisarse. Lo que ya estaba guardado no se toca.
create or replace function privado.sin_solape_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ini timestamp; v_fin timestamp;
begin
  if new.trabajador_id is null or new.anulado then return new; end if;
  if tg_op = 'UPDATE' then
    if new.trabajador_id is not distinct from old.trabajador_id and not old.anulado then return new; end if;
  end if;
  perform 1 from turnos.trabajadores_turnos where id = new.trabajador_id for no key update;   -- de uno en uno por persona
  v_ini := new.fecha + new.desde;
  v_fin := new.fecha + new.hasta + case when new.hasta <= new.desde then interval '1 day' else interval '0' end;
  if exists (select 1 from turnos.turnos_dia_turnos x join turnos.comunidades_turnos co on co.id = x.comunidad_id
              where x.negocio_id = new.negocio_id and x.trabajador_id = new.trabajador_id and not x.anulado and x.id <> new.id
                and (co.activo or x.fecha <= co.baja_desde) and x.fecha between new.fecha - 1 and new.fecha + 1
                and x.fecha + x.desde < v_fin
                and x.fecha + x.hasta + case when x.hasta <= x.desde then interval '1 day' else interval '0' end > v_ini) then
    if tg_op = 'INSERT' or old.anulado then new.trabajador_id := null; return new; end if;
    raise exception 'PERSONA_OCUPADA';
  end if;
  return new;
end $$;
revoke all on function privado.sin_solape_turnos() from public, anon, authenticated;
create or replace trigger sin_solape before insert or update of trabajador_id, anulado on turnos.turnos_dia_turnos
  for each row execute function privado.sin_solape_turnos();

-- «Rellenar»: dice además qué turnos quedaron sin cubrir porque su persona habitual ya trabaja a esa hora.
CREATE OR REPLACE FUNCTION public.preparar_mes_turnos(p_mes date, p_comunidad bigint, p_festivos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_ini date; v_fin date; v_n integer := 0; v_ya integer := 0; f jsonb; v_f date;
        pu record; d date; v_dia smallint; v_tra bigint; v_id bigint; v_queda bigint; v_sol jsonb := '[]';
begin
  if p_mes is null then raise exception 'DATOS_NO_VALIDOS'; end if;
  v_ini := date_trunc('month', p_mes)::date; v_fin := (v_ini + interval '1 month - 1 day')::date;
  if p_comunidad is not null and not exists (select 1 from turnos.comunidades_turnos where id = p_comunidad and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  -- Festivos del mes: los marcados quedan; los de ese mes que no vienen, se apagan.
  if p_festivos is not null then
    if jsonb_typeof(p_festivos) <> 'array' then raise exception 'DATOS_NO_VALIDOS'; end if;
    update turnos.festivos_turnos set activo = false, updated_at = now()
     where negocio_id = y.negocio_id and fecha between v_ini and v_fin and activo;
    for f in select * from jsonb_array_elements(p_festivos) loop
      begin v_f := (f->>'fecha')::date; exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
      if v_f is null or v_f not between v_ini and v_fin then raise exception 'DATOS_NO_VALIDOS'; end if;
      insert into turnos.festivos_turnos (negocio_id, fecha, nombre) values (y.negocio_id, v_f, privado.texto_turnos(f->>'nombre', 60))
      on conflict (negocio_id, fecha) do update set nombre = excluded.nombre, activo = true, updated_at = now();
    end loop;
  end if;
  for pu in select p.* from turnos.puestos_turnos p join turnos.comunidades_turnos c on c.id = p.comunidad_id and c.activo
             where p.negocio_id = y.negocio_id and p.activo and (p_comunidad is null or p.comunidad_id = p_comunidad)
             order by p.comunidad_id, p.orden, p.desde, p.id loop
    d := v_ini;
    while d <= v_fin loop
      v_dia := case when exists (select 1 from turnos.festivos_turnos x where x.negocio_id = y.negocio_id and x.fecha = d and x.activo)
                    then 7 else extract(isodow from d)::smallint end;
      if v_dia = any (pu.dias) then
        if exists (select 1 from turnos.turnos_dia_turnos t where t.puesto_id = pu.id and t.fecha = d) then
          v_ya := v_ya + 1;
        else
          v_tra := nullif(pu.personas->>v_dia::text, '')::bigint;
          if v_tra is not null and not exists (select 1 from turnos.trabajadores_turnos w where w.id = v_tra and w.activo) then v_tra := null; end if;
          insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, puesto_id, fecha, desde, hasta, trabajador_id, creado_por)
          values (y.negocio_id, pu.comunidad_id, pu.id, d, pu.desde, pu.hasta, v_tra, y.usuario_id) returning id, trabajador_id into v_id, v_queda;
          if v_tra is not null and v_queda is null then v_sol := v_sol || jsonb_build_object('turno_id', v_id, 'trabajador_id', v_tra); end if;
          v_n := v_n + 1;
        end if;
      end if;
      d := d + 1;
    end loop;
  end loop;
  return jsonb_build_object('creados', v_n, 'ya_estaban', v_ya, 'solapes', v_sol);
end $function$;

commit;
