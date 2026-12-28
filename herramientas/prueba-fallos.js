/* v0.81 · prueba fija del aviso de fallos (bases v22, punto 5): datos inventados, sin Postgres.
   Uso: CAP=<carpeta> node herramientas/prueba-fallos.js  (acaba en FALLOS_OK) */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = process.env.RAIZ || path.join(__dirname, '..'), CAP = process.env.CAP || require('os').tmpdir();
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const VERSION = /VERSION = '([0-9.]+)'/.exec(fs.readFileSync(path.join(RAIZ, 'js/app.js'), 'utf8'))[1];
const e64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url'), ID = (n) => '00000000-0000-0000-0000-00000000000' + n;
const sesion = (n) => { const exp = Math.floor(Date.now() / 1000) + 3600; return JSON.stringify({ access_token: e64({ alg: 'HS256', typ: 'JWT' }) + '.' + e64({ sub: ID(n), exp, role: 'authenticated' }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: ID(n), aud: 'authenticated' } }); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const mal = [];
const ok = (que, bien, visto) => { if (bien) n++; else mal.push(que + (visto === undefined ? '' : ' → ' + JSON.stringify(visto).slice(0, 400))); };

const srv = http.createServer((q, r) => { let p = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[path.extname(p)] || 'text/plain' }); r.end(d); }); }).listen(0, async () => {
  const BASE = 'http://localhost:' + srv.address().port + '/', b = await chromium.launch();
  const ROLES = { dueno: { es_dueno: true, permisos: [], rol: 'Dueño' }, conserje: { permisos: ['mis_turnos'], rol: 'Conserje' }, encargado: { permisos: ['preguntar', 'ver_cuadrante'], rol: 'Encargado' } };
  async function movil(rol, clave, opciones) {
    const m = { corte: false, apuntados: [], falla: {}, plataforma: { nuevos: 0, hasta: 0, lista: [] }, vistos: null, intentos: 0 };
    const ctx = await b.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' }, opciones));
    await ctx.route(/supabase\.co/, (rt) => {
      const u = new URL(rt.request().url()), f = u.pathname.split('/').pop(), a = rt.request().postDataJSON && (() => { try { return rt.request().postDataJSON(); } catch (e) { return null; } })() || {};
      if (f === 'apuntar_error_turnos') m.intentos++;
      if (m.corte) return rt.abort('internetdisconnected');
      const json = (o, s) => rt.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.pathname.startsWith('/auth/')) return json({});
      if (m.falla[f]) return json({ code: 'P0001', message: m.falla[f] }, 400);
      if (f === 'apuntar_error_turnos') { m.apuntados.push(a); return m.revienta ? json({ code: 'XX000', message: 'algo raro' }, 400) : json(null); }
      if (f === 'yo_turnos') return json(Object.assign({ usuario_id: 1, nombre: 'Ana', activo: true, marca: { nombre: 'Prueba', color: '#1F4E99' } }, ROLES[rol]));
      if (f === 'datos_turnos') return json({ negocio: 'Prueba', franjas: {}, comunidades: [{ id: 1, nombre: 'Edificio Sur', activo: true }], trabajadores: [{ id: 1, nombre: 'Luis Prueba', activo: true }], fijos: [], cambios: [], puestos: [], festivos: [], meses: [], meses_com: [], dia: [] });
      if (f === 'mis_turnos_turnos') return json({ persona: 'Luis Prueba', franjas: {}, ausencias: [], turnos: [] });
      if (f === 'equipo_turnos') return json({ miembros: [], roles: [] });
      if (f === 'plataforma_empresas_turnos') return json([{ id: 1, nombre: 'Empresa Prueba', slug: 'prueba', activo: true, marca: { nombre: 'Prueba', color: '#1F4E99' }, comunidades: 1, personas: 2, cuentas: 3 }]);
      if (f === 'plataforma_errores_turnos') return json(m.plataforma);
      if (f === 'plataforma_ver_errores_turnos') { m.vistos = a.p_hasta; m.plataforma = Object.assign({}, m.plataforma, { nuevos: 0, lista: m.plataforma.lista.map((x) => Object.assign({}, x, { nuevo: false })) }); return json(null); }
      return json(f === 'mis_vistos_turnos' ? null : /matices|telefonos/.test(f) ? {} : []);
    });
    const p = m.p = await ctx.newPage(); m.ctx = ctx; p.on('dialog', (d) => d.accept());
    await p.goto(BASE + '404'); m.entra = (q) => p.evaluate(([k, s]) => localStorage.setItem(k, s), [clave || 'turnos-sesion', sesion(q)]);
    if (rol) await m.entra(1);
    m.rompe = (codigo) => p.evaluate((c) => { setTimeout(() => { new Function(c)(); }, 0); }, codigo).then(() => espera(400));
    m.cola = () => p.evaluate(() => JSON.parse(localStorage.getItem('turnos-fallos') || '[]'));
    m.abre = async (u) => { await p.goto(BASE + (u || '')); await espera(900); };
    return m;
  }
  try {
    // 1) Con la app sana no se apunta nada, con ningún rol.
    for (const r of Object.keys(ROLES)) { const m = await movil(r); await m.abre(); ok(r + ': sana, sin fallos', !m.apuntados.length && !(await m.cola()).length, m.apuntados); await m.ctx.close(); }

    // 2) Dueño: un error de la app se apunta una vez, con versión, pantalla y mensaje; nada de quién es.
    const d = await movil('dueno'); await d.abre();
    await d.rompe('null.turno'); await d.rompe('null.turno');
    ok('un error se apunta una sola vez', d.apuntados.length === 1, d.apuntados);
    const x = d.apuntados[0] || {};
    ok('solo versión, pantalla y mensaje', Object.keys(x).sort().join() === 'p_mensaje,p_pantalla,p_version' && x.p_version === VERSION && x.p_pantalla === 'gestion/menu' && /Cannot read prop/.test(x.p_mensaje), x);
    await d.p.evaluate(() => { Promise.reject(new TypeError('promesa rota')); }); await espera(400);
    ok('una promesa rota también', d.apuntados.length === 2 && /promesa rota/.test(d.apuntados[1].p_mensaje), d.apuntados);
    // Lo normal no cuenta: sin red, sesión, datos mal escritos, compartir cancelado, avisos del navegador.
    await d.p.evaluate(() => { const B = window.TurnosBase, a = new Error('Share canceled'); a.name = 'AbortError';
      ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'SESION_CADUCADA', 'TELEFONO_NO_VALIDO', 'ResizeObserver loop completed', 'Script error.'].forEach((m) => B.notar(new Error(m))); B.notar(a); B.notar(null); B.notar(undefined); }); await espera(300);
    ok('lo normal no se apunta', d.apuntados.length === 2, d.apuntados.slice(2));
    // La base falla con algo raro al guardar: la persona ve «Algo ha fallado» y se apunta una vez, con la función.
    d.falla.historial_turnos = 'column "nota_x" does not exist';
    const dicho = await d.p.evaluate(() => window.TurnosBase.llamar('historial_turnos', { p: {} }).catch((e) => window.TurnosBase.mensaje(e))); await espera(400);
    ok('fallo de la base: mensaje y un solo apunte', /Algo ha fallado/.test(dicho) && d.apuntados.length === 3 && /^historial_turnos: column/.test(d.apuntados[2].p_mensaje), [dicho, d.apuntados.slice(2)]);
    d.falla.historial_turnos = 'SIN_PERMISO';
    await d.p.evaluate(() => window.TurnosBase.llamar('historial_turnos', { p: {} }).catch(() => 0)); await espera(300);
    ok('un aviso conocido de la base no se apunta', d.apuntados.length === 3, d.apuntados.slice(3));
    // Un error en cadena no inunda la base.
    await d.p.evaluate(() => { for (let i = 0; i < 40; i++) window.TurnosBase.notar(new Error('seguido ' + i)); }); await espera(1500);
    ok('como mucho 10 por apertura', d.apuntados.length === 10, d.apuntados.length);
    ok('la app sigue viva', await d.p.evaluate(() => /Su equipo/.test(document.getElementById('app').innerText)));
    await d.ctx.close();

    // 3) Sin red: espera en el móvil y se manda al abrir otra vez, una sola vez.
    const c = await movil('conserje'); await c.abre();
    c.corte = true; await c.rompe('null.sinred');
    ok('sin red espera en el móvil', !c.apuntados.length && (await c.cola()).length === 1 && (await c.cola())[0].p === 'conserje', await c.cola());
    c.corte = false; await c.p.evaluate(() => window.dispatchEvent(new CustomEvent('turnos-red', { detail: { volvio: true } }))); await espera(600);
    ok('al volver la red se manda y la cola queda vacía', c.apuntados.length === 1 && !(await c.cola()).length, [c.apuntados, await c.cola()]);
    // Si apuntar falla, no se entra en bucle ni se nota.
    c.revienta = true; const antes = c.intentos; await c.rompe('null.otro'); await espera(800);
    ok('si apuntar falla, no insiste', c.intentos === antes + 1 && !(await c.cola()).length, [antes, c.intentos, await c.cola()]);
    c.revienta = false;
    // Lo de otra cuenta que usó el móvil no se manda con la de ahora.
    c.corte = true; await c.rompe('null.deotro'); await c.entra(2); c.corte = false; const van = c.apuntados.length; await c.abre(); await espera(5000);
    ok('lo de otra cuenta no se manda', c.apuntados.length === van && !(await c.cola()).length, [c.apuntados.slice(van), await c.cola()]);
    await c.ctx.close();

    // 4) Sin haber entrado: se guarda y no se manda a nadie.
    const s = await movil(null); await s.abre(); await s.rompe('null.entrada');
    ok('sin cuenta no se manda', !s.intentos && (await s.cola()).length === 1 && (await s.cola())[0].p === 'entrar', [s.intentos, await s.cola()]); await s.ctx.close();

    // 5) El panel de Carlos.
    const pl = await movil('dueno', 'turnos-plataforma-sesion', { permissions: ['clipboard-read', 'clipboard-write'] });
    await pl.abre('plataforma/');
    ok('plataforma sin fallos', /Fallos de la app[\s\S]*Ninguno en los últimos 30 días[\s\S]*Sin fallos nuevos/.test(await pl.p.innerText('#fallos')), await pl.p.innerText('#fallos'));
    await pl.p.screenshot({ path: CAP + '/fallos-1-bien.png' });
    pl.plataforma = { nuevos: 2, hasta: 77, lista: [
      { empresa: 'Empresa Prueba', pantalla: 'gestion/cuadrante', mensaje: "TypeError: Cannot read properties of null (reading 'fecha') (gestion.js:1354)", version: VERSION, veces: 3, ultimo: '2026-12-28T10:05:00Z', nuevo: true },
      { empresa: 'Empresa Prueba', pantalla: 'conserje', mensaje: 'mis_turnos_turnos: canceling statement due to statement timeout <b>x</b>', version: VERSION, veces: 1, ultimo: '2026-12-28T06:58:00Z', nuevo: true },
      { empresa: 'Empresa Prueba', pantalla: 'voz', mensaje: 'x is not a function (encargado.js:88)', version: '0.80', veces: 1, ultimo: '2026-12-20T09:00:00Z', nuevo: false }] };
    await pl.abre('plataforma/');
    ok('plataforma avisa de los nuevos', /2 nuevos/.test(await pl.p.innerText('#fallos')));
    await pl.p.screenshot({ path: CAP + '/fallos-2-hay.png' });
    await pl.p.click('#fallos'); await espera(200);
    const hoja = await pl.p.innerText('#hoja');
    ok('la lista, clara', /Turnos · nuevo/.test(hoja) && /3 veces/.test(hoja) && /11:05/.test(hoja) && /Pantalla del conserje/.test(hoja) && /<b>x<\/b>/.test(hoja), hoja);
    ok('nada se sale de los 390 px', await pl.p.evaluate(() => document.documentElement.scrollWidth <= 390 && document.querySelector('.hoja').scrollWidth <= document.querySelector('.hoja').clientWidth));
    await pl.p.screenshot({ path: CAP + '/fallos-3-lista.png' });
    await pl.p.click('text=Copiar los fallos'); await espera(200);
    const cop = await pl.p.evaluate(() => navigator.clipboard.readText());
    ok('se copian sin el nombre de la empresa', /gestion\.js:1354/.test(cop) && !/Empresa Prueba/.test(cop), cop);
    await pl.p.click('text=Marcar como vistos'); await espera(500);
    ok('marcar como vistos', pl.vistos === 77 && /Sin fallos nuevos/.test(await pl.p.innerText('#fallos')) && !(await pl.p.isVisible('#hoja')), pl.vistos);
    // Con la base sin el cambio puesto, el panel sigue abriendo.
    pl.falla.plataforma_errores_turnos = 'Could not find the function'; await pl.abre('plataforma/');
    ok('sin poder leerlos, el panel abre igual', /No se han podido leer/.test(await pl.p.innerText('#fallos')) && /Dar de alta/.test(await pl.p.innerText('main')));
    await pl.ctx.close();
  } catch (e) { mal.push('excepción: ' + e.stack); }
  await b.close(); srv.close();
  if (mal.length) { console.log('FALLA\n' + mal.join('\n')); process.exit(1); }
  console.log('FALLOS_OK ' + n);
});
