-- Turnos v0.99 · Apps que se suman (bases v30; 2 ene 2027). Carlos: «Haz entonces las apps que suman».
-- Turnos deja de mirar el tipo de la empresa («app principal») y mira si la tiene contratada (comun.productos_contratados, lo enciende
-- Carlos en /admin). Así una empresa de otra app puede sumar Turnos con sus mismas cuentas, y al revés no cambia nada.
-- * El dueño de la empresa (el de su app principal) entra como dueño la primera vez, y la empresa queda lista sola.
-- * Los demás salen en Equipo, «Personas de su empresa», sin acceso; darles acceso no crea otra cuenta ni otra contraseña.
-- * Dar de baja Turnos no toca las demás apps de la empresa.
-- Mismas firmas: la web de antes sigue funcionando. Se puede pegar dos veces. No borra nada. No toca comun ni otras apps.

begin;

-- ¿Puede entrar en Turnos esta empresa? Activa y con Turnos encendido.
create or replace function privado.con_turnos(p_negocio integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from comun.negocios n join comun.productos_contratados p on p.negocio_id = n.id and p.producto = 'turnos' and p.activo
                  where n.id = p_negocio and n.activo and n.tipo <> 'plataforma') $$;
-- ¿Es o ha sido cliente de Turnos? (para el panel de plataforma, también las de baja)
create or replace function privado.cliente_turnos(p_negocio integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from comun.negocios n join comun.productos_contratados p on p.negocio_id = n.id and p.producto = 'turnos'
                  where n.id = p_negocio and n.tipo <> 'plataforma') $$;
-- ¿Es el dueño de la empresa en su app principal, cuando esa app no es Turnos? Lo dice esa app con su es_dueno_<tipo>.
create or replace function privado.dueno_otra_app_turnos(p_usuario integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from comun.usuarios u join comun.negocios n on n.id = u.negocio_id
                  where u.id = p_usuario and u.active and n.activo and n.tipo not in ('turnos', 'plataforma') and privado.es_dueno_negocio(u.id, n.tipo)) $$;
