// v0.89 · «Preguntar por la app», de punta a punta a 390 px: Administración pregunta, el conserje contesta y el turno se pone
// solo, con las funciones *_turnos de verdad en un Postgres local (Supabase de mentira).
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<playwright y pg> CAP=<capturas> node herramientas/prueba-preguntar.js → PREGUNTAR_OK
const { chromium } = require('playwright'), { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp', SB = 'https://dorunbacwnkwdatfscri.supabase.co';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8776);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };
let bien = 0; const fallos = [];
const ok = (c, t, extra) => { if (c) bien++; else { fallos.push(t); console.log('FALLA', t, extra === undefined ? '' : JSON.stringify(extra)); } };

(async () => {
  execSync('dropdb --if-exists turnos_pregweb && createdb turnos_pregweb');
  const orden = '12-turnos-base 13-turnos-plataforma 13-turnos-enlaces 13-turnos-roles 13-turnos-cuatro-roles 14-turnos-cuadrante-mes 18-turnos-borrador 18-turnos-novedades 19-turnos-manifiesto 19-turnos-icono 19-turnos-telefonos 20-turnos-envio-comunidad 20-turnos-esperas 20-turnos-historial 24-turnos-tareas 24-turnos-limpiadora 25-turnos-novedades-gestoria 25-turnos-vistos 26-turnos-nombre-miembro 27-turnos-logo 28-turnos-recuperar 28-turnos-errores 29-turnos-telefono-comunidad 29-turnos-preguntar-app 30-turnos-una-pregunta 30-turnos-acceso-administracion 30-turnos-seis-fallos'.split(' ');
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_pregweb -f pruebas/base-simulada.sql ' + orden.map((o) => '-f datos/cambios/2026-12-' + o + '.sql').join(' ') + ' -f datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql -f datos/cambios/2027-01-02-turnos-sin-publicar.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_pregweb' }); await db.connect();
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
        ks.map((k) => args[k] === null || Array.isArray(args[k]) ? args[k] : typeof args[k] === 'object' ? JSON.stringify(args[k]) : String(args[k]))));
    } catch (e) { return json(400, { code: 'P0001', message: e.message }); }
  }
  const b = await chromium.launch();
  async function entrar(correo, letra) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    await ctx.route(SB + '/**', falso); await ctx.route(/api\.met\.no|nominatim|clima-turnos/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errores.push(correo + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(correo + ': ' + m.text()));
    await p.goto('http://localhost:8776/'); await p.waitForSelector('#entrar-correo, #otro-metodo, .entrar h1');
    if (!(await p.locator('#entrar-correo').isVisible())) await p.getByText('Otro método de ingreso').click();
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', 'clave-prueba-1'); await p.click('#entrar-boton'); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(700);
    if (letra) { await p.addStyleTag({ content: '' }); await p.evaluate((z) => { document.documentElement.style.zoom = z; }, letra); }
    return p;
  }
  const foto = (p, n) => p.screenshot({ path: CAP + '/pq-' + n + '.png' });
  const ancha = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const quien = (t) => uno('select w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1', [t]);
  const volver = async (p) => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
  const recargar = async (p) => { await p.reload(); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(800); };

  // Administración abre un turno del mes.
  let a = await entrar('admin@prueba.es');
  async function abrir(t, c, n) {
    if (await a.locator('#turno-cerrar').count()) { await a.click('#turno-cerrar'); await a.waitForTimeout(300); }
    await a.evaluate(() => { const b = [...document.querySelectorAll('#tabs button')].find((x) => /Turnos/.test(x.textContent)); b.click(); }); await a.waitForTimeout(500);
    const mes = dia(n).slice(0, 7), cab = async () => a.locator('.mes-fila').innerText();
    if (!(await cab()).includes(c)) { await a.locator('.mes-fila .mf-b').first().click(); await a.waitForTimeout(250); await a.locator('#desplegable button', { hasText: c }).first().click(); await a.waitForTimeout(400); }
    const nom = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][Number(mes.slice(5)) - 1];
    if (!(await cab()).includes(nom)) { await a.locator('.mes-fila .mf-b').nth(1).click(); await a.waitForTimeout(250); await a.locator('#desplegable button', { hasText: nom }).first().click(); await a.waitForTimeout(700); }
    await a.locator(`#dia-${dia(n)} .mesl-t`).first().click(); await a.waitForSelector('.opciones .op[data-id]'); await a.waitForTimeout(300);
  }
  const elegir = async (n) => { if (!(await a.locator(`.op[data-id="${per[n]}"]`).isVisible())) await a.click('#ver-ocupados'); await a.locator(`.op[data-id="${per[n]}"]`).evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.click(); }); await a.waitForTimeout(900);
    ok(await a.evaluate(() => { const y = document.getElementById('av-app') || document.getElementById('av-wa'); const r = y.getBoundingClientRect(); return y.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }), n + ': el botón no queda tapado'); };

  // Dos preguntas en un turno solo pueden venir de antes de la v0.91; estos pasos las crean así a propósito.
  const varias = (v) => a.evaluate((x) => { window.TURNOS_VARIAS_PREGUNTAS = x; }, v);
  await abrir(tur.t1, 'Edificio Sur', 3);
  await elegir('Juan'); ok(!(await a.locator('#av-app').count()) && await a.locator('#av-wa').count() === 1, 'Juan, sin app: solo Llamar y WhatsApp');
  ok(/Juan aún no tiene acceso a la app\. Con acceso/.test(await a.locator('#av-sinapp').innerText()) && await a.locator('#av-dar').count() === 1, 'Administración: lo dice, con botón');
  await foto(a, '21-sin-acceso-admin');
  await a.click('#ver-ocupados'); ok(!(await a.locator(`.op[data-id="${per.Pedro}"]`).count()) && /Trabaja de/.test(await a.locator(`[data-ocup="${per.Pedro}"]`).innerText()), 'Pedro trabaja a esa hora: ni se elige ni se le pregunta');
  await foto(a, '1-ocupado');
  await elegir('Ana'); ok(await a.locator('#av-app').isVisible(), 'Ana, libre: botón');
  // v0.90: WhatsApp, Llamar y debajo la app; con la línea que explica cuándo lo verá.
  const pos = await a.evaluate(() => ['av-wa', 'av-llamar', 'av-app'].map((i) => { const q = document.getElementById(i).getBoundingClientRect(); return [q.left, q.top, q.bottom, q.width]; }));
  ok(pos[0][0] < pos[1][0] && Math.abs(pos[0][1] - pos[1][1]) < 2 && pos[2][1] >= pos[0][2] && pos[2][3] > 300 && /Lo verá cuando abra la app\. Si acepta, el turno se pone solo/.test(await a.locator('#avisar').innerText()), 'orden: WhatsApp, Llamar y debajo la app', pos); await foto(a, '2-boton');
  ok(await a.evaluate((i) => { const n = document.querySelector(`.op[data-id="${i}"]`), q = n.getBoundingClientRect(); return n.contains(document.elementFromPoint(q.left + 60, q.top + 14)); }, per.Ana), 'el nombre elegido no queda tapado');
  await a.click('#av-app'); await a.waitForTimeout(900);
  ok(/Preguntado a Ana por la app/.test(await a.locator('#avisar').innerText()) && !(await a.locator('#av-app').count()), 'preguntado', await a.locator('#avisar').innerText()); await foto(a, '3-preguntado');
  await a.click('#av-deshacer'); await a.waitForTimeout(900);
  ok(await a.locator('#av-app').count() === 1 && await uno(`select count(*)::int from turnos.esperas_turnos where estado = 'esperando'`) === 0, 'deshacer: vuelve el botón');
  await a.click('#av-app'); await a.waitForTimeout(900);
  await elegir('Luis'); await varias(true); await a.click('#av-app'); await a.waitForTimeout(900); await varias(false); ok(/Preguntado a Luis/.test(await a.locator('#avisar').innerText()), 'Luis, sin teléfono, también');

  // El conserje la ve en grande; «Volver» no hace nada.
  const c = await entrar('ana@prueba.es');
  const txt = await c.locator('.cp').innerText();
  ok(/¿Puede hacer este turno\?/.test(txt) && /20:00 a 8:00/.test(txt) && /Edificio Sur/.test(txt) && /Sí, puedo/.test(txt), 'Ana la ve', txt);
  ok(await ancha(c) <= 0, 'cabe'); await foto(c, '4-conserje');
  ok(await c.evaluate(() => [...document.querySelectorAll('.cp p, .cp h2, .cp button')].every((e) => parseFloat(getComputedStyle(e).fontSize) >= 19)), 'letra grande');
  await c.click('.cp-si'); await c.waitForSelector('#preg'); ok(/Seguro que puede/.test(await c.locator('#preg').innerText()), 'confirma'); await c.waitForTimeout(300); await foto(c, '5-confirmar');
  await c.click('#preg-no'); await c.waitForTimeout(300); ok(await quien(tur.t1) === null && await c.locator('.cp-si').count() === 1, '«Volver» no contesta');
  const l = await entrar('luis@prueba.es'); ok(await l.locator('.cp').count() === 1, 'Luis (limpiadora) también la ve');

  // Ana acepta: el turno se pone solo, sale en sus días sin el aviso «Tiene un cambio», y Luis llega tarde.
  await c.click('.cp-si'); await c.click('#preg-si'); await c.waitForSelector('#preg-fin'); await c.waitForTimeout(700);
  ok(/El turno es suyo/.test(await c.locator('#preg-fin').innerText()) && !/publique/.test(await c.locator('#preg-fin').innerText()), 'hecho'); await foto(c, '6-aceptado');
  ok(await quien(tur.t1) === 'Ana Prueba', 'puesto en la base');
  await c.click('#preg-entendido'); ok(!(await c.locator('.cp').count()), 'entendido');
  await c.click('#cons-ver'); ok(/20:00 a 8:00/.test(await c.locator('#cons-proximos').innerText()), 'ya está en sus días');
  ok(!(await c.locator('#cons-cambio').count()), 'sin aviso de cambio: lo aceptó Ana'); await recargar(c); ok(!(await c.locator('#cons-cambio').count()), 'tampoco al volver a abrir');
  await l.click('.cp-si'); await l.click('#preg-si'); await l.waitForSelector('#preg-fin'); ok(/ya está cubierto/.test(await l.locator('#preg-fin').innerText()), 'Luis: ya está cubierto'); await foto(l, '7-cubierto');
  ok(await quien(tur.t1) === 'Ana Prueba', 'sigue siendo de Ana');

  // Inicio de Administración: «Ana aceptó el turno», y «Entendido» lo quita.
  const tarj = () => a.locator('#preguntas-app');
  await recargar(a); if (!(await a.locator('#pendiente').count())) { await a.evaluate(() => [...document.querySelectorAll('#tabs button')].find((x) => /Inicio/.test(x.textContent)).click()); await a.waitForTimeout(500); }
  ok(/Ana aceptó el turno/.test(await tarj().innerText()), 'Inicio: aceptó', await tarj().innerText()); await foto(a, '8-inicio-acepto');
  await a.click('.pq-ok'); await a.waitForTimeout(500); ok(!(await tarj().count()), 'entendido');

  // Turno que tiene Juan, a las 0:00: a Ana y a Luis. Luis no puede; a Ana le ponen otro turno y su pregunta se quita sola.
  await abrir(tur.t2, 'Edificio Sur', 5); await elegir('Ana'); await a.click('#av-app'); await a.waitForTimeout(900);
  ok(/sigue siendo de Juan/.test(await a.locator('#avisar').innerText()), 'mientras, de Juan');
  await elegir('Luis'); await varias(true); await a.click('#av-app'); await a.waitForTimeout(900); await varias(false);
  await volver(l); if (await l.locator('#preg-entendido').count()) await l.click('#preg-entendido');
  ok(/Noche del/.test(await l.locator('.cp').innerText()), 'dice qué noche es', await l.locator('.cp').innerText()); await foto(l, '9-noche');
  await l.click('.cp-no'); await l.waitForSelector('#preg-fin'); ok(/Gracias por contestar/.test(await l.locator('#preg-fin').innerText()), 'Luis no puede'); ok(await quien(tur.t2) === 'Juan Prueba', 'sigue de Juan');
  await volver(c); ok(await c.locator('.cp').count() === 1, 'Ana aún la ve');
  const x = await turno('Edificio Norte', 5, '07:00', '15:00', 'Ana');
  await volver(c); ok(!(await c.locator('.cp').count()), 'ya trabaja: la pregunta desaparece');
  await a.click('#turno-cerrar'); await a.waitForTimeout(300);
  await a.evaluate(() => [...document.querySelectorAll('#tabs button')].find((q) => /Inicio/.test(q.textContent)).click()); await a.waitForTimeout(400);
  await volver(a); await a.waitForTimeout(900);
  const it = await tarj().innerText();
  ok(/Se quitó la pregunta a Ana/.test(it) && /Ahora trabaja de 7:00 a 15:00 en Edificio Norte/.test(it) && /Luis no puede/.test(it) && /Todavía lo tiene Juan/.test(it), 'Inicio se pone al día solo', it); await foto(a, '10-inicio-retirada');
  ok(await ancha(a) <= 0, 'cabe en Inicio');
  await a.locator('.pq-f[data-estado="retirada"] .pend-f').click(); await a.waitForSelector('.opciones .op[data-id]'); ok(true, 'al tocarla, abre el turno');

  // Mes en borrador (Edificio Norte): se puede preguntar; al aceptar, dice que lo verá cuando se publique. Sin contestar, sale en ámbar.
  await abrir(tur.t4, 'Edificio Norte', 7); await elegir('Ana'); await a.click('#av-app'); await a.waitForTimeout(900);
  await a.click('#turno-cerrar'); await a.waitForTimeout(300); await a.evaluate(() => [...document.querySelectorAll('#tabs button')].find((q) => /Inicio/.test(q.textContent)).click()); await a.waitForTimeout(700);
