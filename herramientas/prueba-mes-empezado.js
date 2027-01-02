// v0.99.1 · Un mes ya empezado sin turnos (o sin enviar) en alguna comunidad: aviso lo primero y en rojo, de punta a punta a 390 px,
// con las funciones *_turnos de verdad en un Postgres local (Supabase de mentira). Datos inventados.
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<playwright y pg> CAP=<capturas> node herramientas/prueba-mes-empezado.js → MES_YA_OK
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
  execSync('dropdb --if-exists turnos_mesya && createdb turnos_mesya');
  const orden = '12-turnos-base 13-turnos-plataforma 13-turnos-enlaces 13-turnos-roles 13-turnos-cuatro-roles 14-turnos-cuadrante-mes 18-turnos-borrador 18-turnos-novedades 19-turnos-manifiesto 19-turnos-icono 19-turnos-telefonos 20-turnos-envio-comunidad 20-turnos-esperas 20-turnos-historial 24-turnos-tareas 24-turnos-limpiadora 25-turnos-novedades-gestoria 25-turnos-vistos 26-turnos-nombre-miembro 27-turnos-logo 28-turnos-recuperar 28-turnos-errores 29-turnos-telefono-comunidad 29-turnos-preguntar-app 30-turnos-una-pregunta 30-turnos-acceso-administracion 30-turnos-seis-fallos'.split(' ');
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_mesya -f pruebas/base-simulada.sql ' + orden.map((o) => '-f datos/cambios/2026-12-' + o + '.sql').join(' ') + ' -f datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql -f datos/cambios/2027-01-02-turnos-sin-publicar.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_mesya' }); await db.connect();
  const uno = async (q, p) => Object.values((await db.query(q, p)).rows[0] || { x: null })[0];
  await db.query(`select privado.alta_empresa_turnos('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  const N = await uno(`select id from comun.negocios where slug = 'prueba'`);
  const com = {}, per = {}, tur = {};
  for (const n of ['Edificio Sur', 'Edificio Norte']) com[n] = await uno('insert into turnos.comunidades_turnos (negocio_id, nombre) values ($1, $2) returning id', [N, n]);
  for (const n of ['Ana', 'Luis', 'Juan', 'Pedro']) per[n] = await uno('insert into turnos.trabajadores_turnos (negocio_id, nombre, telefono) values ($1, $2, $3) returning id', [N, n + ' Prueba', n === 'Luis' ? null : '600000000']);
  const HOY = await uno(`select to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD')`), dia = (n) => { const d = new Date(HOY + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const turno = (c, n, a, b, p) => uno('insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id) values ($1,$2,$3,$4,$5,$6) returning id', [N, com[c], dia(n), a, b, p ? per[p] : null]);
  // Sur: mes relleno y enviado. Este: relleno y sin enviar. Norte: con turnos de siempre y el mes vacío. Oeste: sin turnos de siempre.
  for (const n of ['Edificio Este', 'Edificio Oeste']) com[n] = await uno('insert into turnos.comunidades_turnos (negocio_id, nombre) values ($1, $2) returning id', [N, n]);
  const puesto = (c, a, b, p) => db.query(`insert into turnos.puestos_turnos (negocio_id, comunidad_id, desde, hasta, dias, personas) values ($1,$2,$3,$4,'{1,2,3,4,5,6,7}',$5)`, [N, com[c], a, b, JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, per[p]])))]);
  await puesto('Edificio Sur', '07:00', '15:00', 'Ana'); await puesto('Edificio Este', '07:00', '15:00', 'Juan'); await puesto('Edificio Norte', '07:00', '15:00', 'Pedro');
  for (const [c, p] of [['Edificio Sur', 'Ana'], ['Edificio Este', 'Juan']]) await turno(c, 0, '07:00', '15:00', p);
  const MES = HOY.slice(0, 8) + '01', enviar = (c) => db.query('insert into turnos.envios_comunidad_turnos (negocio_id, mes, comunidad_id) values ($1, $2, $3)', [N, MES, com[c]]);
  await enviar('Edificio Sur');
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
await acceso('admin@prueba.es', 'Administración');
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
  const foto = (p, n) => p.screenshot({ path: CAP + '/my-' + n + '.png' });
  const ancha = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const quien = (t) => uno('select w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1', [t]);
  const volver = async (p) => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
  const recargar = async (p) => { await p.reload(); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(800); };
  const tab = async (p, re) => { await p.evaluate((r) => [...document.querySelectorAll('#tabs button')].find((x) => new RegExp(r).test(x.textContent)).click(), re); await p.waitForTimeout(900); };
  const filas = (p) => p.$$eval('#pendiente .pend-f', (x) => x.map((f) => f.className + ' ' + f.id + ' ' + f.innerText.replace(/\s+/g, ' ')));
  const NOM = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][Number(HOY.slice(5, 7)) - 1];
  // Administración: lo primero y en rojo.
  const a = await entrar('admin@prueba.es'); let f = await filas(a);
  ok(f[0] && f[0].includes('mal pend-preparar-ya ' + NOM + ' sin preparar en Edificio Norte') && /ya ha empezado/.test(f[0]), 'sin preparar, primero y en rojo', f);
  ok(f.some((x) => x.includes('mal pend-enviar-1 ' + NOM + ' sin enviar en Edificio Este')), 'sin enviar, en rojo', f); ok(!f.some((x) => /Oeste/.test(x)), 'sin turnos de siempre, no avisa', f);
  await foto(a, '1-administracion'); ok(await ancha(a) <= 0, 'cabe');
  await a.click('#pend-preparar-ya'); await a.waitForTimeout(700); ok(/Edificio Norte/i.test(await a.locator('#vista .tit').innerText()) && (await a.locator('#vista').innerText()).includes('Usar turnos de siempre'), 'al tocarlo, lleva a rellenarlo'); await foto(a, '2-abre');
  // Después de mirar un mes lejano, Inicio no dice «Todo al día».
  await a.locator('.mes-fila .mf-b').nth(1).click(); await a.waitForTimeout(300); await a.locator('#desplegable button').last().click(); await a.waitForTimeout(900);
  await tab(a, 'Inicio'); f = await filas(a); ok(f.some((x) => x.includes('pend-preparar-ya')), 'al volver de otro mes, sigue', f);
  // El dueño: «Su equipo», urgente, y «Hoy» en rojo.
  const d = await entrar('dueno@prueba.es'); let t = (await d.locator('#eq-hoy').innerText()).replace(/\s+/g, ' ');
  ok(/1 comunidad sin turnos puestos/.test(t) && !/cubiert/.test(t) && await d.locator('#eq-hoy.mal').count() === 1, '«Hoy» no dice que todo está cubierto', t);
  ok(/sin preparar en Edificio Norte/.test(await d.locator('#eq-adm').innerText()) && /Urgente/.test(await d.locator('#eq-adm').innerText()), 'Administración, urgente', await d.locator('#eq-adm').innerText()); await foto(d, '3-dueno'); ok(await ancha(d) <= 0, 'cabe');
  await d.click('#eq-hoy'); await d.waitForTimeout(600); ok(/Edificio Norte/i.test(await d.locator('#vista .tit').innerText()), 'al tocar «Hoy», esa comunidad');
  // Vacías dos: las nombra. Rellenas y enviadas todas: se va solo.
  await db.query('update turnos.turnos_dia_turnos set anulado = true where comunidad_id = $1', [com['Edificio Este']]); await recargar(a); await tab(a, 'Inicio'); f = await filas(a);
  ok(f[0].includes('sin preparar en 2 comunidades') && /Edificio Este y Edificio Norte/.test(f[0]), 'dos, con sus nombres', f); await foto(a, '4-dos'); ok(await ancha(a) <= 0, 'cabe');
  await turno('Edificio Este', 0, '07:00', '15:00', 'Juan'); await turno('Edificio Norte', 0, '07:00', '15:00', 'Pedro'); await enviar('Edificio Este'); await enviar('Edificio Norte');
  await recargar(a); await tab(a, 'Inicio'); f = await filas(a); ok(!f.some((x) => /pend-preparar-ya|pend-enviar-1/.test(x)), 'todo puesto: se va', f);
  await recargar(d); await tab(d, 'Inicio'); t = await d.locator('#eq-hoy').innerText(); ok(/Los 3 turnos, cubiertos/.test(t), 'y «Hoy», en verde', t);
  ok(!errores.length, 'sin errores', errores); ok(await uno('select count(*)::int from turnos.errores_turnos') === 0, 'ningún fallo apuntado');
  console.log(fallos.length ? 'MES_YA_MAL ' + fallos.length : 'MES_YA_OK ' + bien);
  await b.close(); await db.end(); srv.close(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(String(e.message || e).slice(0, 900), e.stack.split('\n').filter((l) => /mes-empezado/.test(l)).slice(0, 3)); process.exit(1); });
