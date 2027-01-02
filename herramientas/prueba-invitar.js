// v0.98 · Invitar por WhatsApp al dar acceso, de punta a punta a 390 px con las funciones de verdad en un Postgres local
// (Supabase de mentira): Gmail sin correo de contraseña, otros correos con él, teléfono, «Aún no ha entrado» y «Volver a enviar».
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<playwright y pg> CAP=<capturas> node herramientas/prueba-invitar.js → INVITAR_OK
const { chromium } = require('playwright'), { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp', SB = 'https://dorunbacwnkwdatfscri.supabase.co';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8785);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };
let bien = 0; const fallos = [];
const ok = (c, t, extra) => { if (c) bien++; else { fallos.push(t); console.log('FALLA', t, extra === undefined ? '' : JSON.stringify(extra)); } };

(async () => {
  execSync('dropdb --if-exists turnos_inviweb && createdb turnos_inviweb');
  const orden = '12-turnos-base 13-turnos-plataforma 13-turnos-enlaces 13-turnos-roles 13-turnos-cuatro-roles 14-turnos-cuadrante-mes 18-turnos-borrador 18-turnos-novedades 19-turnos-manifiesto 19-turnos-icono 19-turnos-telefonos 20-turnos-envio-comunidad 20-turnos-esperas 20-turnos-historial 24-turnos-tareas 24-turnos-limpiadora 25-turnos-novedades-gestoria 25-turnos-vistos 26-turnos-nombre-miembro 27-turnos-logo 28-turnos-recuperar 28-turnos-errores 29-turnos-telefono-comunidad 29-turnos-preguntar-app 30-turnos-una-pregunta 30-turnos-acceso-administracion 30-turnos-seis-fallos 30-turnos-tres-arreglos'.split(' ');
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_inviweb -f pruebas/base-simulada.sql ' + orden.map((o) => '-f datos/cambios/2026-12-' + o + '.sql').join(' ') + ' -f datos/cambios/2027-01-02-turnos-invitar.sql -f datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql -f datos/cambios/2027-01-02-turnos-sin-publicar.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_inviweb' }); await db.connect();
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
    await p.goto('http://localhost:8785/'); await p.waitForSelector('#entrar-correo, #otro-metodo, .entrar h1');
    if (!(await p.locator('#entrar-correo').isVisible())) await p.getByText('Otro método de ingreso').click();
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', 'clave-prueba-1'); await p.click('#entrar-boton'); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(700);
    if (letra) { await p.addStyleTag({ content: '' }); await p.evaluate((z) => { document.documentElement.style.zoom = z; }, letra); }
    return p;
  }
  const foto = (p, n) => p.screenshot({ path: CAP + '/inv-' + n + '.png' });
  const ancha = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const quien = (t) => uno('select w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1', [t]);
  const volver = async (p) => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
  const recargar = async (p) => { await p.reload(); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(800); };



  const d = await entrar('dueno@prueba.es');
  const equipo = async (p) => { await p.click('#yo'); await p.locator('[data-m=ajustes]').click(); await p.waitForTimeout(300); await p.locator('[data-m=equipo]').click(); await p.waitForSelector('#miembros'); await p.waitForTimeout(500); };
  const wa = async (p) => { const u = new URL(await p.locator('#preg-invitar').getAttribute('href')); return { tel: u.pathname.slice(1), txt: u.searchParams.get('text') }; };
  const dar = async (rol, persona, nombre, correo, tel) => {
    await d.click('#dar-acceso'); await d.waitForTimeout(400); await d.click(`#hoja .opcion:has-text("${rol}")`);
    if (persona) await d.selectOption('#hoja select[name=persona]', { label: persona }); if (nombre) await d.fill('#hoja input[name=nombre]', nombre);
    await d.fill('#hoja input[name=correo]', correo); if (tel) await d.fill('#hoja input[name=telefono]', tel);
  };
  const guardar = async () => { await d.click('#hoja button[type=submit]'); await d.waitForSelector('#preg-invitar'); await d.waitForTimeout(400); };
  await equipo(d);
  // Las cuentas de la prueba no han entrado (el Supabase de mentira no lo apunta); Ana, sí.
  await db.query(`update auth.users set last_sign_in_at = now() where email = 'ana@prueba.es'`); await recargar(d); await equipo(d);
  const filaDe = (n) => d.locator('#miembros .eq-falta', { hasText: n });
  ok(await filaDe('Luis').count() === 1 && await filaDe('Ana').count() === 0 && await filaDe('(usted)').count() === 0, 'solo sale en quien no ha entrado'); await foto(d, '1-equipo'); ok(await ancha(d) <= 0, 'la lista cabe');

  // 1 · Juan, con Gmail y teléfono apuntado: sin correo, y el mensaje entero.
  await dar('Conserje', 'Juan Prueba', null, ' Juan.Prueba@gmail.com. '); ok(!(await d.locator('#hoja input[name=telefono]').isVisible()), 'con teléfono apuntado no lo pide'); await foto(d, '2-form'); await guardar(); await foto(d, '3-invitar');
  let w = await wa(d);
  ok(w.tel === '34600000000' && /^Hola, Juan\. Le damos la bienvenida a la app de Conserjería Prueba\. Aquí verá sus turnos\./.test(w.txt) && w.txt.includes('http://localhost:8785/?e=prueba\n') && w.txt.includes('«Acceder con Google»') && w.txt.includes('juan.prueba@gmail.com'), 'mensaje de Gmail', w);
  ok(!correos.length, 'a un Gmail no se le manda el correo de la contraseña', correos); ok((await d.locator('#preg-msj').innerText()).trim() === w.txt.trim(), 'se ve lo mismo que se envía');
  ok(/Juan ya tiene acceso/.test(await d.locator('#preg h3').innerText()) && await ancha(d) <= 0, 'título y cabe');
  const ctx = d.context(); await ctx.route(/wa\.me/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'wa' }));
  const [pop] = await Promise.all([ctx.waitForEvent('page'), d.click('#preg-invitar')]); await pop.close(); await d.waitForTimeout(800);
  ok(!(await d.locator('#preg').count()), 'al enviarlo, se cierra'); ok(await filaDe('Juan').count() === 1, 'Juan: aún no ha entrado');

  // 2 · Volver a enviar; «Atrás» lo cierra y sigue en Equipo.
  await filaDe('Juan').locator('.eq-otra').click(); await d.waitForSelector('#preg-invitar'); ok((await wa(d)).txt === w.txt && !correos.length, 'el mismo mensaje'); await foto(d, '4-otra-vez');
  await d.goBack(); await d.waitForTimeout(400); ok(!(await d.locator('#preg').count()) && await d.locator('#miembros').isVisible(), '«Atrás» cierra y sigue en Equipo');
  await db.query(`update auth.users set last_sign_in_at = now() where email = 'juan.prueba@gmail.com'`); await recargar(d); await equipo(d); ok(await filaDe('Juan').count() === 0, 'cuando entra, deja de salir');

  // 3 · Luis (correo que no es Gmail) otra vez: sí va el correo, y el mensaje lo explica; sin teléfono, se elige el contacto.
  await filaDe('Luis').locator('.eq-otra').click(); await d.waitForSelector('#preg-invitar'); w = await wa(d); await foto(d, '5-otro-correo');
  ok(w.tel === '' && /Cambia tu contraseña/.test(w.txt) && !/Google/.test(w.txt) && correos.length === 1 && correos[0][0] === 'luis@prueba.es' && /Elija usted el contacto/.test(await d.locator('#preg-invitar').innerText()), 'sin Gmail', [w, correos]);
  await d.click('#preg-no'); await d.waitForTimeout(400); correos.length = 0;

  // 4 · Persona sin teléfono: se pide ahí mismo. Mal escrito: avisa y no crea la cuenta.
  per.Rosa = await uno('insert into turnos.trabajadores_turnos (negocio_id, nombre) values ($1, $2) returning id', [N, 'Rosa Prueba']); await recargar(d); await equipo(d);
  await dar('Limpiadora', 'Rosa Prueba', null, 'rosa@gmail.com', '12'); await foto(d, '6-telefono'); await d.click('#hoja button[type=submit]'); await d.waitForTimeout(500);
  ok(await d.locator('#hoja .error').isVisible() && await uno(`select count(*)::int from comun.usuarios where email = 'rosa@gmail.com'`) === 0, 'teléfono mal: avisa antes de crear nada', await d.locator('#hoja .error').innerText());
  await d.fill('#hoja input[name=telefono]', '611 22 33 44'); await guardar(); w = await wa(d);
  ok(w.tel === '34611223344' && /sus turnos/.test(w.txt) && await uno('select telefono from turnos.trabajadores_turnos where id = $1', [per.Rosa]) === '611223344', 'teléfono apuntado y usado', w); await d.click('#preg-no'); await d.waitForTimeout(300);

  // 5 · Quien no hace turnos; un Gmail con «+» no entra con Google; Google apagado.
  await dar('Encargado', null, 'Paco Encargado', 'paco+enc@gmail.com'); ok(!(await d.locator('#hoja input[name=telefono]').isVisible()), 'sin persona no pide teléfono'); await guardar(); w = await wa(d);
  ok(/^Hola, Paco\..*Aquí verá los turnos\./.test(w.txt) && !/Google/.test(w.txt) && correos.length === 1, 'con «+», el correo de la contraseña', [w, correos]); await d.click('#preg-no'); await d.waitForTimeout(300); correos.length = 0;
  google = false; await recargar(d); await equipo(d); await filaDe('Rosa').locator('.eq-otra').click(); await d.waitForSelector('#preg-invitar'); ok(!/Google/.test((await wa(d)).txt) && correos.length === 1, 'con Google apagado, el correo'); await d.click('#preg-no'); await d.waitForTimeout(300); correos.length = 0;

  // 6 · Corregir el correo: invita con el nuevo.
  google = true; await recargar(d); await equipo(d); await d.locator('#miembros button.f', { hasText: 'Pedro' }).click(); await d.waitForTimeout(300); await d.fill('#hoja input[name=correo]', 'pedro.nuevo@gmail.com'); await guardar(); w = await wa(d);
  ok(/pedro\.nuevo@gmail\.com/.test(w.txt) && w.tel === '34600000000' && !correos.length, 'correo corregido', w); await d.click('#preg-no');
  // 7 · Móvil estrecho: cabe y se ve el botón.
  await d.setViewportSize({ width: 320, height: 640 }); await d.waitForTimeout(300); await filaDe('Rosa').locator('.eq-otra').click(); await d.waitForSelector('#preg-invitar'); await d.waitForTimeout(400); await foto(d, '7-estrecho');
  ok(await ancha(d) <= 0 && await d.evaluate(() => { const r = document.getElementById('preg-no').getBoundingClientRect(); return r.bottom <= innerHeight; }), 'cabe a 320');

  ok(!errores.length, 'sin errores', errores); ok(await uno('select count(*)::int from turnos.errores_turnos') === 0, 'ningún fallo apuntado');
  console.log(fallos.length ? 'INVITAR_MAL ' + fallos.length : 'INVITAR_OK ' + bien);
  await b.close(); await db.end(); srv.close(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
