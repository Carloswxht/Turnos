-- Turnos v0.81 · aviso de fallos (bases v22, punto 5; Carlos, 28 dic 2026: «Sí, haz el aviso de fallos»).
-- La app apunta sola sus errores: versión, pantalla y mensaje. Nunca quién fue, ni nombres, correos, teléfonos o claves.
-- Misma forma que Fichaje y Rutas (errores_<producto> y apuntar_error_<producto>), más «visto_en».
-- Los lee solo la cuenta de plataforma. No cambia nada de antes. Se puede pegar dos veces sin romper nada.

create table if not exists turnos.errores_turnos (
  id          bigint generated always as identity primary key,
  negocio_id  integer references comun.negocios(id),      -- null: el panel de plataforma
  version     text not null,
  pantalla    text not null,
  mensaje     text not null,
  created_at  timestamptz not null default now(),
  visto_en    timestamptz
);
create index if not exists errores_turnos_negocio on turnos.errores_turnos (negocio_id, created_at);
alter table turnos.errores_turnos enable row level security;
revoke all on turnos.errores_turnos from public, anon, authenticated;

-- Quita del mensaje lo que pueda ser de una persona: correos, lo de detrás de «?» en una dirección, claves largas,
-- números largos y lo que va entre comillas dobles (ahí pone la base el dato que falló), salvo nombres de la base (con «_»).
create or replace function privado.limpiar_error_turnos(p text) returns text
language sql immutable set search_path = '' as $$
  select privado.texto_turnos(
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(left(coalesce(p, ''), 2000),
      '[^[:space:]]+@[^[:space:]]+', '[correo]', 'g'),
      '\?[^[:space:])]+', '', 'g'),
      '[A-Za-z0-9_-]{40,}', '[clave]', 'g'),
      '[+]?[0-9][0-9 .-]{5,}[0-9]', '[número]', 'g'),
      '"([A-Za-z0-9.]*_[A-Za-z0-9_.]*)"', '«\1»', 'g'),
      '"[^"]*("|$)', '"…"', 'g'), 300)
$$;

-- La llama la app con la cuenta que ha entrado. Como mucho 50 por hora y empresa.
create or replace function public.apuntar_error_turnos(p_version text, p_pantalla text, p_mensaje text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_negocio integer; v_mensaje text := privado.limpiar_error_turnos(p_mensaje);
begin
  if not privado.es_plataforma() then v_negocio := (privado.yo_turnos()).negocio_id; end if;
  if v_mensaje is null then return; end if;
  if (select count(*) from turnos.errores_turnos e where e.negocio_id is not distinct from v_negocio and e.created_at > now() - interval '1 hour') >= 50 then return; end if;
  insert into turnos.errores_turnos (negocio_id, version, pantalla, mensaje)
  values (v_negocio, coalesce(privado.texto_turnos(p_version, 20), '—'), coalesce(privado.texto_turnos(p_pantalla, 40), '—'), v_mensaje);
end $$;

-- Para /plataforma/: los fallos de los últimos 30 días, los iguales juntos; «nuevos» = grupos con alguno sin ver.
create or replace function public.plataforma_errores_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_plataforma_turnos();
  return (
    with g as (
      select e.negocio_id, e.pantalla, e.mensaje, count(*) veces, count(*) filter (where e.visto_en is null) sin_ver,
             max(e.created_at) ultimo, (array_agg(e.version order by e.id desc))[1] version
        from turnos.errores_turnos e where e.created_at > now() - interval '30 days'
       group by 1, 2, 3)
    select jsonb_build_object(
      'nuevos', (select count(*) from g where sin_ver > 0),
      'hasta', (select coalesce(max(id), 0) from turnos.errores_turnos),
      'lista', coalesce((select jsonb_agg(jsonb_build_object('empresa', coalesce(n.nombre, 'Plataforma'), 'pantalla', x.pantalla, 'mensaje', x.mensaje,
                 'version', x.version, 'veces', x.veces, 'ultimo', x.ultimo, 'nuevo', x.sin_ver > 0) order by x.sin_ver > 0 desc, x.ultimo desc)
                 from (select * from g order by sin_ver > 0 desc, ultimo desc limit 50) x left join comun.negocios n on n.id = x.negocio_id), '[]'::jsonb)));
end $$;

-- «Marcar como vistos»: solo hasta el último que se enseñó, para no tapar uno que acabe de llegar.
create or replace function public.plataforma_ver_errores_turnos(p_hasta bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_plataforma_turnos();
  update turnos.errores_turnos set visto_en = now() where visto_en is null and id <= p_hasta;
end $$;

revoke all on function privado.limpiar_error_turnos(text) from public, anon, authenticated;
revoke all on function public.apuntar_error_turnos(text, text, text) from public, anon, authenticated;
revoke all on function public.plataforma_errores_turnos() from public, anon, authenticated;
revoke all on function public.plataforma_ver_errores_turnos(bigint) from public, anon, authenticated;
grant execute on function public.apuntar_error_turnos(text, text, text) to authenticated;
grant execute on function public.plataforma_errores_turnos() to authenticated;
grant execute on function public.plataforma_ver_errores_turnos(bigint) to authenticated;
