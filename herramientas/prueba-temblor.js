/* v0.87 · prueba fija: la cabecera no tiembla. Al deslizar un poco, el título se encogía, Chrome recolocaba la página, la app creía
   que se había vuelto arriba y el título crecía otra vez, sin parar (Carlos, 29 dic, con vídeo). Datos inventados, sin Postgres.
   Uso: CAP=<carpeta> node herramientas/prueba-temblor.js  (acaba en TEMBLOR_OK) */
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
      if (f === 'datos_turnos') return json({ negocio: 'Prueba', franjas: {}, comunidades: Array.from({ length: o.comunidades || 1 }, (_, i) => ({ id: i + 1, nombre: i ? 'Edificio ' + i : 'Edificio Sur', activo: true })), trabajadores: Array.from({ length: o.personas || 1 }, (_, i) => ({ id: i + 1, nombre: i ? 'Persona ' + i : 'Ana Uno', activo: true })), fijos: [], cambios: [], puestos: [], festivos: [], meses: [], meses_com: [], dia: [{ id: 1, fecha: hoy, comunidad_id: 1, trabajador_id: 1, desde: o.desde || '07:00', hasta: o.desde ? '08:00' : '15:00' }] });
      if (f === 'mis_turnos_turnos') return json(o.mis || { persona: 'Luis Prueba', franjas: {}, ausencias: [], turnos: [{ fecha: hoy, franja: 'manana', desde: '00:00', hasta: '23:59', comunidad: 'Edificio Sur' }] });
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
  const YA = { ultima: Date.now(), empresas: {} };
  const PANTALLAS = { servicio: ['informes'], horas: ['informes', 'Horas'], sustituciones: ['informes', 'Sustituciones'], gestoria: ['informes', 'Gestoría'], personas: ['personas'], comunidades: ['personas', 'Comunidades'], turnos: ['mes'], inicio: [] };
  async function pantalla(nombre, alto) {
    const m = await movil('dueno', 'android', { alto, personas: 25, comunidades: 12, antes: YA }), p = m.p, c = nombre + ' ' + alto;
    await p.waitForSelector('#tabs button'); await espera(700);
    const [t, sub] = PANTALLAS[nombre];
    if (t) { await p.evaluate((x) => { const q = [...document.querySelectorAll('#tabs button')]; (q.find((b) => b.dataset.t === x || b.dataset.p === x) || q.find((b) => new RegExp({ informes: 'Informes', personas: 'Datos', mes: 'Turnos' }[x]).test(b.textContent))).click(); }, t); await espera(500); }
    if (sub) { await p.click('.fijo-sub button:has-text("' + sub + '")'); await espera(400); }
    const r = await p.evaluate(async () => {
      const dormir = (ms) => new Promise((f) => setTimeout(f, ms)), H = document.documentElement, L = document.querySelector('.vista .mesl'), S = L || document.scrollingElement;
      let cambios = 0; new MutationObserver(() => { const e = H.classList.contains('tit-encogido'); if (e !== H._e) { H._e = e; cambios++; } }).observe(H, { attributes: true, attributeFilter: ['class'] }); H._e = H.classList.contains('tit-encogido');
      const mal = [], max = S.scrollHeight - S.clientHeight; let encoge = 0, salto = 0, donde = null;
      for (let y = 30; y <= Math.min(max, 190); y += 8) {
        S.scrollTop = 0; await dormir(260); cambios = 0;
        S.scrollTop = y; await dormir(420); const enc = H.classList.contains('tit-encogido');
        if (cambios > 1) mal.push([y, cambios]); if (enc) encoge++;
        if (!L) { const d = Math.abs(S.scrollTop - y); if (d > salto) { salto = d; donde = [y, S.scrollTop, max, S.scrollHeight - S.clientHeight]; } }
        if (!L && enc) { const tit = document.querySelector('#vista > .tit').getBoundingClientRect().bottom, sig = document.querySelector('#vista > .cuerpo').getBoundingClientRect().top; if (sig > tit + 1) mal.push(['hueco', y, sig - tit]); }
      }
      S.scrollTop = 0; await dormir(300);
      return { donde, max, encoge, salto, mal, crece: !H.classList.contains('tit-encogido') };
    });
    ok(c, 'no tiembla ni deja hueco', !r.mal.length, r.mal); ok(c, 'la página se queda donde el dedo la dejó', r.salto <= 1, r.donde); ok(c, 'arriba del todo, el título crece', r.crece);
    if (r.max > 260) ok(c, 'se sigue encogiendo', r.encoge > 0, r);
    await m.fin();
  }
  const casos = [];
  for (const n of Object.keys(PANTALLAS)) for (const a of [640, 780]) casos.push(() => pantalla(n, a));
  // «Cambiar turno»: el título y la tarjeta también se encogen, sin temblar ni mover la lista. Y el turno de las 0:00 dice qué noche es.
  casos.push(async () => { const c = 'cambiar turno', m = await movil('dueno', 'android', { alto: 640, personas: 40, desde: '00:00', antes: YA }), p = m.p;
    await p.waitForSelector('#tabs button'); await espera(700); await p.click('#tabs button:has-text("Turnos")'); await p.waitForSelector('.mesl .cm-p');
    const D = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], n = new Date(hoy + 'T12:00:00Z').getUTCDay(), frase = 'Noche del ' + D[(n + 6) % 7] + ' al ' + D[n];
    ok(c, 'el mes dice qué noche es', (await p.innerText('.mesl')).includes(frase), await p.innerText('.mesl')); await p.screenshot({ path: CAP + '/noche-mes.png' });
    await p.click('.mesl .cm-p'); await p.waitForSelector('#tp-fija'); await espera(400); ok(c, 'y la tarjeta', (await p.innerText('#tp-fija')).includes(frase)); await p.screenshot({ path: CAP + '/noche-turno.png' });
    const r = await p.evaluate(async () => { const dormir = (ms) => new Promise((f) => setTimeout(f, ms)), H = document.querySelector('.velo-pag .hoja'), F = document.getElementById('tp-fija'), L = H.querySelector('.to-clara');
      let n = 0, e = false; new MutationObserver(() => { const x = F.classList.contains('encogida'); if (x !== e) { e = x; n++; } }).observe(F, { attributes: true, attributeFilter: ['class'] });
      const mal = [], lista = L.getBoundingClientRect().top; let enc = 0; for (let y = 30; y <= 260; y += 12) { H.scrollTop = 0; await dormir(250); n = 0; H.scrollTop = y; await dormir(400); if (e) enc++; const d = Math.abs(lista - H.scrollTop - L.getBoundingClientRect().top);
        if (n > 1 || Math.abs(H.scrollTop - y) > 1 || d > 1.5) mal.push([y, n, H.scrollTop, d]); } return { mal, enc }; });
    ok(c, 'no tiembla ni se mueve la lista', !r.mal.length, r.mal); ok(c, 'se sigue encogiendo', r.enc > 0, r); await m.fin(); });

  const cola = casos.slice(); await Promise.all(Array.from({ length: 6 }, async () => { while (cola.length) { const f = cola.shift(); try { await f(); } catch (e) { mal.push('CAYÓ: ' + f.toString().slice(0, 90) + ' → ' + e.message.slice(0, 200)); } } }));
  console.log('✓ ' + bien + ' comprobaciones en ' + casos.length + ' pantallas'); mal.concat(errores).forEach((x) => console.log('✗ ' + x));
  console.log(mal.length || errores.length ? 'TEMBLOR_MAL' : 'TEMBLOR_OK'); if (mal.length || errores.length) process.exitCode = 1;
  await b.close(); srv.close();
});
