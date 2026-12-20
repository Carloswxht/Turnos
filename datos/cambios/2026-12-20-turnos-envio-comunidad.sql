-- Turnos · cada comunidad se envía a los conserjes por separado (20 dic 2026, v0.22).
-- Carlos: «se prepara comunidad por comunidad los horarios». Hasta ahora «Enviar <mes> a los conserjes» enviaba el mes
-- de todas las comunidades a la vez; si después se preparaba otra comunidad, sus turnos les llegaban sin revisar.
--   · Nueva tabla turnos.envios_comunidad_turnos: qué mes de qué comunidad está enviado.
--   · Un mes está enviado en una comunidad si se envió el mes entero (como hasta ahora: diciembre sigue enviado en
--     todas) o si se envió esa comunidad (public.enviar_mes_comunidad_turnos).
--   · datos_turnos y los turnos del conserje miran ya cada comunidad; datos_turnos añade 'meses_com'.
--   · public.enviar_mes_turnos (todo el mes) se queda igual para la web de antes.
-- Mismas firmas: la web de antes sigue funcionando. Se puede pegar dos veces. Sin DELETE ni DROP.

begin;

create table if not exists turnos.envios_comunidad_turnos (
  negocio_id   integer not null references comun.negocios(id),
  mes          date not null check (mes = date_trunc('month', mes)::date),
  comunidad_id bigint not null references turnos.comunidades_turnos(id),
  enviado_en   timestamptz not null default now(),
  enviado_por  integer references comun.usuarios(id),
  primary key (negocio_id, mes, comunidad_id)
);
alter table turnos.envios_comunidad_turnos enable row level security;
revoke all on turnos.envios_comunidad_turnos from public;
do $$ begin
  execute 'revoke all on turnos.envios_comunidad_turnos from anon, authenticated';
exception when undefined_object then null; end $$;

-- ¿Está enviado el mes de esa fecha en esa comunidad?
create or replace function privado.mes_enviado_turnos(p_negocio integer, p_fecha date, p_comunidad bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.mes_enviado_turnos(p_negocio, p_fecha)
      or exists (select 1 from turnos.envios_comunidad_turnos e
                  where e.negocio_id = p_negocio and e.mes = date_trunc('month', p_fecha)::date and e.comunidad_id = p_comunidad)
$$;

-- «Enviar a los conserjes de <comunidad>». Solo quien puede cambiar el cuadrante (y el dueño).
create or replace function public.enviar_mes_comunidad_turnos(p_mes date, p_comunidad bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); v_ini date; v_en timestamptz;
begin
  if p_mes is null or p_comunidad is null then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not exists (select 1 from turnos.comunidades_turnos c where c.id = p_comunidad and c.negocio_id = y.negocio_id) then
    raise exception 'NO_EXISTE'; end if;
  v_ini := date_trunc('month', p_mes)::date;
  if not exists (select 1 from turnos.turnos_dia_turnos t where t.negocio_id = y.negocio_id and not t.anulado
                  and t.comunidad_id = p_comunidad and t.fecha >= v_ini and t.fecha < (v_ini + interval '1 month')::date) then
    raise exception 'MES_VACIO'; end if;
  insert into turnos.envios_comunidad_turnos as e (negocio_id, mes, comunidad_id, enviado_por)
  values (y.negocio_id, v_ini, p_comunidad, y.usuario_id)
  on conflict (negocio_id, mes, comunidad_id) do nothing;
  select e.enviado_en into v_en from turnos.envios_comunidad_turnos e
   where e.negocio_id = y.negocio_id and e.mes = v_ini and e.comunidad_id = p_comunidad;
  return jsonb_build_object('mes', v_ini, 'comunidad_id', p_comunidad, 'enviado', true, 'enviado_en', v_en);
end $$;

-- Igual que en la v0.12, pero cada turno del día mira si su comunidad está enviada, y además 'meses_com'
-- (los meses enviados por comunidad).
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
                                    'direccion', c.direccion, 'lat', c.lat, 'lng', c.lng, 'activo', c.activo) order by c.nombre), '[]')
                      from turnos.comunidades_turnos c where c.negocio_id = y.negocio_id),
    'trabajadores', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'alias', t.alias,
                                     'activo', t.activo) order by t.nombre), '[]')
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

-- Los turnos de UNA persona (conserje): igual que antes, pero cada comunidad cuenta si su mes está enviado.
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
            join turnos.comunidades_turnos co on co.id = f.comunidad_id and co.activo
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
                    from turnos.turnos_dia_turnos t join turnos.comunidades_turnos co on co.id = t.comunidad_id and co.activo
                   where t.negocio_id = p_negocio and not t.anulado and t.trabajador_id = p_trabajador
                     and t.fecha between p_desde and p_hasta
                     and privado.mes_enviado_turnos(p_negocio, t.fecha, t.comunidad_id)
                     and not exists (select 1 from turnos.cambios_turnos a
                                      where a.negocio_id = p_negocio and not a.anulado and a.tipo = 'ausencia'
                                        and a.trabajador_id = p_trabajador and t.fecha between a.desde and a.hasta)) t
            join turnos.comunidades_turnos co on co.id = t.com);
end $$;

do $$
declare f text;
begin
  foreach f in array array['privado.mes_enviado_turnos(integer, date, bigint)', 'privado.mis_turnos_calc(integer, bigint, date, date)',
                           'public.enviar_mes_comunidad_turnos(date, bigint)', 'public.datos_turnos(date, date)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['public.enviar_mes_comunidad_turnos(date, bigint)', 'public.datos_turnos(date, date)'] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
