-- Turnos v0.20.13 · El teléfono de cada persona, para llamarla o escribirle por WhatsApp antes de cambiarle un turno.
-- Carlos, 19 dic 2026: «en la tarjetica de cada conserje que va a hacer el turno, colocar llamarlo o mensaje a
-- WhatsApp… hay que avisarle antes de hacer el cambio»; «Sí, hazlo así».
-- El teléfono es opcional y solo lo ven y cambian quienes pueden cambiar el cuadrante (dueño y Administración):
-- nunca el encargado ni el conserje, y nunca va a ninguna IA. datos_turnos no cambia (no lo devuelve): se lee aparte
-- con public.telefonos_turnos. No cambia ninguna función de antes; la web de antes sigue funcionando.

alter table turnos.trabajadores_turnos add column if not exists telefono text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trabajadores_turnos_telefono_ok') then
    alter table turnos.trabajadores_turnos add constraint trabajadores_turnos_telefono_ok
      check (telefono is null or telefono ~ '^\+?[0-9]{6,15}$');
  end if;
end $$;

-- Limpia un teléfono dictado o escrito a mano: quita espacios, guiones, puntos y paréntesis; «00» delante pasa a «+».
-- Vacío = sin teléfono. Si no queda un número válido: TELEFONO_NO_VALIDO.
create or replace function privado.telefono_turnos(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p, ''), '[[:space:]().\-]+', '', 'g');
begin
  if v = '' then return null; end if;
  if v like '00%' then v := '+' || substr(v, 3); end if;
  if v !~ '^\+?[0-9]{6,15}$' then raise exception 'TELEFONO_NO_VALIDO'; end if;
  return v;
end $$;

-- Los teléfonos de las personas de la empresa: { "id": "teléfono" }. Solo quien puede cambiar el cuadrante.
create or replace function public.telefonos_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  return coalesce((select jsonb_object_agg(t.id::text, t.telefono) from turnos.trabajadores_turnos t
                    where t.negocio_id = y.negocio_id and t.telefono is not null), '{}'::jsonb);
end $$;

-- Pone o quita (vacío) el teléfono de una persona de la empresa.
create or replace function public.guardar_telefono_turnos(p_trabajador bigint, p_telefono text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v text := privado.telefono_turnos(p_telefono);
begin
  update turnos.trabajadores_turnos set telefono = v, updated_at = now()
   where id = p_trabajador and negocio_id = y.negocio_id;
  if not found then raise exception 'DATOS_NO_VALIDOS'; end if;
  return jsonb_build_object('id', p_trabajador, 'telefono', v);
end $$;

revoke all on function privado.telefono_turnos(text) from public, anon, authenticated;
revoke all on function public.telefonos_turnos() from public, anon, authenticated;
revoke all on function public.guardar_telefono_turnos(bigint, text) from public, anon, authenticated;
grant execute on function public.telefonos_turnos() to authenticated;
grant execute on function public.guardar_telefono_turnos(bigint, text) to authenticated;
