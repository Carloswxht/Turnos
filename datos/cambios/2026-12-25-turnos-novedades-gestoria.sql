-- Turnos v0.54 · Dos clases de novedad más, para la gestoría: «Permiso sin sueldo» y «Falta sin justificar».
-- Carlos, 25 dic 2026 (tras preguntar qué novedades van a la gestoría por ley): «Sí, hazlo».
-- Las dos cambian la nómina (y el permiso sin sueldo, la cotización), así que la gestoría tiene que verlas aparte.
-- Sin tocar la columna «novedad» ni su regla (no se quita nada): una columna nueva «matiz» afina la clase:
--   · 'permiso_sin_sueldo' se guarda como novedad 'permiso'  + matiz 'sin_sueldo'    (motivo 'permiso');
--   · 'falta'              se guarda como novedad 'otra'     + matiz 'injustificada'  (motivo 'ausencia').
-- El encargado y el conserje siguen viendo «permiso» o «ausencia», como antes. datos_turnos no cambia: el matiz se
-- lee aparte con public.matices_turnos (solo quien cambia el cuadrante, como la clase de la novedad).
-- La web de antes sigue funcionando: misma firma de guardar_novedad_turnos y acepta las mismas clases que antes.

alter table turnos.cambios_turnos add column if not exists matiz text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cambios_turnos_matiz_ok') then
    alter table turnos.cambios_turnos add constraint cambios_turnos_matiz_ok
      check (matiz is null or matiz in ('sin_sueldo', 'injustificada'));
  end if;
end $$;

-- Apuntar o cambiar una novedad. Devuelve cuántos turnos del cuadrante del mes deja sin cubrir.
create or replace function public.guardar_novedad_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
        v_id bigint := nullif(p->>'id', '')::bigint;
        v_tra bigint := nullif(p->>'trabajador_id', '')::bigint;
        v_nov text := nullif(p->>'novedad', '');
        v_sin boolean := coalesce((p->>'sin_fin')::boolean, false);
        v_desde date; v_hasta date; v_mot text; v_n integer; v_matiz text;
begin
  begin
    v_desde := nullif(p->>'desde', '')::date;
    v_hasta := coalesce(nullif(p->>'hasta', '')::date, v_desde);
  exception when others then raise exception 'DATOS_NO_VALIDOS'; end;
  if v_tra is null or v_desde is null then raise exception 'FALTAN_DATOS'; end if;
  if v_sin then v_hasta := v_desde + 365; end if;
  -- v0.54: las dos clases nuevas se guardan como una de antes con su matiz.
  if v_nov = 'permiso_sin_sueldo' then v_nov := 'permiso'; v_matiz := 'sin_sueldo';
  elsif v_nov = 'falta' then v_nov := 'otra'; v_matiz := 'injustificada'; end if;
  if v_nov is null or v_nov not in ('vacaciones', 'baja', 'permiso', 'asuntos_propios', 'formacion', 'otra')
     or v_hasta < v_desde or v_hasta - v_desde > 366 then raise exception 'DATOS_NO_VALIDOS'; end if;
  if not exists (select 1 from turnos.trabajadores_turnos where id = v_tra and negocio_id = y.negocio_id) then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  if v_id is not null and not exists (select 1 from turnos.cambios_turnos where id = v_id and negocio_id = y.negocio_id
                                          and tipo = 'ausencia' and not anulado) then raise exception 'DATOS_NO_VALIDOS'; end if;
  if exists (select 1 from turnos.cambios_turnos a where a.negocio_id = y.negocio_id and not a.anulado and a.tipo = 'ausencia'
               and a.trabajador_id = v_tra and a.desde <= v_hasta and a.hasta >= v_desde and a.id is distinct from v_id) then
    raise exception 'NOVEDAD_SOLAPADA'; end if;
  v_mot := case v_nov when 'vacaciones' then 'vacaciones' when 'permiso' then 'permiso' when 'asuntos_propios' then 'permiso' else 'ausencia' end;
  if v_id is null then
    if (select count(*) from turnos.cambios_turnos where negocio_id = y.negocio_id and created_at > now() - interval '1 hour') >= 300 then
      raise exception 'DEMASIADOS_INTENTOS'; end if;
    insert into turnos.cambios_turnos (negocio_id, tipo, trabajador_id, motivo, novedad, matiz, sin_fin, desde, hasta, creado_por)
    values (y.negocio_id, 'ausencia', v_tra, v_mot, v_nov, v_matiz, v_sin, v_desde, v_hasta, y.usuario_id) returning id into v_id;
  else
    update turnos.cambios_turnos set trabajador_id = v_tra, motivo = v_mot, novedad = v_nov, matiz = v_matiz, sin_fin = v_sin, desde = v_desde, hasta = v_hasta
     where id = v_id and negocio_id = y.negocio_id;
  end if;
  select count(*) into v_n from turnos.turnos_dia_turnos t join turnos.comunidades_turnos c on c.id = t.comunidad_id and c.activo
   where t.negocio_id = y.negocio_id and not t.anulado and t.trabajador_id = v_tra and t.fecha between v_desde and v_hasta;
  return jsonb_build_object('id', v_id, 'sin_cubrir', v_n, 'desde', v_desde, 'hasta', v_hasta);
end $$;

-- Las novedades con matiz de la empresa: { "id del cambio": "sin_sueldo" | "injustificada" }. Solo quien cambia el cuadrante.
create or replace function public.matices_turnos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  return coalesce((select jsonb_object_agg(c.id::text, c.matiz) from turnos.cambios_turnos c
                    where c.negocio_id = y.negocio_id and c.matiz is not null and not c.anulado), '{}'::jsonb);
end $$;

revoke all on function public.guardar_novedad_turnos(jsonb) from public, anon, authenticated;
revoke all on function public.matices_turnos() from public, anon, authenticated;
grant execute on function public.guardar_novedad_turnos(jsonb) to authenticated;
grant execute on function public.matices_turnos() to authenticated;
