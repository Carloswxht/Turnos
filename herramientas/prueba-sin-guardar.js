/* v0.82 · prueba fija de «¿Salir sin guardar?» (bases v27, punto 3): datos inventados, sin Postgres.
   Uso: CAP=<carpeta> node herramientas/prueba-sin-guardar.js  (acaba en SIN_GUARDAR_OK) */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = process.env.RAIZ || path.join(__dirname, '..'), CAP = process.env.CAP || require('os').tmpdir();
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const e64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url'), ID = '00000000-0000-0000-0000-000000000001';
const sesion = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return JSON.stringify({ access_token: e64({ alg: 'HS256', typ: 'JWT' }) + '.' + e64({ sub: ID, exp, role: 'authenticated' }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: ID, aud: 'authenticated' } }); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const mal = [];
const ok = (que, bien, visto) => { if (bien) n++; else mal.push(que + (visto === undefined ? '' : ' → ' + JSON.stringify(visto).slice(0, 300))); };

const srv = http.createServer((q, r) => { let p = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[path.extname(p)] || 'text/plain' }); r.end(d); }); }).listen(0, async () => {
  const BASE = 'http://localhost:' + srv.address().port + '/', b = await chromium.launch();
  const ROLES = { dueno: { es_dueno: true, permisos: [], rol: 'Dueño' }, admin: { permisos: ['preguntar', 'ver_cuadrante', 'editar_cuadrante', 'tareas'], rol: 'Administración' } };
  const rolesBase = [{ id: 1, nombre: 'Encargado', permisos: ['preguntar', 'ver_cuadrante'], activo: true }, { id: 2, nombre: 'Administración', permisos: ['editar_cuadrante', 'tareas'], activo: true }];
  async function movil(rol) {
    const m = { guardado: [], tarda: 0, falla: false };
    const ctx = m.ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' });
    await ctx.route(/supabase\.co/, async (rt) => {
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
    for (const rol of ['dueno', 'admin']) {
      const m = await movil(rol), p = m.p; await m.abre(); const q = (t) => rol + ' · ' + t;
      // --- Hoja: una persona nueva ---
      await m.tab('personas');
      const persona = async () => { await p.click('text=Añadir una persona'); await p.waitForSelector('#hoja input[name=nombre]'); await espera(100); };
      await persona(); await m.atras();
      ok(q('sin escribir nada, «Atrás» cierra sin preguntar'), !(await m.hoja()) && !(await m.preg()), await m.preg());
      await persona(); await p.fill('#hoja input[name=nombre]', 'Marta'); await p.fill('#hoja input[name=nombre]', ''); await m.atras();
      ok(q('escrito y borrado, tampoco pregunta'), !(await m.hoja()) && !(await m.preg()));
      await persona(); await p.fill('#hoja input[name=nombre]', 'Marta'); await m.atras();
      const t = await m.preg();
      ok(q('con algo escrito, «Atrás» pregunta'), /^¿Salir sin guardar\? \| Lo que ha escrito se perderá\. \| Seguir aquí \| Salir sin guardar$/.test(t) && await m.hoja(), t);
      if (rol === 'dueno') await p.screenshot({ path: CAP + '/sg-1-pregunta.png' });
      await m.atras();
      ok(q('«Atrás» con la pregunta abierta = seguir aquí'), !(await m.preg()) && await m.hoja() && await p.inputValue('#hoja input[name=nombre]') === 'Marta');
      await m.atras(); await m.quedarse();
      ok(q('«Seguir aquí» no pierde nada'), await m.hoja() && await p.inputValue('#hoja input[name=nombre]') === 'Marta');
      for (let i = 0; i < 4; i++) { await m.atras(); }
      ok(q('«Atrás» muchas veces no saca de la app'), await m.hoja() && await p.inputValue('#hoja input[name=nombre]') === 'Marta');
      if (await m.preg()) await m.quedarse();
      await p.evaluate(() => document.getElementById('velo').click()); await espera(200);
      ok(q('tocar fuera también pregunta'), /Salir sin guardar/.test(await m.preg()));
      const antes = await m.donde(); await m.irse();
      ok(q('«Salir sin guardar» cierra solo la hoja'), !(await m.hoja()) && !(await m.preg()) && await m.donde() === antes && !m.guardado.length, [antes, await m.donde(), m.guardado]);
      await persona(); await p.fill('#hoja input[name=nombre]', 'Marta'); await p.click('#hoja button[type=submit]'); await espera(700);
      ok(q('al guardar no pregunta'), !(await m.hoja()) && !(await m.preg()) && m.guardado.join() === 'guardar_trabajador_turnos', m.guardado);
      // Si la base dice que no, lo escrito sigue y se sigue vigilando.
      m.falla = true; await persona(); await p.fill('#hoja input[name=nombre]', 'Marta'); await p.click('#hoja button[type=submit]'); await espera(400); await m.atras();
      ok(q('si no se pudo guardar, sigue preguntando'), /Salir sin guardar/.test(await m.preg())); await m.irse(); m.falla = false;
      // Mientras se guarda, no pregunta.
      m.tarda = 900; await persona(); await p.fill('#hoja input[name=nombre]', 'Marta'); await p.click('#hoja button[type=submit]'); await espera(100); await m.atras();
      ok(q('mientras se guarda no pregunta'), !(await m.preg())); await espera(1300); m.tarda = 0;

      // --- Pantalla: una novedad ---
      const novedad = async () => { await m.tab('novedades'); await p.click('text=Nueva novedad'); await p.waitForSelector('#vista select[name=motivo]'); await espera(150); };
      await m.tab('menu'); const inicio = await m.donde();
      await novedad(); await m.atras();
      ok(q('novedad sin tocar: «Atrás» vuelve sin preguntar'), !(await m.preg()) && await m.donde() === inicio, [inicio, await m.donde()]);
      await novedad(); await p.selectOption('#vista select[name=motivo]', 'vacaciones'); await m.atras();
      ok(q('novedad a medias: «Atrás» pregunta'), /Salir sin guardar/.test(await m.preg()) && await m.donde() === 'Novedad');
      if (rol === 'dueno') await p.screenshot({ path: CAP + '/sg-2-novedad.png' });
      await m.quedarse();
      ok(q('y lo elegido sigue'), await p.inputValue('#vista select[name=motivo]') === 'vacaciones');
      await m.tab('cuadrante');
      ok(q('la barra de abajo pregunta'), /Salir sin guardar/.test(await m.preg()) && await m.donde() === 'Novedad'); await m.quedarse();
      ok(q('y la barra sigue marcando Novedades'), await p.evaluate(() => { const o = document.querySelector('#tabs .on'); return !o || o.dataset.p !== 'cuadrante'; }));
      ok(q('no se recarga sola con una novedad a medias'), await p.evaluate(() => window.TurnosUI.aMedias(document.body)));
      await p.click('#novedad-volver'); await espera(200);
      ok(q('«Volver» pregunta'), /Salir sin guardar/.test(await m.preg())); await m.quedarse();
      await m.tab('cuadrante'); await m.irse();
      ok(q('«Salir sin guardar» lleva a donde iba'), await p.locator('#vista select[name=motivo]').count() === 0 && !(await m.preg()) && await p.evaluate(() => document.querySelector('#tabs .on').dataset.p) === 'cuadrante');
      await m.tab('menu'); await novedad(); await p.selectOption('#vista select[name=motivo]', 'vacaciones'); await m.atras(); await m.irse();
      ok(q('desde «Atrás», vuelve a Inicio'), await m.donde() === inicio, await m.donde());

      // --- Pantalla: una comunidad nueva; y sus hojas ---
      await m.tab('personas'); await p.locator('#vista button', { hasText: /^Comunidades$/ }).first().click(); await espera(200); await p.click('#anadir-comunidad'); await espera(250);
      await p.fill('#vista input[name=nombre]', 'Torre Norte'); await p.click('#ficha-volver'); await espera(200);
      ok(q('comunidad nueva: pregunta'), /Salir sin guardar/.test(await m.preg()) && await p.inputValue('#vista input[name=nombre]') === 'Torre Norte'); await m.irse();
      ok(q('comunidad nueva: sale a la lista'), await p.locator('#anadir-comunidad').count() === 1);
      await p.click('text=Edificio Sur'); await espera(250); await p.click('#ficha-turnos .fc-turno'); await espera(250);
      await m.atras(); ok(q('turno de siempre sin tocar: no pregunta'), !(await m.hoja()) && !(await m.preg()));
      await p.click('#ficha-turnos .fc-turno'); await espera(250); await p.click('#hoja [aria-label="sábado"]'); await m.atras();
      ok(q('turno de siempre con un día cambiado: pregunta'), /Salir sin guardar/.test(await m.preg()) && await m.hoja()); await m.irse();
      ok(q('y se queda en la comunidad'), await m.donde() === 'Edificio Sur', await m.donde());
      await p.click('#ficha-editar'); await espera(200); await m.atras(); ok(q('datos de la comunidad sin tocar: no pregunta'), !(await m.preg()) && !(await m.hoja()));

      if (rol === 'dueno') {
        // --- Tarea, aspecto e icono (solo el dueño) ---
        await m.tab('menu'); await p.locator('#vista button', { hasText: 'Tarea' }).first().click(); await p.waitForSelector('#hoja textarea'); await p.fill('#hoja textarea', 'Subir los datos'); await m.atras();
        ok('tarea a medias: pregunta', /Salir sin guardar/.test(await m.preg())); await m.irse();
        const ajuste = async (k) => { await p.click('#yo'); await p.click('[data-m=ajustes]'); await espera(200); await p.click('#ajustes-lista [data-m=' + k + ']'); await espera(350); };
        await ajuste('aspecto'); await m.atras(); ok('aspecto sin tocar: no pregunta', !(await m.preg()) && await m.donde() === 'Ajustes', await m.donde());
        await p.click('#ajustes-lista [data-m=aspecto]'); await espera(300); await p.fill('#vista input[name=nombre]', 'Otro nombre'); await p.click('#yo'); await p.click('[data-m=ajustes]'); await espera(250);
        ok('aspecto a medias: Ajustes pregunta', /Salir sin guardar/.test(await m.preg()) && await m.donde() === 'Aspecto'); await m.quedarse();
        await p.click('#vista form button[type=submit]'); await espera(400); await m.atras();
        ok('aspecto guardado: no pregunta', !(await m.preg()) && await m.donde() === 'Ajustes', [await m.preg(), await m.donde()]);
        await p.click('#ajustes-lista [data-m=icono]'); await espera(400); await p.setInputFiles('#icono-archivo', path.join(RAIZ, 'icons/icono-512.png')); await p.waitForSelector('#vista button:has-text("Guardar este icono")'); await espera(150); await m.atras();
        ok('icono elegido sin guardar: pregunta', /Salir sin guardar/.test(await m.preg())); await m.irse();
        ok('y vuelve a Ajustes', await m.donde() === 'Ajustes', await m.donde());
        await p.click('#ajustes-lista [data-m=equipo]'); await espera(400); await p.locator('#vista button', { hasText: 'Eva Prueba' }).first().click(); await espera(300);
        await m.atras(); ok('acceso sin tocar: no pregunta', !(await m.preg()) && !(await m.hoja()));
        await p.locator('#vista button', { hasText: 'Eva Prueba' }).first().click(); await espera(300); await p.click('#hoja .opciones .opcion:not(.on)'); await m.atras();
        ok('rol cambiado: pregunta', /Salir sin guardar/.test(await m.preg())); await m.irse();
      }
      ok(q('nada se sale de los 390 px'), await p.evaluate(() => document.documentElement.scrollWidth <= 390));
      await m.ctx.close();
    }
  } catch (e) { mal.push('excepción: ' + e.stack.slice(0, 900)); for (const c of b.contexts()) for (const g of c.pages()) await g.screenshot({ path: CAP + '/sg-fallo.png' }).catch(() => 0); }
  await b.close(); srv.close();
  if (mal.length) { console.log('FALLA (' + n + ' bien)\n' + mal.join('\n')); process.exit(1); }
  console.log('SIN_GUARDAR_OK ' + n);
});