const pend = async () => a.locator('#pendiente').innerText();
  ok(/Esperando respuesta de Ana por la app/.test(await pend()) && /Le preguntó ahora mismo/.test(await pend()) && !/Ana/.test((await tarj().count()) ? (await tarj().innerText()).replace(/Se quitó la pregunta a Ana/g, '') : ''), 'Pendiente: esperando a Ana por la app, sin repetir', await a.locator('#vista').innerText()); await foto(a, '11-inicio-esperando');
  const mixta = await uno(`insert into turnos.esperas_turnos (negocio_id, turno_id, trabajador_id) values ($1, $2, $3) returning id`, [N, tur.t4, per.Juan]);
  const du = await entrar('dueno@prueba.es');
  if (await du.locator('.eq-r, .eq-f, #eq-personas button').count()) await du.locator('#eq-personas button').first().click(); await du.waitForTimeout(500);
  ok(/Esperar respuesta de 2 personas/.test(await du.locator('#vista').innerText()) && /Juan y Ana \(por la app\)/.test(await du.locator('#vista').innerText()), 'el dueño lo ve en pendientes', await du.locator('#vista').innerText()); await foto(du, '14-dueno-pendiente'); await du.context().close();
  await recargar(a); if (!(await a.locator('#pendiente').count())) { await a.evaluate(() => [...document.querySelectorAll('#tabs button')].find((q) => /Inicio/.test(q.textContent)).click()); await a.waitForTimeout(500); }
  ok(/Esperando respuesta de Juan\n/.test(await pend()) && /Esperando respuesta de Ana por la app/.test(await pend()), 'WhatsApp y app, cada uno en su fila', await pend()); ok(await ancha(a) <= 0, 'cabe con las dos'); await foto(a, '15-dos-filas');
  await a.locator('#pendiente button', { hasText: 'Ana por la app' }).click(); await a.waitForSelector('#esperas'); ok(/Ana/.test(await a.locator('#esperas').innerText()), 'al tocarla, abre el turno'); await a.click('#turno-cerrar');
  await db.query(`update turnos.esperas_turnos set estado = 'anulada' where id = $1`, [mixta]);
  await volver(c); await c.evaluate(() => { document.documentElement.style.zoom = 1.3; }); await c.waitForTimeout(300); ok(await ancha(c) <= 0, 'cabe con la letra al 130 %'); await foto(c, '12-letra-130'); await c.evaluate(() => { document.documentElement.style.zoom = ''; });
  await c.click('.cp-si'); await c.click('#preg-si'); await c.waitForSelector('#preg-fin'); ok(/cuando su encargado publique/.test(await c.locator('#preg-fin').innerText()), 'borrador: lo verá después', await c.locator('#preg-fin').innerText());
  ok(await quien(tur.t4) === 'Ana Prueba', 'puesto en el borrador');

  // v0.91: una sola pregunta por turno. Ana por WhatsApp; a Luis (app) y a Juan (WhatsApp) no se les puede hasta cancelarla.
  await db.query(`update turnos.trabajadores_turnos set telefono = '600000001' where id = $1`, [per.Luis]);
  tur.t5 = await turno('Edificio Sur', 11, '07:00', '15:00'); await recargar(a);
  await a.context().route(/wa\.me|whatsapp/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'wa' })); const abiertos = []; a.on('popup', (q) => { abiertos.push(decodeURIComponent(q.url())); q.close().catch(() => {}); });
  const abre = async () => { await abrir(tur.t5, 'Edificio Sur', 11); }, preg = () => a.locator('#preg').innerText();
  const espera = async () => uno(`select coalesce(string_agg(w.nombre || '/' || coalesce(e.medio, '') || case when e.por_app then '/app' else '' end, ' ' order by e.id), '') from turnos.esperas_turnos e join turnos.trabajadores_turnos w on w.id = e.trabajador_id where e.turno_id = $1 and e.estado = 'esperando'`, [tur.t5]);
  await abre(); await elegir('Ana'); await a.click('#av-wa'); await a.waitForTimeout(900);
  ok(abiertos.length === 1 && /puede hacer el turno/.test(abiertos[0]) && await espera() === 'Ana Prueba/whatsapp', 'Ana por WhatsApp', [abiertos, await espera()]);
  ok(await a.locator('#esperas').count() === 0 || /Ana/.test(await a.locator('#esperas').innerText()), 'la caja de arriba, al día');
  await elegir('Luis'); await a.click('#av-app'); await a.waitForSelector('#preg'); await a.waitForTimeout(300);
  ok(/Este turno está pendiente de Ana/.test(await preg()) && /Se le preguntó por WhatsApp ahora mismo y aún no ha contestado/.test(await preg()) && /Seguir esperando a Ana[\s\S]*Cancelar y preguntar a Luis/.test(await preg()), 'avisa', await preg()); await foto(a, '16-pendiente');
  ok(await ancha(a) <= 0, 'cabe el aviso'); await a.click('#preg-no'); await a.waitForTimeout(400); ok(await espera() === 'Ana Prueba/whatsapp', 'seguir esperando: no cambia nada', await espera());
  await a.click('#av-llamar'); await a.waitForSelector('#preg'); ok(/pendiente de Ana/.test(await preg()), 'tampoco llamando'); await a.click('#preg-no'); await a.waitForTimeout(300);
  // A Ana otra vez, por la app: sin aviso. Desde otro móvil tampoco se puede a Luis.
  await elegir('Ana'); await a.click('#av-llamar'); await a.waitForTimeout(700); ok(!(await a.locator('#preg').count()) && await espera() === 'Ana Prueba/llamada', 'insistir a Ana, llamándola', await espera());
  await elegir('Luis'); await a.click('#av-app'); await a.waitForSelector('#preg'); ok(/por teléfono/.test(await preg()), 'dice por teléfono', await preg());
  await a.click('#preg-si'); await a.waitForSelector('#preg-avisar-' + per.Ana); await a.waitForTimeout(300);
  ok(/Preguntado a Luis por la app/.test(await preg()) && /Ana aún podría contestar que sí/.test(await preg()) && /Avisar a Ana por WhatsApp/.test(await preg()) && await espera() === 'Luis Prueba//app', 'cancelada Ana, preguntado Luis', [await preg(), await espera()]); await foto(a, '17-avisar');
  await a.click('#preg-avisar-' + per.Ana); await a.waitForTimeout(900);
  ok(/Hola Ana, ya no hace falta que haga el turno del/.test(abiertos[1] || '') && !(await a.locator('#preg').count()), 'mensaje a Ana', abiertos);
  ok(/Preguntado a Luis por la app/.test(await a.locator('#avisar').innerText()), 'Luis queda esperando');
  // De la app a WhatsApp: a Luis se le quita solo; no hay que avisarle; un toque más para escribir a Juan.
  await volver(l); if (await l.locator('#preg-entendido').count()) await l.click('#preg-entendido'); ok(await l.locator('.cp').count() === 1, 'Luis la ve');
  await elegir('Juan'); await a.click('#av-wa'); await a.waitForSelector('#preg'); ok(/por la app/.test(await preg()) && abiertos.length === 2, 'no abre WhatsApp antes de preguntar', abiertos); await a.click('#preg-si'); await a.waitForSelector('#preg-nuevo'); await a.waitForTimeout(300);
  ok(/Ya no espera a Luis/.test(await preg()) && /se ha quitado de su app/.test(await preg()) && !/Avisar/.test(await preg()) && await espera() === '', 'cancelado Luis', await preg()); await foto(a, '18-ahora-juan');
  await volver(l); ok(!(await l.locator('.cp').count()), 'a Luis se le quita sola');
  await a.click('#preg-nuevo'); await a.waitForTimeout(1000); ok(/Hola Juan, ¿puede hacer/.test(abiertos[2] || '') && await espera() === 'Juan Prueba/whatsapp' && !(await a.locator('#preg').count()), 'Juan por WhatsApp', [abiertos, await espera()]);
  // WhatsApp a WhatsApp: los dos mensajes, uno tras otro, sin que la hoja se cierre antes.
  await elegir('Luis'); await a.click('#av-wa'); await a.waitForSelector('#preg'); await a.click('#preg-si'); await a.waitForSelector('#preg-nuevo'); await a.waitForTimeout(300); await foto(a, '19-dos-mensajes');
  await a.click('#preg-avisar-' + per.Juan); await a.waitForTimeout(900); ok(await a.locator('#preg-nuevo').isVisible() && await a.locator('.preg-op.hecho').count() === 1, 'sigue abierta, con la marca'); await foto(a, '20-uno-hecho');
  await a.click('#preg-nuevo'); await a.waitForTimeout(1000); ok(await espera() === 'Luis Prueba/whatsapp' && abiertos.length === 5, 'Luis por WhatsApp', [await espera(), abiertos.length]);
  // Otro móvil preguntó antes y esta pantalla no lo sabe: la base lo para y sale el aviso.
  await a.click('#turno-cerrar'); await a.waitForTimeout(400); await db.query(`update turnos.esperas_turnos set estado = 'no' where turno_id = $1 and estado = 'esperando'`, [tur.t5]); await recargar(a); await abre();
  await db.query(`insert into turnos.esperas_turnos (negocio_id, turno_id, trabajador_id, medio) values ($1, $2, $3, 'llamada')`, [N, tur.t5, per.Juan]);
  await elegir('Ana'); await a.click('#av-app'); await a.waitForSelector('#preg'); ok(/pendiente de Juan/.test(await preg()) && await espera() === 'Juan Prueba/llamada', 'desde otro móvil, también', await preg());
  await a.click('#preg-no'); await a.waitForTimeout(300);
  // Aceptan justo mientras se cancela: se dice y no se pregunta a nadie más.
  await db.query(`update turnos.turnos_dia_turnos set trabajador_id = $2 where id = $1`, [tur.t5, per.Juan]); await a.click('#av-app'); await a.waitForSelector('#preg'); await a.click('#preg-si'); await a.waitForTimeout(1200);
  ok(/Juan acaba de aceptar/.test(await a.locator('#aviso').innerText()) && await quien(tur.t5) === 'Juan Prueba', 'aceptó a la vez', await a.locator('#aviso').innerText());

  // v0.92: el dueño da acceso a Juan sin salir del turno; el botón de preguntar sale al momento.
  tur.t6 = await turno('Edificio Sur', 13, '07:00', '15:00');
  // v0.93: Administración da acceso (solo Conserje o Limpiadora) a una persona nueva; el dueño, a Juan.
  per.Rosa = await uno('insert into turnos.trabajadores_turnos (negocio_id, nombre, telefono) values ($1, $2, $3) returning id', [N, 'Rosa Prueba', '600000000']);
  await recargar(a); await abrir(tur.t6, 'Edificio Sur', 13); await elegir('Rosa'); await a.click('#av-dar'); await a.waitForSelector('#av-correo'); await a.waitForTimeout(400);
  ok(await a.evaluate(() => { const c = document.getElementById('av-correo'), r = c.getBoundingClientRect(); return document.elementFromPoint(r.left + 20, r.top + r.height / 2) === c; }), 'el correo queda a la vista');
  ok((await a.locator('#av-acceso select option').allInnerTexts()).join() === 'Conserje,Limpiadora', 'solo esos dos roles'); await a.selectOption('#av-acceso select', { label: 'Limpiadora' });
  await a.fill('#av-correo', 'rosa@prueba.es'); await foto(a, '25-admin-da-acceso'); await a.click('#av-dar-ok'); await a.waitForSelector('#preg-invitar'); await a.click('#preg-no'); await a.waitForTimeout(400); await a.waitForSelector('#av-app');
  ok(correos.length === 1 && await uno(`select r.nombre from turnos.miembros_turnos m join turnos.roles_turnos r on r.id = m.rol_id where m.trabajador_id = $1`, [per.Rosa]) === 'Limpiadora', 'Administración da acceso'); correos.length = 0;
  await db.query('update turnos.miembros_turnos set activo = false where trabajador_id = $1', [per.Rosa]); await recargar(a); await abrir(tur.t6, 'Edificio Sur', 13); await elegir('Rosa'); await a.click('#av-dar'); await a.waitForSelector('#av-sinapp .err:not([hidden])');
  ok(/está sin acceso\. Pida al dueño/.test(await a.locator('#av-sinapp').innerText()), 'apagada: que lo cambie el dueño');
  const adm = a; a = await entrar('dueno@prueba.es'); await abrir(tur.t6, 'Edificio Sur', 13);
  await elegir('Juan'); await foto(a, '22-sin-acceso'); ok(/Juan aún no tiene acceso/.test(await a.locator('#av-sinapp').innerText()), 'el dueño lo ve');
  await a.click('#av-dar'); await a.waitForSelector('#av-correo'); await a.waitForTimeout(300);
  await a.fill('#av-correo', 'ana@prueba.es'); await a.click('#av-dar-ok'); await a.waitForTimeout(700); ok(await a.locator('#av-sinapp .err').isVisible() && !correos.length, 'correo ya usado: lo dice', await a.locator('#av-sinapp').innerText());
  await a.click('#turno-cerrar').catch(() => {}); await a.waitForTimeout(300); ok(/Salir sin guardar/.test(await a.locator('#preg').innerText()), 'con el correo escrito, pregunta antes de salir'); await a.click('#preg-no'); await a.waitForTimeout(300);
  await a.fill('#av-correo', 'juan@prueba.es '); await foto(a, '23-dar-acceso'); ok(await ancha(a) <= 0, 'cabe'); await a.click('#av-dar-ok'); await a.waitForSelector('#preg-invitar'); await a.click('#preg-no'); await a.waitForTimeout(400); await a.waitForSelector('#av-app');
  ok(correos.length === 1 && correos[0][0] === 'juan@prueba.es' && /\?e=prueba$/.test(correos[0][1]) && !(await a.locator('#av-sinapp').count()), 'correo enviado y botón a la vista', correos); await foto(a, '24-ya-tiene');
  ok(await uno(`select r.nombre from turnos.miembros_turnos m join turnos.roles_turnos r on r.id = m.rol_id where m.trabajador_id = $1`, [per.Juan]) === 'Conserje', 'como Conserje');
  await a.click('#av-app'); await a.waitForTimeout(900); ok(/Preguntado a Juan por la app/.test(await a.locator('#avisar').innerText()), 'y ya se le puede preguntar');
  // Cuenta apagada: no se crea otra.
  await db.query('update turnos.miembros_turnos set activo = false where trabajador_id = $1', [per.Pedro]); await recargar(a); await abrir(tur.t6, 'Edificio Sur', 13); await elegir('Pedro'); await a.click('#av-dar'); await a.waitForSelector('#av-sinapp .err:not([hidden])');
  ok(/ya tiene cuenta, pero está sin acceso.*Equipo/.test(await a.locator('#av-sinapp').innerText()) && !(await a.locator('#av-correo').count()), 'cuenta apagada: manda a Equipo', await a.locator('#av-sinapp').innerText());
  await a.context().close(); a = adm;

  // El dueño lo ve en «Su equipo».
  const d = await entrar('dueno@prueba.es'); ok(/Ana aceptó el turno/.test(await d.locator('#preguntas-app').innerText()), 'el dueño también'); await foto(d, '13-dueno');
  // Sin conexión al contestar: lo dice y la pregunta sigue ahí.
  await db.query(`insert into turnos.esperas_turnos (negocio_id, turno_id, trabajador_id, por_app) values ($1, $2, $3, true)`, [N, await turno('Edificio Sur', 9, '07:00', '15:00'), per.Ana]);
  await c.click('#preg-entendido'); await volver(c); cortada = true; const t0 = Date.now(); await c.click('.cp-no'); await c.waitForSelector('.cp-err', { timeout: 20000 }); console.log('aviso sin red en', Date.now() - t0, 'ms');
  ok(/No hay conexión/i.test(await c.locator('.cp-err').innerText()) && await c.locator('.cp-si').isEnabled(), 'sin red: avisa y se puede volver a intentar'); cortada = false;
  const f = await uno(`select coalesce(jsonb_agg(mensaje), '[]') from turnos.errores_turnos`); ok(!f.length, 'la app no apunta fallos', f);
  ok(!errores.filter((e) => !/ERR_INTERNET|Failed to load/.test(e)).length, 'sin errores', errores);
  await b.close(); await db.end(); srv.close();
  console.log(fallos.length ? 'FALLOS ' + fallos.length : 'PREGUNTAR_OK ' + bien); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
