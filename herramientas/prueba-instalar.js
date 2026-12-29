/* v0.67 · prueba fija (bases v28, punto 6): la app pide que la pongan en la pantalla de inicio, sin agobiar.
   Datos inventados, sin Postgres. Uso: CAP=<carpeta> node herramientas/prueba-instalar.js  (acaba en INSTALAR_OK) */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || require('os').tmpdir();
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const UA = { iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  facebook: 'Mozilla/5.0 (Linux; Android 14; SM-A546B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0]',
  ordenador: undefined };
const ROLES = { dueno: { es_dueno: true, permisos: [], rol: 'Dueño' }, administracion: { permisos: ['preguntar', 'ver_cuadrante', 'editar_cuadrante'], rol: 'Administración' },
  encargado: { permisos: ['preguntar', 'ver_cuadrante'], rol: 'Encargado' }, conserje: { permisos: ['mis_turnos'], rol: 'Conserje' },
  limpiadora: { permisos: ['mis_turnos'], rol: 'Limpiadora' }, contabilidad: { permisos: ['tareas'], rol: 'Contabilidad' } };
const ID = '00000000-0000-0000-0000-000000000001', e64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600, SESION = JSON.stringify({ access_token: e64({ alg: 'HS256', typ: 'JWT' }) + '.' + e64({ sub: ID, exp, role: 'authenticated' }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: ID, aud: 'authenticated' } });
const hoy = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Madrid' }), espera = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = http.createServer((q, r) => { let p = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[path.extname(p)] || 'text/plain' }); r.end(d); }); }).listen(0, async () => {
  const URL_APP = 'http://localhost:' + srv.address().port + '/', b = await chromium.launch(), mal = [], errores = []; let bien = 0;
  const ok = (caso, que, v, visto) => { if (v) bien++; else mal.push(caso + ': ' + que + (visto === undefined ? '' : ' → ' + JSON.stringify(visto))); };
  async function movil(rol, nav, o) {
    o = o || {};
    const ctx = await b.newContext({ viewport: { width: 390, height: o.alto || 844 }, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', userAgent: UA[nav] }), m = { red: true };
    await ctx.addInitScript((st) => { if (st) Object.defineProperty(navigator, 'standalone', { value: true }); window.addEventListener('beforeinstallprompt', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }); }, !!o.instalada);
    await ctx.route(/supabase\.co/, async (rt) => {
      const u = new URL(rt.request().url()), f = u.pathname.split('/').pop(), json = (x) => rt.fulfill({ contentType: 'application/json', body: JSON.stringify(x) });
      if (!m.red) return rt.abort('internetdisconnected');
      if (rt.request().method() === 'OPTIONS') return rt.fulfill({ status: 204 });
      if (f === 'manifiesto_turnos') { m.leidos = (m.leidos || 0) + 1; m.slug = u.searchParams.get('p_slug'); return o.sinManifiesto ? rt.abort() : json({ name: o.empresa || 'Prueba', icons: o.icono ? [{ src: o.icono }] : [{ src: 'https://turnos.autonomialab.es/icons/icono-192.png' }, { src: 'x' }, { src: 'y' }] }); }
      if (f === 'yo_turnos') return json(Object.assign({ usuario_id: 1, nombre: 'Carlos', activo: true, empresa: { nombre: 'Prueba', slug: 'prueba' }, marca: { nombre: 'Prueba', color: '#0E3A5F' } }, ROLES[rol]));
      if (f === 'datos_turnos') return json({ negocio: 'Prueba', franjas: {}, comunidades: [{ id: 1, nombre: 'Edificio Sur', activo: true }], trabajadores: [{ id: 1, nombre: 'Ana Uno', activo: true }], fijos: [], cambios: [], puestos: [], festivos: [], meses: [], meses_com: [], dia: [{ id: 1, fecha: hoy, comunidad_id: 1, trabajador_id: 1, desde: '07:00', hasta: '15:00' }] });
      if (f === 'mis_turnos_turnos') return json({ persona: 'Luis Prueba', franjas: {}, ausencias: [], turnos: [{ fecha: hoy, franja: 'manana', desde: '00:00', hasta: '23:59', comunidad: 'Edificio Sur' }] });
      if (f === 'equipo_turnos') return json({ miembros: [], roles: [] });
      return json(f === 'mis_vistos_turnos' ? null : /matices|telefonos/.test(f) ? {} : []);
    });
    const p = m.p = await ctx.newPage(); p.on('pageerror', (x) => errores.push(rol + ' ' + nav + ': ' + x.message));
    await p.goto(URL_APP + 'no-existe'); if (!o.sinSesion) await p.evaluate((s) => localStorage.setItem('turnos-sesion', s), SESION);
    if (o.antes) await p.evaluate((x) => localStorage.setItem('turnos-instalar-empresas', JSON.stringify(x.empresas ? x : { empresas: { prueba: x } })), o.antes);
    m.abrir = () => p.goto(URL_APP + (o.ruta || ''));
    m.sale = async (ms) => { try { await p.waitForSelector('#instalar', { state: 'visible', timeout: ms }); return true; } catch (e) { return false; } };
    m.txt = () => p.evaluate(() => document.getElementById('hoja').innerText);
    m.dato = (e) => p.evaluate((q) => (JSON.parse(localStorage.getItem('turnos-instalar-empresas') || '{}').empresas || {})[q] || {}, e || 'prueba');
    m.boton = (r) => p.evaluate((res) => { const e = new Event('beforeinstallprompt', { cancelable: true }); window.PEDIDO = 0;
      e.prompt = () => { window.PEDIDO++; return res === 'falla' ? Promise.reject(new Error('no')) : Promise.resolve(); }; e.userChoice = Promise.resolve({ outcome: res }); window.dispatchEvent(e); }, r);
    m.fin = () => ctx.close();
    await m.abrir(); return m;
  }
  const casos = [];
  for (const r of Object.keys(ROLES)) {
    casos.push(async () => { const c = r + ' iPhone', m = await movil(r, 'iphone');   // letra grande y pantalla corta incluidas
      ok(c, 'lo pide', await m.sale(9000)); const t = await m.txt();
      ok(c, 'con los pasos y que habrá que entrar otra vez', /compartir/.test(t) && /Añadir a pantalla de inicio/.test(t) && /entrar otra vez/.test(t), t);
      ok(c, 'nada se sale', await m.p.evaluate(() => document.documentElement.scrollWidth <= 390 && document.querySelector('.hoja').scrollWidth <= 390));
      await m.p.screenshot({ path: CAP + '/instalar-iphone-' + r + '.png' });
      await m.p.click('#ins-no'); await espera(400); const d = await m.dato(), dias = (d.cuando - Date.now()) / 86400000;
      ok(c, '«Ahora no»: vuelve a la semana', !d.hecha && d.veces === 1 && dias > 6.9 && dias < 7.1, d);
      await m.abrir(); ok(c, 'y no lo pide al volver a abrir', !(await m.sale(7000))); await m.fin(); });
    casos.push(async () => { const c = r + ' Android', m = await movil(r, 'android'); await espera(800); await m.boton('accepted');
      ok(c, 'lo pide con un botón', await m.sale(9000) && await m.p.isVisible('#ins-si') && !(await m.p.$('#ins-pasos')));
      if (r === 'encargado') await m.p.screenshot({ path: CAP + '/instalar-android-boton.png' });
      await m.p.click('#ins-si'); await espera(300);
      ok(c, 'sale la ventana del móvil, se cierra y queda hecho', await m.p.evaluate(() => window.PEDIDO === 1 && document.getElementById('velo').hidden) && (await m.dato()).hecha, await m.dato());
      await m.fin(); });
  }
  casos.push(async () => { const m = await movil('conserje', 'android'); ok('Android sin botón', 'espera antes de dar los pasos', !(await m.sale(9000))); ok('Android sin botón', 'da los pasos', await m.sale(12000) && /tres puntos/.test(await m.txt()));
    await m.p.screenshot({ path: CAP + '/instalar-android-pasos.png' });
    await m.boton('falla'); ok('Android sin botón', 'si llega el botón, cambia solo', await m.p.isVisible('#ins-si')); await m.p.click('#ins-si'); await espera(300);
    ok('Android sin botón', 'si el botón falla, vuelven los pasos', await m.p.isVisible('#ins-pasos')); await m.p.click('#ins-ya'); ok('Android sin botón', '«Ya la he puesto»', (await m.dato()).hecha); 
    await m.boton('dismissed'); ok('Android sin botón', 'si la quitó, se podrá volver a pedir', !(await m.dato()).hecha); await m.fin(); });
  casos.push(async () => { const m = await movil('conserje', 'samsung'); ok('Samsung Internet', 'sus pasos', await m.sale(21000) && /tres rayas/.test(await m.txt())); await m.fin(); });
  casos.push(async () => { const m = await movil('dueno', 'chromeIos'); ok('Chrome en iPhone', 'sus pasos', await m.sale(9000) && /junto a la dirección/.test(await m.txt())); await m.fin(); });
  casos.push(async () => { const m = await movil('encargado', 'iphone', { alto: 560 }); await m.sale(9000); await m.p.evaluate(() => { document.querySelectorAll('.instalar, .instalar *').forEach((e) => { e.dataset.f = parseFloat(getComputedStyle(e).fontSize); }); document.querySelectorAll('.instalar, .instalar *').forEach((e) => { e.style.fontSize = e.dataset.f * 1.3 + 'px'; }); });
    ok('letra al 130 %', 'nada se sale y se llega al último botón', await m.p.evaluate(() => { const x = document.querySelector('.hoja'); x.scrollTop = 9999; const q = document.getElementById('ins-no').getBoundingClientRect(); return x.scrollWidth <= 390 && q.bottom <= innerHeight && q.top > 0; }));
    await m.p.screenshot({ path: CAP + '/instalar-letra130.png' }); await m.fin(); });
  // Cuándo NO se pide.
  const no = (caso, rol, nav, o, antes) => casos.push(async () => { const m = await movil(rol, nav, o); if (antes) await antes(m); ok(caso, 'no lo pide', !(await m.sale(9000))); await m.fin(); });
  no('ya instalada', 'conserje', 'iphone', { instalada: true }); no('ordenador', 'dueno', 'ordenador'); no('dentro de Facebook', 'conserje', 'facebook', {}, (m) => m.boton('accepted'));
  no('demostración', 'conserje', 'iphone', { ruta: '?ejemplo' }); no('sin entrar', 'conserje', 'iphone', { sinSesion: true });
  no('ya dijo que la puso', 'conserje', 'iphone', { antes: { hecha: true } });
  no('sin conexión', 'conserje', 'iphone', {}, async (m) => { await m.p.waitForSelector('text=Edificio Sur'); m.red = false; await m.abrir(); });
  no('ver como', 'dueno', 'iphone', {}, async (m) => { await m.p.click('#yo'); await m.p.click('[data-m=ajustes]'); await m.p.click('[data-m=vercomo]'); await m.p.click('#hoja button:has-text("Encargado")'); await m.p.waitForSelector('#vercomo:not([hidden])'); });
  no('con algo abierto', 'dueno', 'iphone', {}, (m) => m.p.click('#yo'));
  no('tocando la pantalla', 'conserje', 'iphone', {}, (m) => { m.toca = setInterval(() => m.p.mouse.click(195, 700).catch(() => clearInterval(m.toca)), 1000); });
  casos.push(async () => { const m = await movil('conserje', 'iphone', { antes: { veces: 1, cuando: Date.now() - 1000 } }); ok('pasada la semana', 'lo vuelve a pedir', await m.sale(9000)); const d = await m.dato(); ok('pasada la semana', 'y luego al mes', d.veces === 2 && Math.round((d.cuando - Date.now()) / 86400000) === 30, d); await m.fin(); });
  casos.push(async () => { const m = await movil('dueno', 'iphone', { antes: { hecha: true } }); await m.p.click('#yo'); await m.p.click('[data-m=instalar]'); ok('desde el perfil', 'siempre a mano', await m.sale(1000)); await m.p.goBack(); await espera(300); ok('desde el perfil', '«Atrás» la cierra', await m.p.evaluate(() => document.getElementById('velo').hidden)); await m.fin(); });

  // v0.86: cada empresa lleva su cuenta, y nunca dos avisos el mismo día en el mismo móvil.
  const AYER = Date.now() - 25 * 3600000;
  casos.push(async () => { const c = 'otra empresa en el mismo móvil', m = await movil('dueno', 'iphone', { ruta: '?e=otra', antes: { ultima: AYER, empresas: { otra: { hecha: true, veces: 1 } } } });
    ok(c, 'aquí sí lo pide', await m.sale(9000)); await m.p.click('#ins-ya'); ok(c, 'queda hecha la suya', (await m.dato()).hecha); ok(c, 'y la otra como estaba', (await m.dato('otra')).veces === 1); await m.fin(); });
  casos.push(async () => { const c = 'botón de otra empresa', m = await movil('dueno', 'android'); await m.p.waitForSelector('#yo'); await espera(500);
    await m.p.evaluate(() => window.TurnosMarca.deCuenta('otra')); await m.boton('accepted'); await m.p.evaluate(() => window.TurnosMarca.deCuenta('prueba'));
    await m.p.click('#yo'); await m.p.click('[data-m=instalar]'); ok(c, 'no se usa: da los pasos', await m.p.isVisible('#ins-pasos') && !(await m.p.$('#ins-si'))); await m.fin(); });
  no('ya se pidió hoy en otra empresa', 'conserje', 'iphone', { antes: { ultima: Date.now() - 3600000, empresas: { otra: { veces: 1 } } } });
  no('a los 20 días de la segunda vez', 'conserje', 'iphone', { antes: { ultima: AYER, empresas: { prueba: { veces: 2, cuando: Date.now() + 10 * 86400000 } } } });
  casos.push(async () => { const m = await movil('conserje', 'iphone', { instalada: true, ruta: '?e=prueba' }); await m.p.waitForSelector('text=Edificio Sur'); ok('abierta desde el icono', 'queda hecha', (await m.dato()).hecha); await m.fin(); });

  // v0.68: el icono de la empresa también en el iPhone (apple-touch-icon), y nunca el de otra.
  const SUYO = 'https://ejemplo.supabase.co/storage/iconos/25-a.png';
  const icono = (caso, nav, o, espero, lee) => casos.push(async () => { const m = await movil('conserje', nav, Object.assign({ ruta: '?e=prueba' }, o)); await m.p.waitForSelector('text=Edificio Sur'); await espera(700);
    const x = await m.p.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]').href); ok('icono: ' + caso, 'el que toca', x.endsWith(espero), x);
    ok('icono: ' + caso, 'lecturas', lee ? m.leidos >= 1 : !m.leidos, m.leidos); await m.fin(); });
  const LA_T = '/icons/icono-180.png';
  icono('iPhone con icono propio', 'iphone', { icono: SUYO }, SUYO, true); icono('Chrome en iPhone', 'chromeIos', { icono: SUYO }, SUYO, true);
  icono('iPhone sin icono propio', 'iphone', {}, LA_T, true); icono('cuenta de otra empresa', 'iphone', { icono: SUYO, empresa: 'Otra' }, LA_T, true);
  icono('la base no contesta', 'iphone', { sinManifiesto: true }, LA_T, true); icono('icono que no es https', 'iphone', { icono: 'http://x/y.png' }, LA_T, true);
  icono('iPhone abierto sin el enlace', 'iphone', { icono: SUYO, ruta: '' }, SUYO, true); icono('Android no lo necesita', 'android', { icono: SUYO }, LA_T, false);
  casos.push(async () => { const m = await movil('conserje', 'iphone', { icono: SUYO, ruta: '?e=otra-empresa' }); await m.p.waitForSelector('text=Edificio Sur'); await espera(700);
    ok('icono: enlace de otra empresa', 'manda la cuenta', m.slug === 'prueba', m.slug); await m.fin(); });

  const cola = casos.slice(); await Promise.all(Array.from({ length: 6 }, async () => { while (cola.length) { const f = cola.shift(); try { await f(); } catch (e) { mal.push('CAYÓ: ' + f.toString().slice(0, 90) + ' → ' + e.message.slice(0, 200)); } } }));
  console.log('✓ ' + bien + ' comprobaciones en ' + casos.length + ' móviles'); mal.concat(errores).forEach((x) => console.log('✗ ' + x));
  console.log(mal.length || errores.length ? 'INSTALAR_MAL' : 'INSTALAR_OK'); if (mal.length || errores.length) process.exitCode = 1;
  await b.close(); srv.close();
});
