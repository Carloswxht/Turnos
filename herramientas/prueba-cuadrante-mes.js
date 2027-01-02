// Prueba de punta a punta del cuadrante del mes (v0.10), con el mismo Supabase de mentira que herramientas/prueba-app.js.
// Antes: prueba de punta a punta de la app única (v0.9), sin Supabase: un Supabase de mentira (entrar, correos y funciones)
// que ejecuta las funciones *_turnos de verdad en un Postgres local, como la cuenta que ha entrado (rol authenticated).
// Dueño, Administración, Encargado y Conserje entran en la misma dirección y cada uno ve lo suyo.
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<carpeta con pg y playwright> CAP=<capturas> node herramientas/prueba-app.js
const { chromium } = require('playwright');
const { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8768);

const VOZ_SIMULADA = () => {
  class Rec { start() { window.__rec = this; } stop() { setTimeout(() => { if (this.__pend && this.onresult) this.onresult({ resultIndex: 0, results: [{ 0: { transcript: this.__pend }, isFinal: true, length: 1 }] }); this.onend && this.onend(); }, 50); } abort() {} }
  window.webkitSpeechRecognition = Rec; window.SpeechRecognition = Rec;
  window.__decir = (txt) => { const r = window.__rec; r.__pend = txt; r.onresult({ resultIndex: 0, results: [{ 0: { transcript: txt }, isFinal: false, length: 1 }] }); };
  window.speechSynthesis.speak = (u) => setTimeout(() => u.onend && u.onend(), 20);
};

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };

// La prueba habla de diciembre de 2026 (festivos, «31 de diciembre», enero vacío): el día se fija al 30 de diciembre, con la hora de
// verdad, en los tres relojes (esta prueba, el navegador y la base). Sin esto dejó de pasar al llegar enero de 2027.
const RelojReal = globalThis.Date, hoyReal = new RelojReal().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
const DIAS = Math.round((RelojReal.parse(hoyReal + 'T12:00Z') - RelojReal.parse('2026-12-30T12:00Z')) / 864e5);
const moverReloj = (ms) => { const R = globalThis.Date; return class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() - ms); } static now() { return R.now() - ms; } }; };
const Date = moverReloj(DIAS * 864e5);
const aplicarSql = (fs_) => execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_cmes', { cwd: RAIZ, stdio: ['pipe', 'ignore', 'inherit'],
  input: `create schema if not exists reloj; grant usage on schema reloj to public; create or replace function reloj.now() returns timestamptz language sql stable as 'select pg_catalog.now() - interval ''${DIAS} days''';\n`
    + fs_.map((f) => fs.readFileSync(path.join(RAIZ, f), 'utf8').replace(/\bnow\(\)/g, 'reloj.now()').replace(/\bcurrent_date\b/g, '(reloj.now()::date)')).join('\n') });

