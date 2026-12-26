-- v0.65 · Poner o cambiar el nombre de una cuenta del equipo (Carlos, 26 dic: «Su equipo» enseñaba el correo cuando se
-- dio acceso sin nombre). Solo quien gestiona el equipo, solo cuentas de su empresa, nunca la del dueño.
-- No cambia ninguna función de antes: la web de antes sigue igual. Se puede aplicar dos veces.
create or replace function public.nombre_miembro_turnos(p_id integer, p_nombre text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo']);
        v_nombre text := privado.texto_turnos(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'), 60);
begin
  if v_nombre is null then raise exception 'FALTAN_DATOS'; end if;
  if p_id is null or not exists (select 1 from turnos.miembros_turnos
                                  where usuario_id = p_id and negocio_id = y.negocio_id and (not es_dueno or p_id = y.usuario_id)) then
    raise exception 'DATOS_NO_VALIDOS';
  end if;
  update comun.usuarios set name = v_nombre where id = p_id and negocio_id = y.negocio_id;
  return jsonb_build_object('id', p_id, 'nombre', v_nombre);
end $$;
revoke all on function public.nombre_miembro_turnos(integer, text) from public, anon;
grant execute on function public.nombre_miembro_turnos(integer, text) to authenticated;
