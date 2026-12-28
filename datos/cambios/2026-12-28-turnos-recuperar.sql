-- v0.79 · «Deshacer» después de quitar un turno de un día (Carlos, 28 dic: «empieza por Quitar este turno»).
-- El turno quitado no se borra (anulado = true): esta función lo vuelve a poner tal como estaba, con la misma persona.
-- Solo quien cambia el cuadrante y solo turnos de su empresa. Queda apuntado en el historial (sin clase nueva: es
-- «turno_persona» con «recuperado»). No cambia ninguna función de antes: la web de antes sigue igual. Se puede aplicar dos veces.
create or replace function public.recuperar_turnos_dia_turnos(p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); v_n integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 62 then raise exception 'DATOS_NO_VALIDOS'; end if;
  begin
    with r as (
      update turnos.turnos_dia_turnos t set anulado = false, updated_at = now()
       where t.id = any (p_ids) and t.negocio_id = y.negocio_id and t.anulado
      returning t.*
    ), h as (
      insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, turno_id, trabajador_id, fecha, detalle)
      select r.negocio_id, y.usuario_id, 'turno_persona', r.comunidad_id, r.id, r.trabajador_id, r.fecha,
             jsonb_build_object('desde', privado.hora_txt_turnos(r.desde), 'hasta', privado.hora_txt_turnos(r.hasta),
                                'antes', r.trabajador_id, 'despues', r.trabajador_id, 'recuperado', true) from r
    ) select count(*) into v_n from r;
  exception when unique_violation then raise exception 'DATOS_NO_VALIDOS';   -- ese día ya hay otro turno en su lugar
  end;
  if v_n <> cardinality(p_ids) then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object('recuperados', v_n);
end $$;
revoke all on function public.recuperar_turnos_dia_turnos(bigint[]) from public, anon;
grant execute on function public.recuperar_turnos_dia_turnos(bigint[]) to authenticated;
