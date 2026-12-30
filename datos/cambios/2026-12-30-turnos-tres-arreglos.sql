-- Turnos v0.97 · Tres arreglos de la revisión a fondo (30 dic 2026). Carlos: «Arreglamos los 3».
--   1 · Una baja en mitad de unas vacaciones: novedades_en_turnos dice qué novedad hay en esas fechas y
--       partir_novedad_turnos la acorta y apunta la nueva, todo de una vez.
--   2 · Un festivo apuntado con el mes ya relleno: festivo_turnos enseña qué turnos cambiarían y, si se confirma, los cambia.
--   3 · Hasta 60 accesos nuevos por hora y empresa (antes 20), con su propio aviso.
-- Tres funciones nuevas y dar_acceso_turnos con la misma firma: la web de antes sigue funcionando. Se puede pegar dos veces.
-- No borra nada: lo que se quita queda anulado.

begin;

-- ---------------------------------------------------------------- 1 · novedades que se pisan
create or replace function public.novedades_en_turnos(p_trabajador bigint, p_desde date, p_hasta date, p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'desde', a.desde, 'hasta', a.hasta, 'sin_fin', a.sin_fin,
                     'novedad', case a.matiz when 'sin_sueldo' then 'permiso_sin_sueldo' when 'injustificada' then 'falta' else coalesce(a.novedad, a.motivo) end) order by a.desde)
                     from turnos.cambios_turnos a
                    where a.negocio_id = y.negocio_id and a.trabajador_id = p_trabajador and a.tipo = 'ausencia' and not a.anulado
                      and a.desde <= coalesce(p_hasta, p_desde) and a.hasta >= p_desde and a.id is distinct from p_id), '[]');
end $$;

