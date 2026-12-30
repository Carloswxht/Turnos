-- Turnos v0.93 · Administración también da acceso a la app, solo a conserjes y limpiadoras (30 dic 2026).
-- Carlos: «Permite que el acceso lo dé también el rol de administración».
--   · Quien puede cambiar el cuadrante da acceso con un rol que solo ve sus turnos (Conserje, Limpiadora). Nunca otro rol, ni
--     cambiar, apagar o ver las cuentas del equipo: eso sigue siendo del dueño.
--   · acceso_persona_turnos: si esa persona ya tiene cuenta y qué roles se le pueden dar; sin correos.
-- Misma firma en dar_acceso_turnos; para el dueño no cambia nada. Se puede pegar dos veces. No borra nada.

begin;

create or replace function public.dar_acceso_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo', 'editar_cuadrante']);
        v_email text := privado.limpiar_correo(p->>'email');
        v_nombre text := privado.texto_turnos(p->>'nombre', 60);
        v_rol bigint := nullif(p->>'rol_id', '')::bigint;
        v_tra bigint := nullif(p->>'trabajador_id', '')::bigint;
        v_permisos jsonb; v_activo boolean; v_id integer;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 254 then raise exception 'EMAIL_NO_VALIDO'; end if;
  select permisos, activo into v_permisos, v_activo from turnos.roles_turnos where id = v_rol and negocio_id = y.negocio_id;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  -- Quien lleva el cuadrante pero no el equipo (Administración): solo roles que ven sus turnos y nada más.
  if not (y.es_dueno or y.permisos ? 'gestionar_equipo') and not (v_permisos = '["mis_turnos"]'::jsonb and v_activo) then raise exception 'SIN_PERMISO'; end if;
  if v_permisos ? 'mis_turnos' and v_tra is null then raise exception 'FALTA_PERSONA'; end if;
  perform privado.persona_libre_turnos(y.negocio_id, v_tra, null);
  if v_nombre is null and v_tra is not null then v_nombre := (select nombre from turnos.trabajadores_turnos where id = v_tra); end if;
  if v_nombre is null then v_nombre := split_part(v_email, '@', 1); end if;
  if (select count(*) from turnos.miembros_turnos where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'DEMASIADOS_INTENTOS';
  end if;
  if exists (select 1 from comun.usuarios where lower(email) = v_email) then raise exception 'EMAIL_EN_USO'; end if;
  begin
    insert into comun.usuarios (negocio_id, email, name, password_hash, must_change_password)
    values (y.negocio_id, v_email, v_nombre, privado.crypt(encode(privado.gen_random_bytes(24), 'hex'), privado.gen_salt('bf', 10)), false)
    returning id into v_id;
  exception when raise_exception then
    if sqlerrm = 'CORREO_EN_USO' then raise exception 'EMAIL_EN_USO'; end if;
    raise;
  end;
  insert into turnos.miembros_turnos (usuario_id, negocio_id, rol_id, trabajador_id) values (v_id, y.negocio_id, v_rol, v_tra);
  return jsonb_build_object('id', v_id, 'email', v_email);
end $$;

-- cuenta: no (se le puede dar acceso) · apagada · otro_rol (su rol no recibe preguntas) · si
create or replace function public.acceso_persona_turnos(p_trabajador bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo', 'editar_cuadrante']); v_cuenta text;
begin
  if not exists (select 1 from turnos.trabajadores_turnos t where t.id = p_trabajador and t.negocio_id = y.negocio_id and t.activo) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  select case when not (m.activo and u.active) then 'apagada'
              when exists (select 1 from privado.con_app_turnos(y.negocio_id) c(id) where c.id = p_trabajador) then 'si' else 'otro_rol' end
    into v_cuenta from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id
   where m.negocio_id = y.negocio_id and m.trabajador_id = p_trabajador limit 1;
  return jsonb_build_object('cuenta', coalesce(v_cuenta, 'no'),
    'roles', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre) order by r.id), '[]')
                from turnos.roles_turnos r where r.negocio_id = y.negocio_id and r.activo and r.permisos = '["mis_turnos"]'::jsonb));
end $$;

revoke all on function public.dar_acceso_turnos(jsonb) from public, anon, authenticated;
revoke all on function public.acceso_persona_turnos(bigint) from public, anon, authenticated;
grant execute on function public.dar_acceso_turnos(jsonb) to authenticated;
grant execute on function public.acceso_persona_turnos(bigint) to authenticated;

commit;
