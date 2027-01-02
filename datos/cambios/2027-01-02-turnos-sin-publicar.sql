-- Turnos v0.99 · «Aún no hay turnos» en lugar de «Día libre» (2 ene 2027). Carlos: «día libre lo confunde»; «Sí, hazlo así».
-- Un día es libre solo si están enviadas (y con turnos) todas las comunidades donde la persona suele trabajar: las de sus turnos de
-- siempre y las que le tienen puesto un turno ese mes, aunque sea en borrador; quien no tiene ninguna, todas las de la empresa con
-- turnos de siempre. Solo dice qué días faltan: nunca qué comunidad ni qué turno hay en el borrador.
-- mis_turnos_turnos, misma firma, con «sin_publicar» además. Se puede pegar dos veces. No borra nada.

begin;

create or replace function privado.sin_publicar_turnos(p_negocio integer, p_trabajador bigint, p_desde date, p_hasta date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with meses as (select m::date mes from generate_series(date_trunc('month', p_desde::timestamp), p_hasta::timestamp, interval '1 month') m),
  coms as (select c.id, c.activo, c.baja_desde from turnos.comunidades_turnos c where c.negocio_id = p_negocio),
  habituales as (select distinct p.comunidad_id com from turnos.puestos_turnos p join coms c on c.id = p.comunidad_id
                  where p.negocio_id = p_negocio and p.activo and c.activo
                    and exists (select 1 from jsonb_each_text(p.personas) x where x.value = p_trabajador::text)),
  suyas as (select m.mes, h.com from meses m cross join habituales h
            union select m.mes, t.comunidad_id from meses m join turnos.turnos_dia_turnos t on t.negocio_id = p_negocio and not t.anulado
                    and t.trabajador_id = p_trabajador and t.fecha >= m.mes and t.fecha < m.mes + interval '1 month'
            union select m.mes, p.comunidad_id from meses m cross join turnos.puestos_turnos p
                   where p.negocio_id = p_negocio and p.activo and not exists (select 1 from habituales)),
  faltan as (select s.mes, s.com from suyas s
              where not (privado.mes_enviado_turnos(p_negocio, s.mes, s.com)
                         and exists (select 1 from turnos.turnos_dia_turnos t where t.negocio_id = p_negocio and t.comunidad_id = s.com
                                        and t.fecha >= s.mes and t.fecha < s.mes + interval '1 month')))
  select coalesce(jsonb_agg(to_char(d.dia, 'YYYY-MM-DD') order by d.dia), '[]')
    from (select g::date dia from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') g) d
   where exists (select 1 from faltan f join coms c on c.id = f.com
                  where f.mes = date_trunc('month', d.dia::timestamp)::date and (c.activo or d.dia <= c.baja_desde)) $$;

CREATE OR REPLACE FUNCTION public.mis_turnos_turnos(p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y turnos.yo_turnos := privado.exigir_turnos(array['mis_turnos']);
        v_tra bigint; v_nombre text;
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 31 then raise exception 'DATOS_NO_VALIDOS'; end if;
  select t.id, t.nombre into v_tra, v_nombre
    from turnos.miembros_turnos m join turnos.trabajadores_turnos t on t.id = m.trabajador_id and t.negocio_id = m.negocio_id
   where m.usuario_id = y.usuario_id and m.negocio_id = y.negocio_id;
  return jsonb_build_object(
    'marca', privado.marca_turnos(y.negocio_id),
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'franjas', coalesce((select a.franjas from turnos.ajustes_turnos a where a.negocio_id = y.negocio_id), '{}'::jsonb),
    'persona', v_nombre,
    'turnos', case when v_tra is null then '[]'::jsonb else privado.mis_turnos_calc(y.negocio_id, v_tra, p_desde, p_hasta) end,
    'sin_publicar', case when v_tra is null then '[]'::jsonb else privado.sin_publicar_turnos(y.negocio_id, v_tra, p_desde, p_hasta) end,
    'ausencias', (select coalesce(jsonb_agg(jsonb_build_object('motivo', x.motivo, 'desde', x.desde, 'hasta', x.hasta) order by x.desde), '[]')
                    from turnos.cambios_turnos x
                   where v_tra is not null and x.negocio_id = y.negocio_id and not x.anulado and x.tipo = 'ausencia'
                     and x.trabajador_id = v_tra and x.desde <= p_hasta and x.hasta >= p_desde));
end $function$;

-- «Ver como» Conserje (el dueño): la misma regla para la persona elegida.
create or replace function public.sin_publicar_persona_turnos(p_trabajador bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 31
     or not exists (select 1 from turnos.trabajadores_turnos t where t.id = p_trabajador and t.negocio_id = y.negocio_id) then raise exception 'DATOS_NO_VALIDOS'; end if;
  return privado.sin_publicar_turnos(y.negocio_id, p_trabajador, p_desde, p_hasta);
end $$;

revoke all on function privado.sin_publicar_turnos(integer, bigint, date, date) from public, anon, authenticated;
revoke all on function public.mis_turnos_turnos(date, date), public.sin_publicar_persona_turnos(bigint, date, date) from public, anon;
grant execute on function public.mis_turnos_turnos(date, date), public.sin_publicar_persona_turnos(bigint, date, date) to authenticated;

commit;
