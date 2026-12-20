-- Turnos v0.24 · «Esperando respuesta»: a quién se ha preguntado por WhatsApp o por teléfono para cubrir un turno.
-- Carlos, 20 dic 2026: «cuando se va a cubrir un turno y se pregunta por WhatsApp a alguien, todavía no guardamos ese
-- cambio hasta que nos confirme… ¿Cómo sabemos qué contestación está pendiente o qué turno estamos esperando el
-- mensaje para cubrirlo?»; «Sí, hazlo».
-- El turno sigue sin cubrir mientras se espera: esto solo apunta a quién se preguntó y cuándo. Lo ven y lo cambian
-- quienes pueden cambiar el cuadrante (dueño y Administración); nunca el encargado ni el conserje, y no va en
-- datos_turnos. Las esperas no se borran: se cierran (sí, no, cubierto por otro, anulada). Las de días pasados o de
-- turnos quitados dejan de salir solas. No cambia ninguna función de antes; la web de antes sigue funcionando.

create table if not exists turnos.esperas_turnos (
  id            bigint generated always as identity primary key,
  negocio_id    integer not null references comun.negocios(id),
  turno_id      bigint not null references turnos.turnos_dia_turnos(id),
  trabajador_id bigint not null references turnos.trabajadores_turnos(id),
  estado        text not null default 'esperando' check (estado in ('esperando', 'si', 'no', 'cubierto', 'anulada')),
  creado_en     timestamptz not null default now(),
  creado_por    integer references comun.usuarios(id),
  cerrado_en    timestamptz,
  cerrado_por   integer references comun.usuarios(id)
);
create unique index if not exists esperas_turnos_una on turnos.esperas_turnos (turno_id, trabajador_id) where estado = 'esperando';
create index if not exists esperas_turnos_negocio on turnos.esperas_turnos (negocio_id, estado);
alter table turnos.esperas_turnos enable row level security;
revoke all on turnos.esperas_turnos from public;
do $$ begin
  execute 'revoke all on turnos.esperas_turnos from anon, authenticated';
exception when undefined_object then null; end $$;

-- Las esperas abiertas de la empresa, de hoy en adelante y de turnos que siguen en pie.
create or replace function public.esperas_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'turno_id', e.turno_id, 'trabajador_id', e.trabajador_id,
            'creado_en', e.creado_en, 'fecha', t.fecha, 'comunidad_id', t.comunidad_id,
            'desde', to_char(t.desde, 'FMHH24:MI'), 'hasta', to_char(t.hasta, 'FMHH24:MI')) order by t.fecha, t.desde, e.creado_en)
     from turnos.esperas_turnos e join turnos.turnos_dia_turnos t on t.id = e.turno_id
    where e.negocio_id = y.negocio_id and e.estado = 'esperando' and not t.anulado
      and t.fecha >= (now() at time zone 'Europe/Madrid')::date), '[]'::jsonb);
end $$;

-- Apunta que se espera la respuesta de una persona para un turno. Si ya se esperaba, la deja como estaba.
create or replace function public.esperar_respuesta_turnos(p_turno bigint, p_trabajador bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); v_id bigint;
begin
  if not exists (select 1 from turnos.turnos_dia_turnos t where t.id = p_turno and t.negocio_id = y.negocio_id and not t.anulado
                   and t.fecha >= (now() at time zone 'Europe/Madrid')::date) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not exists (select 1 from turnos.trabajadores_turnos w where w.id = p_trabajador and w.negocio_id = y.negocio_id and w.activo) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  select id into v_id from turnos.esperas_turnos where turno_id = p_turno and trabajador_id = p_trabajador and estado = 'esperando';
  if v_id is null then
    insert into turnos.esperas_turnos (negocio_id, turno_id, trabajador_id, creado_por)
    values (y.negocio_id, p_turno, p_trabajador, y.usuario_id) returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'turno_id', p_turno, 'trabajador_id', p_trabajador, 'estado', 'esperando');
end $$;

-- Cierra esperas de un turno.
--   'si'       : esa persona dijo que sí (las demás esperas del turno se cierran como 'cubierto').
--   'no'       : esa persona dijo que no.
--   'cubierto' : el turno se dio a otra persona (con p_trabajador vacío, todas las del turno).
--   'anulada'  : ya no se espera (con p_trabajador vacío, todas las del turno).
-- Devuelve cuántas se cerraron (0 si no había ninguna abierta).
create or replace function public.cerrar_espera_turnos(p_turno bigint, p_trabajador bigint, p_estado text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); v_n integer := 0; v_m integer := 0;
begin
  if p_estado is null or p_estado not in ('si', 'no', 'cubierto', 'anulada') then raise exception 'DATOS_NO_VALIDOS'; end if;
  if p_trabajador is null and p_estado in ('si', 'no') then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not exists (select 1 from turnos.turnos_dia_turnos t where t.id = p_turno and t.negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  update turnos.esperas_turnos set estado = p_estado, cerrado_en = now(), cerrado_por = y.usuario_id
   where negocio_id = y.negocio_id and turno_id = p_turno and estado = 'esperando'
     and (p_trabajador is null or trabajador_id = p_trabajador);
  get diagnostics v_n = row_count;
  if p_estado = 'si' then
    update turnos.esperas_turnos set estado = 'cubierto', cerrado_en = now(), cerrado_por = y.usuario_id
     where negocio_id = y.negocio_id and turno_id = p_turno and estado = 'esperando';
    get diagnostics v_m = row_count;
  end if;
  return jsonb_build_object('cerradas', v_n + v_m);
end $$;

revoke all on function public.esperas_turnos() from public, anon, authenticated;
revoke all on function public.esperar_respuesta_turnos(bigint, bigint) from public, anon, authenticated;
revoke all on function public.cerrar_espera_turnos(bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.esperas_turnos() to authenticated;
grant execute on function public.esperar_respuesta_turnos(bigint, bigint) to authenticated;
grant execute on function public.cerrar_espera_turnos(bigint, bigint, text) to authenticated;
