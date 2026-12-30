/* v0.94 · prueba fija del tablero en directo (demostración del dueño): sin Postgres.
   Uso: CAP=<carpeta> node herramientas/prueba-tablero.js  (acaba en TABLERO_OK) */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = process.env.RAIZ || path.join(__dirname, '..'), CAP = process.env.CAP || require('os').tmpdir();
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const e64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url'), ID = '00000000-0000-0000-0000-000000000001';
const sesion = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return JSON.stringify({ access_token: e64({ alg: 'HS256', typ: 'JWT' }) + '.' + e64({ sub: ID, exp, role: 'authenticated' }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: ID, aud: 'authenticated' } }); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const mal = [];
const ok = (que, bien, visto) => { if (bien) n++; else mal.push(que + (visto === undefined ? '' : ' → ' + JSON.stringify(Object.assign({}, visto, { todo: 0 })).slice(0, 300))); };

const srv = http.createServer((q, r) => { let p = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[path.extname(p)] || 'text/plain' }); r.end(d); }); }).listen(0, async () => {
  const BASE = 'http://localhost:' + srv.address().port + '/', b = await chromium.launch();
  const ROLES = { dueno: { es_dueno: true, permisos: [], rol: 'Dueño' }, admin: { permisos: ['preguntar', 'ver_cuadrante', 'editar_cuadrante', 'tareas'], rol: 'Administración' } };
  const rolesBase = [{ id: 1, nombre: 'Encargado', permisos: ['preguntar', 'ver_cuadrante'], activo: true }, { id: 2, nombre: 'Administración', permisos: ['editar_cuadrante', 'tareas'], activo: true }];
  async function movil(rol) {
    const m = { pide: 0, guardado: [], tarda: 0, falla: false };
    const ctx = m.ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' });
    await ctx.route(/supabase\.co/, async (rt) => { m.pide++;
      const u = new URL(rt.request().url()), f = u.pathname.split('/').pop();
      const json = (o, s) => rt.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) }).catch(() => 0);
      if (u.pathname.startsWith('/auth/')) return json({});
      if (/^(guardar_|dar_acceso|nombre_miembro)/.test(f) && f !== 'guardar_vistos_turnos') {
        m.guardado.push(f); if (m.tarda) await espera(m.tarda);
        return m.falla ? json({ code: 'P0001', message: 'NOMBRE_REPETIDO' }, 400) : json({ id: 1, sin_cubrir: 0, nombre: 'Prueba', color: '#1F4E99' });
      }
      if (f === 'yo_turnos') return json(Object.assign({ usuario_id: 1, nombre: 'Ana', activo: true, empresa: { nombre: 'Prueba', slug: 'prueba' }, marca: { nombre: 'Prueba', color: '#1F4E99' } }, ROLES[rol]));
      if (f === 'datos_turnos') return json({ negocio: 'Prueba', franjas: {}, comunidades: [{ id: 1, nombre: 'Edificio Sur', direccion: 'Calle Uno 1, Sevilla', alias: [], activo: true }], trabajadores: [{ id: 1, nombre: 'Luis Prueba', activo: true }, { id: 2, nombre: 'Eva Prueba', activo: true }], fijos: [], cambios: [],
        puestos: [{ id: 1, comunidad_id: 1, desde: '7:00', hasta: '15:00', dias: [1, 2, 3, 4, 5], personas: { 1: 1 }, activo: true }], festivos: [], meses: [], meses_com: [], dia: [] });
      if (f === 'equipo_turnos') return json({ miembros: [{ id: 5, nombre: 'Eva Prueba', email: 'eva@ejemplo.es', rol_id: 2, rol: 'Administración', activo: true }], roles: rolesBase });
      return json(/matices|telefonos/.test(f) ? {} : f === 'icono_turnos' ? { icono: null } : []);
    });
    const p = m.p = await ctx.newPage(); p.setDefaultTimeout(4000); p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => mal.push(rol + ': error de la página ' + e.message));
    await p.goto(BASE + '404'); await p.evaluate((s) => localStorage.setItem('turnos-sesion', s), sesion());
    m.abre = async () => { await p.goto(BASE); await espera(700); };
    m.tab = async (k) => { await p.click('#tabs [data-p="' + k + '"]'); await espera(250); };
    m.atras = async () => { await p.evaluate(() => history.back()); await espera(250); };   // lo mismo que el botón del móvil
    m.preg = async () => (await p.locator('#preg').count()) ? (await p.innerText('#preg')).replace(/\n+/g, ' | ') : '';
    m.hoja = () => p.evaluate(() => !document.getElementById('velo').hidden);
    m.donde = () => p.evaluate(() => (document.querySelector('#vista h1') || {}).textContent);
    m.quedarse = async () => { await p.click('#preg-no'); await espera(200); };
    m.irse = async () => { await p.click('#preg-si'); await espera(350); };
    return m;
  }
  try {
    const m = await movil('dueno'), p = m.p; await m.abre(); await p.waitForSelector('#abrir-tablero');
    await p.locator('#abrir-tablero').scrollIntoViewIfNeeded(); await p.screenshot({ path: CAP + '/tb-0-inicio.png' });
    const foto = () => p.evaluate(() => { const t = document.getElementById('tablero'), f = t.querySelector('.tb-rejilla');
      return { n: t.querySelector('.tb-num b').textContent, on: t.querySelectorAll('.tb-com.on').length, txt: t.querySelector('.tb-res p').innerText, todo: t.innerText, sale: t.scrollWidth - t.clientWidth, alto: t.scrollHeight - t.clientHeight, dentro: [...t.querySelectorAll('.tb-dentro > *, .tb-cab > *, .tb-com *')].every((x) => { const r = x.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }),
        corta: [...t.querySelectorAll('.tb-com')].filter((c) => c.scrollWidth > c.clientWidth).length, col: getComputedStyle(f).gridTemplateColumns.split(' ').length }; });
    await espera(600); const pide = m.pide;
    await p.click('#abrir-tablero'); await espera(300); let v = await foto();
    ok('abre con los dos de noche encendidos', v.n === '2' && v.on === 2 && /Próximo turno/.test(v.todo) && /desde anoche/.test(v.todo), v);
    ok('dice que es una demostración y lleva el nombre de la empresa', /Demostración: comunidades, nombres y fichajes inventados/.test(v.todo) && /^P\s+Prueba/.test(v.todo), v.todo.slice(0, 60));
    ok('no hay ninguna comunidad ni persona de la empresa', !/Luis Prueba|Eva/.test(v.todo));
    await p.locator('.tb-com').nth(4).click(); v = await foto();
    ok('al tocar una apagada, ficha', v.n === '3' && /Iván acaba de fichar en Las Palmeras/.test(v.todo), v);
    await p.locator('.tb-com').nth(4).click(); ok('otro toque no ficha dos veces', (await foto()).n === '3');
    await espera(8600); await p.screenshot({ path: CAP + '/tb-1-movil.png' });
    await espera(6200); v = await foto(); ok('acaba con todas', v.n === '6' && v.on === 6 && /^Todas las comunidades, con su conserje/.test(v.txt), v);
    ok('cabe en el móvil', v.sale <= 0 && !v.corta && v.dentro && v.col === 1, v);
    for (const [w, a, col] of [[320, 640, 1], [768, 1024, 2], [844, 390, 2], [1366, 768, 3], [1920, 1080, 3]]) { await p.setViewportSize({ width: w, height: a }); await espera(150); v = await foto();
      ok('cabe a ' + w, v.sale <= 0 && !v.corta && v.dentro && v.col === col && (w < 1000 || v.alto <= 0), v); await p.screenshot({ path: CAP + '/tb-2-' + w + '.png' }); }
    await p.setViewportSize({ width: 390, height: 844 });
    ok('con el tablero abierto no se recarga ni sale el aviso de instalar', await p.locator('.ct-pantalla').count() === 1);
    await p.click('#tb-repetir'); v = await foto(); ok('«Repetir» empieza de nuevo', v.n === '2' && /6:52/.test(v.todo), v);
    ok('no pide ni guarda nada en la base', m.pide === pide && !m.guardado.length, [pide, m.pide]);
    await m.atras(); ok('«Atrás» lo cierra y se queda en Inicio', !(await p.locator('#tablero').count()) && await m.donde() === 'Su equipo' && !(await p.evaluate(() => document.body.classList.contains('sin-scroll'))));
    await p.click('#abrir-tablero'); await p.click('#tb-cerrar'); await espera(200); ok('la X lo cierra', !(await p.locator('#tablero').count()));
    await p.click('#abrir-tablero'); await p.keyboard.press('Escape'); await espera(200); ok('y se puede volver a abrir', !(await p.locator('#tablero').count()) && await m.donde() === 'Su equipo');
    const ad = await movil('admin'); await ad.abre(); ok('Administración no lo ve', !(await ad.p.locator('#abrir-tablero').count()) && await ad.donde() === 'Inicio', await ad.donde());
  } catch (e) { mal.push('se paró: ' + e.message); }
  await b.close(); srv.close();
  if (mal.length) { console.log('FALLOS ' + mal.length + '\n' + mal.join('\n')); process.exit(1); }
  console.log('TABLERO_OK ' + n);
});
