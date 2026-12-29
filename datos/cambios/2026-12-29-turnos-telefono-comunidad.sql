-- Turnos v0.83 · El teléfono de cada comunidad (portería, presidente…).
-- Carlos, 29 dic 2026: «Agrégale el teléfono a la información de las comunidades».
-- Igual que el de las personas (v0.20.13): opcional, solo lo ven y cambian quienes pueden cambiar el cuadrante (dueño y
-- Administración), y se lee aparte: datos_turnos no lo devuelve. En el historial sale que cambió, nunca el número.
-- Necesita 2026-12-19-turnos-telefonos.sql (privado.telefono_turnos) y 2026-12-20-turnos-historial.sql. La web de antes sigue igual.

alter table turnos.comunidades_turnos add column if not exists telefono text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'comunidades_turnos_telefono_ok') then
    alter table turnos.comunidades_turnos add constraint comunidades_turnos_telefono_ok
      check (telefono is null or telefono ~ '^\+?[0-9]{6,15}$');
  end if;
end $$;

-- Los teléfonos de las comunidades de la empresa: { "id": "teléfono" }.
create or replace function public.telefonos_comunidades_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  return coalesce((select jsonb_object_agg(c.id::text, c.telefono) from turnos.comunidades_turnos c
                    where c.negocio_id = y.negocio_id and c.telefono is not null), '{}'::jsonb);
end $$;

-- Pone o quita (vacío) el teléfono de una comunidad de la empresa.
create or replace function public.guardar_telefono_comunidad_turnos(p_comunidad bigint, p_telefono text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v text := privado.telefono_turnos(p_telefono);
begin
  update turnos.comunidades_turnos set telefono = v, updated_at = now()
   where id = p_comunidad and negocio_id = y.negocio_id;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object('id', p_comunidad, 'telefono', v);
end $$;

-- El historial también apunta que cambió el teléfono de una comunidad (sin el número).
create or replace function privado.hist_comunidad_turnos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_det jsonb := jsonb_build_object('nombre', new.nombre);
begin
  if tg_op = 'UPDATE' then
    if new.nombre is not distinct from old.nombre and new.activo is not distinct from old.activo
       and new.direccion is not distinct from old.direccion and new.telefono is not distinct from old.telefono then return null; end if;
    v_det := v_det || jsonb_build_object('nombre_antes', case when new.nombre is distinct from old.nombre then old.nombre end,
               'activo', new.activo, 'activo_antes', old.activo, 'direccion', new.direccion is distinct from old.direccion,
               'telefono', new.telefono is distinct from old.telefono);
  end if;
  insert into turnos.historial_turnos (negocio_id, usuario_id, que, comunidad_id, detalle)
  values (new.negocio_id, privado.usuario_actual_turnos(), case when tg_op = 'INSERT' then 'comunidad_nueva' else 'comunidad_cambiada' end,
          new.id, v_det);
  return null;
end $$;

revoke all on function privado.hist_comunidad_turnos() from public, anon, authenticated;
revoke all on function public.telefonos_comunidades_turnos() from public, anon, authenticated;
revoke all on function public.guardar_telefono_comunidad_turnos(bigint, text) from public, anon, authenticated;
grant execute on function public.telefonos_comunidades_turnos() to authenticated;
grant execute on function public.guardar_telefono_comunidad_turnos(bigint, text) to authenticated;
