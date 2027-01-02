// v0.99 · Apps que se suman (bases v30), de punta a punta a 390 px con las funciones de verdad en un Postgres local: una empresa de otra
// app suma Turnos; su dueño entra como dueño, los demás salen en «Personas de su empresa» y entran con su misma cuenta.
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<playwright y pg> CAP=<capturas> node herramientas/prueba-apps-que-se-suman.js → SUMAN_WEB_OK
const { chromium } = require('playwright'), { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp', SB = 'https://dorunbacwnkwdatfscri.supabase.co';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8786);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };
let bien = 0; const fallos = [];
const ok = (c, t, extra) => { if (c) bien++; else { fallos.push(t); console.log('FALLA', t, extra === undefined ? '' : JSON.stringify(extra)); } };

(async () => {
  execSync('dropdb --if-exists turnos_sumanweb && createdb turnos_sumanweb');
  const orden = '12-turnos-base 13-turnos-plataforma 13-turnos-enlaces 13-turnos-roles 13-turnos-cuatro-roles 14-turnos-cuadrante-mes 18-turnos-borrador 18-turnos-novedades 19-turnos-manifiesto 19-turnos-icono 19-turnos-telefonos 20-turnos-envio-comunidad 20-turnos-esperas 20-turnos-historial 24-turnos-tareas 24-turnos-limpiadora 25-turnos-novedades-gestoria 25-turnos-vistos 26-turnos-nombre-miembro 27-turnos-logo 28-turnos-recuperar 28-turnos-errores 29-turnos-telefono-comunidad 29-turnos-preguntar-app 30-turnos-una-pregunta 30-turnos-acceso-administracion 30-turnos-seis-fallos 30-turnos-tres-arreglos'.split(' ');
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_sumanweb -f pruebas/base-simulada.sql ' + orden.map((o) => '-f datos/cambios/2026-12-' + o + '.sql').join(' ') + ' -f datos/cambios/2027-01-02-turnos-invitar.sql -f datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql -f datos/cambios/2027-01-02-turnos-sin-publicar.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_sumanweb' }); await db.connect();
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
  let cortada = false, google = true;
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
    if (url.pathname === '/auth/v1/settings') return json(200, { external: { google } });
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
    await p.goto('http://localhost:8786/'); await p.waitForSelector('#entrar-correo, #otro-metodo, .entrar h1');
    if (!(await p.locator('#entrar-correo').isVisible())) await p.getByText('Otro método de ingreso').click();
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', 'clave-prueba-1'); await p.click('#entrar-boton'); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(700);
    if (letra) { await p.addStyleTag({ content: '' }); await p.evaluate((z) => { document.documentElement.style.zoom = z; }, letra); }
    return p;
  }
  const foto = (p, n) => p.screenshot({ path: CAP + '/suman-' + n + '.png' });
  const ancha = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const quien = (t) => uno('select w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1', [t]);
  const volver = async (p) => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
  const recargar = async (p) => { await p.reload(); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(800); };




  // Empresa de otra app («otra»), con dueño y tres empleados, aún sin Turnos.
  await db.query(`create table comun.duenos_otra (id integer primary key)`);
  await db.query(`create function public.es_dueno_otra(p_usuario integer) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from comun.duenos_otra where id = p_usuario) $$`);
  const F = await uno(`insert into comun.negocios (slug, nombre, tipo) values ('limpiezas-f', 'Limpiezas Efe', 'otra') returning id`);
  await db.query(`insert into comun.usuarios (negocio_id, email, name, password_hash) select $1, e, n, 'x' from (values ('fina@prueba.es', 'Fina Efe'), ('leo.efe@gmail.com', 'Leo Méndez'), ('mar@prueba.es', 'Mar Dos'), ('una.direccion.de.correo.muy.larga.de.verdad@empresa-con-nombre-largo.es', 'Bartolomé Nombre Larguísimo')) v(e, n)`, [F]);
  await db.query(`insert into comun.duenos_otra select id from comun.usuarios where email = 'fina@prueba.es'`);
  const encender = (si) => db.query(`insert into comun.productos_contratados (negocio_id, producto, activo) values ($1, 'turnos', $2) on conflict (negocio_id, producto) do update set activo = excluded.activo`, [F, si]);
  const intentar = async (correo) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' }); await ctx.route(SB + '/**', falso);
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); await p.goto('http://localhost:8786/'); await p.waitForTimeout(500);
    if (!(await p.locator('#entrar-correo').isVisible())) await p.getByText('Otro método de ingreso').click();
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', 'clave-prueba-1'); await p.click('#entrar-boton'); await p.waitForTimeout(1500);
    const txt = await p.locator('body').innerText(), dentro = await p.locator('.cab:not([hidden])').isVisible(); await foto(p, 'x-' + correo.slice(0, 3)); await ctx.close(); return { txt, dentro };
  };
  let r = await intentar('fina@prueba.es'); ok(!r.dentro && /Su empresa no tiene Turnos contratado/.test(r.txt), 'sin contratar, ni el dueño', r.txt);
  await encender(true);
  r = await intentar('mar@prueba.es'); ok(!r.dentro && /aún no le han dado acceso/.test(r.txt), 'empleado sin acceso: se le dice', r.txt);

  const d = await entrar('fina@prueba.es');
  const equipo = async (p) => { await p.click('#yo'); await p.locator('[data-m=ajustes]').click(); await p.waitForTimeout(300); await p.locator('[data-m=equipo]').click(); await p.waitForSelector('#miembros'); await p.waitForTimeout(500); };
  await foto(d, '1-dueno'); ok(!(await d.locator('#entrar-correo').isVisible()), 'el dueño entra con su cuenta');
  await uno('insert into turnos.trabajadores_turnos (negocio_id, nombre, telefono) values ($1, $2, $3) returning id', [F, 'Leo Mendez', '600111222']); await uno('insert into turnos.trabajadores_turnos (negocio_id, nombre) values ($1, $2) returning id', [F, 'Otra Persona']);
  await recargar(d); await equipo(d); const de = d.locator('#de-la-empresa .de-emp');
  ok(await de.count() === 3 && !/Fina/.test(await d.locator('#de-la-empresa').innerText()), 'los tres empleados, sin el dueño'); ok(await ancha(d) <= 0, 'cabe con un correo larguísimo');
  await d.locator('#de-la-empresa').scrollIntoViewIfNeeded(); await foto(d, '2-personas');
  const cuentas = await uno('select count(*)::int from comun.usuarios');
  await d.getByRole('button', { name: 'Dar acceso a Leo Méndez' }).click(); await d.waitForSelector('#hoja select[name=persona]'); await d.waitForTimeout(400); await foto(d, '3-form');
  ok(await d.inputValue('#hoja input[name=correo]') === 'leo.efe@gmail.com' && !(await d.locator('#hoja input[name=correo]').isEditable()), 'su correo, fijo');
  ok((await d.locator('#hoja select[name=persona] option:checked').innerText()) === 'Leo Mendez', 'su persona del cuadrante, ya elegida');
  await d.click('#hoja button[type=submit]'); await d.waitForSelector('#preg-invitar'); await d.waitForTimeout(400); await foto(d, '4-invitar');
  let txt = new URL(await d.locator('#preg-invitar').getAttribute('href')); ok(txt.pathname === '/34600111222' && /Acceder con Google/.test(txt.searchParams.get('text')) && /\?e=limpiezas-f/.test(txt.searchParams.get('text')), 'invitación por WhatsApp', txt.searchParams.get('text'));
  await d.click('#preg-no'); await d.waitForTimeout(500);
  ok(await uno('select count(*)::int from comun.usuarios') === cuentas && !correos.length, 'ni cuenta ni contraseña nuevas'); ok(await de.count() === 2 && /Leo/.test(await d.locator('#miembros').innerText()), 'Leo pasa al equipo');
  // Mar, sin Gmail: con su contraseña de siempre; no hace turnos (Administración).
  await d.getByRole('button', { name: 'Dar acceso a Mar Dos' }).click(); await d.waitForTimeout(400); await d.click('#hoja .opcion:has-text("Administración")'); await d.click('#hoja button[type=submit]'); await d.waitForSelector('#preg-invitar');
  txt = new URL(await d.locator('#preg-invitar').getAttribute('href')).searchParams.get('text'); ok(/la contraseña que ya usa/.test(txt) && !correos.length, 'Mar, con su contraseña', txt); await d.click('#preg-no'); await d.waitForTimeout(400);
  ok(await uno(`select u.name from comun.usuarios u where email = 'mar@prueba.es'`) === 'Mar Dos', 'su nombre no cambia');
  r = await intentar('leo.efe@gmail.com'); ok(r.dentro && !/Personas|Informes/.test(r.txt), 'Leo entra con su cuenta y ve lo suyo', r.txt);
  await d.setViewportSize({ width: 320, height: 640 }); await d.waitForTimeout(300); await d.locator('#de-la-empresa').scrollIntoViewIfNeeded(); await foto(d, '5-estrecho'); ok(await ancha(d) <= 0, 'cabe a 320'); await d.setViewportSize({ width: 390, height: 844 });
  // Empresa solo de Turnos: no sale el apartado, todo como antes.
  const a = await entrar('dueno@prueba.es'); await equipo(a); ok(!(await a.locator('#de-la-empresa').count()), 'sin otras apps no sale');
  // Se apaga Turnos: el que estaba dentro sale, y se dice.
  await encender(false); await d.reload(); await d.waitForTimeout(1500); ok(/Su empresa no tiene Turnos contratado/.test(await d.locator('body').innerText()), 'apagada, sale');
  await encender(true); r = await intentar('leo.efe@gmail.com'); ok(r.dentro, 'encendida otra vez, entra igual');

  ok(!errores.length, 'sin errores', errores); ok(await uno('select count(*)::int from turnos.errores_turnos') === 0, 'ningún fallo apuntado');
  console.log(fallos.length ? 'SUMAN_WEB_MAL ' + fallos.length : 'SUMAN_WEB_OK ' + bien);
  await b.close(); await db.end(); srv.close(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