-- p: la novedad nueva (como en guardar_novedad_turnos). p_sobre: {id, desde, hasta} de la que hay, como se vio en la pantalla.
-- p_sigue: después de la nueva, la de antes continúa hasta su último día.
create or replace function public.partir_novedad_turnos(p jsonb, p_sobre jsonb, p_sigue boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); a turnos.cambios_turnos; r jsonb; v_desde date; v_hasta date;
begin
  begin
    v_desde := nullif(p->>'desde', '')::date;
    v_hasta := case when coalesce((p->>'sin_fin')::boolean, false) then v_desde + 365 else coalesce(nullif(p->>'hasta', '')::date, v_desde) end;
    select * into a from turnos.cambios_turnos where id = (p_sobre->>'id')::bigint and negocio_id = y.negocio_id and tipo = 'ausencia' for update;
  exception when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then raise exception 'DATOS_NO_VALIDOS'; end;
  if a.id is null or v_desde is null or v_hasta < v_desde or a.trabajador_id is distinct from nullif(p->>'trabajador_id', '')::bigint
     or a.id = nullif(p->>'id', '')::bigint then raise exception 'DATOS_NO_VALIDOS'; end if;
  -- Otra persona la cambió mientras tanto: no se toca nada y se vuelve a mirar.
  if a.anulado or a.desde::text is distinct from p_sobre->>'desde' or a.hasta::text is distinct from p_sobre->>'hasta'
     or a.desde > v_hasta or a.hasta < v_desde then raise exception 'NOVEDAD_SOLAPADA'; end if;
  if a.desde < v_desde then
    update turnos.cambios_turnos set hasta = v_desde - 1, sin_fin = false where id = a.id;
  else   -- la nueva la tapa desde su primer día
    update turnos.cambios_turnos set anulado = true, anulado_por = y.usuario_id, anulado_at = now() where id = a.id;
  end if;
  r := public.guardar_novedad_turnos(p);
  if coalesce(p_sigue, false) and a.hasta > v_hasta then
    insert into turnos.cambios_turnos (negocio_id, tipo, trabajador_id, motivo, novedad, matiz, sin_fin, desde, hasta, creado_por)
    values (a.negocio_id, 'ausencia', a.trabajador_id, a.motivo, a.novedad, a.matiz, a.sin_fin, v_hasta + 1, a.hasta, y.usuario_id);
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------- 2 · festivo con el mes ya relleno
-- Cambia los turnos de ese día (festivo = como un domingo) solo en las comunidades con el mes ya relleno, y devuelve qué ha hecho.
-- Lo que se cambió a mano (otra persona que la habitual) no se toca. Ayuda interna: no la llama la web.
create or replace function privado.cambiar_festivo_turnos(p_negocio integer, p_usuario integer, p_fecha date, p_poner boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_sem smallint := extract(isodow from p_fecha)::smallint; v_de smallint; v_a smallint; x record; v_nueva bigint; v_id bigint; v_res jsonb := '[]';
        v_pers bigint[] := '{}'; v_mal bigint[] := '{}'; v_ini date := date_trunc('month', p_fecha)::date;
begin
  if v_sem = 7 then return v_res; end if;
  v_de := case when p_poner then v_sem else 7 end; v_a := case when p_poner then 7 else v_sem end;
  -- 1) los que ese día ya no se hacen, 2) los que siguen con otra persona, 3) los nuevos
  for x in select pu.id puesto, t.id turno, t.trabajador_id tiene, pu.comunidad_id, pu.desde, pu.hasta, pu.dias,
                  (v_a = any (pu.dias)) hace, nullif(pu.personas->>v_de::text, '')::bigint habitual, w.id nueva
             from turnos.puestos_turnos pu join turnos.comunidades_turnos c on c.id = pu.comunidad_id and c.activo
             left join turnos.turnos_dia_turnos t on t.puesto_id = pu.id and t.fecha = p_fecha and not t.anulado
             left join turnos.trabajadores_turnos w on w.id = nullif(pu.personas->>v_a::text, '')::bigint and w.activo and w.negocio_id = p_negocio
            where pu.negocio_id = p_negocio and pu.activo
              and exists (select 1 from turnos.turnos_dia_turnos m where m.negocio_id = p_negocio and m.comunidad_id = pu.comunidad_id and m.puesto_id is not null
                             and not m.anulado and m.fecha between v_ini and (v_ini + interval '1 month - 1 day')::date)
            order by (v_a = any (pu.dias)), t.id is null, c.nombre, pu.orden, pu.desde, pu.id loop
    if not x.hace then
      if x.turno is null or not (v_de = any (x.dias)) then continue; end if;
      update turnos.turnos_dia_turnos set anulado = true, updated_at = now() where id = x.turno;
      v_res := v_res || jsonb_build_object('que', 'quita', 'comunidad_id', x.comunidad_id, 'desde', privado.hora_txt_turnos(x.desde), 'hasta', privado.hora_txt_turnos(x.hasta), 'antes', x.tiene);
    elsif x.turno is not null then
      if x.tiene is not distinct from x.nueva then continue; end if;
      if x.tiene is distinct from x.habitual then
        v_res := v_res || jsonb_build_object('que', 'a_mano', 'comunidad_id', x.comunidad_id, 'desde', privado.hora_txt_turnos(x.desde), 'hasta', privado.hora_txt_turnos(x.hasta), 'antes', x.tiene);
        continue;
      end if;
      begin update turnos.turnos_dia_turnos set trabajador_id = x.nueva, updated_at = now() where id = x.turno;
      exception when raise_exception then
        if sqlerrm <> 'PERSONA_OCUPADA' then raise; end if;
        v_mal := v_mal || x.turno; v_pers := v_pers || x.nueva;   -- quizá quede libre al cambiar otro turno: se prueba al final
      end;
      v_res := v_res || jsonb_build_object('que', 'cambia', 'turno', x.turno, 'comunidad_id', x.comunidad_id, 'desde', privado.hora_txt_turnos(x.desde), 'hasta', privado.hora_txt_turnos(x.hasta), 'antes', x.tiene, 'quiere', x.nueva);
    elsif v_de = any (x.dias) then continue;   -- se hacía ese día y alguien lo quitó a mano
    else
      insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, puesto_id, fecha, desde, hasta, trabajador_id, creado_por)
      values (p_negocio, x.comunidad_id, x.puesto, p_fecha, x.desde, x.hasta, null, p_usuario) returning id into v_id;
      if x.nueva is not null then v_mal := v_mal || v_id; v_pers := v_pers || x.nueva; end if;
      v_res := v_res || jsonb_build_object('que', 'pone', 'turno', v_id, 'comunidad_id', x.comunidad_id, 'desde', privado.hora_txt_turnos(x.desde), 'hasta', privado.hora_txt_turnos(x.hasta), 'quiere', x.nueva);
    end if;
  end loop;
  -- Las personas que faltan por poner: primero se sueltan sus turnos de ahora (dos que se cambian entre sí) y luego, de uno en uno.
  update turnos.turnos_dia_turnos set trabajador_id = null, updated_at = now() where id = any (v_mal) and trabajador_id is not null;
  for i in 1 .. coalesce(array_length(v_mal, 1), 0) loop
    begin update turnos.turnos_dia_turnos set trabajador_id = v_pers[i], updated_at = now() where id = v_mal[i];
    exception when raise_exception then if sqlerrm <> 'PERSONA_OCUPADA' then raise; end if; end;   -- ya trabaja a esa hora: sin cubrir
  end loop;
  -- El historial dice por qué: no fue un «Rellenar el mes».
  update turnos.historial_turnos h set detalle = h.detalle || jsonb_build_object('festivo', p_fecha, 'festivo_puesto', p_poner)
   where h.negocio_id = p_negocio and h.que = 'mes_rellenado' and (h.detalle->>'tx')::bigint = txid_current();
  -- Cómo queda cada uno: quién lo hace, o por qué no («falta»: vacaciones, baja…; «ocupado»: ya trabaja a esa hora).
  return (select coalesce(jsonb_agg((e.j - 'turno' - 'quiere') || case when e.j ? 'turno' then jsonb_build_object('despues', t.trabajador_id,
             'motivo', case when t.trabajador_id is not null and privado.ausente_turnos(p_negocio, t.trabajador_id, p_fecha) then 'falta'
                            when t.trabajador_id is null and e.j->>'quiere' is not null then 'ocupado' end, 'quiere', e.j->'quiere') else '{}' end order by e.n), '[]')
            from jsonb_array_elements(v_res) with ordinality e(j, n) left join turnos.turnos_dia_turnos t on t.id = (e.j->>'turno')::bigint
           where e.j->>'que' <> 'cambia' or t.trabajador_id is distinct from (e.j->>'antes')::bigint);   -- lo que al final se queda igual no sale
