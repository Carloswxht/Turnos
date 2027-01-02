-- Turnos v0.98 · Invitar por WhatsApp (2 ene 2027). Carlos: «yo quiero que sea bien fácil para todo el mundo».
-- equipo_turnos dice además si cada cuenta ha entrado alguna vez («entro»: sí o no; nunca cuándo), para «Aún no ha entrado» y
-- «Volver a enviar». Misma firma: la web de antes sigue funcionando. Se puede pegar dos veces. No borra nada.

begin;

create or replace function public.equipo_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['gestionar_equipo']);
begin
  return jsonb_build_object(
    'permisos', to_jsonb(privado.permisos_turnos()),
    'roles', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre, 'permisos', r.permisos, 'activo', r.activo)
                                         order by r.id), '[]')
                from turnos.roles_turnos r where r.negocio_id = y.negocio_id),
    'miembros', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'nombre', u.name, 'email', u.email, 'rol_id', m.rol_id,
                                            'trabajador_id', m.trabajador_id,
                                            'entro', exists (select 1 from auth.users a where a.id = u.auth_id and a.last_sign_in_at is not null),
                                            'es_dueno', m.es_dueno, 'activo', (m.activo and u.active), 'yo', u.id = y.usuario_id)
                                            order by m.es_dueno desc, lower(u.name)), '[]')
                   from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id
                  where m.negocio_id = y.negocio_id));
end $$;

revoke all on function public.equipo_turnos() from public, anon, authenticated;
grant execute on function public.equipo_turnos() to authenticated;

commit;
