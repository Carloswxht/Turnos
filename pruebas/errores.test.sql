-- v0.81 · Aviso de fallos (Postgres local: ver pruebas/base.sh).
\set ON_ERROR_STOP on
create function pg_temp.falla(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_error then raise exception 'esperaba % y salió % en: %', p_error, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'esperaba % y no falló: %', p_error, p_sql;
end $$;
grant execute on function pg_temp.falla(text, text) to authenticated, anon, service_role;
create function pg_temp.como(p_email text) returns void language sql security definer as $$
  select set_config('prueba.uid', coalesce((select auth_id::text from comun.usuarios where email = p_email), ''), false) $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
create function pg_temp.ok(p boolean, p_txt text) returns void language plpgsql as $$
begin if not coalesce(p, false) then raise exception 'FALLA: %', p_txt; end if; end $$;
grant execute on function pg_temp.ok(boolean, text) to authenticated, anon, service_role;
create function pg_temp.mira(p text) returns text language plpgsql security definer as $$ declare r text; begin execute p into r; return r; end $$;
grant execute on function pg_temp.mira(text) to authenticated;
insert into comun.negocios (slug, nombre, tipo) values ('autonomialab', 'autonomIA Lab', 'plataforma');
insert into comun.usuarios (negocio_id, email, name, password_hash) values ((select id from comun.negocios where slug = 'autonomialab'), 'plataforma@prueba.es', 'Carlos', 'x');
select privado.alta_empresa_turnos('Conserjería A', 'conserjeria-a', 'dueno.a@prueba.es', 'Ana') is not null;
select privado.alta_empresa_turnos('Conserjería B', 'conserjeria-b', 'dueno.b@prueba.es', 'Beto') is not null;

-- El mensaje se queda sin nada de nadie.
select pg_temp.ok(privado.limpiar_error_turnos(m) = r, m || ' → ' || privado.limpiar_error_turnos(m)) from (values
  ('falla luis@prueba.es 600 000 001', 'falla [correo] [número]'),
  ('tel +34 600-00-00-01 mal', 'tel [número] mal'),
  ('Unexpected token L, "Luis Pérez a las 7" is not valid JSON', 'Unexpected token L, "…" is not valid JSON'),
  ('Unexpected token, "Luis', 'Unexpected token, "…"'),
  ('invalid input syntax for type integer: "Luis"', 'invalid input syntax for type integer: "…"'),
  ('relation "turnos.dia_turnos" does not exist', 'relation «turnos.dia_turnos» does not exist'),
  ('va a https://x.es/?token_hash=abc123 (app.js:12)', 'va a https://x.es/ (app.js:12)'),
  ('jwt ' || repeat('aB3_', 12), 'jwt [clave]'),
  ('x is not a function (gestion.js:1234)', 'x is not a function (gestion.js:1234)')) v(m, r);
select pg_temp.ok(length(privado.limpiar_error_turnos(repeat('a b ', 900))) <= 300, 'corto');

set role authenticated;
select pg_temp.como(null);
select pg_temp.falla($$select public.apuntar_error_turnos('0.81','x','y')$$, 'SESION_CADUCADA');
select pg_temp.como('dueno.a@prueba.es');
select public.apuntar_error_turnos('0.81', 'gestion/cuadrante', 'x is not a function') from generate_series(1, 3);
select public.apuntar_error_turnos('0.81', 'gestion/menu', '   ');                       -- vacío: nada
select public.apuntar_error_turnos(null, null, 'sin datos');
select pg_temp.falla('select public.plataforma_errores_turnos()', 'SIN_PERMISO');        -- un dueño no los lee
select pg_temp.falla('select public.plataforma_ver_errores_turnos(99)', 'SIN_PERMISO');
select pg_temp.falla('select 1 from turnos.errores_turnos', 'permission denied for schema turnos');
select pg_temp.como('dueno.b@prueba.es');
select public.apuntar_error_turnos('0.81', 'conserje', 'fallo ' || g) from generate_series(1, 60) g;
select pg_temp.ok(pg_temp.mira('select count(*) from turnos.errores_turnos') = '54', 'tope de 50 por hora y empresa: ' || pg_temp.mira('select count(*) from turnos.errores_turnos'));
select pg_temp.como('plataforma@prueba.es');
select public.apuntar_error_turnos('0.81', 'plataforma', 'de Carlos');
create temp table r as select public.plataforma_errores_turnos() j;
select pg_temp.ok((j->>'nuevos')::int = 53 and jsonb_array_length(j->'lista') = 50, 'grupos: ' || (j->>'nuevos')) from r;
-- (la lista enseña los 50 últimos: se mira con los de B ya vistos y fuera)
reset role; delete from turnos.errores_turnos where mensaje like 'fallo %'; set role authenticated;
create temp table r2 as select public.plataforma_errores_turnos() j;
select pg_temp.ok((select e->>'veces' = '3' and (e->>'nuevo')::boolean and e->>'empresa' = 'Conserjería A' and e->>'pantalla' = 'gestion/cuadrante' from jsonb_array_elements(j->'lista') e where e->>'mensaje' = 'x is not a function'), 'juntos')
  from r2;
select pg_temp.ok((select e->>'empresa' = 'Plataforma' from jsonb_array_elements(j->'lista') e where e->>'mensaje' = 'de Carlos'), 'el de plataforma') from r;
-- Verlos: solo hasta donde se enseñó; uno que llega después sigue nuevo.
select public.apuntar_error_turnos('0.81', 'plataforma', 'llegó después');
select public.plataforma_ver_errores_turnos((j->>'hasta')::bigint) from r;
select pg_temp.ok((public.plataforma_errores_turnos()->>'nuevos') = '1', 'queda el de después');
select pg_temp.ok(public.plataforma_errores_turnos()#>>'{lista,0,mensaje}' = 'llegó después', 'los nuevos, arriba');
-- El que se repite después de verlo vuelve a ser nuevo.
select public.apuntar_error_turnos('0.82', 'plataforma', 'de Carlos');
select pg_temp.ok((public.plataforma_errores_turnos()->>'nuevos') = '2', 'vuelve a salir');
reset role;
select pg_temp.ok(not has_function_privilege('anon', f, 'execute'), 'anon no: ' || f) from unnest(array['public.apuntar_error_turnos(text,text,text)', 'public.plataforma_errores_turnos()', 'public.plataforma_ver_errores_turnos(bigint)']) f;
select 'ERRORES_OK';