end $$;

-- p_modo: 'mirar' (qué cambiaría; no guarda nada), 'turnos' (guarda el festivo y cambia los turnos) o 'solo' (solo el festivo).
-- p_vista: la huella que devolvió «mirar»; si mientras tanto cambió algo, no se guarda y se devuelve lo de ahora («cambiado»).
create or replace function public.festivo_turnos(p_fecha date, p_nombre text, p_poner boolean, p_modo text, p_vista text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare y turnos.yo_turnos := privado.exigir_turnos(array['editar_cuadrante']); v_res jsonb; v_huella text; v_nombre text := privado.texto_turnos(p_nombre, 60);
        v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if p_fecha is null or p_poner is null or p_modo is null or p_modo not in ('mirar', 'turnos', 'solo') or p_fecha not between v_hoy - 400 and v_hoy + 400 then
    raise exception 'DATOS_NO_VALIDOS'; end if;
  perform pg_advisory_xact_lock(hashtext('festivo_turnos'), y.negocio_id);
  if p_modo <> 'solo' then
    begin
      v_res := privado.cambiar_festivo_turnos(y.negocio_id, y.usuario_id, p_fecha, p_poner);
      v_huella := md5(v_res::text);
      -- Mirar = hacerlo de verdad y deshacerlo aquí mismo: lo que se enseña es exactamente lo que pasará.
      if p_modo = 'mirar' or v_huella is distinct from p_vista then raise exception 'SOLO_MIRAR'; end if;
    exception when raise_exception then
      if sqlerrm <> 'SOLO_MIRAR' then raise; end if;
      return jsonb_build_object('resultado', case when p_modo = 'mirar' then 'mirar' else 'cambiado' end, 'turnos', v_res, 'vista', v_huella);
    end;
  end if;
  insert into turnos.festivos_turnos (negocio_id, fecha, nombre, activo) values (y.negocio_id, p_fecha, v_nombre, p_poner)
  on conflict (negocio_id, fecha) do update set activo = p_poner, nombre = coalesce(excluded.nombre, turnos.festivos_turnos.nombre), updated_at = now();
  return jsonb_build_object('resultado', 'ok', 'turnos', coalesce(v_res, '[]'));
end $$;

-- ---------------------------------------------------------------- 3 · hasta 60 accesos por hora
create or replace function public.dar_acceso_turnos(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
end $$;

revoke all on function public.novedades_en_turnos(bigint, date, date, bigint) from public, anon, authenticated;
revoke all on function public.partir_novedad_turnos(jsonb, jsonb, boolean) from public, anon, authenticated;
revoke all on function privado.cambiar_festivo_turnos(integer, integer, date, boolean) from public, anon, authenticated;
revoke all on function public.festivo_turnos(date, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.dar_acceso_turnos(jsonb) from public, anon, authenticated;
grant execute on function public.novedades_en_turnos(bigint, date, date, bigint) to authenticated;
grant execute on function public.partir_novedad_turnos(jsonb, jsonb, boolean) to authenticated;
grant execute on function public.festivo_turnos(date, text, boolean, text, text) to authenticated;
grant execute on function public.dar_acceso_turnos(jsonb) to authenticated;

commit;
