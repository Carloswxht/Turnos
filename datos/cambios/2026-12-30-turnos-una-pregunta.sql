-- Turnos v0.91 · Una sola pregunta por turno (30 dic 2026).
-- Carlos: «que solo se pueda preguntar a una persona… y hasta no saber la respuesta, no permitir pregunta a otro»; «si quieres,
-- cancela esa y envíale a esta nueva persona»; «hazlo así y fusiona».
--   · Mientras se espera a alguien para un turno, no se puede preguntar a otra persona por ese turno, ni desde otro móvil. A la
--     misma persona sí se le puede insistir por otro medio. Cada turno va por su cuenta.
--   · Cancelar y preguntar a otra persona va de una vez: si a la nueva no se le puede preguntar, no se cancela nada.
--   · Se apunta el medio (WhatsApp o llamada; la app ya se sabía) para saber si hay que avisar a quien se cancela.
-- Una columna y una función nuevas; esperas_turnos devuelve además «medio» (misma firma). La web de antes sigue funcionando.
-- Se puede pegar dos veces. No borra nada.

begin;

alter table turnos.esperas_turnos add column if not exists medio text;   -- whatsapp · llamada (vacío: no se sabe, o solo por la app)

create or replace function public.esperas_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'turno_id', e.turno_id, 'trabajador_id', e.trabajador_id,
            'creado_en', e.creado_en, 'medio', e.medio, 'por_app', e.por_app, 'fecha', t.fecha, 'comunidad_id', t.comunidad_id,
            'desde', to_char(t.desde, 'FMHH24:MI'), 'hasta', to_char(t.hasta, 'FMHH24:MI')) order by t.fecha, t.desde, e.creado_en)
     from turnos.esperas_turnos e join turnos.turnos_dia_turnos t on t.id = e.turno_id
    where e.negocio_id = y.negocio_id and e.estado = 'esperando' and not t.anulado
      and t.fecha >= (now() at time zone 'Europe/Madrid')::date), '[]'::jsonb);
end $$;

-- p_cancelar: a quiénes se deja de esperar (los que se enseñaron en la pantalla). Sin p_trabajador, solo cancela.
-- resultado: ok · pendiente (se espera a otra persona: no se ha hecho nada) · aceptado (a quien se iba a cancelar ya tiene el turno).
create or replace function public.preguntar_uno_turnos(p_turno bigint, p_trabajador bigint, p_medio text, p_cancelar bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); t turnos.turnos_dia_turnos; v_c bigint[] := coalesce(p_cancelar, '{}'); r jsonb;
begin
  if p_trabajador is null and cardinality(v_c) = 0 or p_trabajador = any (v_c) or cardinality(v_c) > 50
     or p_trabajador is not null and coalesce(p_medio, '') not in ('whatsapp', 'llamada', 'app') then raise exception 'DATOS_NO_VALIDOS'; end if;
  -- El turno se bloquea: quien pregunta a la vez desde otro móvil, o contesta por la app, espera a que esto termine.
  select * into t from turnos.turnos_dia_turnos where id = p_turno and negocio_id = y.negocio_id and not anulado for update;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  if t.trabajador_id = any (v_c) then return jsonb_build_object('resultado', 'aceptado', 'trabajador_id', t.trabajador_id); end if;
  -- Las preguntas por la app de este turno que ya no valen se retiran, y no cuentan.
  update turnos.esperas_turnos e set estado = case when f.f->>'motivo' = 'cubierto' then 'cubierto' else 'anulada' end,
         motivo = f.f->>'motivo', detalle = f.f->'detalle', cerrado_en = now()
    from (select x.id, privado.pregunta_falla_turnos(x.id) f from turnos.esperas_turnos x where x.turno_id = p_turno and x.por_app and x.estado = 'esperando') f
   where e.id = f.id and f.f is not null and e.estado = 'esperando';
  if p_trabajador is not null and exists (select 1 from turnos.esperas_turnos e where e.turno_id = p_turno and e.estado = 'esperando'
       and e.trabajador_id <> p_trabajador and e.trabajador_id <> all (v_c) and e.trabajador_id is distinct from t.trabajador_id)
     and not exists (select 1 from turnos.esperas_turnos e where e.turno_id = p_turno and e.estado = 'esperando' and e.trabajador_id = p_trabajador) then
    return jsonb_build_object('resultado', 'pendiente');
  end if;
  update turnos.esperas_turnos set estado = 'anulada', motivo = 'cancelada', cerrado_en = now(), cerrado_por = y.usuario_id
   where turno_id = p_turno and negocio_id = y.negocio_id and estado = 'esperando' and trabajador_id = any (v_c);
  if p_trabajador is null then return jsonb_build_object('resultado', 'ok'); end if;
  if p_medio = 'app' then r := public.preguntar_app_turnos(p_turno, p_trabajador);
  else
    r := public.esperar_respuesta_turnos(p_turno, p_trabajador);
    update turnos.esperas_turnos set medio = p_medio where id = (r->>'id')::bigint;
  end if;
  return jsonb_build_object('resultado', 'ok', 'id', (r->>'id')::bigint);
end $$;

revoke all on function public.esperas_turnos() from public, anon, authenticated;
revoke all on function public.preguntar_uno_turnos(bigint, bigint, text, bigint[]) from public, anon, authenticated;
grant execute on function public.esperas_turnos() to authenticated;
grant execute on function public.preguntar_uno_turnos(bigint, bigint, text, bigint[]) to authenticated;

commit;
