-- Turnos v0.69 · El dueño sube el logo de su empresa desde la app (bases v24, obligatorio).
-- Carlos, 27 dic 2026: «Sí, hazlo del logo».
-- Misma forma que Fichaje y Rutas (Regla 2): almacén público «logos-turnos», una carpeta por empresa y un nombre
-- nuevo en cada subida. Sube la Edge Function «subir-logo-turnos», que pregunta aquí si puede
-- (public.logo_permiso_turnos, solo service_role: el dueño, la suya; la cuenta de plataforma, la que diga).
-- En la base se guarda solo la dirección, y solo si está en la carpeta de esa empresa. El logo que una empresa ya
-- tenga puesto (dirección de antes) sigue valiendo hasta que suba otro. «Quitar» lo deja vacío: no se borra ningún archivo.
-- Si la empresa no ha puesto un icono propio (v0.18), al instalar la app sale su logo subido en vez de la «T».
-- La web de antes sigue funcionando: lo único que cambia es que ya no acepta direcciones nuevas de fuera.
-- Se puede aplicar varias veces.

do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('logos-turnos', 'logos-turnos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do nothing;
  end if;
end $$;

-- ¿Es un logo subido por esta empresa? (su carpeta del almacén; nada de fuera ni «data:»)
create or replace function privado.logo_propio_turnos(p_negocio integer, p_logo text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(length(p_logo) <= 500 and p_logo ~ ('^https://dorunbacwnkwdatfscri[.]supabase[.]co/storage/v1/object/public/logos-turnos/'
    || p_negocio || '/[0-9a-f]{24}[.](png|jpg|webp)$'), false)
$$;

-- ¿Para qué empresa puede subir logo esta cuenta? Solo la llama la Edge Function (service_role).
create or replace function public.logo_permiso_turnos(p_auth uuid, p_negocio integer) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare v_neg integer; v_dueno boolean; v_activo boolean;
begin
  if p_auth is null then raise exception 'SESION_CADUCADA'; end if;
  if p_negocio is not null then
    -- La cuenta de plataforma, para la empresa que diga.
    if not exists (select 1 from comun.usuarios u join comun.negocios n on n.id = u.negocio_id
                    where u.auth_id = p_auth and u.active and n.activo and n.tipo = 'plataforma') then raise exception 'SIN_PERMISO'; end if;
    if not exists (select 1 from comun.negocios where id = p_negocio and tipo = 'turnos') then raise exception 'NO_EXISTE'; end if;
    return p_negocio;
  end if;
  select m.negocio_id, m.es_dueno, (m.activo and u.active) into v_neg, v_dueno, v_activo
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
   where u.auth_id = p_auth and n.activo and n.tipo = 'turnos';
  if not found then raise exception 'SESION_CADUCADA'; end if;
  if not v_activo then raise exception 'CUENTA_DESACTIVADA'; end if;
  if not v_dueno then raise exception 'SIN_PERMISO'; end if;
  return v_neg;
end $$;

-- Pone solo el logo (vacío = quitarlo); el nombre y el color no se tocan.
create or replace function privado.poner_logo_turnos(p_negocio integer, p_logo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_logo, '')), '');
begin
  if v is not null and not privado.logo_propio_turnos(p_negocio, v) then raise exception 'LOGO_NO_VALIDO'; end if;
  insert into turnos.ajustes_turnos (negocio_id) values (p_negocio) on conflict (negocio_id) do nothing;
  update turnos.ajustes_turnos
     set marca = jsonb_strip_nulls(coalesce(marca, '{}'::jsonb) || jsonb_build_object('logo', v)), updated_at = now()
   where negocio_id = p_negocio;
  return privado.marca_turnos(p_negocio);
end $$;

