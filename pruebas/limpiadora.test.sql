-- v0.43.1: rol «Limpiadora» (solo sus turnos) en las empresas de antes y en las nuevas, sin repetirse.
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as
$$ begin if not coalesce(c, false) then raise exception 'FALLO: %', m; end if; end $$;
select pg_temp.ok((select count(*) from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id
                    where n.slug = 'vieja-l' and r.nombre = 'Limpiadora' and r.permisos = '["mis_turnos"]'::jsonb) = 1, 'la empresa vieja tiene Limpiadora');
select privado.alta_empresa_turnos('Nueva', 'nueva-l', 'nueva.l@prueba.es', 'N');
select pg_temp.ok((select count(*) from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id
                    where n.slug = 'nueva-l' and r.nombre = 'Limpiadora' and r.permisos = '["mis_turnos"]'::jsonb) = 1, 'la empresa nueva tiene Limpiadora');
-- Conserje sigue siendo el primero de «solo sus turnos» (la app lo propone por defecto al dar acceso).
select pg_temp.ok((select r.nombre from turnos.roles_turnos r join comun.negocios n on n.id = r.negocio_id
                    where n.slug = 'nueva-l' and r.permisos = '["mis_turnos"]'::jsonb order by r.id limit 1) = 'Conserje', 'Conserje va antes');
select pg_temp.ok((select count(*) from turnos.roles_turnos where nombre = 'Limpiadora') = (select count(*) from comun.negocios where tipo = 'turnos'), 'una por empresa');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
                    where s.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.proname like '%turnos') = 2, 'anon sigue con dos');
select 'LIMPIADORA_OK';
