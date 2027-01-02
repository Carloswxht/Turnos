// v0.97 · Los tres arreglos, de punta a punta a 390 px con las funciones de verdad en un Postgres local (Supabase de mentira):
// baja en mitad de unas vacaciones, festivo con el mes ya relleno y el aviso del máximo de accesos.
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<playwright y pg> CAP=<capturas> node herramientas/prueba-tres-arreglos.js → TRES_WEB_OK
const { chromium } = require('playwright'), { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp', SB = 'https://dorunbacwnkwdatfscri.supabase.co';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8784);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };
let bien = 0; const fallos = [];
const ok = (c, t, extra) => { if (c) bien++; else { fallos.push(t); console.log('FALLA', t, extra === undefined ? '' : JSON.stringify(extra)); } };

(async () => {
  execSync('dropdb --if-exists turnos_tresweb && createdb turnos_tresweb');
  const orden = '12-turnos-base 13-turnos-plataforma 13-turnos-enlaces 13-turnos-roles 13-turnos-cuatro-roles 14-turnos-cuadrante-mes 18-turnos-borrador 18-turnos-novedades 19-turnos-manifiesto 19-turnos-icono 19-turnos-telefonos 20-turnos-envio-comunidad 20-turnos-esperas 20-turnos-historial 24-turnos-tareas 24-turnos-limpiadora 25-turnos-novedades-gestoria 25-turnos-vistos 26-turnos-nombre-miembro 27-turnos-logo 28-turnos-recuperar 28-turnos-errores 29-turnos-telefono-comunidad 29-turnos-preguntar-app 30-turnos-una-pregunta 30-turnos-acceso-administracion 30-turnos-seis-fallos 30-turnos-tres-arreglos'.split(' ');
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_tresweb -f pruebas/base-simulada.sql ' + orden.map((o) => '-f datos/cambios/2026-12-' + o + '.sql').join(' ') + ' -f datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql -f datos/cambios/2027-01-02-turnos-sin-publicar.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_tresweb' }); await db.connect();
  const uno = async (q, p) => Object.values((await db.query(q, p)).rows[0] || { x: null })[0];
  await db.query(`select privado.alta_empresa_turnos('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  const N = await uno(`select id from comun.negocios where slug = 'prueba'`);
  const com = {}, per = {}, tur = {};
  for (const n of ['Edificio Sur', 'Edificio Norte']) com[n] = await uno('insert into turnos.comunidades_turnos (negocio_id, nombre) values ($1, $2) returning id', [N, n]);
  for (const n of ['Ana', 'Luis', 'Juan', 'Pedro']) per[n] = await uno('insert into turnos.trabajadores_turnos (negocio_id, nombre, telefono) values ($1, $2, $3) returning id', [N, n + ' Prueba', n === 'Luis' ? null : '600000000']);
  const HOY = await uno(`select to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD')`), dia = (n) => { const d = new Date(HOY + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const turno = (c, n, a, b, p) => uno('insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id) values ($1,$2,$3,$4,$5,$6) returning id', [N, com[c], dia(n), a, b, p ? per[p] : null]);
  tur.t1 = await turno('Edificio Sur', 3, '20:00', '08:00');          // sin cubrir
  tur.t2 = await turno('Edificio Sur', 5, '00:00', '08:00', 'Juan');  // lo tiene Juan
  tur.t3 = await turno('Edificio Norte', 3, '21:00', '23:00', 'Pedro');
  tur.t4 = await turno('Edificio Norte', 7, '07:00', '15:00');
  await db.query(`insert into turnos.envios_comunidad_turnos (negocio_id, mes, comunidad_id) select $1, m::date, c from unnest($2::bigint[]) c, generate_series(date_trunc('month', $3::date), date_trunc('month', $3::date) + interval '1 month', interval '1 month') m`, [N, [com['Edificio Sur']], HOY]);
  let cola = Promise.resolve();
  const como = (sub, sql, v) => (cola = cola.catch(() => {}).then(async () => {
    await db.query('begin');
    try {
      await db.query(`select set_config('prueba.uid', $1, true)`, [sub || '']); await db.query(`set local role ${sub ? 'authenticated' : 'anon'}`);
      const r = await db.query(sql, v); await db.query('commit'); return Object.values(r.rows[0])[0];
    } catch (e) { await db.query('rollback'); throw e; }
  }));
  const sub = async (email) => uno('select auth_id from comun.usuarios where email = $1', [email]);
  const dueno = await sub('dueno@prueba.es');
  const acceso = async (email, rol, quien) => como(dueno, `select public.dar_acceso_turnos($1::jsonb)`, [JSON.stringify({ email, nombre: quien || 'María', rol_id: await uno('select id from turnos.roles_turnos where negocio_id = $1 and nombre = $2', [N, rol]), trabajador_id: per[quien] || null })]);
  await acceso('ana@prueba.es', 'Conserje', 'Ana'); await acceso('luis@prueba.es', 'Limpiadora', 'Luis'); await acceso('pedro@prueba.es', 'Conserje', 'Pedro'); await acceso('admin@prueba.es', 'Administración');
  await db.query(`update comun.usuarios set password_hash = crypt('clave-prueba-1', gen_salt('bf', 4))`);

  const errores = [], llamadas = [], correos = [];
  let cortada = false;
  async function falso(route) {
    if (cortada) return route.abort('internetdisconnected');
    const req = route.request(), url = new URL(req.url()), c = (() => { try { return req.postDataJSON(); } catch (e) { return null; } })();
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    if (url.pathname === '/auth/v1/token') {
      const id = await uno(`select auth_id from comun.usuarios where email = lower($1)`, [c.email]);
      const u = { id, email: c.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
      return json(200, { access_token: jwt(id, c.email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: u });
    }
    if (url.pathname === '/auth/v1/recover') { correos.push([c.email, url.searchParams.get('redirect_to')]); return json(200, {}); }
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/); if (!m) return json(200, {});
    const args = c || Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'apikey')), ks = Object.keys(args);
    llamadas.push(m[1]);
    try {
      return json(200, await como(subDe(req.headers().authorization), `select to_jsonb(public.${m[1]}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}))`,
        ks.map((k) => k === 'p_festivos' ? JSON.stringify(args[k]) : args[k] === null || Array.isArray(args[k]) ? args[k] : typeof args[k] === 'object' ? JSON.stringify(args[k]) : String(args[k]))));
    } catch (e) { return json(400, { code: 'P0001', message: e.message }); }
  }
  const b = await chromium.launch();
  async function entrar(correo, letra) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    await ctx.route(SB + '/**', falso); await ctx.route(/api\.met\.no|nominatim|clima-turnos/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errores.push(correo + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(correo + ': ' + m.text()));
    await p.goto('http://localhost:8784/'); await p.waitForSelector('#entrar-correo, #otro-metodo, .entrar h1');
    if (!(await p.locator('#entrar-correo').isVisible())) await p.getByText('Otro método de ingreso').click();
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', 'clave-prueba-1'); await p.click('#entrar-boton'); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(700);
    if (letra) { await p.addStyleTag({ content: '' }); await p.evaluate((z) => { document.documentElement.style.zoom = z; }, letra); }
    return p;
  }
  const foto = (p, n) => p.screenshot({ path: CAP + '/ta-' + n + '.png' });
  const ancha = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const quien = (t) => uno('select w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1', [t]);
  const volver = async (p) => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
  const recargar = async (p) => { await p.reload(); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(800); };


  // ---------- El mes que viene, relleno en las dos comunidades. ----------
  const M = (() => { const d = new Date(HOY + 'T12:00Z'); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 12)); })();
  const K = (n) => new Date(M.getTime() + (n - 1) * 864e5).toISOString().slice(0, 10);
  let mie = 1; while (new Date(K(mie) + 'T12:00Z').getUTCDay() !== 3) mie++; mie += 7;   // un miércoles sin festivo nacional
  while (['01-06', '10-12', '11-01', '12-08'].includes(K(mie).slice(5))) mie += 7;
  const adm = await sub('admin@prueba.es');
  const puesto = (c, desde, hasta, dias, personas) => como(adm, 'select public.guardar_puesto_turnos($1::jsonb)', [JSON.stringify({ comunidad_id: com[c], desde, hasta, dias, personas })]);
  const lab = (q) => Object.fromEntries([1, 2, 3, 4, 5, 6].map((d) => [d, per[q]]));
  await puesto('Edificio Sur', '07:00', '15:00', [1, 2, 3, 4, 5, 6, 7], Object.assign(lab('Ana'), { 7: per.Luis }));
  await puesto('Edificio Sur', '15:00', '23:00', [1, 2, 3, 4, 5, 6], lab('Juan'));
  await puesto('Edificio Norte', '09:00', '13:00', [7], { 7: per.Luis });          // Luis ya estará en Sur: sin cubrir
  await puesto('Edificio Norte', '08:00', '14:00', [1, 2, 3, 4, 5, 6], lab('Pedro'));
  for (const c of ['Edificio Sur', 'Edificio Norte']) await como(adm, 'select public.preparar_mes_turnos($1::date, $2, $3::jsonb)', [K(1), com[c], '[]']);
  const delDia = async () => uno(`select string_agg(to_char(t.desde, 'HH24') || ' ' || coalesce(split_part(w.nombre, ' ', 1), '-'), ', ' order by t.desde) from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.fecha = $1 and not t.anulado`, [K(mie)]);
  const antes = await delDia(); ok(antes === '07 Ana, 08 Pedro, 15 Juan', 'antes', antes);

  const a = await entrar('admin@prueba.es');
  const tab = async (p, re) => { await p.evaluate((r) => [...document.querySelectorAll('#tabs button')].find((x) => new RegExp(r).test(x.textContent)).click(), re); await p.waitForTimeout(400); };
  const ir = async () => { await tab(a, 'Turnos'); await a.click('#elegir-mes'); await a.waitForTimeout(250); if (!(await a.locator(`#desplegable [data-mes="${K(1)}"].on`).count())) { await a.click(`#desplegable [data-mes="${K(1)}"]`); await a.waitForTimeout(600); await a.click('#elegir-mes'); await a.waitForTimeout(250); } };

  // 2 · Festivo con el mes ya relleno.
  await ir(); await a.locator('#dp-festivos').scrollIntoViewIfNeeded(); await foto(a, '1-panel-mes');
  await a.click('#dp-festivos'); await a.waitForSelector('#lista-festivos'); await foto(a, '2-festivos');
  await a.click('#anadir-festivo'); ok(/Elija un día/.test(await a.locator('#hoja .error').innerText()), 'sin día: lo dice');
  await a.fill('#otro-festivo', K(mie)); await a.click('#anadir-festivo'); await a.waitForSelector('#hoja-festivo'); await a.waitForTimeout(200); await foto(a, '3-que-cambia');
  let t = (await a.locator('#hoja').innerText()).replace(/\s+/g, ' ');
  ok(/es festivo\?/.test(t) && /Edificio Sur · 7:00 a 15:00 Lo hace Luis Prueba · Antes, Ana Prueba/.test(t) && /Ese día no se hace · Lo tenía Juan Prueba/.test(t) && /Turno nuevo · Sin cubrir: Luis Prueba ya trabaja a esa hora/.test(t) && /cambiar 4 turnos/.test(t), 'enseña lo que cambia', t);
  ok(await ancha(a) <= 0, 'cabe'); ok(await delDia() === antes && !(await uno('select count(*)::int from turnos.festivos_turnos where activo')), 'mirar no guarda');
  await a.click('#festivo-no'); await a.waitForSelector('#lista-festivos'); ok(await delDia() === antes, 'volver sin cambiar nada');
  // Mientras lo mira, otra persona cambia un turno: se enseña lo nuevo y no se guarda.
  await a.fill('#otro-festivo', K(mie)); await a.click('#anadir-festivo'); await a.waitForSelector('#hoja-festivo');
  const tAna = await uno(`select id from turnos.turnos_dia_turnos where fecha = $1 and trabajador_id = $2 and not anulado`, [K(mie), per.Ana]);
  await como(dueno, 'select public.cambiar_turnos_dia_turnos($1::bigint[], null)', [[tAna]]);
  await a.click('#festivo-si'); await a.waitForSelector('#hoja-festivo .nov-aviso'); t = (await a.locator('#hoja').innerText()).replace(/\s+/g, ' ');
  ok(/mientras tanto/.test(t) && /No se toca: se cambió a mano \(sin cubrir\)/.test(t) && await delDia() === '07 -, 08 Pedro, 15 Juan', 'otra persona cambió algo', t); await foto(a, '4-mientras-tanto');
  await como(dueno, 'select public.cambiar_turnos_dia_turnos($1::bigint[], $2)', [[tAna], per.Ana]);
  await a.click('#festivo-no'); await a.waitForSelector('#lista-festivos'); await a.fill('#otro-festivo', K(mie)); await a.click('#anadir-festivo'); await a.waitForSelector('#hoja-festivo');
  await a.click('#festivo-si'); await a.waitForTimeout(900);
  ok(await delDia() === '07 Luis, 09 -', 'cambiado como un domingo', await delDia()); ok(/ya es festivo\. 4 turnos cambiados, 1 sin cubrir\./.test(await a.locator('#aviso').textContent()), 'aviso', await a.locator('#aviso').textContent());
  ok(/Festivo/i.test(await a.locator('#dia-' + K(mie)).innerText()), 'el día dice Festivo'); await a.locator('#dia-' + K(mie)).evaluate((e) => e.scrollIntoView({ block: 'center' })); await a.waitForTimeout(3000); await foto(a, '5-mes');
  // Quitarlo: todo como estaba.
  await ir(); await a.click('#dp-festivos'); await a.locator(`[data-f="${K(mie)}"]`).click(); await a.waitForSelector('#hoja-festivo'); await foto(a, '6-quitar'); await a.click('#festivo-si'); await a.waitForTimeout(900);
  ok(await delDia() === antes, 'al quitarlo, como estaba', await delDia());
  // Solo marcarlo.
  await ir(); await a.click('#dp-festivos'); await a.fill('#otro-festivo', K(mie)); await a.click('#anadir-festivo'); await a.waitForSelector('#hoja-festivo'); await a.click('#festivo-solo'); await a.waitForTimeout(900);
  ok(await delDia() === antes && await uno('select count(*)::int from turnos.festivos_turnos where activo') === 1, 'solo el festivo');
  // En un mes vacío no sale.
  await tab(a, 'Inicio'); await a.locator('button', { hasText: /Historial de cambios/ }).first().click(); await a.waitForTimeout(700); t = await a.locator('#vista').innerText();
  ok(/por ser festivo el/.test(t) && /al dejar de ser festivo el/.test(t), 'historial', t.slice(0, 600));

  // 1 · Baja en mitad de unas vacaciones.
  const novs = () => uno(`select string_agg(novedad || ' ' || (desde - $1::date) || '..' || (hasta - $1::date), ', ' order by desde) from turnos.cambios_turnos where trabajador_id = $2 and not anulado`, [HOY, per.Ana]);
  await como(dueno, 'select public.guardar_novedad_turnos($1::jsonb)', [JSON.stringify({ trabajador_id: per.Ana, novedad: 'vacaciones', desde: dia(1), hasta: dia(15) })]);
  async function baja(d, hh, motivo) {
    await tab(a, 'Novedades'); await a.click('#dp-nueva-novedad'); await a.waitForSelector('select[name=motivo]');
    await a.selectOption('select[name=motivo]', motivo || 'baja'); await a.selectOption('select[name=persona]', String(per.Ana)); await a.fill('input[name=desde]', dia(d));
    if (hh == null) await a.check('input[name=sin_fin]'); else await a.fill('input[name=hasta]', dia(hh));
    await a.click('.nov-pantalla form .btn[type=submit]');
  }
  await baja(8, 10); await a.waitForSelector('#preg-sigue'); await a.waitForTimeout(200); await foto(a, '7-baja'); t = await a.locator('#preg').innerText();
  ok(/Ana Prueba ya tiene vacaciones del/.test(t) && /Sigue con las vacaciones/.test(t) && /Vuelve al trabajo/.test(t) && /Las vacaciones terminan el/.test(t), 'pregunta', t); ok(await ancha(a) <= 0, 'cabe la pregunta');
  await a.click('#preg-no'); await a.waitForTimeout(300); ok(await novs() === 'vacaciones 1..15' && await a.locator('select[name=motivo]').inputValue() === 'baja', 'cancelar: nada cambia y sigue en el formulario');
  await a.click('.nov-pantalla form .btn[type=submit]'); await a.click('#preg-sigue'); await a.waitForTimeout(900);
  ok(await novs() === 'vacaciones 1..7, baja 8..10, vacaciones 11..15', 'sigue después', await novs()); if (await a.locator('#velo:not([hidden])').count()) { await foto(a, '8-tras'); await a.locator('#hoja button', { hasText: 'Cerrar' }).last().click(); await a.waitForTimeout(300); }
  await baja(5, 9, 'permiso'); await a.waitForTimeout(500); ok(/ya tiene una novedad/.test(await a.locator('.nov-pantalla .error').innerText()), 'sobre dos a la vez: el aviso de siempre');
  await db.query('update turnos.cambios_turnos set anulado = true where trabajador_id = $1', [per.Ana]); await como(dueno, 'select public.guardar_novedad_turnos($1::jsonb)', [JSON.stringify({ trabajador_id: per.Ana, novedad: 'vacaciones', desde: dia(1), hasta: dia(15) })]);
  await a.locator('.nov-pantalla form').evaluate((f) => f.remove()); await baja(8, null); await a.waitForSelector('#preg-si'); await a.waitForTimeout(200); await foto(a, '9-sin-fin'); t = await a.locator('#preg').innerText(); ok(/¿Terminan las vacaciones el .* y empieza la baja el/.test(t), 'sin fecha de vuelta', t);
  await a.click('#preg-si'); await a.waitForTimeout(900); ok(await novs() === 'vacaciones 1..7, baja 8..373', 'cambiado', await novs());

  // 3 · El aviso del máximo de accesos, claro (y el de demasiados cambios, el suyo).
  ok(await a.evaluate(() => /Ha dado 60 accesos/.test(window.TurnosBase.mensaje(new Error('MUCHOS_ACCESOS'))) && /Demasiados cambios seguidos/.test(window.TurnosBase.mensaje(new Error('DEMASIADOS_INTENTOS')))), 'mensajes');
  ok(!errores.length, 'sin errores', errores); ok(await uno('select count(*)::int from turnos.errores_turnos') === 0, 'ningún fallo apuntado', (await db.query('select mensaje from turnos.errores_turnos')).rows);
  console.log(fallos.length ? 'TRES_MAL ' + fallos.length : 'TRES_WEB_OK ' + bien);
  await b.close(); await db.end(); srv.close(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(String(e.message || e).slice(0, 900), e.stack.split('\n').filter((l) => /tres-arreglos/.test(l)).slice(0, 3)); process.exit(1); });