(async () => {
  execSync('dropdb --if-exists turnos_cmes && createdb turnos_cmes');
  aplicarSql(['pruebas/base-simulada.sql', 'datos/cambios/2026-12-12-turnos-base.sql', 'datos/cambios/2026-12-13-turnos-plataforma.sql',
    'datos/cambios/2026-12-13-turnos-enlaces.sql', 'datos/cambios/2026-12-13-turnos-roles.sql', 'datos/cambios/2026-12-13-turnos-cuatro-roles.sql', 'datos/cambios/2026-12-14-turnos-cuadrante-mes.sql', 'datos/cambios/2026-12-18-turnos-borrador.sql', 'datos/cambios/2026-12-18-turnos-novedades.sql', 'datos/cambios/2026-12-19-turnos-manifiesto.sql', 'datos/cambios/2026-12-19-turnos-icono.sql', 'datos/cambios/2026-12-19-turnos-telefonos.sql', 'datos/cambios/2026-12-20-turnos-envio-comunidad.sql', 'datos/cambios/2026-12-20-turnos-esperas.sql', 'datos/cambios/2026-12-20-turnos-historial.sql', 'datos/cambios/2026-12-24-turnos-tareas.sql', 'datos/cambios/2026-12-24-turnos-limpiadora.sql', 'datos/cambios/2026-12-25-turnos-novedades-gestoria.sql', 'datos/cambios/2026-12-25-turnos-vistos.sql', 'datos/cambios/2026-12-28-turnos-recuperar.sql']);
  aplicarSql(['datos/cambios/2026-12-28-turnos-errores.sql']);   // v0.81
  aplicarSql(['datos/cambios/2026-12-29-turnos-telefono-comunidad.sql']);   // v0.83
  aplicarSql(['datos/cambios/2026-12-29-turnos-preguntar-app.sql']);   // v0.89
  aplicarSql(['datos/cambios/2026-12-30-turnos-una-pregunta.sql']);   // v0.89
  aplicarSql(['datos/cambios/2026-12-30-turnos-acceso-administracion.sql']);   // v0.89
  aplicarSql(['datos/cambios/2026-12-30-turnos-seis-fallos.sql']);   // v0.95
  aplicarSql(['datos/cambios/2026-12-27-turnos-logo.sql', 'datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql', 'datos/cambios/2027-01-02-turnos-sin-publicar.sql']);   // v0.99
  const db = new Client({ database: 'turnos_cmes' }); await db.connect();
  await db.query(`select privado.alta_empresa_turnos('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  const clave = (email, c) => db.query(`update comun.usuarios set password_hash = crypt($2, gen_salt('bf', 4)) where email = $1`, [email, c]);
  await clave('dueno@prueba.es', 'clave-dueno-1');
  const llamadas = [], correos = [];

  // Una sola conexión a la base: las llamadas van de una en una (si no, al recargar la página se mezclan
  // las de sin cuenta y las de con cuenta dentro de la misma transacción).
  let cola = Promise.resolve();
  const enCola = (f) => { const r = cola.then(f, f); cola = r.catch(() => {}); return r; };
  async function supabaseFalso(route) {
    const req = route.request(), url = new URL(req.url()), cuerpo = (() => { try { return req.postDataJSON(); } catch (e) { return null; } })();
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      // Al recargar la página, supabase-js renueva la sesión con el refresh_token («r-<id>»).
      const r = await db.query(`select auth_id, email from comun.usuarios where auth_id::text = $1`, [String((cuerpo && cuerpo.refresh_token) || '').replace(/^r-/, '')]);
      if (!r.rows.length) return json(400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token', msg: 'Invalid Refresh Token' });
      const u = { id: r.rows[0].auth_id, email: r.rows[0].email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
      return json(200, { access_token: jwt(u.id, u.email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: u });
    }
    if (url.pathname === '/auth/v1/token') {
      const r = await db.query(`select auth_id, email from comun.usuarios where lower(email) = lower($1) and password_hash = crypt($2, password_hash)`, [cuerpo.email, cuerpo.password]);
      if (!r.rows.length) return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' });
      const u = { id: r.rows[0].auth_id, email: r.rows[0].email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
      return json(200, { access_token: jwt(u.id, u.email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: u });
    }
    if (url.pathname === '/auth/v1/recover') { correos.push({ email: cuerpo.email, vuelta: url.searchParams.get('redirect_to') }); return json(200, {}); }
    if (url.pathname === '/auth/v1/user') return json(200, { id: subDe(req.headers().authorization), aud: 'authenticated', role: 'authenticated' });
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (m) return enCola(async () => {
      const args = cuerpo || Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'apikey')), nombres = Object.keys(args);
      const valores = nombres.map((k) => args[k] === null ? null : Array.isArray(args[k]) && args[k].every((x) => x === null || typeof x !== 'object') ? args[k] : typeof args[k] === 'object' ? JSON.stringify(args[k]) : String(args[k]));
      const sql = `select to_jsonb(public.${m[1]}(${nombres.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as r`;
      llamadas.push(m[1]);
      try {
        await db.query('begin');
        await db.query(`select set_config('prueba.uid', $1, true)`, [subDe(req.headers().authorization) || '']);
        await db.query(`set local role ${subDe(req.headers().authorization) ? 'authenticated' : 'anon'}`);
        const r = await db.query(sql, valores);
        await db.query('commit');
        return json(200, r.rows[0].r);
      } catch (e) {
        await db.query('rollback');
        return json(400, { code: 'P0001', message: e.message, details: null, hint: null });
      }
    });
    return json(404, { message: 'no simulado: ' + url.pathname });
  }

  const b = await chromium.launch();
  const errores = [];
  async function pagina(url, conVoz, viejas) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid',
      geolocation: { latitude: 37.37601, longitude: -5.99852 }, permissions: ['geolocation'] });
    await ctx.route('https://dorunbacwnkwdatfscri.supabase.co/**', supabaseFalso);
    await ctx.route(/api\.met\.no|nominatim\.openstreetmap\.org|clima-turnos/, (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '[]' }));   // el clima, sin salir fuera
    await ctx.addInitScript(`{ const mover = ${moverReloj}; window.Date = mover(${DIAS * 864e5}); }`);
    await ctx.addInitScript(() => { window.open = (u) => { window.__abierto = u; }; window.TURNOS_INICIO_VIEJO = !window.__inicioNuevo; });
    // v0.26.4: las preguntas son hojas de la app; se aceptan solas salvo en las pruebas que las miran (window.__pregManual).
    await ctx.addInitScript(() => { setInterval(() => { if (window.__pregManual) return; const b = document.getElementById('preg-si'); if (b && !b.__t) { b.__t = 1; setTimeout(() => b.click(), 120); } }, 100); });
    if (conVoz) await ctx.addInitScript(VOZ_SIMULADA);
    if (viejas) await ctx.addInitScript(() => { window.TURNOS_PESTANAS_VIEJAS = true; });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(url + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(url + ': ' + m.text()));
    p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:8768' + url); await p.waitForSelector('.entrar h1, .cab:not([hidden])');
    return p;
  }
  async function entrar(p, correo, c) {
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', c); await p.click('#entrar-boton'); await p.waitForTimeout(900);
  }
  const texto = (p) => p.locator('#vista').innerText();
  // v0.13.1: sin pestañas abajo, se va por el «Menú» de la silueta.
  const pestana = async (p, n) => {
    if (await p.locator(`#tabs:not([hidden]) [data-p="${n}"]`).count()) { await p.click(`#tabs [data-p="${n}"]`); await p.waitForTimeout(400); return; }
    if (!(await p.locator('#menu-cuadros').count())) { await p.click(await p.locator('#tabs [data-p="menu"]').count() ? '#tabs [data-p="menu"]' : '#yo'); await p.waitForTimeout(300); }
    await p.click(`#menu-cuadros [data-m="${n}"]`); await p.waitForTimeout(400);
  };
  // v0.14: el perfil despliega Ajustes y Cerrar sesión; Equipo, Aspecto y Ver como están en Ajustes.
  const menu = async (p, n) => {
    if (!(await p.locator('#perfil-menu').count())) { await p.click('#yo'); await p.waitForTimeout(200); }
    if (n === 'salir') { await p.click('#perfil-menu [data-m="salir"]'); await p.waitForTimeout(500); return; }
    await p.click('#perfil-menu [data-m="ajustes"]'); await p.waitForTimeout(300);
    await p.click(`#ajustes-lista [data-m="${n}"]`); await p.waitForTimeout(500);
  };
  const corta = (p) => p.evaluate(() => [...document.querySelectorAll('.cuerpo, .tabs, .cab')].some((e) => e.scrollWidth > e.clientWidth + 1));
  const res = {};
  // Datos inventados: dos comunidades y cinco personas.
  const neg = (await db.query("select id from comun.negocios where slug = 'prueba'")).rows[0].id;
  await db.query(`insert into turnos.comunidades_turnos (negocio_id, nombre, direccion) values ($1, 'Residencial Norte', 'Calle Uno, 1'), ($1, 'Edificio Sur', 'Calle Dos, 2')`, [neg]);
  for (const n of ['Ana Uno', 'Bea Dos', 'Ciro Tres', 'Dani Cuatro', 'Eloy Cinco']) await db.query(`insert into turnos.trabajadores_turnos (negocio_id, nombre) values ($1, $2)`, [neg, n]);

  const d = await pagina('/?e=prueba', true);
  // Cerrar la hoja «tocando fuera»; la de cambiar un turno es una página (v0.46): se cierra con «‹ <comunidad>».
  const fuera = async () => { if (await d.evaluate(() => document.getElementById('velo').classList.contains('velo-pag'))) await d.click('#turno-cerrar'); else await d.click('#velo', { position: { x: 10, y: 10 } }); };
  // v0.19: los botones de la comunidad están en el panel «Comunidad» de la barra si no están en la tarjeta.
  // v0.19.2: «Turnos de siempre» y «Ver el cuadrante completo» ya no salen en el panel; la prueba los vuelve a encender para usarlos.
  const accion = async (id) => {
    await d.evaluate(() => { window.TURNOS_ACCIONES_COMUNIDAD = true; });
    if (await d.locator('#' + id + ':visible').count()) { await d.click('#' + id); return; }
    await d.click('#elegir-comunidad'); await d.waitForTimeout(250); await d.click('#dp-' + (id === 'puestos' ? 'puestos' : id));
  };
  // v0.49: un turno nuevo empieza sin días; se marcan uno a uno y se elige quién cada día.
  const marcarDias = async (ds, quien) => { for (const x of ds) { await d.click('#hoja .dias-elegir button >> nth=' + (x - 1)); await d.waitForTimeout(60); }
    if (quien) for (const x of ds) await d.selectOption('#hoja select[name=p' + x + ']', { label: quien }); };
  const turnosDe = async () => { await d.evaluate(() => { window.TURNOS_PUESTOS_HOJA = true; }); if (await d.locator('#vista button:has-text("Turnos de"):not(#usar-habitual):visible').count()) await d.click('#vista button:has-text("Turnos de"):not(#usar-habitual)'); else await accion('puestos'); };
  await entrar(d, 'dueno@prueba.es', 'clave-dueno-1');
  res.pestanas = await d.$$eval('#tabs button', (bs) => bs.map((x) => x.innerText.trim()).join(','));
  await pestana(d, 'cuadrante');
  await d.screenshot({ path: CAP + '/m1-vacio.png' });
  res.vacio = (await texto(d)).includes('Añadir un turno');
  // Turno 19–23 de lunes a viernes: Ana L–X, Bea J–V.
  await d.click('#vista button:has-text("Añadir un turno")'); await d.waitForTimeout(200);
  await d.fill('#hoja input[name=desde]', '19:00'); await d.fill('#hoja input[name=hasta]', '23:00');
  res.diasNuevo = { marcados: await d.locator('#hoja .dias-elegir button.si').count(), atajos: await d.locator('#hoja .atajos').count(),
    etiqueta: await d.locator('#hoja .campo span:text-is("Seleccione los días")').count() };
  if (res.diasNuevo.marcados || res.diasNuevo.atajos || !res.diasNuevo.etiqueta) errores.push('v0.49 días: ' + JSON.stringify(res.diasNuevo));
  await marcarDias([1, 2, 3, 4, 5], 'Ana Uno');
  res.diasNuevo.todos = await d.locator('#hoja select[name=todos]').count();
  if (res.diasNuevo.todos) errores.push('v0.49: sigue la línea Todos');
  await d.selectOption('#hoja select[name=p4]', { label: 'Bea Dos' }); await d.selectOption('#hoja select[name=p5]', { label: 'Bea Dos' });
  await d.screenshot({ path: CAP + '/m2-turno.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  // Turno 23–7 de lunes a viernes: Ciro. Y 7–19 fin de semana y festivos: Dani.
  await turnosDe();
  await d.waitForTimeout(200);
  await d.click('#hoja button:has-text("Añadir un turno")'); await d.waitForTimeout(200);
  await d.fill('#hoja input[name=desde]', '23:00'); await d.fill('#hoja input[name=hasta]', '07:00');
  await marcarDias([1, 2, 3, 4, 5], 'Ciro Tres');
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  await turnosDe(); await d.waitForTimeout(200);
  await d.click('#hoja button:has-text("Añadir un turno")'); await d.waitForTimeout(200);
  await d.fill('#hoja input[name=desde]', '07:00'); await d.fill('#hoja input[name=hasta]', '19:00');
  await marcarDias([6, 7], 'Dani Cuatro');
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(700);
  await turnosDe(); await d.waitForTimeout(200);
  res.puestos = (await d.locator('#hoja').innerText()).replace(/\n+/g, ' | ');
  await d.screenshot({ path: CAP + '/m3-puestos.png' });
  await fuera(); await d.waitForTimeout(200);
  await d.evaluate(() => { window.TURNOS_PUESTOS_HOJA = false; });
  // «Usar el horario habitual»
  await accion('usar-habitual'); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/m4-preparar.png' });
  res.festivos = (await d.locator('#hoja .cm-fest').innerText()).replace(/\n+/g, ' | ');
  await d.click('#preparar-mes'); await d.waitForTimeout(900);
  res.aviso = await d.locator('#aviso').innerText();
  await d.screenshot({ path: CAP + '/m5-mes.png' });
  res.kpis = await d.locator('.kpis').count();
  res.dia8 = (await d.locator('#dia-2026-12-08').innerText()).replace(/\n+/g, ' | ');
  // v0.20.7: por defecto, un solo día (sin «Todos los jueves» ni «Hasta…»).
  await d.click('#dia-2026-12-17 .cm-p >> nth=0'); await d.waitForTimeout(200);
  res.soloUnDia = { segVisible: await d.locator('#hoja .seg:visible').count(), queDias: await d.locator('#hoja .etq:has-text("¿Qué días?")').count() };
  await d.screenshot({ path: CAP + '/m44-un-dia.png' });
  // v0.23: junto a cada nombre, « | N h», las horas que tiene en el mes.
  res.horasMes = await d.evaluate(() => {
    const ops = [...document.querySelectorAll('#hoja .op[data-id]')];
    const con = ops.filter((o) => o.dataset.id !== '').map((o) => (o.querySelector('.op-horas') || {}).textContent || 'SIN');
    const sin = ops.filter((o) => o.dataset.id === '').map((o) => !!o.querySelector('.op-horas'));
    const primera = ops.find((o) => o.dataset.id !== '' && o.offsetParent);
    return { con, sinCubrirConHoras: sin.some(Boolean), primera: primera ? primera.querySelector('span').innerText.split('\n')[0] : '' };
  });
  await d.screenshot({ path: CAP + '/m58-horas-mes.png' });
  if (!res.horasMes.con.length || !res.horasMes.con.every((x) => /^( \| )?\d+(,\d)? h$/.test(x)) || !res.horasMes.con.some((x) => !/ 0 h$/.test(x)) || res.horasMes.sinCubrirConHoras)
    errores.push('horasMes: ' + JSON.stringify(res.horasMes));
  // v0.21: el botón va fijo abajo, apagado hasta elegir, y dice a quién pone.
  const boton = () => d.evaluate(() => { const b = document.getElementById('guardar-turno'), r = b.getBoundingClientRect(); return { texto: b.innerText.trim(), apagado: b.disabled, visible: r.bottom <= innerHeight + 1 && r.top > innerHeight / 2 }; });
  res.botonFijo = { antes: await boton() };
  await d.locator('#hoja .op[data-id]:not(.on):visible').filter({ hasNotText: 'Sin cubrir' }).first().click(); await d.waitForTimeout(150);
  res.botonFijo.despues = await boton();
  res.botonFijo.quitarAlFinal = await d.evaluate(() => { const q = document.getElementById('quitar-turno'), p = document.getElementById('tc-pie'); return !!(q && p && (p.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING)) && q.classList.contains('tc-quitar'); });
  await d.screenshot({ path: CAP + '/m54-boton-fijo.png' });
  // v0.46: «Cambiar turno» como una página: arriba solo el título en el color de la empresa; el turno en una tarjeta clara;
  // la barra de abajo sigue a la vista; horas a la derecha del nombre.
  res.turnoPagina = await d.evaluate(() => {
    const tit = document.querySelector('#hoja .tp-tit'), cla = document.querySelector('#hoja .tp-fija-clara') || document.querySelector('#hoja .tp-clara'), card = document.querySelector('#hoja .tp-card');
    const rgb = (e) => getComputedStyle(e).backgroundColor.match(/\d+/g).slice(0, 3).map(Number);
    const op = [...document.querySelectorAll('#hoja .to-clara .op[data-id]')].find((o) => o.dataset.id !== '' && o.offsetParent);
    const nom = op && op.querySelector('span'), hr = op && op.querySelector('.op-der'), ci = op && op.querySelector('i');
    const tabs = document.getElementById('tabs'), velo = document.getElementById('velo');
    return { hay: !!(tit && cla && card), tituloOscuro: tit ? rgb(tit).reduce((a, b) => a + b) < 300 : false, h1: tit ? tit.querySelector('h1').textContent : '',
      soloTitulo: tit ? !tit.querySelector('.tc-quien, .tc-contacto, .hi-turno') : false,
      tarjetaClara: card ? rgb(card).reduce((a, b) => a + b) > 650 : false, horaEnTarjeta: card ? /\d:\d\d a \d/.test(card.querySelector('.tp-hora').textContent) : false,
      claraDebajo: tit && cla ? cla.getBoundingClientRect().top < tit.getBoundingClientRect().bottom : false,
      cabecera: !!document.querySelector('#hoja .tp-cab'),
      barra: tabs && !tabs.hidden && tabs.getBoundingClientRect().top >= velo.getBoundingClientRect().bottom - 1,
      volver: !!document.getElementById('turno-cerrar'), h2: (document.querySelector('#hoja .to-h2') || {}).textContent,
      orden: nom && hr && ci ? nom.getBoundingClientRect().right <= hr.getBoundingClientRect().left && hr.getBoundingClientRect().right <= ci.getBoundingClientRect().left : false,
      cabe: [...document.querySelectorAll('#hoja *')].every((e) => e.getBoundingClientRect().right <= 391) };
  });
  await d.screenshot({ path: CAP + '/m93-cambiar-turno.png' });
  const tp = res.turnoPagina;
  if (!tp.hay || !tp.tituloOscuro || tp.h1 !== 'Cambiar turno' || !tp.soloTitulo || !tp.tarjetaClara || !tp.horaEnTarjeta || !tp.claraDebajo || !tp.cabecera || !tp.barra
    || !tp.volver || tp.h2 !== undefined || !tp.orden || !tp.cabe) errores.push('turnoPagina: ' + JSON.stringify(tp));
  // v0.59: al bajar por la lista, franja fija arriba con el turno; al subir, se va. «Sin descanso» en rojo, nunca «0 h».
  const miniVer = () => d.evaluate(() => { const m = document.getElementById('tp-mini'), r = m && m.getBoundingClientRect(), v = document.getElementById('velo').getBoundingClientRect();
    const c = document.querySelector('#velo .hoja'), k = document.querySelector('#hoja .tp-card'); return m && { on: m.classList.contains('on'), arriba: Math.abs(r.top - v.top) < 2, texto: m.innerText.replace(/\n+/g, ' | '), cabe: r.right <= 391, dbg: { st: c.scrollTop, sh: c.scrollHeight, ch: c.clientHeight, card: k && Math.round(k.getBoundingClientRect().bottom), vt: Math.round(v.top), minis: document.querySelectorAll('.tp-mini').length, mt: Math.round(r.top), ov: getComputedStyle(c).overflowY } }; });
  tp.mini = { antes: await miniVer() };
  await d.evaluate(() => { const c = document.querySelector('#velo .hoja'); c.scrollTop = c.scrollHeight; }); await d.waitForTimeout(350);
  tp.mini.abajo = await miniVer();
  await d.screenshot({ path: CAP + '/m98-turno-franja.png' });
  await d.evaluate(() => { document.querySelector('#velo .hoja').scrollTop = 0; }); await d.waitForTimeout(350);
  tp.mini.subir = await miniVer();
  tp.mini.desc = await d.evaluate(() => { const sm = [...document.querySelectorAll('#hoja .op small')]; return { ceros: sm.filter((x) => /: 0 h/.test(x.textContent)).length, rojosMal: sm.filter((x) => /^Sin descanso/.test(x.textContent) && (!x.classList.contains('sin-desc') || getComputedStyle(x).color !== 'rgb(180, 35, 24)')).length, rojos: sm.filter((x) => /^Sin descanso/.test(x.textContent)).length }; });
  // v0.63: franja apagada (Carlos: «quítala»): al bajar no debe salir.
  if (tp.mini.antes || tp.mini.abajo || tp.mini.subir || tp.mini.desc.ceros || tp.mini.desc.rojosMal) errores.push('turnoMiniApagada: ' + JSON.stringify(tp.mini));
  else if (false && (!tp.mini.antes || tp.mini.antes.on || !tp.mini.abajo.on || !tp.mini.abajo.arriba || !/\d+ · \d+:\d\d a \d+:\d\d/.test(tp.mini.abajo.texto) || !tp.mini.abajo.cabe || tp.mini.subir.on || tp.mini.desc.ceros || tp.mini.desc.rojosMal))
    errores.push('turnoMini: ' + JSON.stringify(tp.mini));
  // v0.64: al bajar, la cabecera, «Cambiar turno» y la tarjeta se quedan arriba (encogidos); al subir, vuelven a su tamaño.
  const tpFija = () => d.evaluate(() => { const f = document.getElementById('tp-fija'), v = document.querySelector('#velo .hoja'), k = document.querySelector('#hoja .tp-card'), h1 = document.querySelector('#hoja .tp-tit h1');
    return f && { enc: f.classList.contains('encogida'), arriba: Math.round(f.getBoundingClientRect().top - v.getBoundingClientRect().top), card: k.getBoundingClientRect().bottom <= f.getBoundingClientRect().bottom + 1 && k.getBoundingClientRect().top >= v.getBoundingClientRect().top,
      h1: parseFloat(getComputedStyle(h1).fontSize), st: v.scrollTop, alto: Math.round(f.getBoundingClientRect().height) }; });
  tp.fija = { antes: await tpFija() };
  await d.evaluate(() => { const c = document.querySelector('#velo .hoja'); c.scrollTop = 120; }); await d.waitForTimeout(150);
  await d.evaluate(() => { const c = document.querySelector('#velo .hoja'); c.scrollTop = c.scrollHeight; }); await d.waitForTimeout(400);
  tp.fija.abajo = await tpFija();
  await d.screenshot({ path: CAP + '/m100-turno-fijo.png' });
  await d.evaluate(() => { document.querySelector('#velo .hoja').scrollTop = 0; }); await d.waitForTimeout(400);
  tp.fija.subir = await tpFija();
  const tf = tp.fija;
  if (!tf.antes || tf.antes.enc || !tf.abajo.enc || tf.abajo.st < 50 || Math.abs(tf.abajo.arriba) > 1 || !tf.abajo.card || tf.abajo.h1 >= tf.antes.h1 || tf.subir.enc || tf.subir.h1 !== tf.antes.h1)
    errores.push('turnoFijo: ' + JSON.stringify(tf));
  await d.click('#turno-cerrar'); await d.waitForTimeout(250);
  tp.cierra = await d.locator('#velo').isHidden();
  if (!tp.cierra) errores.push('turnoPagina cierra');
  // Tocar «Turnos» en la barra con la página abierta vuelve al mes.
  await d.click('#dia-2026-12-17 .cm-p >> nth=0'); await d.waitForTimeout(250);
  await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(300);
  tp.barraCierra = await d.locator('#velo').isHidden();
  if (!tp.barraCierra) errores.push('turnoPagina barra');
  await d.click('#dia-2026-12-17 .cm-p >> nth=0'); await d.waitForTimeout(200);
  if (!res.botonFijo.antes.apagado || !/^Elija quién/.test(res.botonFijo.antes.texto) || !res.botonFijo.antes.visible || res.botonFijo.despues.apagado
    || !/^Poner a .+\n(en lugar de .+|en este turno)$/.test(res.botonFijo.despues.texto) || !res.botonFijo.despues.visible || !res.botonFijo.quitarAlFinal) errores.push('botonFijo: ' + JSON.stringify(res.botonFijo));
  await d.evaluate(() => TurnosUI.cerrarHoja()); await d.waitForTimeout(300);
  await d.evaluate(() => { window.TURNOS_VARIOS_DIAS = true; });
  // Cambiar quién hace un turno: el jueves 17 de 19 a 23, y todos los jueves, a Eloy (con la opción vieja encendida).
  await d.click('#dia-2026-12-17 .cm-p >> nth=0'); await d.waitForTimeout(200);
  if (await d.locator('#hoja .op:has-text("Otra persona")').count()) await d.click('#hoja .op:has-text("Otra persona")'); await d.waitForTimeout(100);
  await d.click('#hoja .op:has-text("Eloy Cinco")');
  await d.click('#hoja .seg button >> nth=1');
  await d.screenshot({ path: CAP + '/m6-cambiar.png' });
  await d.click('#guardar-turno'); await d.waitForTimeout(300);
  // v0.20.5: una pregunta por cada día; al segundo se contesta «No» y ese jueves no cambia.
  res.preguntas = [];
  for (let i = 0; i < 10 && await d.locator('#conf-dia').count(); i++) {
    res.preguntas.push((await d.locator('#conf-dia').innerText()).replace(/\n+/g, ' | '));
    if (i === 0) await d.screenshot({ path: CAP + '/m41-confirmar-dia.png' });
    await d.click(i === 1 ? '#conf-no' : '#conf-si'); await d.waitForTimeout(150);
  }
  await d.waitForTimeout(800);
  res.errorHoja = await d.locator('#velo').isVisible() ? await d.locator('#hoja').innerText() : '';
  res.cambiados = await d.locator('#aviso').innerText();
  res.jueves = (await d.locator('#dia-2026-12-03').innerText()).replace(/\n+/g, ' | ') + ' // ' + (await d.locator('#dia-2026-12-31').innerText()).replace(/\n+/g, ' | ');
  res.jueves10 = (await d.locator('#dia-2026-12-10').innerText()).replace(/\n+/g, ' | ');
  // Dejar uno sin cubrir y quitar otro.
  if (res.errorHoja) { console.log(JSON.stringify(res, null, 1)); process.exit(1); }
  await d.click('#dia-2026-12-15 .cm-p >> nth=1'); await d.waitForTimeout(200);
  await d.click('#hoja .op:has-text("Sin cubrir")'); await d.click('#guardar-turno'); await d.waitForTimeout(300);
  res.preguntaSinCubrir = (await d.locator('#conf-dia').innerText()).replace(/\n+/g, ' | '); await d.click('#conf-si'); await d.waitForTimeout(800);
  res.avisoSinCubrir = await d.locator('#aviso').innerText();
  // v0.21: al guardar, si quedan huecos, «Siguiente hueco» abre el próximo sin buscarlo. Se dejan sin cubrir los dos
  // últimos turnos del mes (de hoy en adelante): al segundo, sale el aviso y lleva al otro.
  const hoyT = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  for (let i = 0; i < 2; i++) {
    const ids = await d.$$eval('#vista .mesl-dia[id] .cm-p:not(.x)', (bs, hoyT) => bs.filter((b) => b.closest('.mesl-dia').id >= 'dia-' + hoyT).map((b, j) => j), hoyT);
    if (!ids.length) break;
    await d.locator('#vista .mesl-dia[id] .cm-p:not(.x)').last().click(); await d.waitForTimeout(200);
    await d.click('#hoja .op:has-text("Sin cubrir")'); await d.click('#guardar-turno'); await d.waitForTimeout(300);
    if (await d.locator('#conf-si').count()) await d.click('#conf-si'); await d.waitForTimeout(900);
  }
  res.siguiente = await d.locator('#siguiente').innerText().catch(() => '');
  await d.screenshot({ path: CAP + '/m55-siguiente.png' });
  if (await d.locator('#siguiente-hueco').count()) {
    await d.click('#siguiente-hueco'); await d.waitForTimeout(400);
    res.siguienteAbre = { hoja: await d.locator('#velo').isVisible(), cab: (await d.locator('#hoja .tc-caja').innerText().catch(() => '')).replace(/\n+/g, ' | '), aviso: await d.locator('#siguiente').count() };
    await d.evaluate(() => TurnosUI.cerrarHoja()); await d.waitForTimeout(200);
  }
  if (!/Quedan? \d+ por cubrir/.test(res.siguiente) || !res.siguienteAbre || !res.siguienteAbre.hoja || !/Sin cubrir/.test(res.siguienteAbre.cab) || res.siguienteAbre.aviso) errores.push('siguiente: ' + JSON.stringify([res.siguiente, res.siguienteAbre]));
  // v0.25: quien ya tiene el turno no sale en la lista; «Deshacer» lo deja como estaba; el turno enseña su último cambio.
  await d.click('#dia-2026-12-17 .cm-p >> nth=0'); await d.waitForTimeout(300);
  res.quitarActual = await d.evaluate(() => {
    const cab = document.querySelector('#hoja .tc-quien b').innerText.trim();
    const nombres = [...document.querySelectorAll('#hoja .op[data-id]')].filter((o) => o.dataset.id !== '').map((o) => o.querySelector('span').firstChild.textContent.trim());
    return { cab, enLista: nombres.includes(cab), n: nombres.length, sinCubrir: !!document.querySelector('#hoja .op[data-id=""]') };
  });
  await d.waitForSelector('#turno-historial-ver', { timeout: 4000 }).catch(() => {});
  res.histTurno = await d.locator('#turno-historial-ver').innerText().catch(() => '');
  if (res.histTurno) { await d.click('#turno-historial-ver'); await d.waitForTimeout(150); res.histTurnoLista = (await d.locator('#turno-historial .hi-lista').innerText()).replace(/\n+/g, ' | '); }
  await d.screenshot({ path: CAP + '/m63-turno-historial.png' });
  if (res.quitarActual.enLista || !res.quitarActual.n || !res.quitarActual.sinCubrir || !/^Último cambio: Usted · hoy, \d+:\d\d/.test(res.histTurno) || !/Puso a Eloy Cinco en el turno/.test(res.histTurnoLista || ''))
    errores.push('quitarActual/histTurno: ' + JSON.stringify([res.quitarActual, res.histTurno, res.histTurnoLista]));
  await d.locator('#hoja .op[data-id]:visible').filter({ hasNotText: 'Sin cubrir' }).first().click(); await d.waitForTimeout(150);
  await d.click('#guardar-turno'); await d.waitForTimeout(300);
  if (await d.locator('#conf-si').count()) await d.click('#conf-si'); await d.waitForTimeout(900);
  res.deshacerAviso = (await d.locator('#siguiente').innerText().catch(() => '')).replace(/\n+/g, ' | ');
  res.antesDeshacer = (await d.locator('#dia-2026-12-17 .cm-p >> nth=0').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m64-deshacer.png' });
  if (await d.locator('#deshacer-turno').count()) { await d.click('#deshacer-turno'); await d.waitForTimeout(1000); }
  res.trasDeshacer = { turno: (await d.locator('#dia-2026-12-17 .cm-p >> nth=0').innerText()).replace(/\n+/g, ' | '), aviso: await d.locator('#aviso').innerText(), caja: await d.locator('#siguiente').count() };
  if (!/Deshacer/.test(res.deshacerAviso) || /Eloy Cinco/.test(res.antesDeshacer) || !/Eloy Cinco/.test(res.trasDeshacer.turno) || !/Deshecho/.test(res.trasDeshacer.aviso) || res.trasDeshacer.caja)
    errores.push('deshacerTurno: ' + JSON.stringify([res.deshacerAviso, res.antesDeshacer, res.trasDeshacer]));
  await d.click('#dia-2026-12-16 .cm-p >> nth=0'); await d.waitForTimeout(200);
  // v0.79: «Quitar este turno» pregunta por qué; «Cancelar» deja la página del turno abierta.
  {
    const q = res.quitar = {}, mal = (n, x) => errores.push('quitar ' + n + ': ' + JSON.stringify(x));
    const idQ = (await db.query(`select t.id from turnos.turnos_dia_turnos t where t.fecha = '2026-12-16' and not t.anulado and t.comunidad_id = (select id from turnos.comunidades_turnos where nombre = 'Edificio Sur') order by t.desde limit 1`)).rows[0].id;
    const base = async () => (await db.query(`select t.anulado, w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1`, [idQ])).rows[0];
    const antes = await base(), pila = (antes.nombre || '').split(' ')[0], foto = async (f) => { await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/' + f + '.png' }); };
    const pulsar = async () => { await d.click('#quitar-turno'); await d.waitForSelector('#preg'); }, abrir = async () => { await d.click('#dia-2026-12-16 .cm-p >> nth=0'); await d.waitForSelector('#quitar-turno'); };
    await d.evaluate(() => { window.__pregManual = true; });
    await pulsar(); q.texto = (await d.locator('#preg').innerText()).replace(/\n+/g, ' | '); await foto('m111-quitar');
    q.dice = await d.evaluate(() => /autonomialab\.es dice/.test(document.body.innerText));
    if (!pila || !/¿Por qué quita este turno\?/.test(q.texto) || !q.texto.includes(pila + ' no puede venir') || !/Ese día no hace falta nadie/.test(q.texto) || q.dice) mal('texto', [antes, q]);
    await d.click('#preg-no'); await d.waitForTimeout(300);
    q.cancelar = [await d.locator('#preg').count(), await d.locator('#quitar-turno').count(), JSON.stringify(await base()) === JSON.stringify(antes)];
    if (JSON.stringify(q.cancelar) !== '[0,1,true]') mal('cancelar', q.cancelar);
    // No puede venir: sin cubrir, y ya se puede elegir a otra; «Al final viene» se lo devuelve.
    await pulsar(); await d.click('#preg-persona'); await d.waitForSelector('#esp-suelto'); await d.waitForTimeout(400);
    q.persona = [await base(), await d.locator('#hoja .opciones .op[data-id]').count(), (await d.locator('#esp-suelto').innerText()).replace(/\n+/g, ' | ')]; await foto('m112-no-puede-venir');
    if (q.persona[0].anulado || q.persona[0].nombre !== null || !q.persona[1] || !q.persona[2].includes('Al final viene ' + pila)) mal('persona', q.persona);
    // Ya sin persona: solo se pregunta si se quita.
    await pulsar(); q.sinPersona = (await d.locator('#preg').innerText()).replace(/\n+/g, ' | ');
    if (!/^¿Quitar este turno\?/.test(q.sinPersona) || !/Ese día no se hará/.test(q.sinPersona) || await d.locator('#preg-persona').count() || !(await d.locator('#preg-si').count())) mal('sinPersona', q.sinPersona);
    await d.click('#preg-no'); await d.click('#esp-viene'); await d.waitForTimeout(1200);
    if (JSON.stringify(await base()) !== JSON.stringify(antes)) mal('devuelto', await base());
    // Ese día no hace falta nadie: se quita, «Deshacer» lo deja igual, y se vuelve a quitar para lo que sigue.
    q.filas = [await d.locator('#dia-2026-12-16 .cm-p').count()];
    await abrir(); await pulsar(); await d.click('#preg-dia'); await d.waitForSelector('#deshacer-turno'); await d.waitForTimeout(500);
    q.aviso = (await d.locator('#siguiente').innerText()).replace(/\n+/g, ' | '); q.filas.push(await d.locator('#dia-2026-12-16 .cm-p').count()); q.quitado = (await base()).anulado; await foto('m113-quitado-deshacer');
    const dia = () => d.evaluate(() => { const l = document.querySelector('#vista .mesl').getBoundingClientRect(), x = document.getElementById('dia-2026-12-16').getBoundingClientRect(); return Math.abs(x.top - l.top) < 20; }); const enDia = [await dia()];
    await d.click('#deshacer-turno'); await d.waitForTimeout(1200); q.filas.push(await d.locator('#dia-2026-12-16 .cm-p').count()); enDia.push(await dia());
    if (enDia.join() !== 'true,true') mal('enSuDia', enDia);
    if (!/Turno quitado/.test(q.aviso) || !q.quitado || q.filas[1] !== q.filas[0] - 1 || q.filas[2] !== q.filas[0] || JSON.stringify(await base()) !== JSON.stringify(antes)) mal('deshacer', [q, await base()]);
    await abrir(); await d.waitForTimeout(700); if (await d.locator('#turno-historial-ver').count()) await d.click('#turno-historial-ver');
    q.enSuDia = enDia;
    q.historial = (await d.locator('#turno-historial').innerText()).replace(/\n+/g, ' | ');
    if (!/Volvió a poner el turno/.test(q.historial)) mal('historial', q.historial);
    q.ancho = await d.evaluate(() => document.documentElement.scrollWidth); if (q.ancho > 390) mal('ancho', q.ancho);
    // v0.80: los demás cambios también dejan la lista en el día del turno (y no en hoy).
    const v80 = res.v080 = {}, lejos = () => d.evaluate(() => { document.querySelector('#vista .mesl').scrollTop = 0; }), volver = async () => { await d.click('#turno-cerrar'); await d.waitForTimeout(300); };
    v80.cerrada = await (async () => { await volver(); return (await d.locator('#velo').isVisible()) ? 'sigue abierta' : 'ok'; })();
    await lejos(); await abrir(); await d.waitForTimeout(400); await d.locator('#hoja .opciones .op[data-id]').first().click(); await d.click('#guardar-turno'); await d.waitForSelector('#conf-si'); await d.click('#conf-si'); await d.waitForTimeout(1200);
    v80.otraPersona = [(await base()).nombre !== antes.nombre, await dia()];
    await lejos(); await d.click('#deshacer-turno'); await d.waitForTimeout(1200); v80.deshacer = [(await base()).nombre === antes.nombre, await dia()];
    await lejos(); await abrir(); await pulsar(); await d.click('#preg-persona'); await d.waitForSelector('#esp-suelto'); await d.waitForTimeout(400);
    await d.click('#esp-viene'); await d.waitForTimeout(1200); v80.alFinalViene = [(await base()).nombre === antes.nombre, await dia()];
    await lejos(); await abrir(); await pulsar(); await d.click('#preg-persona'); await d.waitForSelector('#esp-suelto'); await d.waitForTimeout(400); await volver();
    v80.sinCubrir = [(await base()).nombre === null, await dia()]; await foto('m114-lista-en-su-dia');
    if (JSON.stringify(v80) !== '{"cerrada":"ok","otraPersona":[true,true],"deshacer":[true,true],"alFinalViene":[true,true],"sinCubrir":[true,true]}') mal('v080', v80);
    await abrir(); await d.waitForTimeout(300); await d.locator('#hoja .opciones .op[data-id]', { hasText: antes.nombre }).first().click(); await d.click('#guardar-turno'); await d.waitForSelector('#conf-si'); await d.click('#conf-si'); await d.waitForTimeout(1200);
    if ((await base()).nombre !== antes.nombre) mal('v080 vuelta', await base());
    await abrir(); await d.waitForTimeout(300);
    await pulsar(); await d.click('#preg-dia'); await d.waitForTimeout(1200); if (!(await base()).anulado) mal('otraVez', await base());
    await d.evaluate(() => { window.__pregManual = false; const x = document.getElementById('siguiente'); if (x) x.remove(); });
    if (process.env.SOLO_QUITAR) { console.log(JSON.stringify({ quitar: q, v080: v80, errores }, null, 1)); process.exit(errores.length ? 1 : 0); }
  }
  res.dia15y16 = (await d.locator('#dia-2026-12-15').innerText()).replace(/\n+/g, ' | ') + ' // ' + (await d.locator('#dia-2026-12-16').innerText()).replace(/\n+/g, ' | ');
  res.kpis2 = await d.locator('.kpis').count(); res.barraMes = await d.$$eval('.mesl-bloque .hoyl-barra button', (bs) => bs.map((x) => x.innerText + (x.classList.contains('on') ? '*' : '')).join(','));
  await d.screenshot({ path: CAP + '/m7-mes-cambiado.png', fullPage: true });
  // Vacaciones de Ciro el 18: su turno queda sin cubrir.
  // v0.11: las vacaciones, desde Personas → «Vacaciones y ausencias».
  await pestana(d, 'personas'); await d.screenshot({ path: CAP + '/m16-personas.png' });
  // v0.20.13: el teléfono en la ficha de la persona (solo dueño y Administración).
  await d.locator('#vista .f.p', { hasText: 'Bea Dos' }).first().click(); await d.waitForSelector('#hoja input[name=telefono]');
  await d.fill('#hoja input[name=telefono]', '699 000 111'); await d.screenshot({ path: CAP + '/m53-ficha-tel.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(800);
  await d.locator('#vista .f.p', { hasText: 'Bea Dos' }).first().click(); await d.waitForSelector('#hoja input[name=telefono]');
  res.fichaTel = await d.inputValue('#hoja input[name=telefono]');
  if (res.fichaTel !== '699000111') errores.push('fichaTel: ' + res.fichaTel);
  await d.evaluate(() => TurnosUI.cerrarHoja()); await d.waitForTimeout(300);
  // v0.12: las vacaciones, en la pestaña Novedades; avisa de los turnos que deja sin cubrir.
  await d.click((await d.locator('#ir-ausencias').count()) ? '#ir-ausencias' : '#tabs [data-p="novedades"]'); await d.waitForTimeout(500);
  // v0.20: Novedades abre un panel hacia arriba; «Historial de novedades» lleva a la página.
  if (await d.locator('#desplegable').count()) { res.panelNovedadesVacio = (await d.locator('#desplegable').innerText()).replace(/\n+/g, ' | '); await d.click('#historial-novedades'); await d.waitForTimeout(400); }
  res.pestanaNovedades = await d.$eval('#vista .tit h1', (x) => x.innerText.trim());
  await d.click('#nueva-novedad'); await d.waitForTimeout(200);
  await d.selectOption('#vista select[name=persona]', { label: 'Ciro Tres' });
  if (await d.locator('#vista select[name=motivo]').count()) await d.selectOption('#vista select[name=motivo]', 'vacaciones');
  await d.fill('#vista input[name=desde]', '2026-12-18');
  await d.screenshot({ path: CAP + '/m23-nueva-novedad.png' });
  await d.click('#vista button[type=submit]'); await d.waitForTimeout(900);
  res.avisoNovedad = (await d.locator('#hoja').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m24-novedad-aviso.png' });
  await fuera(); await d.waitForTimeout(200);
  // Baja de Dani sin fecha de vuelta, desde el 2 de enero.
  await d.click('#nueva-novedad'); await d.waitForTimeout(200);
  await d.selectOption('#vista select[name=persona]', { label: 'Dani Cuatro' });
  if (await d.locator('#vista select[name=motivo]').count()) await d.selectOption('#vista select[name=motivo]', 'baja'); else await d.click('#vista [data-t="baja"]'); await d.fill('#vista input[name=desde]', '2027-01-02'); await d.check('#vista input[name=sin_fin]');
  await d.screenshot({ path: CAP + '/m25-baja.png' });
  await d.click('#vista button[type=submit]'); await d.waitForTimeout(900);
  res.avisoBaja = await d.locator('#aviso').innerText();
  res.novedades = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m26-novedades.png' });
  // v0.54: «Permiso sin sueldo» y «Falta sin justificar» en el motivo; se guardan y se ven con su nombre.
  if (await d.locator('#nueva-novedad').count()) {
    await d.click('#nueva-novedad'); await d.waitForTimeout(200);
    res.motivosNov = await d.$$eval('#vista select[name=motivo] option', (os) => os.map((o) => o.textContent));
    await d.selectOption('#vista select[name=persona]', { label: 'Eloy Cinco' });
    await d.selectOption('#vista select[name=motivo]', 'falta'); await d.fill('#vista input[name=desde]', '2027-01-05');
    await d.click('#vista button[type=submit]'); await d.waitForTimeout(900);
    await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; TurnosUI.cerrarHoja && TurnosUI.cerrarHoja(); }); await d.waitForTimeout(300);
    res.novedadFalta = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ');
    await d.screenshot({ path: CAP + '/m94-falta.png' });
    if (!res.motivosNov.includes('Permiso sin sueldo') || !res.motivosNov.includes('Falta sin justificar') || !/Falta sin justificar/.test(res.novedadFalta))
      errores.push('novedadGestoria: ' + JSON.stringify(res.motivosNov) + ' | ' + res.novedadFalta.slice(0, 400));
  }
  await pestana(d, 'cuadrante'); await d.waitForSelector('#dia-2026-12-18');
  res.dia18 = (await d.locator('#dia-2026-12-18').innerText()).replace(/\n+/g, ' | ');
  // v0.11: al tocar el turno sin cubrir, primero los libres a esa hora; los ocupados, plegados y con el motivo.
  await d.click('#dia-2026-12-18 .cm-p.x'); await d.waitForTimeout(300);
  res.libres = await d.$$eval('#hoja .opciones .op', (bs) => bs.map((x) => x.innerText.replace(/\n/g, ' · ')).join(' | '));
  // v0.20.10: comunidad de título, «Turno a cambiar» con quién lo tenía y cómo está, y «Cambiar por».
  res.cabeceraTurno = (await d.locator('#hoja').innerText()).split('\n').filter(Boolean).slice(0, 14).join(' | ');
  if (!/Turno a cambiar/i.test(res.cabeceraTurno) || !/Cambiar por/i.test(res.cabeceraTurno) || !/Está de vacaciones/.test(res.cabeceraTurno)) errores.push('cabecera: ' + res.cabeceraTurno);
  // v0.20.9: grupos «Suelen trabajar aquí» / «Otros libres», del más descansado al menos, con la línea del descanso.
  res.descanso = await d.$$eval('#hoja .opciones > *', (bs) => bs.map((x) => x.innerText.replace(/\n/g, ' · ')));
  res.descansoOk = res.descanso.some((x) => /^Suelen trabajar aquí$|^Libres a esa hora$/i.test(x)) && res.descanso.filter((x) => /Antes: (libre|\d+ h( \d+)?) – Después: (libre|\d+ h( \d+)?)/.test(x)).length > 0;
  if (!res.descansoOk) errores.push('descanso: ' + res.descanso.join(' | '));
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m19-libres.png' });
  await d.click('#ver-ocupados'); await d.waitForTimeout(150);
  res.ocupados = await d.$$eval('#hoja .op[data-id]', (bs) => bs.filter((x) => x.closest('[hidden]') === null && !x.closest('.opciones')).map((x) => x.innerText.replace(/\n/g, ' · ')).join(' | '));
  await d.screenshot({ path: CAP + '/m20-ocupados.png' });
  await fuera(); await d.waitForTimeout(200);
  // v0.20.9: un turno de día, con horas de descanso antes y después.
  await d.click('#dia-2026-12-16 .cm-p >> nth=0'); await d.waitForTimeout(300);
  res.descanso16 = await d.$$eval('#hoja .opciones > *', (bs) => bs.map((x) => x.innerText.replace(/\n/g, ' · ')));
  res.tituloLibres = await d.locator('#hoja > .etq, #hoja .etq').allInnerTexts();
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m49-descanso.png' });
  // v0.20.13: al elegir a alguien, «Añadir teléfono» ahí mismo; luego «Llamar» y «WhatsApp» con el mensaje escrito.
  await d.locator('#hoja .op[data-id]', { hasText: 'Ana Uno' }).first().click(); await d.waitForSelector('#avisar #av-anadir');
  await d.click('#av-anadir'); await d.fill('#av-tel', 'mi número');
  await d.click('#av-guardar-tel'); await d.waitForTimeout(400);
  res.telMalo = await d.locator('#avisar .err').innerText();
  await d.fill('#av-tel', '612 34 56 78'); await d.click('#av-guardar-tel'); await d.waitForSelector('#av-wa');
  res.avisar = { llamar: await d.getAttribute('#av-llamar', 'href'), wa: decodeURIComponent(await d.getAttribute('#av-wa', 'href')) };
  await d.locator('#avisar').scrollIntoViewIfNeeded(); await d.screenshot({ path: CAP + '/m52-avisar.png' });
  await d.locator('#hoja .op[data-id]', { hasText: 'Eloy Cinco' }).first().click(); await d.waitForTimeout(200);
  res.avisarOtro = { cajas: await d.locator('#avisar').count(), anadir: await d.locator('#avisar #av-anadir').count() };
  if (res.avisar.llamar !== 'tel:612345678' || !/^https:\/\/wa\.me\/34612345678\?text=Hola Ana, ¿puede hacer el turno del miércoles 16 de diciembre, de 23:00 a 7:00, en Edificio Sur\?$/.test(res.avisar.wa)
    || !/no es válido/.test(res.telMalo) || res.avisarOtro.cajas !== 1 || res.avisarOtro.anadir !== 1) errores.push('avisar: ' + JSON.stringify([res.telMalo, res.avisar, res.avisarOtro]));
  await fuera(); await d.waitForTimeout(200);
  // v0.35: un turno que ya tiene a Ana (con teléfono) lleva «Llamar» y «WhatsApp» debajo de su nombre; uno de Eloy (sin teléfono), no.
  const abrirDe = async (nombre) => { await d.locator('#mes-lista .cm-p, .cm-p', { hasText: nombre }).first().click(); await d.waitForSelector('#hoja .tc-caja'); await d.waitForTimeout(300); };
  await abrirDe('Ana Uno');
  res.puesto = await d.evaluate(() => ({ quien: (document.querySelector('#hoja .tc-quien b') || {}).textContent, hora: (document.querySelector('#hoja .tc-hora') || {}).innerText,
    llamar: (document.getElementById('tc-llamar') || {}).getAttribute ? document.getElementById('tc-llamar').getAttribute('href') : null,
    wa: document.getElementById('tc-wa') ? decodeURIComponent(document.getElementById('tc-wa').getAttribute('href')) : null,
    cabe: [...document.querySelectorAll('#tc-contacto a')].every((x) => x.getBoundingClientRect().right <= 390) }));
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m82-contacto-puesto.png' });
  await fuera(); await d.waitForTimeout(200);
  await abrirDe('Eloy Cinco');
  res.puestoSinTel = await d.locator('#tc-llamar').count();
  await fuera(); await d.waitForTimeout(200);
  if (res.puesto.quien !== 'Ana Uno' || res.puesto.llamar !== 'tel:612345678' || !/^https:\/\/wa\.me\/34612345678\?text=Hola Ana, le escribo por su turno del [a-záéíóú]+ \d+ de [a-z]+, de \d+:\d\d a \d+:\d\d, en .+\.$/.test(res.puesto.wa || '') || !res.puesto.cabe || res.puestoSinTel)
    errores.push('contactoPuesto: ' + JSON.stringify([res.puesto, res.puestoSinTel]));
  // v0.24: «Esperando respuesta». Un turno sin cubrir de hoy en adelante: WhatsApp a Ana → «¿Apunto que espera…?» →
  // sale en ámbar en el mes y en «Pendiente»; «Dijo que no» lo quita; otra vez y «Dijo que sí» la pone en el turno.
  const huecoFuturo = async () => d.evaluate(() => {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
    const xs = Array.from(document.querySelectorAll('.mesl-t.cm-p.x')).filter((x) => (x.closest('.mesl-dia') || {}).id >= 'dia-' + hoy);
    if (!xs.length) return null;
    xs[0].setAttribute('data-prueba', 'hueco'); return xs[0].closest('.mesl-dia').id;
  });
  const elegirComHueco = async () => {
    for (let i = 0; i < 6; i++) {
      const dd = await huecoFuturo(); if (dd) return dd;
      await d.click('#elegir-comunidad'); await d.waitForTimeout(250);
      const filas = d.locator('#elegir-lista .f:not([data-acc])'); const n = await filas.count();
      if (i >= n) { await d.click('.dp-x'); return null; }
      await filas.nth(i).click(); await d.waitForTimeout(350);
    }
    return null;
  };
  const diaHueco = await elegirComHueco();
  if (!diaHueco) errores.push('esperas: no hay huecos de hoy en adelante');
  else {
    const abrirWa = async (nombre) => {
      await d.click('[data-prueba="hueco"]'); await d.waitForTimeout(300);
      await d.locator('#hoja .op[data-id]', { hasText: nombre }).first().click(); await d.waitForSelector('#av-wa');
      await d.evaluate(() => document.getElementById('av-wa').addEventListener('click', (e) => e.preventDefault()));
      await d.click('#av-wa'); await d.waitForSelector('#av-esperando #av-deshacer');
    };
    await abrirWa('Ana Uno');
    res.esperarPregunta = (await d.locator('#av-esperando').innerText()).replace(/\n+/g, ' | ');
    await d.locator('#av-esperando').scrollIntoViewIfNeeded(); await d.screenshot({ path: CAP + '/m59-esperar.png' });
    // «Deshacer» la quita; al volver a tocar WhatsApp se apunta otra vez.
    await d.click('#av-deshacer'); await d.waitForTimeout(700);
    res.deshacer = await d.locator('#av-esperando').count();
    await d.click('#av-wa'); await d.waitForSelector('#av-esperando #av-deshacer');
    if (res.deshacer) errores.push('deshacer: sigue la caja');
    await fuera(); await d.waitForTimeout(600);
    await huecoFuturo();
    res.esperandoMes = await d.evaluate((id) => Array.from(document.querySelectorAll('#' + id + ' .mesl-t.espera')).map((x) => x.innerText.replace(/\n+/g, ' ')), diaHueco);
    await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
    await d.evaluate((id) => document.getElementById(id).scrollIntoView(), diaHueco); await d.screenshot({ path: CAP + '/m60-esperando-mes.png' });
    if (!/Esperando respuesta de Ana/.test(res.esperarPregunta) || !res.esperandoMes.some((x) => /Esperando a Ana/.test(x))) errores.push('esperar: ' + JSON.stringify([res.esperarPregunta, res.esperandoMes]));
    // «Pendiente» en Inicio, y su fila abre el turno con la caja «Esperando respuesta».
    await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(400);
    if (await d.locator('[data-m="pendiente"]').count()) { await d.click('[data-m="pendiente"]'); await d.waitForTimeout(300); }
    res.pendEsperas = (await d.locator('#pend-esperas').count()) ? (await d.locator('#pend-esperas').innerText()).replace(/\n+/g, ' | ') : null;
    await d.screenshot({ path: CAP + '/m61-pendiente-esperando.png' });
    if (!res.pendEsperas || !/Esperando respuesta de Ana/.test(res.pendEsperas) || !/Le preguntó/.test(res.pendEsperas)) errores.push('pendEsperas: ' + res.pendEsperas);
    if (res.pendEsperas) {
      await d.click('#pend-esperas'); await d.waitForSelector('#esperas');
      res.cajaEsperas = (await d.locator('#esperas').innerText()).replace(/\n+/g, ' | ');
      await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m62-caja-esperas.png' });
      if (!/Esperando respuesta/i.test(res.cajaEsperas) || !/Ana dijo que sí/.test(res.cajaEsperas) || !/Dijo que no/.test(res.cajaEsperas) || !/Escribirle otra vez/.test(res.cajaEsperas)) errores.push('cajaEsperas: ' + res.cajaEsperas);
      // «Dijo que no»: la caja desaparece y se puede elegir a otra persona.
      await d.click('#esperas .esp-no'); await d.waitForTimeout(1200);
      res.trasNo = { hoja: await d.locator('#velo').isVisible(), caja: await d.locator('#esperas').count() };
      if (!res.trasNo.hoja || res.trasNo.caja) errores.push('trasNo: ' + JSON.stringify(res.trasNo));
      await fuera(); await d.waitForTimeout(300);
      await huecoFuturo();
      res.trasNoMes = await d.evaluate((id) => document.querySelectorAll('#' + id + ' .mesl-t.espera').length, diaHueco);
      if (res.trasNoMes) errores.push('trasNoMes: sigue en ámbar');
      // Otra vez, y ahora «Dijo que sí»: con la pregunta de siempre, Ana queda en el turno y la espera se cierra.
      await abrirWa('Ana Uno'); await fuera(); await d.waitForTimeout(600);
      await huecoFuturo(); await d.click('[data-prueba="hueco"]'); await d.waitForSelector('#esperas');
      await d.click('#esperas .esp-si'); await d.waitForSelector('#conf-si'); await d.click('#conf-si'); await d.waitForTimeout(1200);
      res.trasSi = await d.evaluate((id) => Array.from(document.querySelectorAll('#' + id + ' .mesl-t')).map((x) => x.innerText.replace(/\n+/g, ' ')), diaHueco);
      await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(400);
      if (await d.locator('[data-m="pendiente"]').count()) { await d.click('[data-m="pendiente"]'); await d.waitForTimeout(300); }
      res.trasSiPend = await d.locator('#pend-esperas').count();
      if (!res.trasSi.some((x) => /Ana Uno/.test(x)) || res.trasSiPend) errores.push('trasSi: ' + JSON.stringify([res.trasSi, res.trasSiPend]));
      await pestana(d, 'cuadrante');
      // v0.77: lo mismo con un turno que todavía tiene alguien (Ana): escribir a otras personas no se lo quita.
      const deAna = async () => { await d.evaluate((id) => { document.querySelectorAll('[data-prueba]').forEach((x) => x.removeAttribute('data-prueba'));
        const x = Array.from(document.querySelectorAll('#' + id + ' .mesl-t')).find((y) => /Ana Uno/.test(y.querySelector('strong').textContent)); if (x) x.setAttribute('data-prueba', 'hueco'); }, diaHueco); };
      const enBase = async () => (await db.query(`select w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1`, [idTurno])).rows[0].nombre;
      const abiertas = async () => Number((await db.query(`select count(*) n from turnos.esperas_turnos where turno_id = $1 and estado = 'esperando'`, [idTurno])).rows[0].n);
      const sinAviso = () => d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
      const escribir = async (i) => {   // elige a la persona i de la lista (con teléfono si no lo tenía) y toca WhatsApp
        const op = d.locator('#hoja .opciones .op[data-id]').nth(i);
        const nom = (await op.innerText()).split('\n')[0].split(' | ')[0].trim();
        await op.click(); await d.waitForSelector('#avisar #av-wa, #avisar #av-anadir');
        if (await d.locator('#av-anadir').count()) { await d.click('#av-anadir'); await d.fill('#av-tel', '61122334' + i); await d.click('#av-guardar-tel'); await d.waitForSelector('#av-wa'); }
        await d.evaluate(() => document.getElementById('av-wa').addEventListener('click', (e) => e.preventDefault()));
        await d.click('#av-wa'); await d.waitForSelector('#av-esperando #av-deshacer'); return nom;
      };
      const abrirAna = async () => { await deAna(); await d.click('[data-prueba="hueco"]'); await d.waitForSelector('#hoja .tc-caja'); await d.waitForTimeout(300); };
      const p77 = res.v077 = {}, mal = (q, x) => errores.push('v077 ' + q + ': ' + JSON.stringify(x));
      const idTurno = (await db.query(`select t.id from turnos.turnos_dia_turnos t join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.fecha = $1 and w.nombre = 'Ana Uno' and not t.anulado order by t.updated_at desc limit 1`, [diaHueco.slice(4)])).rows[0].id;
      await abrirAna(); p77.otro = await escribir(0); const pila = p77.otro.split(' ')[0];
      p77.aviso = (await d.locator('#av-esperando').innerText()).replace(/\n+/g, ' | ');
      if (!/Esperando respuesta de /.test(p77.aviso) || !/sigue siendo de Ana/.test(p77.aviso)) mal('aviso', p77.aviso);
      await d.locator('#av-esperando').scrollIntoViewIfNeeded(); await sinAviso(); await d.screenshot({ path: CAP + '/m106-esperar-puesto.png' });
      await fuera(); await d.waitForTimeout(600); await deAna();
      p77.mes = await d.evaluate(() => { const x = document.querySelector('[data-prueba="hueco"]'); return { t: x.innerText.replace(/\n+/g, ' '), amb: x.classList.contains('espera'), rojo: x.classList.contains('x') }; });
      if (!/Ana Uno/.test(p77.mes.t) || !p77.mes.t.includes('Esperando a ' + pila) || !p77.mes.amb || p77.mes.rojo) mal('mes', p77.mes);
      if (await enBase() !== 'Ana Uno' || await abiertas() !== 1) mal('base', [await enBase(), await abiertas()]);
      await d.evaluate((id) => document.getElementById(id).scrollIntoView(), diaHueco); await sinAviso(); await d.screenshot({ path: CAP + '/m107-esperando-puesto-mes.png' });
      await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(400);
      if (await d.locator('[data-m="pendiente"]').count()) { await d.click('[data-m="pendiente"]'); await d.waitForTimeout(300); }
      p77.pend = (await d.locator('#pend-esperas').count()) ? (await d.locator('#pend-esperas').innerText()).replace(/\n+/g, ' | ') : '';
      if (!p77.pend.includes('Esperando respuesta de ' + pila) || !/Lo tiene Ana/.test(p77.pend)) mal('pendiente', p77.pend);
      else { await sinAviso(); await d.screenshot({ path: CAP + '/m108-pendiente-puesto.png' }); await d.click('#pend-esperas'); }
      await d.waitForSelector('#esperas'); await sinAviso(); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m109-caja-puesto.png' });
      p77.caja = (await d.locator('#esperas').innerText()).replace(/\n+/g, ' | ');
      if (!/sigue siendo de Ana/.test(p77.caja) || !/dijo que sí/.test(p77.caja) || !/Al final viene Ana/.test(p77.caja)) mal('caja', p77.caja);
      // «Al final viene Ana»: se deja de esperar y no cambia nada.
      await d.click('#esp-viene'); await d.waitForTimeout(1200);
      if (await enBase() !== 'Ana Uno' || await abiertas() !== 0) mal('alFinalViene', [await enBase(), await abiertas()]);
      // Dos personas: la primera dice que no y se sigue esperando a la otra; el turno sigue siendo de Ana.
      await abrirAna(); await escribir(0); await d.waitForTimeout(500);
      await d.evaluate(() => { window.TURNOS_VARIAS_PREGUNTAS = true; }); await escribir(1); await d.evaluate(() => { window.TURNOS_VARIAS_PREGUNTAS = false; }); /* v0.91: ya no se puede; quedan esperas de antes */ await fuera(); await d.waitForTimeout(600);
      await abrirAna(); await d.waitForSelector('#esperas');
      await d.locator('#esperas .esp-no').first().click(); await d.waitForTimeout(1200);
      p77.unNo = [await enBase(), await abiertas(), await d.locator('#esperas').count(), await d.locator('#esp-suelto').count()];
      if (JSON.stringify(p77.unNo) !== '["Ana Uno",1,1,0]') mal('unNo', p77.unNo);
      // La última también dice que no: queda sin cubrir, con los libres a la vista y Ana recuperable de un toque.
      await d.locator('#esperas .esp-no').first().click(); await d.waitForSelector('#esp-suelto'); await d.waitForTimeout(500);
      p77.suelto = [await enBase(), await abiertas(), (await d.locator('#esp-suelto').innerText()).replace(/\n+/g, ' | '), await d.locator('#hoja .opciones .op[data-id]').count()];
      if (p77.suelto[0] !== null || p77.suelto[1] !== 0 || !/sin cubrir/i.test(p77.suelto[2]) || !p77.suelto[3]) mal('suelto', p77.suelto);
      await sinAviso(); await d.screenshot({ path: CAP + '/m110-suelto.png' });
      p77.ancho = await d.evaluate(() => document.documentElement.scrollWidth); if (p77.ancho > 390) mal('ancho', p77.ancho);
      await d.click('#esp-viene'); await d.waitForTimeout(1200);
      if (await enBase() !== 'Ana Uno') mal('devuelto', await enBase());
      // «Dijo que sí»: pasa a la otra persona; «Deshacer» se lo devuelve a Ana.
      await abrirAna(); await escribir(0); await fuera(); await d.waitForTimeout(600); await abrirAna(); await d.waitForSelector('#esperas');
      await d.click('#esperas .esp-si'); await d.waitForSelector('#conf-si'); await d.click('#conf-si'); await d.waitForTimeout(1200);
      p77.si = [await enBase(), await abiertas()]; if (p77.si[0] !== p77.otro || p77.si[1] !== 0) mal('si', p77.si);
      await d.locator('#siguiente button', { hasText: 'Deshacer' }).click(); await d.waitForTimeout(1200);
      if (await enBase() !== 'Ana Uno') mal('deshacer', await enBase());
      if (process.env.SOLO_ESPERAS) { console.log(JSON.stringify({ v077: p77, errores }, null, 1)); process.exit(errores.length ? 1 : 0); }
    }
  }
  // v0.10.5: el cuadrante tradicional (tabla por semanas).
  await accion('ver-tradicional'); await d.waitForSelector('.ct');
  res.tradicional = { semanas: await d.locator('.ct .ct-tabla').count(), filas: await d.locator('.ct .ct-tabla').first().locator('tbody tr').count(),
    sin: await d.locator('.ct td.sin').count(), rojo: await d.locator('.ct td.rojo').count(),
    cab: (await d.locator('.ct .ct-tabla').nth(2).locator('thead').innerText()).replace(/\s+/g, ' ') };
  await d.screenshot({ path: CAP + '/m11-tradicional.png' });
  await d.setViewportSize({ width: 844, height: 390 }); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/m12-tradicional-girado.png' });
  await d.setViewportSize({ width: 390, height: 844 });
  await d.click('.ct-cerrar'); res.tradicionalCerrado = !(await d.locator('.ct').count());
  // v0.11 · Borrador: diciembre se preparó después del cambio, así que los conserjes aún no lo ven.
  // v0.22: «Borrador» junto al mes y el botón fino «Enviar a los conserjes de <comunidad>», sin tarjeta amarilla.
  await pestana(d, 'cuadrante'); await d.waitForSelector('#mes-borrador');
  res.estadoAntes = { titulo: (await d.locator('#vista .tit').innerText()).replace(/\n+/g, ' | '), boton: await d.locator('#enviar-mes').innerText(),
    sinTarjeta: !(await d.locator('.estado-mes.borr').count()),
    alto: await d.evaluate(() => Math.round(document.getElementById('enviar-mes').getBoundingClientRect().height)) };
  if (!res.estadoAntes.sinTarjeta || !/Borrador/.test(res.estadoAntes.titulo) || !/^Enviar a los conserjes de /.test(res.estadoAntes.boton)) errores.push('estadoAntes: ' + JSON.stringify(res.estadoAntes));
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m17-borrador.png' });
  // v0.42 · Inicio del dueño «Su equipo»: lo pendiente de cada persona. Sin nadie de Administración, «Para usted».
  await pestana(d, 'cuadrante');
  await d.evaluate(() => { window.TURNOS_INICIO_VIEJO = false; window.TURNOS_EQUIPO_VIEJO = true; }); await d.click('#tabs [data-p="menu"]'); await d.waitForSelector('#eq-adm');
  await d.waitForTimeout(600);
  const leerEq = () => d.evaluate(() => ({ h1: document.querySelector('#vista .tit h1').textContent, hoy: (document.getElementById('eq-hoy') || {}).textContent,
    tarjetas: [...document.querySelectorAll('.eq-per')].map((x) => x.querySelector('.eq-cab').innerText.replace(/\n+/g, ' | ')),
    tareas: [...document.querySelectorAll('#eq-adm .eq-tarea')].map((x) => x.id), cuadros: document.querySelectorAll('#menu-cuadros').length,
    hist: !!document.getElementById('eq-historial') }));
  res.equipoSolo = await leerEq();
  if (res.equipoSolo.h1 !== 'Su equipo' || !/^Hoy:/.test(res.equipoSolo.hoy || '') || !/Para usted/.test(res.equipoSolo.tarjetas[0] || '') || !res.equipoSolo.tareas.length || res.equipoSolo.cuadros || !res.equipoSolo.hist) errores.push('equipoSolo: ' + JSON.stringify(res.equipoSolo));
  // Con una persona de Administración y un Encargado, las tareas van a Administración y el Encargado sale «Al día».
  await d.evaluate(async () => {
    const eq = await window.TurnosBase.llamar('equipo_turnos');
    const adm = eq.roles.find((r) => r.activo && r.permisos.includes('editar_cuadrante')), enc = eq.roles.find((r) => r.activo && r.nombre === 'Encargado');
    await window.TurnosBase.llamar('dar_acceso_turnos', { p: { email: 'maria.prueba@ejemplo.es', rol_id: adm.id, trabajador_id: null, nombre: 'María Prueba' } });
    if (enc) await window.TurnosBase.llamar('dar_acceso_turnos', { p: { email: 'juan.prueba@ejemplo.es', rol_id: enc.id, trabajador_id: null, nombre: 'Juan Prueba' } });
  });
  await pestana(d, 'cuadrante'); await d.click('#tabs [data-p="menu"]'); await d.waitForSelector('#eq-adm'); await d.waitForTimeout(900);
  res.equipo = await leerEq();
  const primeraTarea = res.equipo.tareas[0];
  if (!/María Prueba/.test(res.equipo.tarjetas[0] || '') || !/pendiente/.test(res.equipo.tarjetas[0] || '') || !res.equipo.tarjetas.some((t) => /Juan Prueba.*Al día/.test(t)) || !primeraTarea) errores.push('equipo: ' + JSON.stringify(res.equipo));
  await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m89-su-equipo.png' });
  if (primeraTarea) { await d.click('#' + primeraTarea); await d.waitForTimeout(600); res.equipoAbre = await d.evaluate(() => ({ hoja: !document.getElementById('velo').hidden, titulo: document.querySelector('#vista .tit').innerText.replace(/\n+/g, ' | ') })); if (!res.equipoAbre.hoja && !/Turnos|Diciembre|Enero/.test(res.equipoAbre.titulo)) errores.push('equipoAbre: ' + JSON.stringify(res.equipoAbre)); }
  // v0.43 · «Apuntar una tarea»: el dueño se la apunta a Juan (con fecha de ayer: vencida, en rojo) y otra a María;
  // salen en sus tarjetas; al abrirla se marca hecha (queda en gris) o se anula.
  await d.evaluate(() => window.TurnosUI.cerrarHoja()); await d.waitForTimeout(300);
  await pestana(d, 'cuadrante'); await d.click('#tabs [data-p="menu"]'); await d.waitForSelector('#eq-apuntar'); await d.waitForTimeout(900);
  await d.click('#eq-apuntar'); await d.waitForSelector('#hoja select[name=miembro]');
  res.tareaForm = await d.$$eval('#hoja select[name=miembro] option', (os) => os.map((o) => o.textContent));
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(300);
  res.tareaFalta = await d.locator('#hoja .error').innerText();
  await d.selectOption('#hoja select[name=miembro]', { label: 'Juan Prueba · Encargado' });
  await d.fill('#hoja textarea[name=texto]', 'Revisar las llaves del portal 2');
  await d.screenshot({ path: CAP + '/m90-apuntar-tarea.png' });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(1200);
  await d.click('#eq-apuntar'); await d.waitForSelector('#hoja select[name=miembro]');
  await d.selectOption('#hoja select[name=miembro]', { label: 'María Prueba · Administración' });
  await d.fill('#hoja textarea[name=texto]', 'Llamar a la comunidad por el turno de noche');
  await d.evaluate(() => { const i = document.querySelector('#hoja input[name=para]'); i.min = ''; const x = new Date(); x.setDate(x.getDate() + 2); i.value = x.toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }); });
  await d.click('#hoja button[type=submit]'); await d.waitForTimeout(1200);
  res.tareaEquipo = await leerEq();
  res.tareaEquipo.juan = (await d.locator('.eq-per:has-text("Juan Prueba")').innerText()).replace(/\n+/g, ' | ');
  res.tareaEquipo.maria = (await d.locator('#eq-adm').innerText()).replace(/\n+/g, ' | ');
  if (res.tareaForm.length !== 3 || !/Elija para quién/.test(res.tareaFalta) || !/1 pendiente/.test(res.tareaEquipo.juan) || !/Revisar las llaves.*Sin fecha · la apuntó usted/.test(res.tareaEquipo.juan)
    || !/Llamar a la comunidad.*Para el /.test(res.tareaEquipo.maria) || !/4 pendientes/.test(res.tareaEquipo.maria)) errores.push('tareaEquipo: ' + JSON.stringify({ f: res.tareaForm, e: res.tareaFalta, t: res.tareaEquipo }));
  await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m91-tareas-equipo.png' });
  await d.click('.eq-per:has-text("Juan Prueba") .eq-tarea'); await d.waitForSelector('#tr-hecha');
  await d.screenshot({ path: CAP + '/m92-tarea-hoja.png' });
  await d.click('#tr-hecha'); await d.waitForTimeout(1200);
  res.tareaHecha = (await d.locator('.eq-per:has-text("Juan Prueba")').innerText()).replace(/\n+/g, ' | ');
  res.tareaHechaGris = await d.locator('.eq-per:has-text("Juan Prueba") .eq-tarea.hecha').count();
  await d.click('#eq-adm .eq-tarea >> nth=0'); await d.waitForSelector('#tr-anular'); await d.click('#tr-anular'); await d.waitForTimeout(1500);
  res.tareaAnulada = (await d.locator('#eq-adm').innerText()).replace(/\n+/g, ' | ');
  if (!/Al día/.test(res.tareaHecha) || res.tareaHechaGris !== 1 || /Llamar a la comunidad/.test(res.tareaAnulada) || !/3 pendientes/.test(res.tareaAnulada)) errores.push('tareaCerrar: ' + JSON.stringify({ h: res.tareaHecha, g: res.tareaHechaGris, a: res.tareaAnulada }));
  // v0.56 · «Su equipo» con una tarjeta igual por persona y su estado a la derecha; al tocarla, su página.
  await d.evaluate(() => { window.TURNOS_EQUIPO_VIEJO = false; window.TurnosUI.cerrarHoja(); }); await d.waitForTimeout(300);
  await pestana(d, 'cuadrante'); await d.click('#tabs [data-p="menu"]'); await d.waitForSelector('.eqr'); await d.waitForTimeout(900);
  res.resumenEq = await d.evaluate(() => ({ sec: document.querySelector('.eq-sec h2').textContent, boton: document.getElementById('eq-apuntar').innerText.trim(),
    tarjetas: [...document.querySelectorAll('.eqr')].map((x) => ({ id: x.id, clase: x.className, txt: x.innerText.replace(/\n+/g, ' | ') })),
    dentro: document.querySelectorAll('.eqr .eq-tarea').length, ancho: document.documentElement.scrollWidth }));
  const rq = res.resumenEq, tm = rq.tarjetas.find((t) => /María Prueba/.test(t.txt)), tj = rq.tarjetas.find((t) => /Juan Prueba/.test(t.txt));
  if (rq.sec !== 'Pendientes' || rq.boton !== 'Tarea' || !tm || !tj || rq.tarjetas[0] !== tm || !/\bmal\b/.test(tm.clase) || !/3 \| Urgente/.test(tm.txt) || !/Falta/.test(tm.txt)
    || !/\bok\b/.test(tj.clase) || !/Al día/.test(tj.txt) || rq.tarjetas[rq.tarjetas.length - 1] !== tj || rq.dentro || rq.ancho > 390) errores.push('resumenEq: ' + JSON.stringify(rq));
  await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m95-su-equipo-resumen.png' });
  // v0.56.1 (Carlos: «el 3 montado sobre las letras»): un nombre largo sin espacios no se monta sobre el estado.
  res.resumenLargo = await d.evaluate(() => {
    const c = document.querySelector('.eqr'), b = c.querySelector('.eqr-t b'), viejo = b.textContent;
    b.textContent = 'ventasprueba+administracion';
    const r = { nombre: b.getBoundingClientRect().right, estado: c.querySelector('.eqr-est').getBoundingClientRect().left, desborda: b.scrollWidth > b.clientWidth };
    b.textContent = viejo; return r;
  });
  if (res.resumenLargo.desborda || res.resumenLargo.nombre > res.resumenLargo.estado) errores.push('resumenLargo: ' + JSON.stringify(res.resumenLargo));
  await d.click('#' + tm.id); await d.waitForSelector('#eqp-lista');
  res.eqPersona = await d.evaluate(() => ({ h1: document.querySelector('#vista .tit h1').textContent, rol: document.querySelector('.eqp-rol').textContent, lbl: document.querySelector('.eqp-lbl').textContent,
    filas: document.querySelectorAll('#eqp-lista .eq-tarea').length, boton: document.getElementById('eqp-apuntar').innerText.trim(), inicio: document.querySelector('#tabs [data-p="menu"]').classList.contains('on') }));
  if (res.eqPersona.h1 !== 'María Prueba' || res.eqPersona.lbl !== '3 pendientes' || res.eqPersona.filas !== 3 || res.eqPersona.boton !== 'Apuntar una tarea para María' || !res.eqPersona.inicio) errores.push('eqPersona: ' + JSON.stringify(res.eqPersona));
  await d.screenshot({ path: CAP + '/m96-persona.png' });
  await d.click('#eqp-apuntar'); await d.waitForSelector('#hoja select[name=miembro]');
  res.eqPersonaForm = await d.$eval('#hoja select[name=miembro]', (x) => x.options[x.selectedIndex].textContent);
  if (!/^María Prueba/.test(res.eqPersonaForm)) errores.push('eqPersonaForm: ' + res.eqPersonaForm);
  await d.evaluate(() => window.TurnosUI.cerrarHoja()); await d.waitForTimeout(300);
  await d.click('#eqp-volver'); await d.waitForSelector('.eqr');
  await d.click('#' + tj.id); await d.waitForSelector('.eqp-lbl');
  res.eqJuan = await d.locator('.eqp-lbl').innerText();
  if (!/al día/i.test(res.eqJuan)) errores.push('eqJuan: ' + res.eqJuan);
  await d.goBack(); await d.waitForSelector('.eqr'); res.eqAtras = true;
  await d.evaluate(() => { window.TURNOS_INICIO_VIEJO = true; window.TurnosUI.cerrarHoja(); });
  await d.waitForTimeout(300);
  await pestana(d, 'cuadrante'); await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m29-inicio.png' });
  // v0.21: «Pendiente» en Inicio, y cada fila lleva a lo que toca.
  // v0.26.5: en el Inicio del dueño, «Pendiente» es una tarjeta; al tocarla se abre su pantalla con la lista.
  res.inicioDueno = { tarjeta: (await d.locator('#menu-cuadros [data-m="pendiente"]').count()) ? (await d.locator('#menu-cuadros [data-m="pendiente"]').innerText()).replace(/\n+/g, ' | ') : null,
    primera: await d.$eval('#menu-cuadros', (m) => m.firstChild && m.firstChild.dataset.m), listaEnInicio: await d.locator('#pendiente').count() };
  await d.evaluate(() => window.scrollTo(0, 0));
  await d.screenshot({ path: CAP + '/m68-inicio-dueno.png' });
  if (!res.inicioDueno.tarjeta || !/Pendiente/.test(res.inicioDueno.tarjeta) || res.inicioDueno.primera !== 'pendiente' || res.inicioDueno.listaEnInicio) errores.push('inicioDueno: ' + JSON.stringify(res.inicioDueno));
  // v0.27 · «Horas del mes» del dueño: tarjeta en Inicio, pantalla con comunidades y personas, y descarga para la gestoría.
  res.horasTarjeta = (await d.locator('#menu-cuadros [data-m="horas"]').count()) ? (await d.locator('#menu-cuadros [data-m="horas"]').innerText()).replace(/\n+/g, ' | ') : null;
  if (!res.horasTarjeta || !/Informes del mes/.test(res.horasTarjeta)) errores.push('horasTarjeta: ' + res.horasTarjeta);
  // v0.34: en Inicio, la fecha de hoy arriba (no el nombre y el rol); la tarjeta de Informes con el mismo icono que la barra.
  res.iniFecha = await d.evaluate(() => ({ txt: (document.getElementById('ini-fecha') || {}).textContent, ico: (() => { const a = document.querySelector('#menu-cuadros [data-m="horas"] svg'), b = document.querySelector('[data-sec="horas"] svg, #barra-sec [data-id="horas"] svg'); return a ? a.innerHTML : null; })() }));
  if (!res.iniFecha.txt || !/\d+ de [a-z]+$/.test(res.iniFecha.txt) || /Dueño/i.test(res.iniFecha.txt)) errores.push('iniFecha: ' + JSON.stringify(res.iniFecha));
  else {
    await d.evaluate(() => { window.TURNOS_INFORMES_VIEJOS = true; }); // la pantalla de pestañas de la v0.30 sigue probándose
    await d.click('#menu-cuadros [data-m="horas"]'); await d.waitForSelector('#horas-pestanas, #horas-vacio');
    const leerHoras = () => d.evaluate(() => {
      const n = (t) => parseFloat(String(t).replace(' h', '').replace(/\./g, '').replace(',', '.')) || 0;
      const suma = (sel) => [...document.querySelectorAll(sel + ' .hm-h')].reduce((a, x) => a + n(x.textContent), 0);
      // v0.29.1: sin la línea del total; el total es la suma de las comunidades.
      return { mes: document.getElementById('horas-mes').textContent, total: Math.round(suma('#horas-com') * 10) / 10,
        sinTotal: !document.getElementById('horas-total'), sinNota: ![...document.querySelectorAll('#horas-zona .nota')].some((x) => /Cuenta los turnos/.test(x.textContent)),
        sumaCom: Math.round(suma('#horas-com') * 10) / 10, sumaPer: Math.round(suma('#horas-per') * 10) / 10,
        nCom: document.querySelectorAll('#horas-com .hm-f').length, nPer: document.querySelectorAll('#horas-per .hm-f').length,
        texto: (document.getElementById('horas-total') || {}).innerText || '' };
    });
    res.horas = await leerHoras();
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m70-horas.png' });
    // v0.29: pestañas Comunidades | Personas; abre en Comunidades y la descarga va en Personas.
    const pest = () => d.evaluate(() => ({ com: !document.getElementById('horas-pan-com').hidden, per: !document.getElementById('horas-pan-per').hidden,
      on: (document.querySelector('#horas-pestanas .on') || {}).textContent }));
    res.horasPest = { antes: await pest() };
    await d.click('#horas-tab-per'); res.horasPest.per = await pest();
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m71-horas-personas.png' });
    if (!(res.horasPest.antes.com && !res.horasPest.antes.per && res.horasPest.antes.on === 'Comunidades' && res.horasPest.per.per && !res.horasPest.per.com && res.horasPest.per.on === 'Personas'))
      errores.push('horasPest: ' + JSON.stringify(res.horasPest));
    if (!res.horas.sinTotal || !res.horas.sinNota || !res.horas.total || !res.horas.nCom || !res.horas.nPer || Math.abs(res.horas.sumaCom - res.horas.total) > 0.2 || Math.abs(res.horas.sumaPer - res.horas.total) > 0.2) errores.push('horas: ' + JSON.stringify(res.horas));
    await d.click('#horas-descargar'); await d.waitForTimeout(300);
    res.horasExcel = await d.evaluate(() => { const x = window.TURNOS_ULTIMA_DESCARGA; return x && { nombre: x.nombre, lineas: x.texto.split('\r\n').slice(0, 4), bom: x.texto.charCodeAt(0) === 0xfeff }; });
    if (!res.horasExcel || !res.horasExcel.bom || !/^horas-.*\.csv$/.test(res.horasExcel.nombre) || res.horasExcel.lineas[2] !== 'Comunidad;Horas;Turnos;Sin cubrir') errores.push('horasExcel: ' + JSON.stringify(res.horasExcel));
    // v0.30: pestaña «Servicio»: % cubiertos, mes a mes y sustituciones (la suma por persona = el total).
    await d.click('#horas-tab-ser');
    await d.waitForFunction(() => document.querySelectorAll('#ser-meses .hm-mesf').length || /Sin datos/.test((document.getElementById('ser-meses') || {}).textContent || ''), null, { timeout: 15000 });
    res.servicio = await d.evaluate(() => {
      const num = (t) => parseInt(String(t).replace(/\D+/g, ''), 10) || 0;
      const kpi = document.querySelector('#ser-cubiertos .hm-kpi-n').textContent;
      const on = document.querySelector('#ser-meses .hm-mesf.on .hm-h');
      const tot = document.getElementById('ser-sust-total');
      const porPer = [...document.querySelectorAll('#ser-sust .hm-f small')].reduce((a, x) => a + num(x.textContent), 0);
      return { visible: !document.getElementById('horas-pan-ser').hidden, kpi, mesOn: on && on.textContent, nMeses: document.querySelectorAll('#ser-meses .hm-mesf').length,
        sustTotal: tot ? num(tot.querySelector('b').textContent) : 0, ninguna: !!document.getElementById('ser-sust-ninguna'), porPer,
        barras: document.querySelectorAll('#horas-per .hm-bar i').length, nPer: document.querySelectorAll('#horas-per .hm-f').length };
    });
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m76-servicio.png', fullPage: true });
    { const v = res.servicio;
      if (!(v.visible && /^\d+ %$/.test(v.kpi) && v.mesOn === v.kpi && v.nMeses >= 1 && (v.ninguna ? v.sustTotal === 0 : v.sustTotal > 0 && v.sustTotal === v.porPer) && v.barras === v.nPer))
        errores.push('servicio: ' + JSON.stringify(v)); }
    await d.click('#horas-tab-com');
    // v0.28: informe en PDF de una comunidad (con y sin nombres), leído con pdftotext.
    const leerPdf = async (fich) => {
      const x = await d.evaluate(() => window.TURNOS_ULTIMA_DESCARGA);
      if (!x || !x.base64) return null;
      fs.writeFileSync(CAP + '/' + fich, Buffer.from(x.base64, 'base64'));
      let texto = ''; try { texto = execSync('pdftotext -layout ' + JSON.stringify(CAP + '/' + fich) + ' -', { encoding: 'utf8' }); } catch (e) { texto = 'ERROR ' + e.message; }
      return { nombre: x.nombre, tamano: x.tamano, texto };
    };
    await d.click('#horas-tab-com');
    if (await d.locator('#horas-com .hm-b').count()) {
      const nomCom = await d.locator('#horas-com .hm-b .hm-n b').first().innerText();
      const horasCom = await d.locator('#horas-com .hm-b .hm-h').first().innerText();
      await d.locator('#horas-com .hm-b').first().click(); await d.waitForSelector('#inf-descargar');
      await d.screenshot({ path: CAP + '/m72-informe-hoja.png' });
      await d.evaluate(() => { window.TURNOS_ULTIMA_DESCARGA = null; });
      await d.click('#inf-descargar'); await d.waitForFunction(() => window.TURNOS_ULTIMA_DESCARGA && window.TURNOS_ULTIMA_DESCARGA.base64, null, { timeout: 10000 });
      const con = await leerPdf('m73-informe.pdf');
      const personas = await d.evaluate(() => [...document.querySelectorAll('#horas-per .hm-n b')].map((b) => b.textContent));
      await d.uncheck('#inf-nombres');
      await d.evaluate(() => { window.TURNOS_ULTIMA_DESCARGA = null; });
      await d.click('#inf-descargar'); await d.waitForFunction(() => window.TURNOS_ULTIMA_DESCARGA && window.TURNOS_ULTIMA_DESCARGA.base64, null, { timeout: 10000 });
      const sin = await leerPdf('m74-informe-sin-nombres.pdf');
      await d.check('#inf-nombres');
      res.informe = { nomCom, horasCom, nombre: con && con.nombre, tamano: con && con.tamano,
        tieneCom: !!con && con.texto.includes(nomCom), tieneHoras: !!con && con.texto.includes(horasCom), tienePct: !!con && /\d+ %/.test(con.texto),
        tieneNombre: !!con && personas.some((p) => con.texto.includes(p)), sinNombres: !!sin && !personas.some((p) => sin.texto.includes(p)) && sin.texto.includes('Cubierto'),
        paginas: con ? (con.texto.match(/Página \d+ de (\d+)/) || [])[1] : null };
      if (!con || !/^informe-.*\.pdf$/.test(con.nombre) || !res.informe.tieneCom || !res.informe.tieneHoras || !res.informe.tienePct || !res.informe.tieneNombre || !res.informe.sinNombres)
        errores.push('informe: ' + JSON.stringify(res.informe) + ' ' + (con ? con.texto.slice(0, 600) : ''));
      try { execSync('pdftoppm -png -r 70 ' + JSON.stringify(CAP + '/m73-informe.pdf') + ' ' + JSON.stringify(CAP + '/m73-informe')); } catch (e) { /* sin pdftoppm, sin imagen */ }
      await d.evaluate(() => TurnosUI.cerrarHoja()); await d.waitForTimeout(200);
      // Con logo (el icono de la app) y muchos turnos, para ver el logo y el paso de página.
      const b64 = await d.evaluate(async () => {
        const filas = []; for (let i = 1; i <= 31; i++) for (const hh of ['7:00 – 15:00', '15:00 – 23:00', '23:00 – 7:00']) filas.push({ dia: 'Día ' + i, horario: hh, persona: i === 9 && hh[0] === '1' ? null : 'Persona ' + ((i * 3 + hh.length) % 7 + 1) });
        const by = await TurnosPDF.informe({ empresa: 'Conserjería de Ejemplo', color: '#0E3A5F', logo: '/icons/icono-512.png', comunidad: 'Comunidad Jardines del Río, portales 1 a 4', mes: 'Enero 2027', mesMin: 'enero de 2027',
          cubiertos: 92, total: 93, sinCubrir: 1, horas: '744 h', conNombres: true, filas, previstos: '', hecho: 'Datos del cuadrante a 21/12/2026 · Turnos de autonomIA Lab' });
        let b = ''; for (let i = 0; i < by.length; i++) b += String.fromCharCode(by[i]); return btoa(b);
      });
      fs.writeFileSync(CAP + '/m75-informe-logo.pdf', Buffer.from(b64, 'base64'));
      let t2 = ''; try { t2 = execSync('pdftotext -layout ' + JSON.stringify(CAP + '/m75-informe-logo.pdf') + ' -', { encoding: 'utf8' }); } catch (e) { t2 = 'ERROR ' + e.message; }
      res.informeLogo = { paginas: (t2.match(/Página 1 de (\d+)/) || [])[1], pct: (t2.match(/9\d %/) || [])[0], tildes: t2.includes('Jardines del Río') };
      if (!(+res.informeLogo.paginas >= 2) || res.informeLogo.pct !== '99 %' || !res.informeLogo.tildes) errores.push('informeLogo: ' + JSON.stringify(res.informeLogo));
      try { execSync('pdftoppm -png -r 70 ' + JSON.stringify(CAP + '/m75-informe-logo.pdf') + ' ' + JSON.stringify(CAP + '/m75-informe-logo')); } catch (e) { /* */ }
    } else errores.push('informe: sin comunidades que tocar');
    await d.click('#horas-adelante'); await d.waitForSelector('#horas-pestanas, #horas-vacio'); await d.waitForTimeout(300);
    res.horasSiguiente = await leerHoras();
    if (res.horasSiguiente.mes === res.horas.mes) errores.push('horasSiguiente: ' + JSON.stringify(res.horasSiguiente));
    await d.click('#horas-atras'); await d.waitForSelector('#horas-pestanas, #horas-vacio');
    await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  }
  // v0.32 · «Informes del mes» con la barra «Informes · Mes · Comunidad».
  if (await d.locator('#menu-cuadros [data-m="horas"]').count()) {
    await d.evaluate(() => { window.TURNOS_INFORMES_VIEJOS = false; });
    await d.click('#menu-cuadros [data-m="horas"]'); await d.waitForSelector('#inf-kpi, #horas-vacio');
    const barraI = await d.$$eval('#tabs button', (b) => b.map((x) => x.dataset.p + (x.classList.contains('on') ? '*' : '')).join(','));
    const leerRes = () => d.evaluate(() => {
      const n = (t) => parseFloat(String(t).replace(/[^\d,]/g, '').replace(',', '.')) || 0;
      return { titulo: document.querySelector('#vista .tit').innerText.replace(/\n+/g, ' | '), kpi: (document.querySelector('#inf-kpi .hm-kpi-n') || {}).textContent,
        cifras: [...document.querySelectorAll('#inf-kpi .inf-cifras b')].map((b) => b.textContent),
        coms: [...document.querySelectorAll('#horas-com .hm-b')].map((b) => ({ id: b.id, pct: b.querySelector('.hm-h').textContent, horas: n((b.querySelector('small') || {}).textContent) })),
        meses: document.querySelectorAll('#ser-meses .hm-mesf').length, comHoja: (document.getElementById('inf-f-com') || {}).textContent,
        comEnHoja: !!document.querySelector('.inf-pest + .inf-com-fila #inf-f-com'), sin: (document.getElementById('inf-sin') || {}).textContent,
        orden: (() => { const p = [...document.querySelectorAll('#horas-com .hm-b .hm-h')].map((x) => parseInt(x.textContent, 10)).filter((x) => !isNaN(x)); return p.every((v, i) => !i || p[i - 1] <= v); })() };
    });
    await d.waitForTimeout(600);
    const resumen = await leerRes();
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m78-informes-resumen.png' });
    // Lista de informes y de meses desde la barra.
    // v0.34: el tipo de informe en pestañas a la vista; arriba solo comunidad y mes.
    const tipos = await d.$$eval('#inf-pest [data-inf-tab]', (b) => b.map((x) => x.dataset.infTab));
    const pestanas = await d.evaluate(() => ({ nombres: [...document.querySelectorAll('#inf-pest button')].map((b) => b.textContent), on: (document.querySelector('#inf-pest .on') || {}).textContent,
      sinTipoArriba: !document.getElementById('inf-f-tipo'), cabe: [...document.querySelectorAll('#inf-pest button')].every((b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= 390) }));
    await d.screenshot({ path: CAP + '/m79-informes-pestanas.png' });
    await d.click('#inf-f-mes'); await d.waitForTimeout(250);
    const nMeses = await d.locator('#elegir-lista [data-mes]').count(), mesOn = await d.$eval('#elegir-lista .f.on', (x) => x.dataset.mes);
    await d.click('#desplegable', { position: { x: 30, y: 40 } }); await d.waitForTimeout(200);
    // Una comunidad: su informe en la misma pantalla.
    await d.evaluate(() => { navigator.canShare = () => true; }); // como en un móvil que deja compartir
    await d.click('#inf-f-com'); await d.waitForTimeout(250);
    const nComLista = await d.locator('#elegir-lista [data-id]').count();
    await d.locator('#elegir-lista [data-id]:not([data-id=""])').first().click(); await d.waitForSelector('#inf-detalle'); await d.waitForTimeout(400);
    const comInf = await d.evaluate(() => ({ titulo: document.querySelector('#vista .tit h1').textContent, acc: [...document.querySelectorAll('.inf-acc .btn')].map((b) => b.id),
      kpi: (document.querySelector('#inf-linea b') || {}).textContent, filas: document.querySelectorAll('#inf-detalle .inf-df').length,
      linea: (document.getElementById('inf-linea') || {}).textContent, sinTarjeta: !document.getElementById('inf-kpi') && !document.getElementById('ser-meses'),
      primero: (document.querySelector('#horas-zona > *') || {}).className,
      turnos: parseInt(((document.getElementById('inf-linea') || {}).textContent || '').replace(/^.*?h\s*/, ''), 10) }));
    comInf.mismaLinea = await d.evaluate(() => { const b = [...document.querySelectorAll('.inf-acc .btn')].map((x) => x.getBoundingClientRect()); return b.length === 2 && Math.abs(b[0].top - b[1].top) < 2 && b[1].right <= 390 && [...document.querySelectorAll('.inf-acc .btn')].every((x) => x.scrollWidth <= x.clientWidth + 1); });
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m80-informe-comunidad.png' });
    await d.click('#inf-descargar'); await d.waitForTimeout(1200);
    const pdf = await d.evaluate(() => { const x = window.TURNOS_ULTIMA_DESCARGA; return x && { nombre: x.nombre, tamano: x.tamano }; });
    await d.click('#inf-nombres'); await d.waitForTimeout(200);
    const sinNombres = await d.$$eval('#inf-detalle .inf-df:not(.x) b', (b) => b.every((x) => x.textContent === 'Cubierto'));
    await d.click('#inf-nombres'); await d.waitForTimeout(200);
    // Horas por persona: la comunidad se apaga.
    await d.click('#inf-pest [data-inf-tab="personas"]'); await d.waitForSelector('#horas-per');
    const per = await d.evaluate(() => ({ titulo: document.querySelector('#inf-pest .on').textContent, apagada: !document.getElementById('inf-f-com'),
      n: document.querySelectorAll('#horas-per .hm-f').length, barras: document.querySelectorAll('#horas-per .hm-bar i').length, excel: !!document.getElementById('horas-descargar'), ir: !!document.getElementById('horas-ir-gestoria') }));
    // v0.57: el enlace pequeño lleva a Gestoría.
    await d.click('#horas-ir-gestoria'); await d.waitForSelector('#ges-res'); per.irGes = await d.evaluate(() => document.querySelector('#inf-pest .on').textContent);
    await d.click('#inf-pest [data-inf-tab="personas"]'); await d.waitForSelector('#horas-per');
    // v0.58: al tocar una persona, su página con la tabla día a día; el total = sus horas en la lista y = la suma de las filas.
    const hpLista = await d.evaluate(() => { const f = document.querySelector('#horas-per .hm-f[data-per]'); return f && { id: f.getAttribute('data-per'), nombre: f.querySelector('b').textContent, horas: f.querySelector('.hm-h').textContent, turnos: f.querySelector('small').textContent }; });
    await d.click('#horas-per .hm-f[data-per="' + hpLista.id + '"]'); await d.waitForSelector('#hp-tabla');
    per.hp = await d.evaluate(() => {
      const num = (t) => parseFloat(String(t).replace(/[^\d,]/g, '').replace(',', '.')) || 0;
      const filas = [...document.querySelectorAll('#hp-tabla .hp-f:not(.hp-cab):not(.hp-tot)')];
      return { h1: document.querySelector('.eqp-tit h1').textContent, total: document.querySelector('#hp-total .hp-h').textContent, res: document.querySelector('#hp-res b').textContent,
        n: filas.length, suma: Math.round(filas.reduce((a, f) => a + num(f.querySelector('.hp-h').textContent), 0) * 10) / 10,
        primera: filas[0] && filas[0].innerText, ancho: document.documentElement.scrollWidth, sinSalir: filas.every((f) => f.getBoundingClientRect().right <= 391) };
    });
    per.hp.lista = hpLista;
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m97-horas-persona.png' });
    await d.goBack(); await d.waitForSelector('#horas-per'); per.hp.atras = await d.evaluate(() => document.querySelector('#inf-pest .on').textContent);
    if (!(per.hp.h1 === hpLista.nombre && per.hp.total === hpLista.horas && per.hp.res === hpLista.horas && per.hp.n === parseInt(hpLista.turnos, 10)
      && Math.abs(per.hp.suma - (parseFloat(hpLista.horas.replace(/[^\d,]/g, '').replace(',', '.')) || 0)) < 0.11 && per.hp.ancho <= 390 && per.hp.sinSalir && per.hp.atras === 'Horas'))
      errores.push('horasPersona: ' + JSON.stringify(per.hp));
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m81-informes-personas.png' });
    // Sustituciones de la comunidad elegida.
    await d.click('#inf-pest [data-inf-tab="sust"]'); await d.waitForSelector('#ser-sust');
    const sust = await d.evaluate(() => ({ titulo: document.querySelector('#inf-pest .on').textContent, etq: document.querySelector('#horas-zona .etq').textContent, ok: !!document.querySelector('#ser-sust-total, #ser-sust-ninguna') }));
    // v0.38 · Gestoría: Excel de verdad con tres hojas.
    await d.click('#inf-pest [data-inf-tab="gestoria"]'); await d.waitForSelector('#ges-res');
    const ges = await d.evaluate(() => ({ titulo: document.querySelector('#inf-pest .on').textContent, sinCom: !document.getElementById('inf-f-com'),
      acc: [...document.querySelectorAll('.inf-acc .btn')].map((b) => b.id), res: [...document.querySelectorAll('#ges-res .hm-f')].map((x) => x.textContent),
      inc: document.querySelectorAll('#ges-inc .hm-f').length, cabe: [...document.querySelectorAll('#inf-pest button')].every((b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= 390) }));
    await d.evaluate(() => window.scrollTo(0, 0)); await d.screenshot({ path: CAP + '/m83-gestoria.png' });
    await d.evaluate(() => { window.TURNOS_ULTIMA_DESCARGA = null; });
    await d.click('#ges-descargar'); await d.waitForFunction(() => window.TURNOS_ULTIMA_DESCARGA && window.TURNOS_ULTIMA_DESCARGA.base64, null, { timeout: 10000 });
    const xl = await d.evaluate(() => window.TURNOS_ULTIMA_DESCARGA);
    ges.nombre = xl.nombre;
    fs.writeFileSync(CAP + '/gestoria.xlsx', Buffer.from(xl.base64, 'base64'));
    try {
      ges.libro = JSON.parse(execSync('python3 -I -c ' + JSON.stringify("import openpyxl,json,sys; wb=openpyxl.load_workbook(sys.argv[1]); print(json.dumps({ws.title:[[c for c in r] for r in ws.iter_rows(values_only=True)] for ws in wb.worksheets}, default=str))") + ' ' + CAP + '/gestoria.xlsx').toString());
    } catch (e) { ges.libro = null; errores.push('gestoria: el Excel no se abre: ' + e.message); }
    if (ges.libro) {
      const L = ges.libro, hp = L['Horas por persona'] || [], hc = L['Horas por comunidad'] || [], hi = L['Incidencias'] || [];
      const totP = hp.find((r) => r[0] === 'Total') || [], totC = hc.find((r) => r[0] === 'Total') || [];
      const filasP = hp.slice(4).filter((r) => r[0] && r[0] !== 'Total' && typeof r[3] === 'number');
      const suma = Math.round(filasP.reduce((s, r) => s + r[3], 0) * 10) / 10;
      ges.chequeo = { hojas: Object.keys(L), cab: hp[3], totP, totC, suma, nInc: hi.slice(4).filter((r) => r[1]).length };
      if (Object.keys(L).join() !== 'Horas por persona,Incidencias,Horas por comunidad' || (hp[3] || []).join() !== 'Persona,Turnos,Días trabajados,Horas totales,Horas de noche,Horas en domingo o festivo'
        || !/no son horas fichadas/.test((hp[1] || [])[0] || '') || Math.abs(suma - totP[3]) > 0.2 || Math.abs(totP[3] - totC[2]) > 0.2 || totP[1] !== totC[1] || !(totP[4] <= totP[3]) || !(totP[5] <= totP[3])
        || ges.chequeo.nInc !== ges.inc || hi.some((r) => r.some((c) => /enfermedad|diagn/i.test(String(c)))))
        errores.push('gestoria libro: ' + JSON.stringify(ges.chequeo));
    }
    // El 1 de enero festivo: la parte de la noche del 31 que cae en el 1 cuenta como festivo.
    if (ges.libro) {
      const neg = (await db.query(`select id from comun.negocios where slug = 'prueba'`)).rows[0].id;
      // Un turno del 31 de 23:00 a 7:00 (se deja como estaba al final).
      const t31 = (await db.query(`select id, desde, hasta, trabajador_id from turnos.turnos_dia_turnos where negocio_id = $1 and fecha = '2026-12-31' and not anulado order by id limit 1`, [neg])).rows[0];
      const quien = (await db.query(`select id from turnos.trabajadores_turnos where negocio_id = $1 order by id limit 1`, [neg])).rows[0].id;
      await db.query(`update turnos.turnos_dia_turnos set desde = '23:00', hasta = '07:00', trabajador_id = $2 where id = $1`, [t31.id, quien]);
      const leerTotal = async (nombre) => {
        await d.reload(); await d.waitForTimeout(2500);
        if (await d.locator('#tabs button[data-p="menu"]').count()) { await d.click('#tabs button[data-p="menu"]'); await d.waitForTimeout(500); }
        await d.click('#menu-cuadros [data-m="horas"]'); await d.waitForSelector('#inf-pest');
        await d.click('#inf-pest [data-inf-tab="gestoria"]'); await d.waitForSelector('#ges-res');
        await d.evaluate(() => { window.TURNOS_ULTIMA_DESCARGA = null; });
        await d.click('#ges-descargar'); await d.waitForFunction(() => window.TURNOS_ULTIMA_DESCARGA && window.TURNOS_ULTIMA_DESCARGA.base64, null, { timeout: 10000 });
        fs.writeFileSync(CAP + '/' + nombre, Buffer.from((await d.evaluate(() => window.TURNOS_ULTIMA_DESCARGA)).base64, 'base64'));
        const L2 = JSON.parse(execSync('python3 -I -c ' + JSON.stringify("import openpyxl,json,sys; wb=openpyxl.load_workbook(sys.argv[1]); print(json.dumps([r for r in wb.worksheets[0].iter_rows(values_only=True)], default=str))") + ' ' + CAP + '/' + nombre).toString());
        return (L2.find((r) => r[0] === 'Total') || [])[5];
      };
      const t1 = await leerTotal('gestoria-sin-1ene.xlsx');
      await db.query(`insert into turnos.festivos_turnos (negocio_id, fecha, nombre) values ($1, '2027-01-01', 'Año Nuevo') on conflict do nothing`, [neg]);
      const t2 = await leerTotal('gestoria-con-1ene.xlsx');
      ges.anoNuevo = { antes: t1, despues: t2, esperado: 7 };
      if (Math.abs((t2 - t1) - 7) > 0.2) errores.push('gestoria 1 de enero: ' + JSON.stringify(ges.anoNuevo));
      await db.query(`delete from turnos.festivos_turnos where negocio_id = $1 and fecha = '2027-01-01'`, [neg]);
      await db.query(`update turnos.turnos_dia_turnos set desde = $2, hasta = $3, trabajador_id = $4 where id = $1`, [t31.id, t31.desde, t31.hasta, t31.trabajador_id]);
      await d.reload(); await d.waitForTimeout(2500);
      if (await d.locator('#tabs button[data-p="menu"]').count()) { await d.click('#tabs button[data-p="menu"]'); await d.waitForTimeout(500); }
      await d.click('#menu-cuadros [data-m="horas"]'); await d.waitForSelector('#inf-pest');
      await d.click('#inf-pest [data-inf-tab="gestoria"]'); await d.waitForSelector('#ges-res');
    }
    if (ges.titulo !== 'Gestoría' || !ges.sinCom || !ges.acc.includes('ges-descargar') || ges.res.length !== 4 || !ges.cabe || !/^gestoria-[a-z]+-\d{4}\.xlsx$/.test(ges.nombre)) errores.push('gestoria: ' + JSON.stringify(Object.assign({}, ges, { libro: undefined })));
    res.gestoria = Object.assign({}, ges, { libro: undefined });
    // Otro mes desde la barra.
    await d.click('#inf-f-mes'); await d.waitForTimeout(250); await d.$eval('#elegir-lista .f.on', (x) => x.nextElementSibling.click()); await d.waitForTimeout(900);
    const otroMes = await d.$eval('#inf-f-mes', (x) => x.textContent);
    res.informes = { barraI, resumen, tipos, pestanas, nMeses, mesOn, nComLista, comInf, pdf, sinNombres, per, sust, otroMes };
    const sumaPct = resumen.coms.length;
    if (!/^menu,cuadrante,novedades,personas,horas\*$/.test(barraI) || !/^Informes \| /i.test(resumen.titulo) || /Todas las comunidades/i.test(resumen.titulo) || !/Todas las comunidades/.test(resumen.comHoja || '') || !resumen.comEnHoja || /Informe de servicio/.test(resumen.titulo) || !/^\d+ %$/.test(resumen.kpi || '') || resumen.cifras.length !== 0 || !/^(\d+ turnos? sin cubrir|Todo cubierto)$/.test(resumen.sin || '') || !resumen.orden || !sumaPct || resumen.meses < 1
      || tipos.join() !== 'resumen,personas,sust,gestoria' || nMeses !== 15 || !mesOn || nComLista < 2
      || comInf.acc.join() !== 'inf-compartir,inf-descargar' || !comInf.mismaLinea || !comInf.sinTarjeta || !/inf-op1/.test(comInf.primero) || !/^\d+ %[\d,]+ h\d+ turnos?\d+ sin cubrir$/.test(comInf.linea) || !/^\d+ %$/.test(comInf.kpi) || comInf.filas !== comInf.turnos || !pdf || !/^informe-.*\.pdf$/.test(pdf.nombre) || !sinNombres
      || per.titulo !== 'Horas' || pestanas.on !== 'Servicio' || !pestanas.sinTipoArriba || !pestanas.cabe || !per.apagada || !per.n || per.barras !== per.n || per.excel || !per.ir || per.irGes !== 'Gestoría'
      || resumen.titulo.indexOf(String(new Date().getFullYear())) >= 0 || sust.titulo !== 'Sustituciones' || /Todas/.test(sust.etq) || !sust.ok || otroMes === resumen.titulo.split(' | ')[1])
      errores.push('informes: ' + JSON.stringify(res.informes));
    await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  }
  await d.click('[data-m="pendiente"]'); await d.waitForSelector('#pendiente');
  res.pantallaPend = { titulo: (await d.locator('#vista .tit').innerText()).replace(/\n+/g, ' | '), caja: await d.locator('#pendiente.pend-caja').count() };
  await d.screenshot({ path: CAP + '/m69-pendiente-pantalla.png' });
  if (!/Pendiente/.test(res.pantallaPend.titulo) || !res.pantallaPend.caja) errores.push('pantallaPend: ' + JSON.stringify(res.pantallaPend));
  res.pendiente = await d.$$eval('#pendiente .pend-f', (bs) => bs.map((b) => b.id + ': ' + b.innerText.replace(/\n/g, ' · ')));
  if (!res.pendiente.length) errores.push('pendiente: ' + JSON.stringify(res.pendiente));
  const filaP = (await d.locator('#pend-huecos').count()) ? '#pend-huecos' : (await d.locator('#pend-enviar-1').count()) ? '#pend-enviar-1' : '#pendiente .pend-f';
  await d.locator(filaP).first().click(); await d.waitForTimeout(500);
  res.pendienteAbre = { fila: filaP, hoja: await d.locator('#velo').isVisible(), barra: await d.$$eval('#tabs button.on', (b) => b.map((x) => x.dataset.p).join(',')) };
  await d.screenshot({ path: CAP + '/m56-pendiente-abre.png' });
  if (filaP === '#pend-huecos' ? !res.pendienteAbre.hoja : res.pendienteAbre.barra.indexOf('cuadrante') < 0) errores.push('pendienteAbre: ' + JSON.stringify(res.pendienteAbre));
  await d.evaluate(() => TurnosUI.cerrarHoja()); await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  // v0.15 · en Inicio solo la casita; dentro de Turnos, «Inicio · Mes · Novedades · Comunidades».
  const barra = () => d.$$eval('#tabs button', (b) => b.map((x) => x.dataset.p + (x.classList.contains('on') ? '*' : '')).join(','));
  res.barraInicio = await barra();
  // v0.39 · la barra es la misma en Inicio que en las demás, con «Inicio» resaltado.
  if (!/^menu\*,cuadrante,novedades,personas(,horas)?$/.test(res.barraInicio)) errores.push('barraInicio: ' + res.barraInicio);
  if (await d.locator('#menu-cuadros [data-m="pendiente"]').count()) {
    await d.click('#menu-cuadros [data-m="pendiente"]'); await d.waitForTimeout(400); res.barraPendiente = await barra();
    if (res.barraPendiente !== res.barraInicio) errores.push('barraPendiente: ' + res.barraPendiente);
    await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  }
  res.barraTam = await d.$$eval('#tabs button', (b) => b.map((x) => { const r = x.querySelector('svg').getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }).join(','));
  await d.click('#menu-cuadros [data-m="cuadrante"]'); await d.waitForTimeout(500); res.barraTurnos = await barra();
  // v0.40 · «Datos» en la barra, con las pestañas Personas | Comunidades.
  await d.click('#tabs [data-p="personas"]'); await d.waitForSelector('#datos-pest');
  res.datos = { boton: await d.$eval('#tabs [data-p="personas"]', (b) => b.innerText.trim()), pest: await d.$$eval('#datos-pest button', (b) => b.map((x) => x.innerText + (x.classList.contains('on') ? '*' : '')).join(',')),
    titulo: await d.$eval('#vista .tit', (x) => x.innerText.replace(/\n+/g, ' | ')) };
  await d.screenshot({ path: CAP + '/m84-datos-personas.png' });
  await d.click('#datos-pest [data-datos-tab="clientes"]'); await d.waitForTimeout(400);
  res.datos.com = { pest: await d.$$eval('#datos-pest button', (b) => b.map((x) => x.innerText + (x.classList.contains('on') ? '*' : '')).join(',')), barra: await barra(), titulo: await d.$eval('#vista .tit h1', (x) => x.innerText) };
  await d.screenshot({ path: CAP + '/m85-datos-comunidades.png' });
  // v0.40.1 · la línea de cada comunidad cuenta sus turnos de siempre (antes salía «Sin horario fijo»).
  res.resumenCom = await d.$$eval('#vista .cl i', (b) => b.map((x) => x.innerText.trim()));
  if (!res.resumenCom.length || res.resumenCom.some((t) => /horario fijo/.test(t)) || !res.resumenCom.some((t) => /^\d+ turnos? de siempre( · \d+ personas?)?$/.test(t))) errores.push('resumenCom: ' + JSON.stringify(res.resumenCom));
  await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(400); await d.click('#tabs [data-p="personas"]'); await d.waitForTimeout(400);
  res.datos.recuerda = await d.$eval('#vista .tit h1', (x) => x.innerText);
  if (res.datos.boton !== 'Datos' || res.datos.pest !== 'Personas*,Comunidades' || res.datos.com.pest !== 'Personas,Comunidades*' || !/personas\*/.test(res.datos.com.barra) || res.datos.com.titulo !== 'Comunidades' || res.datos.recuerda !== 'Comunidades') errores.push('datos: ' + JSON.stringify(res.datos));
  await d.click('#datos-pest [data-datos-tab="personas"]'); await d.waitForTimeout(300); await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(400);
  res.barraTamTurnos = await d.$$eval('#tabs button', (b) => b.map((x) => { const r = x.querySelector('svg').getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }).join(','));
  if (res.barraTam !== res.barraTamTurnos) errores.push('barraTam: ' + res.barraTam + ' / ' + res.barraTamTurnos);
  // v0.32 · en Turnos, primero «Mes» y después «Comunidad».
  if (!/^menu,cuadrante\*,novedades,personas(,horas)?$/.test(res.barraTurnos) || (await d.locator('#vista .tit button').count()) || (await d.locator('#vista .tit #mes-comunidad').count()) !== 1 || (await d.locator('#mes-fila #elegir-comunidad').count()) !== 1 || (await d.locator('#mes-fila #elegir-mes').count()) !== 1) errores.push('barraTurnos (v0.65: cabecera sin botones y fila Comunidad · Mes): ' + res.barraTurnos);
  // v0.15.2 · en Turnos: «Inicio · Comunidad · Mes · Novedades», sin la barra gris de la derecha ni flechas.
  res.siempreArriba = await d.locator('#mes-arriba #turnos-siempre:visible').count();
  res.turnosSinBarraGris = !(await d.locator('#vista .hoyl-barra').count()) && !(await d.locator('#vista button[aria-label="Mes siguiente"]').count());
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m32-barra-turnos.png' });
  // v0.20.8 · arriba del mes, un panel compacto con el aviso y «Turnos de siempre» | «Cuadrante».
  res.panelMes = await d.evaluate(() => { const p = document.getElementById('mes-panel'); if (!p) return null; const r = p.getBoundingClientRect(); return { texto: p.innerText.replace(/\n+/g, ' | '), alto: Math.round(r.height), botones: [...p.querySelectorAll('.mp-b')].map((b) => b.id) }; });
  await d.screenshot({ path: CAP + '/m45-panel-mes.png' });
  if (await d.locator('#mes-panel #ver-tradicional').count()) { await d.click('#mes-panel #ver-tradicional'); await d.waitForTimeout(300); res.panelCuadrante = await d.locator('.ct .ct-tabla').count(); await d.screenshot({ path: CAP + '/m46-panel-cuadrante.png' }); await d.evaluate(() => { const x = document.querySelector('.ct-cerrar, .ct [aria-label="Cerrar"], .ct .volver'); if (x) x.click(); }); await d.waitForTimeout(300); }
  // v0.31 · los días anteriores a hoy en gris; hoy y los que vienen, no.
  res.pasados = await d.evaluate(() => { const hoy = new Date(); const k = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    const dias = [...document.querySelectorAll('#vista .mesl-dia')]; const mal = dias.filter((x) => x.classList.contains('pasado') !== (x.id.slice(4) < k)).map((x) => x.id);
    const p = dias.find((x) => x.classList.contains('pasado')); const f = dias.find((x) => !x.classList.contains('pasado'));
    const col = (x) => x && x.querySelector('strong') ? getComputedStyle(x.querySelector('strong')).color : null;
    return { dias: dias.length, pasados: dias.filter((x) => x.classList.contains('pasado')).length, mal, colorPasado: col(p), colorFuturo: col(f) }; });
  if (await d.locator('#vista .mesl-dia.pasado').count()) { await d.evaluate(() => { const p = document.querySelector('.mesl'); const t = document.querySelector('#vista .mesl-dia:not(.pasado)'); if (p && t) p.scrollTop = Math.max(0, t.offsetTop - 260); }); await d.waitForTimeout(200); await d.screenshot({ path: CAP + '/m77-dias-pasados.png' }); }
  // v0.20.8 · línea entre turnos más oscura, y al volver a abrir la app sigue donde estaba.
  res.lineaTurnos = await d.evaluate(() => { const t = document.querySelectorAll('#vista .mesl-t')[1]; return t ? getComputedStyle(t).borderTopColor : null; });
  res.anchoBotones = await d.evaluate(() => [...document.querySelectorAll('#mes-panel .mp-b')].map((b) => { const sp = b.querySelector('span'); return { ancho: Math.round(b.getBoundingClientRect().width), cabe: sp.scrollWidth <= sp.clientWidth + 1 }; }));
  await d.evaluate(() => { const p = document.querySelector('.mesl'); p.scrollTop = 400; });
  const antesComunidad = await d.locator('#mes-comunidad').innerText().catch(() => '');
  await d.reload(); await d.waitForTimeout(2500);
  res.volverDonde = { comunidad: (await d.locator('#mes-comunidad').innerText().catch(() => '')) === antesComunidad && !!antesComunidad,
    enMes: await d.locator('#vista .mesl').count(), lista: await d.evaluate(() => { const p = document.querySelector('.mesl'); return p ? Math.round(p.scrollTop) : -1; }) };
  await d.screenshot({ path: CAP + '/m48-vuelve-donde.png' });
  // v0.65 (fallo: abría el mes en el día 1): si vuelve pasados 30 min, el mes de hoy abre en hoy aunque dejara la lista arriba.
  await d.evaluate(() => { const p = document.querySelector('.mesl'); if (p) p.scrollTop = 0;
    const viejo = () => { Object.keys(localStorage).filter((k) => k.indexOf('turnos-donde-') === 0).forEach((k) => { const g = JSON.parse(localStorage.getItem(k)); g.t = Date.now() - 31 * 60000; g.l = 0; localStorage.setItem(k, JSON.stringify(g)); }); };
    document.addEventListener('visibilitychange', viejo); addEventListener('beforeunload', viejo);
    addEventListener('pagehide', () => { Object.keys(localStorage).filter((k) => k.indexOf('turnos-donde-') === 0).forEach((k) => { const g = JSON.parse(localStorage.getItem(k)); g.t = Date.now() - 31 * 60000; g.l = 0; localStorage.setItem(k, JSON.stringify(g)); }); }); });
  await d.reload(); await d.waitForTimeout(2500);
  res.volverTarde = await d.evaluate(() => { const hoy = new Date(), k = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    const p = document.querySelector('.mesl'), dd = document.getElementById('dia-' + k); if (!p) return { sinMes: true };
    return { hoy: !!dd, scroll: Math.round(p.scrollTop), alDia: dd ? Math.abs(p.scrollTop - dd.offsetTop) < 40 || p.scrollTop >= p.scrollHeight - p.clientHeight - 2 : null, primeroEsDia1: !!document.querySelector('.mesl .mesl-dia') && p.scrollTop === 0 && !!dd && dd !== document.querySelector('.mesl .mesl-dia') }; });
  if (res.volverTarde.sinMes || (res.volverTarde.hoy && (!res.volverTarde.alDia || res.volverTarde.primeroEsDia1))) errores.push('v0.65 volver tarde: ' + JSON.stringify(res.volverTarde));
  // v0.20.6 · Al bajar hasta el final del mes, lo último no queda tapado por la barra de abajo.
  res.finMes = await d.evaluate(async () => { window.scrollTo(0, 200); window.dispatchEvent(new Event('resize')); window.scrollTo(0, 0); await new Promise((r) => setTimeout(r, 50)); const p = document.querySelector('.mesl'); p.scrollTop = p.scrollHeight; const u = p.lastElementChild.getBoundingClientRect(), t = document.getElementById('tabs').getBoundingClientRect(); return { ultimoAbajo: Math.round(u.bottom), barraArriba: Math.round(t.top), panelAbajo: Math.round(p.getBoundingClientRect().bottom) }; });
  await d.waitForTimeout(150); await d.screenshot({ path: CAP + '/m43-fin-mes.png' });
  await d.evaluate(() => { window.TURNOS_ACCIONES_COMUNIDAD = false; });
  await d.click('#elegir-comunidad'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m33-elegir-comunidad.png' });
  res.listaComunidades = await d.$$eval('#elegir-lista .f:not([data-acc])', (b) => b.map((x) => x.innerText.trim() + (x.classList.contains('on') ? '*' : '')).join(','));
  res.accionesComunidad = await d.$$eval('#elegir-lista [data-acc] b', (b) => b.map((x) => x.innerText.trim()).join(','));
  await d.locator('#elegir-lista .f:not(.on):not([data-acc])').first().click(); await d.waitForTimeout(500);
  res.comunidadElegida = await d.$eval('#vista #mes-comunidad, #vista .hoyl-p h3', (x) => x.innerText.trim());
  res.tarjetaLimpia = { sinCabecera: !(await d.locator('#vista .mesl.limpia .hoyl-p h3').count()), bandas: await d.locator('#vista .banda-dia').count(),
    primera: await d.locator('#vista .banda-dia .mesl-f b').first().innerText().catch(() => ''), sinSabado: !(await d.locator('#vista .mesl-f .pill.g').count()),
    linea: await d.locator('#vista .mesl-t .linea').first().innerText().catch(() => '') };
  await d.click('#elegir-mes'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m34-elegir-mes.png' });
  res.listaMeses = await d.$$eval('#elegir-lista .f', (b) => b.map((x) => x.innerText.replace(/\n+/g, ' / ').trim() + (x.classList.contains('on') ? '*' : '')).join(' | '));
  await d.locator('#elegir-lista .f.on + .f').click(); await d.waitForTimeout(900);
  res.mesElegido = await d.$eval('#vista .tit h1', (x) => x.innerText.trim()); res.barraTurnosMes = await barra();
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m34b-mes-elegido.png' });
  // Se deja como estaba (la primera comunidad y el mes de antes) para lo que sigue.
  await d.click('#elegir-comunidad'); await d.waitForTimeout(250); await d.locator('#elegir-lista .f').first().click(); await d.waitForTimeout(400);
  await d.click('#elegir-mes'); await d.waitForTimeout(250); await d.$eval('#elegir-lista .f.on', (x) => x.previousElementSibling.click()); await d.waitForTimeout(900);
  await d.click('#tabs [data-p="novedades"]'); await d.waitForTimeout(500);
  res.panelNovedades = (await d.locator('#desplegable').innerText().catch(() => 'SIN PANEL')).replace(/\n+/g, ' | ');
  await d.screenshot({ path: CAP + '/m38-novedades-panel.png' }); res.panelFilas = await d.$$eval('#elegir-lista .dp-f', (b) => b.map((x) => x.id));
  await d.click('#dp-nueva-novedad'); await d.waitForTimeout(250); res.panelNuevaHoja = await d.$eval('#vista h1', (x) => x.innerText.trim()); res.novedadBarra = await barra(); await d.screenshot({ path: CAP + '/m40-novedad-pantalla.png' });
  await d.click('#novedad-volver'); await d.waitForTimeout(400); res.trasVolver = await d.$eval('#vista h1', (x) => x.innerText.trim());
  await d.click('#tabs [data-p="novedades"]'); await d.waitForTimeout(400);
  await d.click('#historial-novedades'); await d.waitForTimeout(500);
  res.historialTitulo = await d.$eval('#vista .tit h1', (x) => x.innerText.trim()); await d.screenshot({ path: CAP + '/m39-historial.png' });
  res.barraNovedades = await barra();
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  await d.click('#menu-cuadros [data-m="personas"]'); await d.waitForTimeout(300); res.barraPersonas = await barra(); await d.screenshot({ path: CAP + '/m35-barra-personas.png' });
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  await d.click('#menu-cuadros [data-m="novedades"]'); await d.waitForTimeout(500); res.barraSecNovedades = await barra(); await d.screenshot({ path: CAP + '/m36-barra-sec-novedades.png' });
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300);
  await d.click('#menu-cuadros [data-m="clientes"]'); await d.waitForTimeout(400); res.barraSecComunidades = await barra(); await d.screenshot({ path: CAP + '/m37-barra-sec-comunidades.png' });
  await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(500); res.barraSecComunidadesMes = await barra();
  await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(300); res.barraVuelta = await barra();
  await d.click('#yo'); await d.waitForTimeout(200); await d.screenshot({ path: CAP + '/m30-perfil.png' });
  await d.click('#perfil-menu [data-m="ajustes"]'); await d.waitForTimeout(300); await d.screenshot({ path: CAP + '/m31-ajustes.png' });
  await d.click('#ajustes-lista [data-m="vercomo"]'); await d.waitForTimeout(200);
  await d.click('#hoja [data-vista="conserje"]'); await d.waitForTimeout(300); await d.click('#hoja [data-persona]:has-text("Ciro Tres")'); await d.waitForTimeout(900);
  if (/Ver m[iá]s/.test(await d.locator('#cons-ver').innerText())) await d.click('#cons-ver'); await d.waitForTimeout(300);
  res.conserjeBorradorNoches = ((await d.locator('#vista').innerText()).match(/23:00/g) || []).length;
  await d.click('#vercomo-volver'); await d.waitForTimeout(800);
  res.pestanaInicial = await d.$eval('#vista .tit h1', (x) => x.innerText.trim());
  await pestana(d, 'cuadrante');
  await d.waitForSelector('#enviar-mes');
  await d.click('#enviar-mes'); await d.waitForSelector('#envio-si'); res.envioHoja = (await d.locator('#hoja h3').innerText()); await d.screenshot({ path: CAP + '/m66-envio-hoja.png' }); await d.click('#envio-si'); await d.waitForTimeout(900);
  res.avisoEnviar = await d.locator('#aviso').innerText();
  res.estadoDespues = { pill: await d.locator('#mes-borrador').count(), boton: await d.locator('#enviar-mes').count() };
  // v0.22: solo se envía la comunidad elegida; las demás siguen en borrador. Luego se envían también, para lo que sigue.
  const comPrimera = await d.locator('#mes-comunidad').innerText();
  res.otrasComunidades = [];
  const nComs = await (async () => { await d.click('#elegir-comunidad'); await d.waitForTimeout(250); const n = await d.locator('#elegir-lista .f:not([data-acc])').count(); await d.click('#desplegable', { position: { x: 30, y: 40 } }); await d.waitForTimeout(200); return n; })();
  for (let i = 0; i < nComs; i++) {
    await d.click('#elegir-comunidad'); await d.waitForTimeout(250);
    await d.locator('#elegir-lista .f:not([data-acc])').nth(i).click(); await d.waitForTimeout(600);
    const nom = await d.locator('#mes-comunidad').innerText();
    if (nom === comPrimera) continue;
    const borr = await d.locator('#mes-borrador').count(), conTurnos = await d.locator('#vista .banda-dia').count();
    res.otrasComunidades.push(nom + (!conTurnos ? ': sin turnos' : borr ? ': borrador' : ': enviada'));
    if (conTurnos && !borr) errores.push('otra comunidad enviada sin enviarla: ' + nom);
    if (borr) { if (!res.otraBorrador) { res.otraBorrador = true; await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m57-otra-borrador.png' }); } await d.click('#enviar-mes'); await d.waitForSelector('#envio-si'); await d.click('#envio-si'); await d.waitForTimeout(900); }
  }
  if (res.estadoDespues.pill || res.estadoDespues.boton) errores.push('envioComunidad: ' + JSON.stringify([res.estadoDespues, res.otrasComunidades]));
  await d.click('#elegir-comunidad'); await d.waitForTimeout(250);
  await d.locator('#elegir-lista .f:not([data-acc])', { hasText: comPrimera }).first().click(); await d.waitForTimeout(600);
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
  await d.screenshot({ path: CAP + '/m18-enviado.png' });
  // v0.20.5: con el mes enviado, el cambio le llega al conserje: «Hecho. Eloy ya lo ve en su app.»
  await d.click('#dia-2026-12-10 .cm-p >> nth=0'); await d.waitForTimeout(200);
  if (await d.locator('#ver-ocupados').count()) await d.click('#ver-ocupados');
  if (await d.locator('#hoja .op:has-text("Otra persona")').count()) await d.click('#hoja .op:has-text("Otra persona")');
  await d.click('#hoja .op:has-text("Eloy Cinco")'); await d.click('#guardar-turno'); await d.waitForTimeout(300);
  res.preguntaEnviado = (await d.locator('#conf-dia').innerText()).replace(/\n+/g, ' | '); await d.click('#conf-si'); await d.waitForTimeout(900);
  res.avisoEnviado = await d.locator('#aviso').innerText();
  await d.screenshot({ path: CAP + '/m42-hecho-enviado.png' });
  await d.waitForTimeout(2500); await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; window.scrollTo(0, 0); }); res.panelMesEnviado = await d.evaluate(() => { const p = document.getElementById('mes-panel'); return p ? { texto: p.innerText.replace(/\n+/g, ' | '), alto: Math.round(p.getBoundingClientRect().height) } : null; }); res.estadoMesAparte = await d.locator('.estado-mes.solo-falta').count(); await d.screenshot({ path: CAP + '/m47-panel-enviado.png' });
  // v0.20.11: tocar el aviso despliega las comunidades con turnos sin cubrir; tocar una abre su mes en el primer hueco.
  if (await d.locator('.faltan-arriba #estado-mes').count()) {
    await d.click('.faltan-arriba #estado-mes'); await d.waitForTimeout(200);
    // v0.26 (diseño premium): el aviso va en la línea de datos de la zona oscura, debajo del mes: «7 sin cubrir · El Refugio y …».
    res.faltanArriba = await d.evaluate(() => { const a = document.querySelector('.faltan-arriba'), t = document.querySelector('#vista .tit'), p = document.documentElement.classList.contains('premium'); return { premium: p, texto: a.innerText.split('\n')[0], encima: p ? !!a.closest('.tit .p-datos') : !!(a && t && (a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)), enPanel: !!document.querySelector('#mes-panel .mp-falta'), datos: p ? document.getElementById('mes-datos').innerText.replace(/\n+/g, ' ') : '' }; });
    if (!res.faltanArriba.encima || res.faltanArriba.enPanel || !(res.faltanArriba.premium ? /^\d+ turnos? .*\d+ sin cubrir · /.test(res.faltanArriba.datos) : /^Sin cubrir: \d+ turnos? en /.test(res.faltanArriba.texto))) errores.push('faltanArriba: ' + JSON.stringify(res.faltanArriba));
    res.faltanLista = await d.$$eval('#faltan-lista .faltan-com', (bs) => bs.filter((b) => b.offsetParent).map((b) => b.innerText.replace(/\n/g, ' · ')));
    await d.screenshot({ path: CAP + '/m50-faltan.png' });
    const nom = await d.locator('#faltan-lista .faltan-com b').first().innerText();
    await d.locator('#faltan-lista .faltan-com').first().click(); await d.waitForTimeout(700);
    res.faltanAbre = await d.evaluate((nom) => {
      const p = document.querySelector('#vista .mesl'), rp = p && p.getBoundingClientRect();
      const vis = p ? [...p.querySelectorAll('.cm-p.x')].some((x) => { const r = x.getBoundingClientRect(); return r.top >= rp.top - 2 && r.bottom <= rp.bottom + 2; }) : false;
      return { comunidad: document.getElementById('vista').innerText.includes(nom), huecoVisible: vis, listaCerrada: !document.querySelector('#faltan-lista:not([hidden])') };
    }, nom);
    await d.screenshot({ path: CAP + '/m51-faltan-abre.png' });
    if (!res.faltanLista.length || !res.faltanAbre.comunidad || !res.faltanAbre.huecoVisible || !res.faltanAbre.listaCerrada) errores.push('faltan: ' + JSON.stringify([res.faltanLista, res.faltanAbre]));
  } else if (!(await d.locator('#mes-fila').count())) errores.push('faltan: sin aviso en el panel');
  else res.faltanV065 = await d.locator('.p-datos, .faltan-arriba').count(); // v0.65: sin la línea de datos (lo que falta, en la lista «Comunidad»)
  if (res.faltanV065) errores.push('v0.65: sigue la línea de sin cubrir');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
  if (await d.locator('#ir-hoy').count()) await d.click('#ir-hoy'); await d.waitForTimeout(500);
  await d.screenshot({ path: CAP + '/m22-hoy.png' });
  res.hoyVisible = await d.$eval('#dia-' + new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }), (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).catch(() => 'sin turnos hoy');
  // v0.12: preparar enero revisa las novedades: Dani (de baja) queda fuera y avisa.
  if (await d.locator('#vista button[aria-label="Mes siguiente"]').count()) await d.click('#vista button[aria-label="Mes siguiente"]');
  else { await d.click('#elegir-mes'); await d.waitForTimeout(250); await d.locator('#elegir-lista .f.on + .f').click(); }
  await d.waitForTimeout(900);
  res.prepararArriba = { tarjeta: await d.locator('#mes-arriba #estado-preparar').count(), texto: await d.locator('#estado-preparar').innerText().catch(() => ''), botones: await d.$$eval('#estado-preparar button', (b) => b.map((x) => x.innerText.trim()).join(' | ')) };
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m27b-sin-preparar.png' });
  await accion('usar-habitual'); await d.waitForTimeout(400);
  res.botonRellenar = await d.locator('#preparar-mes').innerText();
  await d.screenshot({ path: CAP + '/m27c-rellenar.png' });
  await d.click('#preparar-mes'); await d.waitForTimeout(1200);
  res.avisoPreparar = await d.locator('#aviso-novedades').innerText().catch(() => 'SIN AVISO');
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m27-aviso-preparar.png' });
  await d.click('#aviso-novedades button:has-text("Entendido")'); await d.waitForTimeout(300);
  res.enero2 = (await d.locator('#dia-2027-01-02').innerText()).replace(/\n+/g, ' | ');
  await d.evaluate(() => document.getElementById('dia-2027-01-02').scrollIntoView({ block: 'start' })); await d.waitForTimeout(200);
  await d.screenshot({ path: CAP + '/m28-enero.png' });
  // La vista «Hoy» de antes (pestañas viejas), en otra página.
  const d2 = await pagina('/?e=prueba', true, true);
  await entrar(d2, 'dueno@prueba.es', 'clave-dueno-1');
  // Semana: «Por cubrir» con la hora.
  await pestana(d2, 'semana');
  // v0.10.2: Semana empieza por «Hoy en cada comunidad», sin título, días, cifras ni «Por cubrir».
  { const t = await d2.locator('#vista').innerText();
    res.semanaSolaHoy = /^Hoy/.test(t.trim()) && !/Esta semana|Por cubrir/.test(t) && !(await d2.locator('#vista .dias, #vista .kpis').count()); }
  // v0.10.9: barra de comunidades a la derecha; los turnos de la elegida a la izquierda.
  const sinAviso = () => d2.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
  await sinAviso();
  res.hoyBarra = await d2.$$eval('.hoyl-barra button', (bs) => bs.map((x) => x.innerText + (x.classList.contains('on') ? '*' : '')).join(','));
  res.hoyPanel1 = (await d2.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ');
  await d2.screenshot({ path: CAP + '/m10-semana.png' });
  await d2.locator('.hoyl-barra button').nth(1).click(); await d2.waitForTimeout(150);
  res.hoyPanel2 = (await d2.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ');
  await d2.screenshot({ path: CAP + '/m10b-semana-abierta.png' });
  // Muchas comunidades: la barra se desliza y la página no.
  await d2.evaluate(async () => { for (const n of ['Los Remedios', 'Nervión Plaza', 'Triana Río', 'Torre Sevilla', 'Parque Alcosa', 'Bellavista', 'Heliópolis', 'Santa Clara', 'Macarena Tres', 'Pino Montano']) await window.TurnosBase.llamar('guardar_comunidad_turnos', { p: { id: null, nombre: n, direccion: null, alias: '', lat: null, lng: null } }); });
  await pestana(d2, 'clientes'); await d2.click('text=Añadir un cliente'); await d2.waitForTimeout(200);
  await d2.fill('#hoja input[name=nombre]', 'Pino Montano Dos'); await d2.click('#hoja button[type=submit]'); await d2.waitForTimeout(700);
  await pestana(d2, 'semana');
  res.barraDesliza = await d2.$eval('.hoyl-barra', (b) => b.scrollHeight > b.clientHeight + 20);
  res.barraN = await d2.locator('.hoyl-barra button').count();
  await sinAviso();
  await d2.screenshot({ path: CAP + '/m10c-muchas.png' });
  await d2.$eval('.hoyl-barra', (b) => { b.scrollTop = b.scrollHeight; }); await d2.locator('.hoyl-barra button').last().click(); await d2.waitForTimeout(150);
  res.ultima = (await d2.locator('.hoyl-cab h2').innerText());
  await d2.screenshot({ path: CAP + '/m10d-muchas-abajo.png' });
  // v0.25: «Historial de cambios» en Inicio, con quién, cuándo y qué había antes.
  await pestana(d, 'historial'); await d.waitForSelector('#historial-lista .hi-f', { timeout: 5000 }).catch(() => {});
  for (let i = 0; i < 10 && await d.locator('#historial-mas:visible').count(); i++) { await d.click('#historial-mas'); await d.waitForTimeout(500); }
  res.historial = await d.$$eval('#historial-lista .hi-f', (fs) => fs.map((f) => f.innerText.replace(/\n+/g, ' | ')));
  res.historialDias = await d.$$eval('#historial-lista .hi-dia', (x) => x.map((e) => e.innerText));
  await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m65-historial.png' });
  const hx = res.historial.join(' // ');
  if (!/Rellenó diciembre con los turnos de siempre/.test(hx) || !/Deshizo un cambio: volvió a poner a Eloy Cinco en el turno del/.test(hx) || !/Puso a \S+ \S+ en el turno del/.test(hx) || !/Dejó sin cubrir/.test(hx)
    || !/Quitó el turno del/.test(hx) || !/Antes: /.test(hx) || !/^Usted/.test(res.historial[0] || '') || !/^hoy$/i.test(res.historialDias[0] || '') || await corta(d))
    errores.push('historial: ' + JSON.stringify([res.historial.slice(0, 8), res.historialDias]));
  // v0.62: al deslizar hasta el final, la cabecera y el título oscuro siguen arriba y la barra abajo.
  await d.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await d.waitForTimeout(300);
  res.fija = await d.evaluate(() => { const cab = document.getElementById('cab').getBoundingClientRect(), tit = document.querySelector('#vista > .tit').getBoundingClientRect(), tabs = document.getElementById('tabs').getBoundingClientRect();
    return { scroll: Math.round(scrollY), cab: Math.round(cab.top), tit: Math.round(tit.top - cab.bottom), tabs: Math.round(innerHeight - tabs.bottom) }; });
  await d.screenshot({ path: CAP + '/m99-fija.png' });
  if (!(res.fija.scroll > 100 && res.fija.cab === 0 && Math.abs(res.fija.tit) <= 1 && Math.abs(res.fija.tabs) <= 1)) errores.push('fija: ' + JSON.stringify(res.fija));
  // v0.64: el título se encoge al bajar y crece al volver arriba del todo.
  const estadoTit = () => d.evaluate(() => { const cab = document.getElementById('cab').getBoundingClientRect(), t = document.querySelector('#vista > .tit'), r = t.getBoundingClientRect(), sub = document.querySelector('#vista .fijo-sub');
    return { enc: document.documentElement.classList.contains('tit-encogido'), alto: Math.round(r.height), tit: Math.round(r.top - cab.bottom), h1: parseFloat(getComputedStyle(t.querySelector('h1')).fontSize),
      sub: sub ? Math.round(sub.getBoundingClientRect().top - r.bottom) : null, scroll: Math.round(scrollY), sobra: document.documentElement.scrollHeight - innerHeight }; });
  res.encoge = { abajo: await estadoTit() };
  await d.evaluate(() => window.scrollTo(0, 0)); await d.waitForTimeout(350);
  res.encoge.arriba = await estadoTit();
  if (!res.encoge.abajo.enc || res.encoge.arriba.enc || res.encoge.abajo.alto >= res.encoge.arriba.alto - 30 || res.encoge.abajo.h1 > 26 || Math.abs(res.encoge.abajo.tit) > 1) errores.push('encoge: ' + JSON.stringify(res.encoge));
  // v0.64.1: la franja fija de las pestañas no se monta sobre lo de debajo (tapaba media «Añadir una persona»).
  const huecoSub = () => d.evaluate(() => { const s = document.querySelector('#vista .fijo-sub'), n = s && s.nextElementSibling;
    return s && n ? Math.round(n.getBoundingClientRect().top - s.getBoundingClientRect().bottom) : null; });
  res.subMonta = {};
  await d.evaluate(() => window.scrollTo(0, 0));
  await d.click('#tabs [data-p="personas"]'); await d.waitForTimeout(500);
  for (const n of ['Personas', 'Comunidades']) { await d.locator('#datos-pest button:has-text("' + n + '")').first().click(); await d.waitForTimeout(400); await d.evaluate(() => window.scrollTo(0, 0)); res.subMonta[n] = await huecoSub(); }
  await d.locator('#datos-pest button:has-text("Personas")').first().click(); await d.waitForTimeout(300);
  await d.click('#tabs [data-p="horas"]'); await d.waitForTimeout(900);
  for (const n of ['Servicio', 'Horas', 'Sustituciones', 'Gestoría']) { await d.locator('#inf-pest button:has-text("' + n + '")').first().click(); await d.waitForTimeout(500); await d.evaluate(() => window.scrollTo(0, 0)); res.subMonta[n] = await huecoSub(); }
  await d.locator('#inf-pest button:has-text("Servicio")').first().click(); await d.waitForTimeout(400);
  if (Object.values(res.subMonta).some((v) => v === null || v < 0)) errores.push('subMonta: ' + JSON.stringify(res.subMonta));
  // v0.64: en Datos y en Informes, las pestañas se quedan pegadas bajo el título (se añade un relleno alto para poder bajar).
  const bajarConRelleno = async () => { await d.evaluate(() => { const c = document.querySelector('#vista > .cuerpo'); c.appendChild(Object.assign(document.createElement('div'), { style: 'height:1800px;flex:none' })); });
    await d.evaluate(() => window.scrollTo(0, 100)); await d.waitForTimeout(150); await d.evaluate(() => window.scrollTo(0, 900)); await d.waitForTimeout(400); };
  await d.click('#tabs [data-p="personas"]'); await d.waitForTimeout(500);
  await bajarConRelleno(); res.fijosDatos = await estadoTit();
  await d.screenshot({ path: CAP + '/m101-datos-fijo.png' });
  await d.evaluate(() => window.scrollTo(0, 0)); await d.waitForTimeout(300);
  await d.click('#tabs [data-p="horas"]'); await d.waitForTimeout(900);
  await bajarConRelleno(); res.fijosInf = await estadoTit();
  res.fijosInf.pest = await d.evaluate(() => { const p = document.getElementById('inf-pest'), c = document.querySelector('.inf-com-fila'); return { pest: !!p && p.closest('.fijo-sub') !== null, com: !c || c.closest('.fijo-sub') !== null }; });
  await d.screenshot({ path: CAP + '/m102-informes-fijo.png' });
  await d.evaluate(() => window.scrollTo(0, 0)); await d.waitForTimeout(300);
  for (const [k, x] of [['datos', res.fijosDatos], ['informes', res.fijosInf]])
    if (!x.enc || x.scroll < 800 || Math.abs(x.tit) > 1 || x.sub === null || Math.abs(x.sub + 1) > 1 || (x.pest && (!x.pest.pest || !x.pest.com))) errores.push('fijos ' + k + ': ' + JSON.stringify(x));
  // v0.64: en el mes, la página no sobra (no se mueve); al bajar por la lista, el título se encoge y la lista crece hasta la barra.
  await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(700);
  const mesFijo = () => d.evaluate(() => { const l = document.querySelector('.mesl'), tabs = document.getElementById('tabs').getBoundingClientRect(), b = l.closest('.hoyl').getBoundingClientRect();
    return { enc: document.documentElement.classList.contains('tit-encogido'), sobra: document.documentElement.scrollHeight - innerHeight, hueco: Math.round(tabs.top - b.bottom), alto: Math.round(b.height), st: l.scrollTop }; });
  res.mesFijo = { antes: await mesFijo() };
  await d.evaluate(() => { const l = document.querySelector('.mesl'); l.scrollTop = 0; }); await d.waitForTimeout(150);
  await d.evaluate(() => { const l = document.querySelector('.mesl'); l.scrollTop = 600; }); await d.waitForTimeout(500);
  res.mesFijo.abajo = await mesFijo();
  await d.screenshot({ path: CAP + '/m103-mes-encogido.png' });
  await d.evaluate(() => { const l = document.querySelector('.mesl'); l.scrollTop = 0; }); await d.waitForTimeout(500);
  res.mesFijo.arriba = await mesFijo();
  const mf = res.mesFijo;
  if (mf.antes.sobra > 0 || mf.abajo.sobra > 0 || !mf.abajo.enc || mf.arriba.enc || mf.abajo.alto <= mf.arriba.alto + 20 || mf.abajo.hueco < 0 || mf.abajo.hueco > 32 || mf.arriba.hueco < 0 || mf.arriba.hueco > 32)
    errores.push('mesFijo: ' + JSON.stringify(mf));
  await d.evaluate(() => window.scrollTo(0, 0));
  // Encargado (Ver como): preguntar por voz y «Todos los turnos».
  await menu(d, 'vercomo'); await d.waitForTimeout(200);
  await d.click('#hoja [data-vista="encargado"]'); await d.waitForTimeout(800);
  // v0.10.14: abre en sus turnos de hoy; Mañana; Elegir fecha (los días con turnos, de hoy en adelante).
  await d.waitForSelector('#enc-dias button'); await d.waitForTimeout(300);
  res.encHoy = (await d.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ');
  await d.screenshot({ path: CAP + '/m13-encargado-hoy.png' });
  await d.click('#enc-dias button >> nth=0'); await d.waitForTimeout(300);
  res.encFechas = (await d.locator('.enc-cal-caja').innerText()).replace(/\n+/g, ' | ').slice(0, 220);
  await d.screenshot({ path: CAP + '/m14-encargado-fechas.png' });
  // El 22 solo sale mientras no haya pasado (el calendario empieza hoy): si no, el último día con turnos.
  if (await d.locator('.enc-rej button[aria-label^="Martes 22"]').count()) await d.click('.enc-rej button[aria-label^="Martes 22"]');
  else await d.locator('.enc-rej button:not([disabled])').last().click();
  await d.waitForTimeout(300);
  res.encDia22 = { titulo: await d.locator('.hoyl-cab h2').innerText(), panel: (await d.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | '), boton: await d.locator('#enc-dias button >> nth=0').innerText() };
  await d.screenshot({ path: CAP + '/m15-encargado-dia.png' });
  // v0.10.18: el encargado ya no tiene micrófono; se enciende solo para seguir probando la voz.
  res.encSinMicro = !(await d.isVisible('#hablar'));
  await d.evaluate(() => { window.TURNOS_VOZ_ENCARGADO = true; document.getElementById('hablar').hidden = false; });
  await d.click('#hablar'); await d.waitForTimeout(400);
  await d.fill('#pregunta', 'quién está el martes 22 en Norte').catch(() => {});
  const preguntar = async (t) => { await d.evaluate((x) => { const f = document.getElementById('escribir'); f.hidden = false; document.getElementById('pregunta').value = x; f.requestSubmit(); }, t); await d.waitForTimeout(500); return (await d.locator('.burbuja.turnos >> nth=-1').innerText()).split('\n')[0]; };
  res.voz1 = await preguntar('¿Quién está el martes 22 en el Sur?');
  res.voz2 = await preguntar('¿Quién está el sábado 19 en el Sur por la mañana?');
  res.voz3 = await preguntar('¿Dónde trabaja Ciro el lunes 21?');
  res.voz4 = await preguntar('¿Qué huecos hay en diciembre?');
  await d.click('#ver-todos'); await d.waitForTimeout(600);
  await d.click('#enc-dias button >> nth=1'); await d.waitForTimeout(300);
  res.todos = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ').slice(0, 300);
  await d.screenshot({ path: CAP + '/m8-todos.png', fullPage: true });
  await d.click('#vercomo-volver'); await d.waitForTimeout(800);
  // Conserje (Ver como Ciro): sus noches con su hora.
  await menu(d, 'vercomo'); await d.waitForTimeout(200);
  await d.click('#hoja [data-vista="conserje"]'); await d.waitForTimeout(300); await d.click('#hoja [data-persona]:has-text("Ciro Tres")'); await d.waitForTimeout(900);
  res.conserje = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ').slice(0, 260);
  if (/Ver m[iá]s/.test(await d.locator('#cons-ver').innerText())) await d.click('#cons-ver'); await d.waitForTimeout(300);
  res.conserjeEnviadoNoches = ((await d.locator('#vista').innerText()).match(/23:00/g) || []).length;
  res.conserjeProx = (await d.locator('#vista').innerText()).replace(/\n+/g, ' | ').slice(200, 600);
  await d.screenshot({ path: CAP + '/m21-conserje-prox.png', fullPage: true });
  await d.screenshot({ path: CAP + '/m9-conserje.png' });
  // v0.40.2 · «Turnos de siempre» en la ficha de la comunidad (existente y nueva).
  await d.click('#vercomo-volver'); await d.waitForTimeout(800);
  await d.click('#tabs [data-p="personas"]'); await d.waitForTimeout(400);
  await d.click('#datos-pest [data-datos-tab="clientes"]'); await d.waitForTimeout(400);
  // v0.41: cada comunidad abre su página con los datos y los turnos de siempre; una nueva se rellena en la misma página.
  await d.locator('#vista .cl', { hasText: /\d+ turnos? de siempre/ }).first().locator('button.t').click(); await d.waitForTimeout(400);
  res.fichaCom = { titulo: await d.$eval('#vista .fc-tit h1', (x) => x.innerText).catch(() => null), editar: await d.locator('#ficha-editar').count(),
    turnos: await d.locator('#ficha-turnos .fc-turno').count(), dias: await d.locator('#ficha-turnos .fc-dias i.si').count(),
    viejo: await d.locator('#ficha-siempre').count(), datosOn: await d.$eval('#tabs [data-p="personas"]', (x) => x.classList.contains('on')).catch(() => null) };
  // v0.48: «Editar datos» debajo de la tarjeta (no arriba), «Turnos de siempre | N turnos» en una línea, tarjeta en el color suave.
  res.fichaCom.v48 = await d.evaluate(() => { const e = document.querySelector('#ficha-editar'), dc = document.querySelector('.fc-datos'), sec = document.querySelector('.fc-sec2 h2');
    return { arriba: !!document.querySelector('.fc-tit #ficha-editar'), debajo: !!(e && dc && e.getBoundingClientRect().top >= dc.getBoundingClientRect().bottom - 0.5), pegado: e && dc ? Math.round(e.getBoundingClientRect().top - dc.getBoundingClientRect().bottom) : null, derecha: !!(e && e.getBoundingClientRect().right > innerWidth - 40), sinBorde: e ? getComputedStyle(e).borderTopWidth === '0px' : null, alto: e ? Math.round(e.getBoundingClientRect().height) : 0,
      titulo: sec ? sec.innerText.replace(/\s+/g, ' ') : null, suave: dc ? getComputedStyle(dc).backgroundColor !== 'rgb(255, 255, 255)' : null, ancho: document.documentElement.scrollWidth <= innerWidth }; });
  if (res.fichaCom.v48.arriba || !res.fichaCom.v48.debajo || !res.fichaCom.v48.derecha || !/^Turnos de siempre \d+ turnos?$/.test(res.fichaCom.v48.titulo || '') || !res.fichaCom.v48.suave || !res.fichaCom.v48.ancho || !res.fichaCom.v48.sinBorde || res.fichaCom.v48.alto < 44) errores.push('v0.48 ficha: ' + JSON.stringify(res.fichaCom.v48));
  await d.screenshot({ path: CAP + '/m86-ficha-comunidad.png' });
  await d.click('#ficha-turnos .fc-turno >> nth=0'); await d.waitForTimeout(300);
  res.fichaCom.formTurno = await d.locator('#hoja input[name=desde]').count();
  await d.mouse.click(5, 5); await d.waitForTimeout(300);
  await d.click('#ficha-editar'); await d.waitForTimeout(300);
  res.fichaCom.hojaEditar = await d.$eval('#hoja h3', (x) => x.innerText);
  res.fichaCom.hojaNombre = await d.locator('#hoja input[name=nombre]').count();
  await d.mouse.click(5, 5); await d.waitForTimeout(300);
  await d.click('#ficha-volver'); await d.waitForTimeout(400);
  res.fichaCom.lista = await d.locator('#vista .cl').count();
  await d.click('#anadir-comunidad'); await d.waitForTimeout(400);
  res.fichaCom.tituloNueva = await d.$eval('#vista .fc-tit h1', (x) => x.innerText);
  res.fichaCom.vacia = await d.locator('#vista .fc-vacio').count();
  await d.fill('#vista input[name=nombre]', 'Residencial Prueba');
  await d.screenshot({ path: CAP + '/m87-siempre-nueva.png' });
  await d.click('#ficha-anadir-turno'); await d.waitForTimeout(1400);
  res.fichaCom.nueva = await d.$eval('#vista .fc-tit h1', (x) => x.innerText).catch(() => null);
  res.fichaCom.formNueva = await d.locator('#hoja input[name=desde]').count();
  await d.mouse.click(5, 5); await d.waitForTimeout(300);
  res.fichaCom.enBase = (await db.query("select count(*)::int n from turnos.comunidades_turnos where nombre = 'Residencial Prueba'")).rows[0].n;
  const fc = res.fichaCom;
  if (!fc.titulo || fc.editar !== 1 || fc.turnos < 1 || fc.dias < 1 || fc.viejo !== 0 || fc.datosOn !== true || fc.formTurno !== 1 || !/^Datos de /.test(fc.hojaEditar) || fc.hojaNombre !== 1
    || fc.lista < 1 || fc.tituloNueva !== 'Añadir una comunidad' || fc.vacia !== 1 || fc.nueva !== 'Residencial Prueba' || fc.formNueva !== 1 || fc.enBase !== 1) errores.push('fichaCom: ' + JSON.stringify(fc));
  // v0.65: en Turnos, sin «Turnos de siempre», «Cuadrante» ni la línea de datos; la cabecera del mismo tamaño que las demás;
  // «Comunidad» y «Mes» abren su lista; «Cuadrante» está al final del panel «Mes».
  await d.evaluate(() => { window.TURNOS_PUESTOS_HOJA = false; });
  {
    await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(600);
    const huecoInicio = await d.evaluate(() => { window.scrollTo(0, 0); const t = document.querySelector('#vista > .tit'), c = document.querySelector('#vista > .cuerpo'); const x = c && [...c.children].find((e) => e.offsetHeight > 0); return x ? Math.round(x.getBoundingClientRect().top - t.getBoundingClientRect().bottom) : null; });
    await pestana(d, 'personas'); await d.waitForTimeout(400);
    const h1Otra = await d.$eval('#vista > .tit h1', (x) => getComputedStyle(x).fontSize);
    await pestana(d, 'cuadrante'); await d.waitForTimeout(500);
    const v = await d.evaluate(() => { const t = document.querySelector('#vista > .tit'), f = document.getElementById('mes-fila');
      return { h1: getComputedStyle(t.querySelector('h1')).fontSize, com: getComputedStyle(document.getElementById('mes-comunidad')).color, siempre: document.querySelectorAll('#turnos-siempre').length,
        cuad: document.querySelectorAll('#ver-tradicional').length, datos: document.querySelectorAll('#mes-datos, .p-datos').length, botones: t.querySelectorAll('button').length,
        hueco: f ? Math.round(f.getBoundingClientRect().top - t.getBoundingClientRect().bottom) : null }; });
    v.h1Otra = h1Otra; v.huecoInicio = huecoInicio;
    await d.click('#elegir-comunidad'); await d.waitForTimeout(300); v.dpCom = await d.locator('#desplegable[data-de="elegir-com"]').count();
    await d.locator('#elegir-lista .f[data-id]:has-text("Edificio Sur")').click(); await d.waitForTimeout(500); v.comElegida = await d.locator('#mes-comunidad').innerText();
    await d.click('#elegir-mes'); await d.waitForTimeout(300); v.dpMes = await d.locator('#desplegable[data-de="elegir-mes"]').count(); v.enMes = await d.locator('#dp-cuadrante').count(); v.filaCuad = await d.locator('#mes-fila #ver-cuadrante').count();
    await d.screenshot({ path: CAP + '/m104-mes-cuadrante.png' });
    await d.click('#desplegable', { position: { x: 30, y: 40 } }); await d.waitForTimeout(400);
    // v0.88: los tres botones caben enteros, también en un móvil estrecho.
    v.cortados = []; for (const w of [360, 320, 390]) { const vp = d.viewportSize(); await d.setViewportSize({ width: w, height: vp.height }); await d.waitForTimeout(150); v.cortados.push(...await d.$$eval('#mes-fila .mf-b', (x) => x.filter((b) => { const s = b.querySelector('span'), r = b.getBoundingClientRect(); return s.scrollWidth > s.clientWidth + 1 || r.right > innerWidth - 8 || r.height < 44; }).map((b) => innerWidth + b.innerText))); if (w === 320) await d.screenshot({ path: CAP + '/m115-fila-320.png' }); }
    await d.screenshot({ path: CAP + '/m116-fila-390.png' });
    if (v.filaCuad) { await d.click('#ver-cuadrante'); await d.waitForTimeout(400); v.ct = await d.locator('.ct .ct-tabla').count(); await d.evaluate(() => { const x = document.querySelector('.ct-cerrar, .ct button'); if (x) x.click(); }); await d.waitForTimeout(300); }
    await d.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; }); await d.screenshot({ path: CAP + '/m105-turnos-fila.png' });
    res.v065 = v;
    if (v.h1 !== v.h1Otra || /rgb\(1[0-9], |rgb\([0-9], /.test(v.com) || v.siempre || v.cuad || v.datos || v.botones || v.hueco === null || v.hueco < 8 || v.huecoInicio === null || v.huecoInicio < 8 || v.dpCom !== 1 || v.dpMes !== 1 || v.filaCuad !== 1 || v.enMes || v.cortados.length || v.ct < 1)
      errores.push('v0.65 Turnos: ' + JSON.stringify(v));
  }
  // v0.65.1: al abrir el mes, la app lo lleva a hoy; ese deslizamiento no encoge el título (salía siempre pequeño).
  {
    await d.evaluate(() => { Object.keys(localStorage).filter((k) => /^turnos-donde/.test(k)).forEach((k) => localStorage.removeItem(k)); });
    await d.reload(); await d.waitForTimeout(2500);
    await pestana(d, 'cuadrante'); await d.waitForTimeout(1500);
    await d.click('#elegir-comunidad'); await d.waitForTimeout(300);
    await d.locator('#elegir-lista .f[data-id]:has-text("Edificio Sur")').click(); await d.waitForTimeout(800);
    await d.click('#elegir-mes'); await d.waitForTimeout(300);
    await d.locator('#elegir-lista .f:has-text("' + ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][new Date().getMonth()] + '")').first().click(); await d.waitForTimeout(1200);
    const ver = () => d.evaluate(() => { const l = document.querySelector('.mesl'); return { st: l ? Math.round(l.scrollTop) : null, enc: document.documentElement.classList.contains('tit-encogido'),
      h1: getComputedStyle(document.querySelector('#vista > .tit h1')).fontSize, hoy: (() => { const n = new Date(), id = 'dia-' + n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'), e = document.getElementById(id); return e ? Math.round(e.offsetTop) : id; })() }; });
    const a = await ver();
    // A fin de mes la lista ya abre en su final: se sube antes un poco, para tener sitio al bajar.
    await d.evaluate(() => { const l = document.querySelector('.mesl'); if (l.scrollHeight - l.clientHeight - l.scrollTop < 250) l.scrollTop -= 500; }); await d.waitForTimeout(400);
    await d.evaluate(() => { const l = document.querySelector('.mesl'); l.scrollTop += 250; }); await d.waitForTimeout(500);
    const b = await ver();
    await d.evaluate(() => { const l = document.querySelector('.mesl'); l.scrollTop = 0; }); await d.waitForTimeout(500);
    const c = await ver();
    res.abreHoy = { a, b, c };
    if (a.st === null || (typeof a.hoy === 'number' && a.hoy > 300 && a.st < 60) || a.enc || a.h1 !== '40px' || !b.enc || c.enc) errores.push('abreHoy: ' + JSON.stringify(res.abreHoy));
  }
  // v0.45 · el botón «Atrás» del móvil: cierra lo último que se abrió y vuelve a la pantalla anterior; en Inicio, sale.
  {
    const atras = async () => { await d.goBack({ timeout: 2500 }).catch(() => {}); await d.waitForTimeout(500); };
    const donde = () => d.evaluate(() => ({ h1: ((document.querySelector('#vista h1') || {}).innerText || '').trim(), hoja: !document.getElementById('velo').hidden,
      dp: !!document.getElementById('desplegable'), perfil: !!document.getElementById('perfil-menu'), ct: !!document.querySelector('.ct'), entrada: window.TurnosUI.atrasCuenta() > 0 }));
    const A = res.atras = {};
    await d.click('#tabs [data-p="menu"]'); await d.waitForTimeout(400);
    A.inicio = await donde();
    // 1 · Inicio → Turnos → Atrás → Inicio (y ya en la entrada de la página: otro Atrás saldría de la app)
    await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(500);
    A.turnos = await donde();
    await atras(); A.vuelta1 = await donde();
    // 2 · Inicio → Turnos → Datos → Atrás → Inicio (las de la barra no se acumulan)
    await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(400);
    await d.click('#tabs [data-p="personas"]'); await d.waitForTimeout(400);
    A.datos = await donde();
    await atras(); A.vuelta2 = await donde();
    // 3 · Turnos → un turno (hoja) → Atrás cierra la hoja → Atrás vuelve a Inicio
    await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(400);
    await d.locator('#vista .mesl-t').first().click(); await d.waitForTimeout(500);
    A.conHoja = await donde();
    await atras(); A.hojaCerrada = await donde();
    await atras(); A.vuelta3 = await donde();
    // 4 · Hoja cerrada con la X: su entrada se quita sola (el siguiente Atrás no se «pierde»)
    await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(400);
    await d.locator('#vista .mesl-t').first().click(); await d.waitForTimeout(500);
    await fuera(); await d.waitForTimeout(500);
    A.trasX = await donde();
    await atras(); A.vuelta4 = await donde();
    // 5 · Datos → Comunidades → una comunidad → Atrás → Comunidades → Atrás → Inicio
    await d.click('#tabs [data-p="personas"]'); await d.waitForTimeout(400);
    await d.click('[data-datos-tab="clientes"]'); await d.waitForTimeout(400);
    A.comunidades = await donde();
    await d.locator('#vista .lst .f').first().click(); await d.waitForTimeout(500);
    A.ficha = await donde();
    await atras(); A.vuelta5a = await donde();
    await atras(); A.vuelta5b = await donde();
    // 6 · el menú del perfil y la lista del mes se cierran con Atrás, sin cambiar de pantalla
    await d.click('#yo'); await d.waitForTimeout(300);
    A.perfil = await donde();
    await atras(); A.perfilCerrado = await donde();
    await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(400);
    await d.click('#elegir-mes'); await d.waitForTimeout(400);
    A.lista = await donde();
    await atras(); A.listaCerrada = await donde();
    await atras(); A.vuelta6 = await donde();
    // 7 · recargar en una pantalla interior: lo de antes no deja «Atrás» muertos (se saltan solos)
    await d.click('#tabs [data-p="cuadrante"]'); await d.waitForTimeout(400);
    await d.locator('#vista .mesl-t').first().click(); await d.waitForTimeout(400);
    await d.reload(); await d.waitForTimeout(1500);
    A.recarga = await donde();
    await d.evaluate(() => { window.__sigo = 1; });
    await atras(); A.trasRecarga = await donde().catch(() => null);
    A.sigueVivo = await d.evaluate(() => window.__sigo === 1).catch(() => false);
    if (A.sigueVivo && A.trasRecarga && A.trasRecarga.h1 !== A.inicio.h1) { await atras(); A.trasRecarga2 = await donde().catch(() => null); }
    A.urlFinal = d.url();
    const ini = A.inicio.h1;
    const mal = [];
    if (A.inicio.entrada) mal.push('inicio con entrada');
    if (A.turnos.h1 === ini || !A.turnos.entrada) mal.push('turnos');
    if (A.vuelta1.h1 !== ini || A.vuelta1.entrada) mal.push('vuelta1');
    if (A.datos.h1 === ini || A.vuelta2.h1 !== ini || A.vuelta2.entrada) mal.push('vuelta2');
    if (!A.conHoja.hoja || A.hojaCerrada.hoja || A.hojaCerrada.h1 !== A.turnos.h1 || A.vuelta3.h1 !== ini) mal.push('hoja');
    if (A.trasX.hoja || A.vuelta4.h1 !== ini) mal.push('hojaX');
    if (A.ficha.h1 === A.comunidades.h1 || A.vuelta5a.h1 !== A.comunidades.h1 || A.vuelta5b.h1 !== ini) mal.push('ficha');
    if (!A.perfil.perfil || A.perfilCerrado.perfil || A.perfilCerrado.h1 !== ini) mal.push('perfil');
    if (!(A.lista.dp || A.lista.hoja) || A.listaCerrada.dp || A.listaCerrada.hoja || A.listaCerrada.h1 !== A.turnos.h1 || A.vuelta6.h1 !== ini) mal.push('lista');
    if (!A.trasRecarga || A.trasRecarga.h1 !== ini) mal.push('recarga');
    if (mal.length) errores.push('atras: ' + mal.join(', ') + ' ' + JSON.stringify(A));
  }
  res.corta = await corta(d);
  // v0.81: en toda la prueba la app no ha apuntado ningún fallo suyo.
  (await db.query('select pantalla, mensaje from turnos.errores_turnos')).rows.forEach((x) => errores.push('fallo apuntado: ' + x.pantalla + ' · ' + x.mensaje));
  res.errores = errores;
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close(); await db.end(); process.exit(errores.length ? 1 : 0);
})();
