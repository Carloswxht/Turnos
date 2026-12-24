-- Turnos v0.43.1 · rol por defecto «Limpiadora» (Carlos, 24 dic 2026: «Crea un nuevo rol… que el rol se llame limpiadora»).
-- Igual que «Conserje»: solo el permiso «mis_turnos» (ve solo sus turnos y hay que decir quién es en el cuadrante).
-- Para las empresas nuevas y también para las que ya existen (si ya tienen uno con ese nombre, se queda el suyo).
-- No cambia ninguna función de la web. Se puede pegar dos veces sin romper nada.

create or replace function privado.roles_por_defecto_turnos(p_negocio integer) returns void
language sql security definer set search_path = '' as $$
  insert into turnos.roles_turnos (negocio_id, nombre, permisos) values
    (p_negocio, 'Encargado', '["preguntar","ver_cuadrante"]'),
    (p_negocio, 'Administración', '["preguntar","ver_cuadrante","editar_cuadrante"]'),
    (p_negocio, 'Conserje', '["mis_turnos"]'),
    (p_negocio, 'Contabilidad', '["tareas"]'),
    (p_negocio, 'Limpiadora', '["mis_turnos"]')
  on conflict (negocio_id, nombre) do nothing;
$$;
revoke all on function privado.roles_por_defecto_turnos(integer) from public, anon, authenticated;
do $$ begin perform privado.roles_por_defecto_turnos(n.id) from comun.negocios n where n.tipo = 'turnos'; end $$;
