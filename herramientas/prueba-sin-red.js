/* v0.66 · prueba fija de las bases v28: la app funciona sin internet, con todos los roles (datos inventados, sin Postgres).
   Uso: CAP=<carpeta> node herramientas/prueba-sin-red.js  (acaba en SIN_RED_OK) */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = process.env.RAIZ || path.join(__dirname, '..'), CAP = process.env.CAP || require('os').tmpdir();
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const ID = '00000000-0000-0000-0000-000000000001', e64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const sesion = (seg) => { const exp = Math.floor(Date.now() / 1000) + seg; return { access_token: e64({ alg: 'HS256', typ: 'JWT' }) + '.' + e64({ sub: ID, exp, role: 'authenticated' }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: seg, expires_at: exp, user: { id: ID, aud: 'authenticated' } }; };
const dia = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const ROLES = { dueno: { es_dueno: true, permisos: [], rol: 'Dueño' }, administracion: { permisos: ['preguntar', 'ver_cuadrante', 'editar_cuadrante'], rol: 'Administración' },
  encargado: { permisos: ['preguntar', 'ver_cuadrante'], rol: 'Encargado' }, conserje: { permisos: ['mis_turnos'], rol: 'Conserje' },
  limpiadora: { permisos: ['mis_turnos'], rol: 'Limpiadora' }, contabilidad: { permisos: ['tareas'], rol: 'Contabilidad' } };
const PRINCIPALES = Object.keys(ROLES);
// Los roles que cree cada empresa: todas las combinaciones de los 6 permisos, con un nombre de rol inventado.
const PERMISOS = ['preguntar', 'ver_cuadrante', 'editar_cuadrante', 'gestionar_equipo', 'mis_turnos', 'tareas'], NUEVOS = [];
for (let n = 1; n < 64; n++) { const ps = PERMISOS.filter((_, i) => n & (1 << i)), k = 'rol nuevo: ' + ps.join('+'); ROLES[k] = { permisos: ps, rol: 'Rol inventado ' + n }; NUEVOS.push(k); }
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = http.createServer((q, r) => { let p = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[path.extname(p)] || 'text/plain' }); r.end(d); }); }).listen(0, async () => {
  const URL_APP = 'http://localhost:' + srv.address().port + '/', b = await chromium.launch(), res = {}, mal = [], errores = [];
  const ok = (caso, que, bien, visto) => { if (!bien) mal.push(caso + ': ' + que + (visto === undefined ? '' : ' → ' + String(visto).replace(/\s+/g, ' ').slice(0, 220))); else (res[caso] = res[caso] || []).push(que); };

  // Un móvil con su Supabase de mentira: red = 'ok', 'corte' (falla al momento) o 'cuelga' (no contesta nunca).
  async function movil(rol, extra) {
    const m = { red: 'ok', quien: 'Ana Uno', activo: true, renovar: true, llamadas: [] };
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: extra && extra.sw ? 'allow' : 'block' });
    await ctx.addInitScript((sw) => { window.TURNOS_SW_PRUEBA = sw; }, !!(extra && extra.sw));
    await ctx.route(/supabase\.co/, async (rt) => {
      const u = new URL(rt.request().url()), f = u.pathname.split('/').pop();
      if (m.red === 'corte') return rt.abort('internetdisconnected');
      if (m.red === 'cuelga') return;
      const json = (o, s) => rt.fulfill({ status: s || 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (u.pathname === '/auth/v1/token') return m.renovar ? json(sesion(3600)) : json({ code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
      if (u.pathname.startsWith('/auth/')) return json({});
      if (rt.request().method() === 'OPTIONS') return rt.fulfill({ status: 204 });
      m.llamadas.push(f);
      if (!/\.x$/.test(rt.request().headers().authorization || '') && f !== 'manifiesto_turnos') return json({ code: '42501', message: 'permission denied for function ' + f }, 401);   // sin cuenta
      if (f === 'yo_turnos') return json(Object.assign({ usuario_id: 1, nombre: 'Carlos', activo: m.activo, marca: { nombre: 'Prueba', color: '#1F4E99' } }, ROLES[rol]));
      const a = rt.request().postDataJSON() || {}, turnos = [];
      for (let n = -40; n < 100; n++) { const k = dia(n); if (k >= a.p_desde && k <= a.p_hasta) turnos.push(k); }
      if (f === 'datos_turnos') return json({ negocio: 'Prueba', franjas: {}, comunidades: [{ id: 1, nombre: 'Edificio Sur', activo: true }], trabajadores: [{ id: 1, nombre: m.quien, activo: true }], fijos: [], cambios: [],
        puestos: [], festivos: [], meses: [], meses_com: [], dia: turnos.map((k, i) => ({ id: i + 1, fecha: k, comunidad_id: 1, trabajador_id: 1, desde: '00:00', hasta: '23:59' })) });
      if (f === 'mis_turnos_turnos') return json({ persona: 'Luis Prueba', franjas: {}, ausencias: [], turnos: turnos.map((k) => ({ fecha: k, franja: 'manana', desde: '00:00', hasta: '23:59', comunidad: m.quien === 'Ana Uno' ? 'Edificio Sur' : 'Edificio Norte' })) });
      if (f === 'equipo_turnos') return json({ miembros: [{ id: 7, nombre: 'Marta Equipo', email: 'marta@prueba.es', activo: true, rol_id: 1, rol: 'Encargado' }], roles: [{ id: 1, nombre: 'Encargado', permisos: ['preguntar'], activo: true }] });
      if (f === 'tareas_turnos') return json([{ id: 1, texto: m.quien === 'Ana Uno' ? 'Revisar llaves' : 'Tarea nueva', estado: 'abierta', mia: true, para: null }]);
      return json(f === 'mis_vistos_turnos' ? null : f === 'matices_turnos' || f === 'telefonos_turnos' ? {} : []);
    });
    const p = await ctx.newPage(); p.on('pageerror', (x) => errores.push(rol + ': ' + x.message)); p.on('dialog', (d) => d.accept());
    await p.goto(URL_APP + '404-para-guardar-la-sesion');
    if (!(extra && extra.sinSesion)) await p.evaluate((s) => localStorage.setItem('turnos-sesion', s), JSON.stringify(sesion(3600)));
    m.p = p; m.ctx = ctx;
    m.txt = () => p.evaluate(() => document.getElementById('app').innerText);
    m.aviso = () => p.evaluate(() => { const e = document.getElementById('sinred'); return e && !e.hidden ? e.textContent : ''; });
    m.caducar = () => p.evaluate((s) => localStorage.setItem('turnos-sesion', s), JSON.stringify(sesion(-7200)));
    m.hasta = async (fn, ms) => { const fin = Date.now() + (ms || 4000); let v; do { v = await fn(); if (v) return v; await espera(100); } while (Date.now() < fin); return v; };
    m.volver = async () => { m.red = 'ok'; await p.evaluate(() => window.dispatchEvent(new Event('online'))); };
    return m;
  }
  // Lo que cada rol ve de su cuadrante (gestión: la pantalla Turnos).
  const DATO = { dueno: 'Ana Uno', administracion: 'Ana Uno', encargado: 'Ana Uno', conserje: 'Edificio Sur', limpiadora: 'Edificio Sur', contabilidad: 'Revisar llaves' }, NUEVO = { dueno: 'Eva Dos', administracion: 'Eva Dos', encargado: 'Eva Dos', conserje: 'Edificio Norte', limpiadora: 'Edificio Norte', contabilidad: 'Tarea nueva' };
  const gestion = (r) => r === 'dueno' || r === 'administracion';
  async function aTurnos(m, r) { if (gestion(r)) { await m.p.waitForSelector('#tabs button', { timeout: 8000 }); await m.p.click('#tabs button:has-text("Turnos")'); } }

  async function rolEntero(r, modo) {
    const c = r + ' · ' + modo, m = await movil(r);
    await m.p.goto(URL_APP); await aTurnos(m, r);
    ok(c, 'con red ve sus datos y no hay aviso', await m.hasta(async () => (await m.txt()).includes(DATO[r])) && !(await m.aviso()), await m.txt());
    m.red = modo === 'cuelga' ? 'cuelga' : 'corte'; if (modo === 'caducada') await m.caducar();
    const t0 = Date.now(); await m.p.reload(); await aTurnos(m, r).catch(() => {});
    ok(c, 'sin red abre con lo guardado', await m.hasta(async () => (await m.txt()).includes(DATO[r]), 9000), await m.txt());
    ok(c, 'en menos de ' + (modo === 'cuelga' ? 9 : modo === 'caducada' ? 6 : 4) + ' s', Date.now() - t0 < (modo === 'cuelga' ? 9000 : modo === 'caducada' ? 6000 : 4000), Date.now() - t0);
    ok(c, 'con el aviso y la hora', /^Sin conexión · datos de hoy a las \d{1,2}:\d\d$/.test(await m.hasta(m.aviso, 7000)), await m.aviso());
    await m.p.screenshot({ path: CAP + '/sinred-' + r + '-' + modo + '.png' });
    if (gestion(r)) ok(c, 'la página no sobra ni se sale', await m.p.evaluate(() => document.documentElement.scrollWidth <= 390 && document.documentElement.scrollHeight - innerHeight <= 1));
    m.quien = 'Eva Dos'; await m.volver();
    ok(c, 'al volver la red se pone al día sola', await m.hasta(async () => (await m.txt()).includes(NUEVO[r]) && !(await m.aviso()), 25000), (await m.aviso()) + '|' + (await m.txt()));
    ok(c, 'sigue dentro', !(await m.txt()).includes('Contraseña'));
    await m.ctx.close();
  }
  const casos = [];
  for (const r of PRINCIPALES) for (const modo of ['corte', 'caducada', 'cuelga']) casos.push(() => rolEntero(r, modo));

  // Cualquier rol nuevo: sin red ve la misma pantalla que con red, con el aviso, y al volver la red sigue dentro.
  for (const r of NUEVOS) casos.push(async () => {
    const m = await movil(r), limpio = async () => (await m.p.evaluate(() => document.getElementById('app').innerText.replace(document.getElementById('sinred').textContent, ''))).replace(/\s+/g, ' ').trim();
    await m.p.goto(URL_APP); await m.hasta(async () => { const t = await limpio(); return t && !/Cargando/.test(t); }); await espera(900); const con = await limpio();
    m.red = 'corte'; await m.p.reload(); const igual = await m.hasta(async () => (await limpio()) === con, 6000);
    ok(r, 'sin red ve lo mismo que con red', igual && con.length > 20 && !/Contraseña|No hay conexión|Algo ha fallado/.test(con), 'CON: ' + con.slice(0, 90) + ' · SIN: ' + (await limpio()).slice(0, 110));
    ok(r, 'con el aviso', /^Sin conexión · datos de hoy a las /.test(await m.hasta(m.aviso)), await m.aviso());
    await m.volver(); ok(r, 'al volver la red se quita el aviso y sigue dentro', await m.hasta(async () => !(await m.aviso()), 8000) !== false && !(await m.txt()).includes('Contraseña'));
    await m.ctx.close(); });

  casos.push(async () => { // la primera vez, sin nada guardado: ni «Cargando…» para siempre ni la contraseña
    const c = 'nada guardado', m = await movil('encargado'); m.red = 'corte'; await m.p.goto(URL_APP);
    ok(c, 'lo dice claro', await m.hasta(async () => (await m.txt()).includes('aún no hay turnos guardados')), await m.txt());
    await m.volver(); ok(c, 'entra sola al volver la red', await m.hasta(async () => (await m.txt()).includes('Ana Uno'), 20000), await m.txt()); await m.ctx.close(); });
  casos.push(async () => { // la sesión caducada de verdad (con red) sí pide entrar y borra lo guardado
    const c = 'caducada con red', m = await movil('encargado'); await m.p.goto(URL_APP); await m.hasta(async () => (await m.txt()).includes('Ana Uno'));
    m.renovar = false; await m.caducar(); await m.p.reload();
    ok(c, 'pide entrar', await m.hasta(async () => (await m.p.locator('.entrar').count()) > 0, 8000), await m.txt());
    ok(c, 'no quedan datos', !(await m.p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('turnos-copia'))))); await m.ctx.close(); });
  casos.push(async () => { // le quitan el acceso mientras no había red
    const c = 'sin acceso', m = await movil('encargado'); await m.p.goto(URL_APP); await m.hasta(async () => (await m.txt()).includes('Ana Uno'));
    m.red = 'corte'; await m.p.reload(); await m.hasta(m.aviso); m.activo = false; await m.volver();
    ok(c, 'al volver la red, fuera', await m.hasta(async () => (await m.txt()).includes('desactivada'), 8000), await m.txt()); await m.ctx.close(); });
  casos.push(async () => { // un mes que no está guardado, un formulario abierto al volver la red, y guardar sin red
    const c = 'dueño', m = await movil('dueno'); await m.p.goto(URL_APP); await aTurnos(m, 'dueno'); await m.hasta(async () => (await m.txt()).includes('Ana Uno'));
    m.red = 'corte'; await m.p.reload(); await m.hasta(m.aviso);
    await aTurnos(m, 'dueno'); await m.p.locator('#vista button:has-text("Ana Uno"), #vista .mesl button').first().click(); await espera(500);
    ok(c, 'abre un turno sin red', await m.p.evaluate(() => !document.getElementById('velo').hidden));
    m.quien = 'Eva Dos'; await m.volver(); await m.hasta(async () => !(await m.aviso()), 8000); await espera(1500);
    ok(c, 'al volver no le cierra lo abierto', await m.p.evaluate(() => !document.getElementById('velo').hidden));
    await m.p.goBack(); ok(c, 'y al cerrarlo se pone al día', await m.hasta(async () => (await m.txt()).includes('Eva Dos'), 9000), await m.txt());
    // la red falla con la app abierta: escribir no se da por bueno
    m.red = 'corte'; ok(c, 'guardar sin red da error, no «Hecho»', await m.p.evaluate(() => TurnosBase.llamar('cambiar_turnos_dia_turnos', { p_ids: [1], p_trabajador: 1 }).then(() => false, (e) => /No hay conexión/.test(TurnosBase.mensaje(e)))));
    ok(c, 'y sale el aviso', await m.hasta(m.aviso));
    await m.p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('turnos-donde-')), g = JSON.parse((k && localStorage.getItem(k)) || '{}'); const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 7); g.p = 'cuadrante'; g.m = d.toLocaleDateString('sv'); g.t = Date.now(); window.__g = [k, JSON.stringify(g)]; });
    const g = await m.p.evaluate(() => window.__g); await m.ctx.addInitScript((x) => { if (x[0]) localStorage.setItem(x[0], x[1]); }, g); await m.p.reload();
    ok(c, 'un mes sin guardar lo dice', await m.hasta(async () => (await m.txt()).includes('no está guardado en este móvil')), await m.txt());
    await m.p.click('#volver-mes'); ok(c, 'y vuelve a este mes', await m.hasta(async () => (await m.txt()).includes('Eva Dos')), await m.txt()); await m.ctx.close(); });
  casos.push(async () => { // semanas sin red: lo guardado ya no llega a hoy
    const c = 'copia vieja', m = await movil('conserje'); await m.p.goto(URL_APP); await m.hasta(async () => (await m.txt()).includes('Edificio Sur')); await espera(500); m.red = 'corte';
    await m.p.clock.setFixedTime(new Date(Date.now() + 40 * 864e5)); await m.p.reload();
    ok(c, 'no inventa días libres', await m.hasta(async () => (await m.txt()).includes('Ahora no puedo leer sus turnos'), 16000) && !/Día libre/i.test(await m.txt()), await m.txt()); await m.ctx.close(); });
  casos.push(async () => { // salir sin red: no quedan datos ni sesión
    const c = 'salir sin red', m = await movil('dueno'); await m.p.goto(URL_APP); await m.p.waitForSelector('#tabs button'); m.red = 'corte';
    await m.p.click('#yo'); await m.p.locator('button:has-text("Cerrar sesión")').first().click(); const si = m.p.locator('.velo button:has-text("Cerrar sesión"), [role=dialog] button:has-text("Cerrar sesión"), button:has-text("Sí, salir")'); if (await si.count()) await si.last().click().catch(() => {});
    ok(c, 'vuelve a la entrada', await m.hasta(async () => (await m.p.locator('.entrar').count()) > 0, 8000), await m.txt());
    ok(c, 'no queda nada en el móvil', await m.p.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('turnos-copia') || k === 'turnos-sesion' || k === 'turnos-mis-turnos'))); await m.ctx.close(); });
  casos.push(async () => { // sin nada de red: tampoco llega la página (service worker)
    const c = 'sin nada de red', m = await movil('encargado', { sw: true }); await m.p.goto(URL_APP); await m.hasta(async () => (await m.txt()).includes('Ana Uno'));
    await m.p.evaluate(() => navigator.serviceWorker.ready); await espera(1500); m.red = 'corte'; await m.ctx.setOffline(true); await m.p.reload();
    ok(c, 'la app abre igual', await m.hasta(async () => (await m.txt()).includes('Ana Uno'), 8000), await m.txt()); ok(c, 'con el aviso', await m.hasta(m.aviso)); await m.ctx.close(); });

  const n = 8; let i = 0; // de 8 en 8
  await Promise.all(Array.from({ length: n }, async () => { while (i < casos.length) { const f = casos[i++]; try { await f(); } catch (x) { mal.push('se paró: ' + x.message.split('\n')[0]); } } }));
  const nv = Object.keys(res).filter((k) => k.startsWith('rol nuevo') && res[k].length === 3).length; Object.keys(res).filter((k) => !k.startsWith('rol nuevo')).forEach((k) => console.log('✓ ' + k + ': ' + res[k].length)); console.log('✓ roles nuevos (combinaciones de permisos): ' + nv + ' de ' + NUEVOS.length); mal.forEach((x) => console.log('✗ ' + x)); errores.forEach((x) => console.log('error de página: ' + x));
  const bien = !mal.length && !errores.length; console.log(bien ? 'SIN_RED_OK' : 'SIN_RED_MAL'); process.exitCode = bien ? 0 : 1; await b.close(); srv.close();
});
