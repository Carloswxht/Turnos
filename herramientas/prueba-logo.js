// v0.69 · El logo de la empresa, elegido del móvil (bases v24). Punta a punta a 390 px con la Edge Function DE VERDAD
// (supabase/functions/subir-logo-turnos, ejecutada aquí) y las funciones de verdad en un Postgres local; el almacén es de mentira.
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<playwright y pg> CAP=<capturas> node herramientas/prueba-logo.js → LOGO_OK
const { chromium } = require('playwright'), { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp', SB = 'https://dorunbacwnkwdatfscri.supabase.co';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
let versionFalsa = null;
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); let f = path.join(RAIZ, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); }
    if (versionFalsa && u.searchParams.has('nv')) d = String(d).replace(/autonomIA Lab · v[0-9.]+</, 'autonomIA Lab · v' + versionFalsa + '<');
    r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); });
}).listen(8771);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };
let n = 0; const fallos = [], errores = [];
const ok = (si, txt) => { n++; if (!si) fallos.push(txt); if (!si || process.env.VER) console.log(si ? ' bien:' : 'FALLA:', txt); };

(async () => {
  execSync('dropdb --if-exists turnos_logoweb && createdb turnos_logoweb');
  // Todos los cambios de la base, por fecha y en su orden (los del mismo día, como en pruebas/base.sh).
  const orden = '12-turnos-base 13-turnos-plataforma 13-turnos-enlaces 13-turnos-roles 13-turnos-cuatro-roles 14-turnos-cuadrante-mes 18-turnos-borrador 18-turnos-novedades 19-turnos-manifiesto 19-turnos-icono 19-turnos-telefonos 20-turnos-envio-comunidad 20-turnos-esperas 20-turnos-historial 24-turnos-tareas 24-turnos-limpiadora 25-turnos-novedades-gestoria 25-turnos-vistos 26-turnos-nombre-miembro 27-turnos-logo 29-turnos-preguntar-app 30-turnos-una-pregunta 30-turnos-acceso-administracion 30-turnos-seis-fallos'.split(' ');
  const sql = ['pruebas/base-simulada.sql'].concat(orden.map((o) => 'datos/cambios/2026-12-' + o + '.sql'), 'datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql', 'datos/cambios/2027-01-02-turnos-sin-publicar.sql');
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_logoweb ' + sql.map((f) => '-f ' + f).join(' '), { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_logoweb' }); await db.connect();
  const uno = async (q, p) => Object.values((await db.query(q, p)).rows[0])[0];
  await db.query(`select privado.alta_empresa_turnos('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  const A = await uno(`select id from comun.negocios where slug = 'prueba'`);
  await db.query(`select privado.alta_empresa_turnos('Limpiezas B', 'empresa-b', 'duenob@prueba.es', 'Beto')`);
  const B = await uno(`select id from comun.negocios where slug = 'empresa-b'`);
  await db.query(`insert into comun.negocios (slug, nombre, tipo) values ('autonomialab', 'autonomIA Lab', 'plataforma')`);
  await db.query(`insert into comun.usuarios (negocio_id, email, name, password_hash) values ((select id from comun.negocios where slug = 'autonomialab'), 'plataforma@prueba.es', 'Carlos', 'x')`);
  await db.query(`update comun.usuarios set password_hash = crypt('clave-prueba-1', gen_salt('bf', 4))`);

  // Las consultas de una en una (hay una sola conexión).
  let cola = Promise.resolve();
  const enRol = (rol, uid, q, p) => { const x = cola.then(async () => {
    try { await db.query('begin'); await db.query(`select set_config('prueba.uid', $1, true)`, [uid || '']); await db.query('set local role ' + rol);
      const r = await db.query(q, p); await db.query('commit'); return Object.values(r.rows[0])[0]; } catch (e) { await db.query('rollback'); throw e; } }); cola = x.catch(() => 0); return x; };

  // La Edge Function de verdad, con el Supabase de dentro de mentira.
  const almacen = {}; let clave = 'secreta-de-prueba';
  globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: clave })[k] }, serve() {} };
  globalThis.fetch = async (u, o) => {
    const p = new URL(u).pathname, j = (s, x) => new Response(JSON.stringify(x), { status: s });
    if (o.headers.apikey !== clave) return j(401, {});
    if (p === '/auth/v1/user') { const s = subDe(o.headers.Authorization); return s ? j(200, { id: s }) : j(401, {}); }
    if (p === '/rest/v1/rpc/logo_permiso_turnos') { const c = JSON.parse(o.body); try { return j(200, await enRol('service_role', '', 'select public.logo_permiso_turnos($1, $2)', [c.p_auth, c.p_negocio])); } catch (e) { return j(400, { message: e.message }); } }
    const m = p.match(/^\/storage\/v1\/object\/logos-turnos\/(.+)$/);
    if (m) { if (almacen[m[1]]) return j(409, {}); almacen[m[1]] = { b: Buffer.from(o.body), mime: o.headers['Content-Type'], cache: o.headers['Cache-Control'] }; return j(200, {}); }
    return j(404, {});
  };
  const { stripTypeScriptTypes } = require('module');
  const tmp = path.join(CAP, 'subir-logo-prueba.mjs'); fs.writeFileSync(tmp, stripTypeScriptTypes(fs.readFileSync(path.join(RAIZ, 'supabase/functions/subir-logo-turnos/index.ts'), 'utf8')));
  const { atender } = await import('file://' + tmp + '?' + Date.now());

  let red = 'bien'; const pedidos = [];
  async function falso(route) {
    const req = route.request(), url = new URL(req.url()), H = req.headers(), uid = subDe(H.authorization);
    if (red === 'corte') return route.abort();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const json = (status, o) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: Object.assign({ 'access-control-allow-headers': 'content-type, apikey, authorization, x-client-info, x-negocio' }, cors) });
    let c = null; try { c = req.postDataJSON(); } catch (e) { /* binario */ }
    if (url.pathname === '/auth/v1/token') { const u = (await db.query(`select auth_id id, email from comun.usuarios where lower(email) = lower($1)`, [c.email])).rows[0];
      const us = { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
      return json(200, { access_token: jwt(u.id, u.email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: us }); }
    if (url.pathname === '/auth/v1/user') return json(200, { id: uid });
    if (url.pathname === '/auth/v1/settings') return json(200, { external: {} });
    if (url.pathname === '/functions/v1/subir-logo-turnos') {
      pedidos.push(H['x-negocio'] || null);
      const r = await atender(new Request(url, { method: 'POST', headers: { 'content-type': H['content-type'] || '', authorization: H.authorization || '', ...(H['x-negocio'] ? { 'x-negocio': H['x-negocio'] } : {}) }, body: req.postDataBuffer() }));
      return json(r.status, await r.json()); }
    const g = url.pathname.match(/^\/storage\/v1\/object\/public\/logos-turnos\/(.+)$/);
    if (g) return almacen[g[1]] ? route.fulfill({ status: 200, headers: cors, contentType: almacen[g[1]].mime, body: almacen[g[1]].b }) : route.fulfill({ status: 404 });
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (m) { const a = c || Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'apikey')), ks = Object.keys(a);
      try { return json(200, await enRol(uid ? 'authenticated' : 'anon', uid, `select to_jsonb(public.${m[1]}(${ks.map((k, i) => k + ' => $' + (i + 1)).join(', ')})) r`, ks.map((k) => a[k] === null ? null : typeof a[k] === 'object' ? JSON.stringify(a[k]) : String(a[k])))); }
      catch (e) { return json(400, { code: 'P0001', message: e.message }); } }
    return json(404, {});
  }
  const nav = await chromium.launch();
  async function pagina(url, o) {
    o = o || {};
    const ctx = await nav.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: o.dsf || 1, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: o.sw ? 'allow' : 'block' }, o.ua ? { userAgent: o.ua } : {}));
    await ctx.route(SB + '/**', falso);
    await ctx.addInitScript((sw) => { window.TURNOS_AUTO_PRUEBA = true; window.TURNOS_SW_PRUEBA = sw; try { localStorage.setItem('turnos-instalar-empresas', JSON.stringify({ ultima: Date.now(), empresas: {} })); } catch (e) { /* nada */ } }, !!o.sw);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errores.push(url + ' ' + e.message)); p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:8771' + url); return p;
  }
  async function entrar(p, correo) { await p.waitForSelector('#entrar-correo');
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', 'clave-prueba-1'); await p.click('#entrar-boton'); await p.waitForSelector('#entrar-form', { state: 'detached' }); await p.waitForTimeout(700); }
  async function ajuste(p, n) { if (!(await p.locator('#perfil-menu').count())) await p.click('#yo'); await p.click('#perfil-menu [data-m="ajustes"]'); await p.click(`#ajustes-lista [data-m="${n}"]`); await p.waitForTimeout(400); }
  const aspecto = async (p) => { await ajuste(p, 'aspecto'); await p.waitForSelector('#logo-bloque'); };
  const imagen = async (p, w, hh, tipo) => Buffer.from(await p.evaluate(([w, hh, tipo]) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d'); g.fillStyle = '#7A1F2B'; g.fillRect(0, 0, w, hh); g.fillStyle = '#fff'; g.font = 'bold ' + Math.round(hh / 2) + 'px sans-serif'; g.fillText('CP', w / 6, hh * 0.68); return c.toDataURL(tipo).split(',')[1]; }, [w, hh, tipo]), 'base64');
  const logoDe = (slug) => uno(`select a.marca->>'logo' from turnos.ajustes_turnos a join comun.negocios n on n.id = a.negocio_id where n.slug = $1`, [slug]);

  // 1) El dueño: sin logo, elige, lo ve, cancela, lo guarda y sale en la cabecera.
  const d = await pagina('/?e=prueba', { dsf: 2 }); await entrar(d, 'dueno@prueba.es'); await aspecto(d);
  await d.screenshot({ path: CAP + '/l1-sin-logo.png', fullPage: true });
  ok(!(await d.locator('#vista input[name=logo]').count()), 'ya no hay que escribir una dirección');
  ok(/inicial/.test(await d.locator('#logo-estado').innerText()) && !(await d.locator('#logo-quitar').isVisible()), 'sin logo: dice que sale la inicial');
  await d.setInputFiles('#logo-archivo', { name: 'mal.png', mimeType: 'image/png', buffer: Buffer.from('no soy una imagen') }); await d.waitForSelector('#logo-error:visible');
  ok(/no se puede abrir/.test(await d.locator('#logo-error').innerText()), 'archivo que no es imagen: aviso claro');
  // v0.69.1: más de 2 MB (aunque sea una imagen de verdad): aviso corto y no se queda nada a medias.
  const pesada = Buffer.concat([await imagen(d, 300, 300, 'image/png'), Buffer.alloc(2 * 1024 * 1024)]);
  await d.setInputFiles('#logo-archivo', { name: 'pesada.png', mimeType: 'image/png', buffer: pesada }); await d.waitForFunction(() => document.querySelector('#logo-error').textContent === 'Máximo 2 MB.');
  ok(await d.locator('#logo-error').isVisible() && await d.locator('#logo-elegir').isVisible() && !(await d.locator('#logo-guardar').isVisible()) && !(await d.locator('#logo-bloque[data-a-medias]').count()), 'más de 2 MB: «Máximo 2 MB.» y puede elegir otra');
  await d.screenshot({ path: CAP + '/l6-maximo.png', fullPage: true });
  const ancho = await imagen(d, 1200, 400, 'image/png'), cuadrada = await imagen(d, 3000, 3000, 'image/jpeg');
  await d.fill('#vista input[name=nombre]', 'Mi App'); // a medias, sin guardar
  await d.setInputFiles('#logo-archivo', { name: 'logo.png', mimeType: 'image/png', buffer: ancho }); await d.waitForSelector('#logo-guardar:visible');
  ok(await d.locator('.vista-previa .logo img').getAttribute('src').then((s) => s.startsWith('blob:')) && !(await d.locator('#cab .logo img').count()), 'se ve cómo queda, sin tocar la cabecera');
  await d.screenshot({ path: CAP + '/l2-vista.png', fullPage: true });
  versionFalsa = '9.9'; await d.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await d.waitForTimeout(900);
  ok(await d.locator('#logo-guardar').isVisible(), 'una versión nueva no recarga la app con el logo sin guardar'); versionFalsa = null;
  await d.click('#logo-cancelar'); ok(await logoDe('prueba') === null && !(await d.locator('.vista-previa .logo img').count()), 'cancelar no guarda nada');
  await d.setInputFiles('#logo-archivo', { name: 'logo.png', mimeType: 'image/png', buffer: ancho }); await d.click('#logo-guardar'); await d.waitForSelector('#logo-quitar:visible');
  const l1 = await logoDe('prueba');
  ok(new RegExp('/logos-turnos/' + A + '/[0-9a-f]{24}\\.png$').test(l1 || ''), 'guardado en la carpeta de su empresa');
  ok(await d.inputValue('#vista input[name=nombre]') === 'Mi App', 'lo que estaba escribiendo sigue ahí');
  ok(await d.locator('#cab .logo img').getAttribute('src') === l1, 'sale en la cabecera');
  const f1 = almacen[l1.split('/logos-turnos/')[1]]; ok(f1.b.readUInt32BE(16) === 512 && f1.b.readUInt32BE(20) === 512 && f1.cache === 'max-age=31536000', 'PNG de 512 px');
  ok(await d.evaluate(async (u) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const px = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).join(); return px(256, 20) === '255,255,255' && px(30, 256) === '122,31,43' && px(481, 256) === '122,31,43'; }, l1), 'una imagen ancha entra entera, sin recortar');
  await d.screenshot({ path: CAP + '/l3-guardado.png', fullPage: true });
  await d.click('#vista button[type=submit]'); await d.waitForTimeout(500);
  ok(await logoDe('prueba') === l1 && await uno(`select marca->>'nombre' from turnos.ajustes_turnos where negocio_id = $1`, [A]) === 'Mi App', 'guardar nombre y color no quita el logo');
  ok(await d.evaluate(() => document.documentElement.scrollWidth) <= 390, 'nada se sale de 390 px');
  // Cambiarlo: nombre nuevo y el anterior no se borra.
  await d.setInputFiles('#logo-archivo', { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: cuadrada }); await d.click('#logo-guardar'); await d.waitForFunction((v) => { const i = document.querySelector('#cab .logo img'); return i && i.src !== v; }, l1);
  const l2 = await logoDe('prueba'); ok(l2 !== l1 && Object.keys(almacen).length === 2, 'cambiarlo: dirección nueva y el viejo no se borra');
  // Sin red: error claro y no se pierde lo elegido.
  await d.setInputFiles('#logo-archivo', { name: 'logo.png', mimeType: 'image/png', buffer: ancho }); red = 'corte'; await d.click('#logo-guardar'); await d.waitForSelector('#logo-error:visible');
  ok(/No hay conexión/.test(await d.locator('#logo-error').innerText()) && await d.locator('#logo-guardar').isVisible(), 'sin red: avisa y lo elegido sigue'); red = 'bien'; await d.click('#logo-cancelar');
  // Icono de la app: sin uno propio, su logo.
  await ajuste(d, 'icono');
  ok(/su logo/.test(await d.locator('#icono-estado').innerText()) && await d.locator('#icono-img').getAttribute('src') === l2, 'icono de la app: sale su logo');
  // Informe en PDF con el logo.
  const pdf = await d.evaluate(async (logo) => { const by = await TurnosPDF.informe({ empresa: 'X', color: '#0E3A5F', logo, comunidad: 'C', mes: 'Diciembre 2026', mesMin: 'diciembre', cubiertos: 0, total: 0, sinCubrir: 0, horas: '0 h', conNombres: true, filas: [], previstos: '', hecho: 'x' }).catch((e) => String(e)); return typeof by === 'string' ? by : new TextDecoder('latin1').decode(by instanceof Blob ? await by.arrayBuffer() : by).includes('/Im1'); }, l2);
  ok(pdf === true, 'el PDF lleva el logo: ' + pdf);

  // 2) Sin haber entrado, con el enlace; y en el correo.
  const e = await pagina('/?e=prueba'); await e.waitForSelector('.entrar .logo img'); ok(await e.locator('.entrar .logo img').getAttribute('src') === l2, 'sale al entrar con el enlace');
  ok(await uno('select public.marca_correo_turnos($1)->>\'logo\'', [A]) === l2, 'sale en los correos');
  const ip = await pagina('/?e=prueba', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }); await ip.waitForTimeout(1200);
  ok(await ip.evaluate(() => document.querySelector('link[rel=apple-touch-icon]').href) === l2, 'iPhone: el icono al instalar es su logo');
  // 3) Sin internet: la segunda vez sale igual.
  const s = await pagina('/?e=prueba', { sw: true }); await s.evaluate(() => navigator.serviceWorker.ready); await s.waitForTimeout(800); await s.reload(); await s.waitForSelector('.entrar .logo img'); await s.waitForTimeout(800);
  ok(await s.evaluate(async (u) => { const c = await caches.open('turnos-logos'); return !!(await c.match(u)); }, l2), 'el logo queda guardado en el móvil para cuando no haya internet');
  red = 'corte'; await s.context().setOffline(true); await s.reload(); await s.waitForTimeout(1500);
  ok(await s.evaluate(() => { const i = document.querySelector('.entrar .logo img'); return !!i && i.naturalWidth === 512; }), 'sin internet, el logo sale igual'); red = 'bien';

  // 4) La función, a mano: lo que no debe pasar.
  const uid = async (c) => jwt(await uno('select auth_id from comun.usuarios where email = $1', [c]), c), png = almacen[l2.split('/logos-turnos/')[1]].b;
  const sube = async (o) => { const r = await atender(new Request(SB, { method: 'POST', headers: Object.assign({ 'content-type': 'image/png' }, o.quien ? { authorization: 'Bearer ' + await uid(o.quien) } : {}, o.h || {}), body: o.b || png })); return r.status + ' ' + ((await r.json()).codigo || 'OK'); };
  const antes = Object.keys(almacen).length;
  ok(await sube({ quien: 'dueno@prueba.es', h: { 'x-negocio': String(B) } }) === '403 SIN_PERMISO', 'el dueño de A no sube a la carpeta de B');
  ok(await sube({}) === '401 SESION_CADUCADA', 'sin sesión, no');
  ok(await sube({ h: { authorization: 'Bearer ' + clave } }) === '401 SESION_CADUCADA', 'la clave no es una sesión');
  ok(await sube({ quien: 'dueno@prueba.es', b: Buffer.alloc(2 * 1024 * 1024 + 1) }) === '413 ARCHIVO_GRANDE', 'más de 2 MB, no');
  // En Supabase, si se contesta sin recibir el archivo entero, la respuesta no llega nunca: hay que leerlo hasta el final.
  let leidos = 0; const largo = new ReadableStream({ pull(c) { if (leidos >= 5) return c.close(); leidos++; c.enqueue(new Uint8Array(1024 * 1024)); } }, { highWaterMark: 0 });
  const rg = await atender(new Request(SB, { method: 'POST', duplex: 'half', headers: { 'content-type': 'image/png', 'content-length': String(5 * 1024 * 1024) }, body: largo }));
  ok(rg.status === 413 && leidos === 5, 'un archivo de 5 MB se recibe entero antes de contestar que es demasiado grande');
  ok(await sube({ quien: 'dueno@prueba.es', b: Buffer.from('<svg onload=alert(1)>'.padEnd(60)) }) === '400 ARCHIVO_NO_VALIDO', 'un texto disfrazado de PNG, no');
  ok(await sube({ quien: 'dueno@prueba.es', b: ancho }) === '400 ARCHIVO_NO_VALIDO', 'PNG que no es de 512 px, no');
  ok(await sube({ quien: 'dueno@prueba.es', h: { 'content-type': 'image/svg+xml' } }) === '400 ARCHIVO_NO_VALIDO', 'SVG, no');
  ok(await sube({ quien: 'dueno@prueba.es', h: { 'x-negocio': '../1' } }) === '400 FALTAN_DATOS', 'carpeta rara, no');
  ok(Object.keys(almacen).length === antes, 'nada de eso ha subido nada');
  ok(await sube({ quien: 'dueno@prueba.es', b: cuadrada, h: { 'content-type': 'image/jpeg' } }) === '200 OK', 'JPG sí vale');

  // 5) Quitar: vuelve la inicial.
  await aspecto(d); await d.click('#logo-quitar'); await d.waitForSelector('#preg-si'); await d.screenshot({ path: CAP + '/l4-quitar.png' }); await d.click('#preg-si'); await d.waitForSelector('#logo-quitar', { state: 'hidden' }); await d.waitForTimeout(300);
  ok(await logoDe('prueba') === null && !(await d.locator('#cab .logo img').count()), 'quitar: vuelve la inicial');

  // 6) La plataforma, el de la empresa B; guardar la ficha no lo quita.
  const p = await pagina('/plataforma/', { dsf: 2 }); await p.fill('input[name=correo]', 'plataforma@prueba.es'); await p.fill('input[name=clave]', 'clave-prueba-1'); await p.click('button[type=submit]');
  await p.click('.empresa:has-text("Limpiezas B")'); await p.setInputFiles('#logo-archivo', { name: 'l.png', mimeType: 'image/png', buffer: ancho }); await p.waitForSelector('#logo-guardar:visible');
  await p.locator('#logo-bloque').scrollIntoViewIfNeeded(); await p.screenshot({ path: CAP + '/l5-plataforma.png' });
  await p.click('#logo-guardar'); await p.waitForSelector('#logo-quitar:visible'); const lb = await logoDe('empresa-b');
  ok(new RegExp('/logos-turnos/' + B + '/').test(lb || '') && pedidos[pedidos.length - 1] === String(B), 'la plataforma pone el de B en la carpeta de B');
  await p.click('#hoja button[type=submit]'); await p.waitForTimeout(600); ok(await logoDe('empresa-b') === lb, 'guardar la ficha no quita el logo');
  ok(await p.locator('.empresa:has-text("Limpiezas B") img').getAttribute('src') === lb, 'sale en la lista de empresas');
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'plataforma: nada se sale');

  if (errores.length) fallos.push('errores: ' + errores.join(' | '));
  console.log(fallos.length ? JSON.stringify(fallos, null, 1) : 'LOGO_OK ' + n);
  await nav.close(); await db.end(); srv.close(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error('ERROR', e, fallos, errores); process.exit(1); });