-- Deja lista una empresa que suma Turnos: ajustes y roles. No pisa nada.
create or replace function privado.preparar_turnos(p_negocio integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into turnos.ajustes_turnos (negocio_id) values (p_negocio) on conflict (negocio_id) do nothing;
  if not exists (select 1 from turnos.roles_turnos where negocio_id = p_negocio) then perform privado.roles_por_defecto_turnos(p_negocio); end if;
end $$;

CREATE OR REPLACE FUNCTION privado.yo_turnos()
 RETURNS turnos.yo_turnos
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare y turnos.yo_turnos; v_activo boolean; v_rol_ok boolean;
begin
  if auth.uid() is null then raise exception 'SESION_CADUCADA'; end if;
  select m.negocio_id, m.usuario_id, m.es_dueno,
         case when m.es_dueno then to_jsonb(privado.permisos_turnos())
              else coalesce(case when r.activo then r.permisos end, '[]'::jsonb) end,
         (m.activo and u.active and not exists (select 1 from turnos.trabajadores_turnos w where w.id = m.trabajador_id and not w.activo
                      and w.baja_desde < (now() at time zone 'Europe/Madrid')::date and not m.es_dueno and r.permisos = '["mis_turnos"]'::jsonb)), (m.es_dueno or r.id is not null)
    into y.negocio_id, y.usuario_id, y.es_dueno, y.permisos, v_activo, v_rol_ok
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
    left join turnos.roles_turnos r on r.id = m.rol_id and r.negocio_id = m.negocio_id
   where u.auth_id = auth.uid() and privado.con_turnos(n.id);
  if not found then raise exception 'SESION_CADUCADA'; end if;
  if not v_activo then raise exception 'CUENTA_DESACTIVADA'; end if;
  if not v_rol_ok then raise exception 'SIN_ROL'; end if;
  return y;
end $function$;

-- Ya no es STABLE: la primera vez que entra el dueño de una empresa que suma Turnos, lo apunta como dueño.
CREATE OR REPLACE FUNCTION public.yo_turnos()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_res jsonb; v_u integer; v_neg integer;
begin
  if auth.uid() is null then return null; end if;
  select u.id, u.negocio_id into v_u, v_neg from comun.usuarios u
   where u.auth_id = auth.uid() and u.active and privado.con_turnos(u.negocio_id)
     and not exists (select 1 from turnos.miembros_turnos m where m.usuario_id = u.id);
  if v_u is not null and privado.dueno_otra_app_turnos(v_u) then
    perform privado.preparar_turnos(v_neg);
    insert into turnos.miembros_turnos (usuario_id, negocio_id, es_dueno) values (v_u, v_neg, true) on conflict (usuario_id) do nothing;
    v_u := null;
  end if;
  select jsonb_build_object(
           'nombre', u.name, 'email', u.email, 'es_dueno', m.es_dueno,
           'activo', (m.activo and u.active and not exists (select 1 from turnos.trabajadores_turnos w where w.id = m.trabajador_id and not w.activo
                      and w.baja_desde < (now() at time zone 'Europe/Madrid')::date and not m.es_dueno and r.permisos = '["mis_turnos"]'::jsonb)),
           'rol', case when m.es_dueno then 'Dueño' else r.nombre end,
           'permisos', case when m.es_dueno then to_jsonb(privado.permisos_turnos())
                            when r.activo then r.permisos else '[]'::jsonb end,
           'empresa', jsonb_build_object('nombre', n.nombre, 'slug', n.slug),
           'marca', privado.marca_turnos(n.id))
    into v_res
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
    left join turnos.roles_turnos r on r.id = m.rol_id and r.negocio_id = m.negocio_id
   where u.auth_id = auth.uid() and privado.con_turnos(n.id);
  if v_res is not null then return v_res; end if;
  if exists (select 1 from comun.usuarios u where u.auth_id = auth.uid()) then
    return jsonb_build_object('otra_cuenta', true, 'motivo', case when v_u is not null then 'sin_acceso' else 'sin_app' end);
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.archivo_permiso_turnos(p_auth uuid, p_tipo text)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_neg integer; v_dueno boolean; v_activo boolean;
begin
  if p_tipo is distinct from 'icono' then raise exception 'DATOS_NO_VALIDOS'; end if;
  select m.negocio_id, m.es_dueno, (m.activo and u.active)
    into v_neg, v_dueno, v_activo
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
   where p_auth is not null and u.auth_id = p_auth and privado.con_turnos(n.id);
  if not found then raise exception 'SESION_CADUCADA'; end if;
  if not v_activo then raise exception 'CUENTA_DESACTIVADA'; end if;
  if not v_dueno then raise exception 'SIN_PERMISO'; end if;
  return v_neg;
end $function$;

CREATE OR REPLACE FUNCTION public.logo_permiso_turnos(p_auth uuid, p_negocio integer)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_neg integer; v_dueno boolean; v_activo boolean;
begin
  if p_auth is null then raise exception 'SESION_CADUCADA'; end if;
  if p_negocio is not null then
    -- La cuenta de plataforma, para la empresa que diga.
    if not exists (select 1 from comun.usuarios u join comun.negocios n on n.id = u.negocio_id
                    where u.auth_id = p_auth and u.active and n.activo and n.tipo = 'plataforma') then raise exception 'SIN_PERMISO'; end if;
    if not privado.cliente_turnos(p_negocio) then raise exception 'NO_EXISTE'; end if;
    return p_negocio;
  end if;
  select m.negocio_id, m.es_dueno, (m.activo and u.active) into v_neg, v_dueno, v_activo
    from comun.usuarios u
    join turnos.miembros_turnos m on m.usuario_id = u.id
    join comun.negocios n on n.id = m.negocio_id
   where u.auth_id = p_auth and privado.con_turnos(n.id);
  if not found then raise exception 'SESION_CADUCADA'; end if;
  if not v_activo then raise exception 'CUENTA_DESACTIVADA'; end if;
  if not v_dueno then raise exception 'SIN_PERMISO'; end if;
  return v_neg;
end $function$;

CREATE OR REPLACE FUNCTION public.manifiesto_turnos(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with base as (select 'https://turnos.autonomialab.es/'::text as b),
  emp as (
    select n.slug, privado.marca_turnos(n.id) as m,
           coalesce(a.icono, case when privado.logo_propio_turnos(n.id, a.marca->>'logo') and a.marca->>'logo' ~ '[.]png$' then a.marca->>'logo' end) as icono
      from comun.negocios n
      join comun.productos_contratados p on p.negocio_id = n.id and p.producto = 'turnos' and p.activo
      left join turnos.ajustes_turnos a on a.negocio_id = n.id
     where n.slug = lower(btrim(coalesce(p_slug, ''))) and n.tipo <> 'plataforma' and n.activo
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
$function$;

CREATE OR REPLACE FUNCTION public.marca_publica_turnos(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_strip_nulls(jsonb_build_object(
           'nombre', m->>'nombre',
           'color',  m->>'color',
           'logo',   case when m->>'logo' ~ '^https://' then m->>'logo' end))
    from comun.negocios n
    join comun.productos_contratados p on p.negocio_id = n.id and p.producto = 'turnos' and p.activo
    cross join lateral (select privado.marca_turnos(n.id) as m) x
   where n.slug = lower(btrim(p_slug)) and n.tipo <> 'plataforma' and n.activo
   limit 1
$function$;

CREATE OR REPLACE FUNCTION public.marca_correo_turnos(p_negocio integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'nombre', m->>'nombre',
    'logo', case when m->>'logo' ~ '^https://' then m->>'logo' end,
    'fondo', privado.color_legible_turnos(m->>'color'), 'tarjeta', '#FFFFFF', 'texto', '#15171A',
    'acento', privado.color_legible_turnos(m->>'color'),
    'responder_a', nullif(btrim(n.correo_legal), ''),
    'entrar', case when n.slug ~ '^[a-z0-9][a-z0-9-]{1,39}$' then 'https://turnos.autonomialab.es/panel/?e=' || n.slug end))
  from comun.negocios n cross join lateral (select privado.marca_turnos(n.id) as m) x
  where n.id = p_negocio and privado.cliente_turnos(n.id)
$function$;

CREATE OR REPLACE FUNCTION privado.ficha_empresa_turnos(p_id integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', n.id, 'nombre', n.nombre, 'slug', n.slug, 'activo', privado.con_turnos(n.id), 'principal', n.tipo, 'alta', n.created_at, 'correo', n.correo_legal,
    'marca', privado.marca_turnos(n.id),
    'dueno', (select jsonb_build_object('nombre', u.name, 'email', u.email, 'activo', (u.active and m.activo))
                from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id
               where m.negocio_id = n.id and m.es_dueno order by m.usuario_id limit 1),
    'cuentas', (select count(*) from turnos.miembros_turnos m where m.negocio_id = n.id),
    'comunidades', (select count(*) from turnos.comunidades_turnos c where c.negocio_id = n.id and c.activo),
    'personas', (select count(*) from turnos.trabajadores_turnos t where t.negocio_id = n.id and t.activo))
  from comun.negocios n where n.id = p_id and privado.cliente_turnos(n.id)
$function$;

CREATE OR REPLACE FUNCTION public.plataforma_empresas_turnos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform privado.exigir_plataforma_turnos();
  return coalesce((select jsonb_agg(privado.ficha_empresa_turnos(n.id) order by privado.con_turnos(n.id) desc, lower(n.nombre))
                     from comun.negocios n where privado.cliente_turnos(n.id)), '[]'::jsonb);
end $function$;

-- De baja en Turnos: solo Turnos. La empresa entera, solo si Turnos es su app principal y no tiene otra encendida.
CREATE OR REPLACE FUNCTION public.plataforma_estado_empresa_turnos(p_id integer, p_activo boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform privado.exigir_plataforma_turnos();
  if p_activo is null then raise exception 'FALTAN_DATOS'; end if;
  if not privado.cliente_turnos(p_id) then raise exception 'NO_EXISTE'; end if;
  update comun.negocios set activo = p_activo, baja_at = case when p_activo then null else now() end
   where id = p_id and tipo = 'turnos' and (p_activo or not exists (select 1 from comun.productos_contratados o
                                             where o.negocio_id = p_id and o.producto <> 'turnos' and o.activo));
  update comun.productos_contratados set activo = p_activo where negocio_id = p_id and producto = 'turnos';
  return privado.ficha_empresa_turnos(p_id);
end $function$;

CREATE OR REPLACE FUNCTION public.plataforma_guardar_empresa_turnos(p_id integer, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text;
begin
  perform privado.exigir_plataforma_turnos();
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'FALTAN_DATOS'; end if;
  if not privado.cliente_turnos(p_id) then raise exception 'NO_EXISTE'; end if;
  if p ? 'nombre' then
    v := privado.texto_turnos(p->>'nombre', 60);
    if v is null then raise exception 'FALTAN_DATOS'; end if;
    update comun.negocios set nombre = v where id = p_id;
  end if;
  if p ? 'correo' then
    v := privado.limpiar_correo(p->>'correo');
    if v <> '' and (v !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v) > 254) then raise exception 'EMAIL_NO_VALIDO'; end if;
    update comun.negocios set correo_legal = nullif(v, '') where id = p_id;
  end if;
  if jsonb_typeof(p->'marca') = 'object' then perform privado.poner_marca_turnos(p_id, p->'marca'); end if;
  return privado.ficha_empresa_turnos(p_id);
end $function$;

CREATE OR REPLACE FUNCTION public.plataforma_logo_turnos(p_id integer, p_logo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform privado.exigir_plataforma_turnos();
  if not privado.cliente_turnos(p_id) then raise exception 'NO_EXISTE'; end if;
  return privado.poner_logo_turnos(p_id, p_logo);
end $function$;

-- Quien ya tiene cuenta en la empresa (por otra de sus apps) entra con ella: ni cuenta ni contraseña nuevas («ya»).
CREATE OR REPLACE FUNCTION public.dar_acceso_turnos(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if (select count(*) from turnos.miembros_turnos where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'MUCHOS_ACCESOS';
  end if;
  select u.id into v_id from comun.usuarios u
   where lower(u.email) = v_email and u.negocio_id = y.negocio_id and u.active
     and not exists (select 1 from turnos.miembros_turnos m where m.usuario_id = u.id) and not privado.dueno_otra_app_turnos(u.id);
  if v_id is not null then
    insert into turnos.miembros_turnos (usuario_id, negocio_id, rol_id, trabajador_id) values (v_id, y.negocio_id, v_rol, v_tra);
    return jsonb_build_object('id', v_id, 'email', v_email, 'ya', true);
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
end $function$;

-- «personas»: las cuentas de la empresa que aún no tienen acceso a Turnos (el dueño de otra app entra solo: no sale).
CREATE OR REPLACE FUNCTION public.equipo_turnos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                  where m.negocio_id = y.negocio_id),
    'personas', (select coalesce(jsonb_agg(jsonb_build_object('nombre', u.name, 'email', u.email) order by lower(u.name), u.id), '[]')
                   from comun.usuarios u
                  where u.negocio_id = y.negocio_id and u.active and not exists (select 1 from turnos.miembros_turnos m where m.usuario_id = u.id)
                    and not privado.dueno_otra_app_turnos(u.id)));
end $function$;

-- Permisos: las ayudas, para nadie de la web.
revoke all on function privado.con_turnos(integer), privado.cliente_turnos(integer), privado.dueno_otra_app_turnos(integer), privado.preparar_turnos(integer)
  from public, anon, authenticated;
revoke all on function public.yo_turnos(), public.dar_acceso_turnos(jsonb), public.equipo_turnos() from public, anon;
grant execute on function public.yo_turnos(), public.dar_acceso_turnos(jsonb), public.equipo_turnos() to authenticated;

commit;