create or replace function public.guardar_logo_turnos(p_logo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.yo_turnos();
begin
  if not y.es_dueno then raise exception 'SIN_PERMISO'; end if;
  return privado.poner_logo_turnos(y.negocio_id, p_logo);
end $$;

create or replace function public.plataforma_logo_turnos(p_id integer, p_logo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_plataforma_turnos();
  if not exists (select 1 from comun.negocios where id = p_id and tipo = 'turnos') then raise exception 'NO_EXISTE'; end if;
  return privado.poner_logo_turnos(p_id, p_logo);
end $$;

-- Nombre, color y (si lo mandan) logo. Sin la clave «logo», el logo se queda como está. El que ya tenía vale siempre.
create or replace function privado.poner_marca_turnos(p_negocio integer, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_nombre text := privado.texto_turnos(p->>'nombre', 40);
        v_color  text := lower(btrim(coalesce(p->>'color', '')));
        v_antes  text := (select a.marca->>'logo' from turnos.ajustes_turnos a where a.negocio_id = p_negocio);
        v_logo   text := case when p ? 'logo' then nullif(btrim(coalesce(p->>'logo', '')), '') else v_antes end;
begin
  if v_color !~ '^#[0-9a-f]{6}$' then raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_logo is not null and v_logo is distinct from v_antes and not privado.logo_propio_turnos(p_negocio, v_logo) then
    raise exception 'LOGO_NO_VALIDO';
  end if;
  insert into turnos.ajustes_turnos (negocio_id) values (p_negocio) on conflict (negocio_id) do nothing;
  update turnos.ajustes_turnos
     set marca = jsonb_strip_nulls(jsonb_build_object('nombre', v_nombre, 'color', v_color, 'logo', v_logo)), updated_at = now()
   where negocio_id = p_negocio;
  return privado.marca_turnos(p_negocio);
end $$;

create or replace function public.guardar_marca_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.yo_turnos();
begin
  if not y.es_dueno then raise exception 'SIN_PERMISO'; end if;
  return privado.poner_marca_turnos(y.negocio_id, coalesce(p, '{}'::jsonb));
end $$;

-- El manifiesto (v0.17): el icono propio; si no hay, el logo subido (PNG de 512 px, lo comprueba la subida); si no, la «T».
create or replace function public.manifiesto_turnos(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with base as (select 'https://turnos.autonomialab.es/'::text as b),
  emp as (
    select n.slug, privado.marca_turnos(n.id) as m,
           coalesce(a.icono, case when privado.logo_propio_turnos(n.id, a.marca->>'logo') and a.marca->>'logo' ~ '[.]png$' then a.marca->>'logo' end) as icono
      from comun.negocios n
      join comun.productos_contratados p on p.negocio_id = n.id and p.producto = 'turnos' and p.activo
      left join turnos.ajustes_turnos a on a.negocio_id = n.id
     where n.slug = lower(btrim(coalesce(p_slug, ''))) and n.tipo = 'turnos' and n.activo
     limit 1),
  datos as (
    select coalesce(e.m->>'nombre', 'Turnos') as nombre,
           case when e.m->>'color' ~ '^#[0-9a-fA-F]{6}$' then e.m->>'color' else '#1F4E99' end as color,
           case when e.slug is not null then base.b || '?e=' || e.slug else base.b end as inicio,
           e.icono, base.b
      from base left join emp e on true)
  select jsonb_build_object(
    'id', d.inicio,
    'name', d.nombre,
    'short_name', case when length(d.nombre) > 12 then left(coalesce(nullif(split_part(d.nombre, ' ', 1), ''), d.nombre), 12) else d.nombre end,
    'description', 'Los turnos de ' || d.nombre || ', en el móvil.',
    'lang', 'es',
    'start_url', d.inicio,
    'scope', d.b,
    'display', 'standalone',
    'orientation', 'portrait',
    'background_color', '#F3F4F6',
    'theme_color', d.color,
    'icons', case when d.icono is not null
      then jsonb_build_array(jsonb_build_object('src', d.icono, 'sizes', '512x512', 'type', 'image/png', 'purpose', 'any'))
      else jsonb_build_array(
        jsonb_build_object('src', d.b || 'icons/icono-192.png', 'sizes', '192x192', 'type', 'image/png', 'purpose', 'any'),
        jsonb_build_object('src', d.b || 'icons/icono-512.png', 'sizes', '512x512', 'type', 'image/png', 'purpose', 'any'),
        jsonb_build_object('src', d.b || 'icons/icono-maskable-512.png', 'sizes', '512x512', 'type', 'image/png', 'purpose', 'maskable'))
      end)
  from datos d
$$;

revoke all on function privado.logo_propio_turnos(integer, text) from public, anon, authenticated;
revoke all on function privado.poner_logo_turnos(integer, text) from public, anon, authenticated;
revoke all on function privado.poner_marca_turnos(integer, jsonb) from public, anon, authenticated;
revoke all on function public.logo_permiso_turnos(uuid, integer) from public, anon, authenticated;
revoke all on function public.guardar_logo_turnos(text) from public, anon, authenticated;
revoke all on function public.plataforma_logo_turnos(integer, text) from public, anon, authenticated;
revoke all on function public.guardar_marca_turnos(jsonb) from public, anon, authenticated;
revoke all on function public.manifiesto_turnos(text) from public, anon, authenticated;
grant execute on function public.logo_permiso_turnos(uuid, integer) to service_role;
grant execute on function public.guardar_logo_turnos(text) to authenticated;
grant execute on function public.plataforma_logo_turnos(integer, text) to authenticated;
grant execute on function public.guardar_marca_turnos(jsonb) to authenticated;
grant execute on function public.manifiesto_turnos(text) to anon, authenticated;
