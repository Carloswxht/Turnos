-- Turnos v0.60 · el conserje se entera de que le han cambiado un turno.
-- Carlos, 25 dic 2026 (tras la opinión y la maqueta de la pantalla del conserje): «Sí, hazlos los cuatro y fusiona».
-- Cada cuenta con «mis_turnos» guarda la última foto de sus turnos que ya vio (solo los suyos: fecha, comunidad y horas, o
-- libre / ausencia sin motivo médico). La web compara la foto con los turnos de ahora y, si algo cambió, enseña arriba
-- «Tiene un cambio en sus turnos» hasta que toca «Entendido» (entonces guarda la foto nueva). Así sirve aunque cambie de móvil.
-- Una fila por cuenta, que se sobrescribe: no se borra nada. No cambia ninguna función de la web de antes.
-- Se puede pegar dos veces sin romper nada.

create table if not exists turnos.vistos_turnos (
  usuario_id    integer primary key references turnos.miembros_turnos(usuario_id),
  negocio_id    integer not null references comun.negocios(id),
  foto          jsonb not null,
  actualizado   timestamptz not null default now()
);
alter table turnos.vistos_turnos enable row level security;
revoke all on turnos.vistos_turnos from public;
do $$ begin
  execute 'revoke all on turnos.vistos_turnos from anon, authenticated';
exception when undefined_object then null; end $$;

-- La última foto que vio esta cuenta (o null si aún no hay).
create or replace function public.mis_vistos_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['mis_turnos']);
begin
  return (select v.foto from turnos.vistos_turnos v where v.usuario_id = y.usuario_id and v.negocio_id = y.negocio_id);
end $$;

-- Guarda la foto que acaba de ver: {hasta: 'aaaa-mm-dd', dias: {'aaaa-mm-dd': 'texto', …}}. Solo la suya.
create or replace function public.guardar_vistos_turnos(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['mis_turnos']);
begin
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p->'dias') is distinct from 'object'
     or length(p::text) > 20000 then raise exception 'DATOS_NO_VALIDOS'; end if;
  insert into turnos.vistos_turnos (usuario_id, negocio_id, foto, actualizado)
  values (y.usuario_id, y.negocio_id, p, now())
  on conflict (usuario_id) do update set negocio_id = excluded.negocio_id, foto = excluded.foto, actualizado = now();
  return true;
end $$;

revoke all on function public.mis_vistos_turnos() from public, anon, authenticated;
revoke all on function public.guardar_vistos_turnos(jsonb) from public, anon, authenticated;
grant execute on function public.mis_vistos_turnos() to authenticated;
grant execute on function public.guardar_vistos_turnos(jsonb) to authenticated;
