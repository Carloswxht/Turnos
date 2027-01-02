// v0.71 · La pantalla del conserje con lo mínimo (hoy, mañana y «Ver más días»), a 390 px y con el reloj fijado.
// Uso: NODE_PATH=<playwright> CAP=<capturas> node herramientas/prueba-conserje.js → CONSERJE_OK (no necesita Postgres)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } }); }).listen(8774);
let n = 0, fallan = 0; const errores = [];
const ok = (si, txt) => { n++; if (!si) fallan++; if (!si || process.env.VER) console.log(si ? ' bien:' : 'FALLA:', txt); };
const T = (fecha, desde, hasta, o) => Object.assign({ fecha: '2026-12-' + fecha, franja: +desde.split(':')[0] >= 19 ? 'noche' : 'manana', desde, hasta, comunidad: 'Edificio Sur', direccion: 'Calle Inventada, 5, 41999 Sevilla', lat: null, lng: null }, o);
const SEMANA = [T(27, '20:00', '8:00'), T(28, '22:30', '8:30'), T(29, '7:00', '15:00', { comunidad: 'Edificio Norte' }), T(31, '7:00', '15:00')];

(async () => {
  const b = await chromium.launch();
  // o: { ausencias, vista: 'real' | 'previa', cambios, letra }
  async function pantalla(hora, turnos, o) {
    o = o || {};
    const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' });
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    await p.clock.install({ time: new Date('2026-12-' + hora + '+01:00') });
    await ctx.route(/api\.met\.no|nominatim|clima-turnos/, (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '[]' }));
    p.on('pageerror', (e) => errores.push(e.message)); p.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    await p.goto('http://localhost:8774/?ejemplo=conserje'); await p.waitForSelector('.conserje');
    if (o.letra) await p.addStyleTag({ content: '.conserje, .hoja { zoom: 1.3 }' });
    await p.evaluate(([turnos, o]) => { window._visto = 0;
      window.TurnosConserje.pintar(document.querySelector('.conserje'), { persona: 'Antonio Ejemplo', franjas: null, turnos, ausencias: o.ausencias || [], sin_publicar: o.faltan, vistaPrevia: o.vista === 'previa', _cambios: o.cambios, _alVer: () => { window._visto++; } }); }, [turnos, { ausencias: o.ausencias, vista: o.vista, cambios: o.cambios, faltan: o.faltan }]);
    await p.waitForTimeout(150);
    p.dias = () => p.$$eval('.cs-dia', (x) => x.map((y) => y.innerText.replace(/\s*Clima\s*Cómo llegar/g, '').replace(/\s*\n+\s*/g, ' | ')));
    p.ancho = () => p.evaluate(() => { const d = document.documentElement; return d.scrollWidth <= d.clientWidth && [...document.querySelectorAll('.conserje *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.right <= 391 || r.width <= 1; }); });
    if (o.cap) await p.screenshot({ path: CAP + '/' + o.cap + '.png' });
    return p;
  }
  const son = (d, e, txt) => ok(d.join(' // ').toUpperCase() === e.toUpperCase(), txt + ': ' + d.join(' // '));

  // v0.87 · Un turno que empieza a las 0:00 dice qué noche es; los demás, no.
  { const N = ['2026-12-11', '2026-12-12', '2026-12-14'].map((fecha) => ({ fecha, franja: 'noche', desde: '0:00', hasta: '8:00', comunidad: 'Edificio Sur', direccion: 'Calle Prueba 1, Sevilla' }));
    const q = await pantalla('10T18:00:00', N, { cap: 'p0-noche', letra: false }); const txt = (await q.locator('.conserje').innerText()).replace(/\s+/g, ' ');
    ok(/0:00 a 8:00 Edificio Sur Noche del jueves al viernes/i.test(txt), 'el turno de las 0:00 dice qué noche es: ' + txt.slice(0, 120));
    await q.click('#cons-ver'); await q.waitForTimeout(400); ok(/Noche del domingo al lunes/.test(await q.locator('#cons-proximos').innerText()) && await q.ancho(), 'también en los demás días'); await q.screenshot({ path: CAP + '/p0-noche-lista.png' }); await q.context().close();
    const g = await pantalla('10T18:00:00', N, { letra: true }); ok(await g.ancho(), 'con la letra al 130 % nada se sale'); await g.context().close(); }
  // 1 · Lo que ve un conserje de verdad: dos días y «Ver más días»; nada más.
  let p = await pantalla('27T18:00:00', SEMANA, { cap: 'p1-real' });
  son(await p.dias(), 'Hoy | 20:00 a 8:00 | Edificio Sur // Mañana | 22:30 a 8:30 | Edificio Sur', 'hoy y mañana');
  ok(await p.locator('#cab #logo').isVisible() && !await p.locator('#yo').isVisible() && (await p.locator('#cab').boundingBox()).height < 80 && !/Antonio|Fichar|diciembre|Edificio Norte/.test(await p.locator('#app').innerText().then((t) => t.replace(/Antonio Ejemplo/, ''))), 'con cabecera y sin botones (el nombre, solo para lectores de pantalla); sin, fechas ni fichar');
  const ver = await p.locator('#cons-ver').boundingBox();
  ok(await p.locator('#cons-ver').innerText() === 'Ver más días' && ver.y + ver.height <= 761 && await p.evaluate(() => document.documentElement.scrollHeight) <= 761, 'todo cabe sin deslizar: ' + JSON.stringify(ver));
  ok(await p.ancho(), 'nada se sale');
  // v0.73: el color de mañana acaba justo debajo de «Clima» y «Cómo llegar», y «Ver más días» va detrás.
  const color = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return [Math.round(r('.cs-dia.otro').bottom - r('.cs-dia.otro .cs-acc').bottom), Math.round(r('#cons-ver').top - r('.cs-dia.otro').bottom)]; });
  ok(color[0] >= 0 && color[0] <= 32 && color[1] === 0, 'el color de mañana no llena la pantalla: ' + color);
  // v0.73: hoy y mañana, centrados; la lista de otros días, no.
  const centros = () => p.$$eval('.cs-dia', (ds) => ds.flatMap((d) => { const w = document.createTreeWalker(d, 4), o = []; while (w.nextNode()) { const n = w.currentNode; if (!n.data.trim() || n.parentElement.closest('.cs-acc')) continue; const r = document.createRange(); r.selectNodeContents(n.parentElement); const b = r.getBoundingClientRect(); o.push(Math.round((b.left + b.right) / 2)); } return o; }));
  const cen = await centros(); ok(cen.length >= 6 && cen.every((x) => Math.abs(x - 195) <= 2), 'hoy y mañana centrados: ' + cen);
  // Ver más días: desde pasado mañana, y «Atrás» lo pliega.
  await p.click('#cons-ver'); await p.waitForTimeout(500);
  const lista = (await p.locator('#cons-proximos').innerText()).replace(/\s*\n+\s*/g, ' ');
  ok(/Martes 29.*Edificio Norte.*7:00 a 15:00/.test(lista) && /Miércoles 30.*Jueves 31.*Edificio Sur/.test(lista) && !/22:30/.test(lista) && await p.locator('#cons-ver').innerText() === 'Ver menos días', 'los demás días: ' + lista.slice(0, 90));
  ok(await p.$$eval('#cons-proximos .d', (x) => x.every((d) => { const a = d.children[0].getBoundingClientRect(), b = d.children[1].getBoundingClientRect(); return a.left >= d.parentElement.getBoundingClientRect().left && b.top >= a.bottom - 1 && Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) < 1 && a.right <= d.parentElement.querySelector('.h').getBoundingClientRect().left; })), 'el número debajo del día, centrado y sin montarse');
  await p.screenshot({ path: CAP + '/p2-mas-dias.png' });
  await p.goBack().catch(() => 0); await p.waitForTimeout(200); ok(!await p.locator('#cons-proximos').isVisible(), '«Atrás» vuelve a plegarlos');
  // v0.72 · Debajo de cada día, «Clima» y «Cómo llegar» en una línea; el turno ya no se toca.
  const acc = await p.$$eval('.cs-acc', (x) => x.map((y) => { const [a, b] = [...y.children].map((e) => e.getBoundingClientRect()); return Math.abs(a.y - b.y) < 2 && a.right <= b.left && Math.abs((a.left + b.right) / 2 - 195) < 3 && a.height >= 48 && b.height >= 48; }));
  ok(acc.join() === 'true,true' && await p.locator('.cs-turno').count() === 2 && await p.locator('button.cs-turno, .cs-fl').count() === 0, 'una línea centrada en cada día, con 48 px para el dedo: ' + acc);
  ok(/google\.com\/maps/.test(await p.locator('.como-llegar').nth(1).getAttribute('href')), 'lleva al mapa');
  await p.locator('.clima-btn').nth(1).click(); ok(/El clima en su turno/.test(await p.locator('.hoja').first().innerText()), '«Clima» abre su hoja');
  await p.goBack().catch(() => 0); await p.waitForTimeout(200); ok(await p.locator('#clima-caja').count() === 0, '«Atrás» la cierra');
  await p.context().close();

  // 2 · «Ver como» del dueño: con «Fichar entrada» solo en hoy.
  p = await pantalla('27T18:00:00', SEMANA, { vista: 'previa', cap: 'p4-fichar' });
  ok(await p.locator('.fichar-btn').count() === 1 && await p.locator('.cs-dia').first().locator('.fichar-btn').count() === 1 && (await p.locator('.fichar-btn').boundingBox()).height >= 70 && (await p.locator('.fichar-btn').boundingBox()).width > 330 && await p.locator('.fichar-btn').evaluate((e) => getComputedStyle(e).color === 'rgb(255, 255, 255)' && getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'), 'fichar, grande y solo hoy');
  const v2 = await p.locator('#cons-ver').boundingBox(); ok(v2.y + v2.height <= 761, 'con el botón también cabe');
  await p.click('.fichar-btn'); ok(await p.locator('.fichar-nota').isVisible(), 'fichar, vista previa');
  await p.context().close();

  // 3 · Terminado el turno de hoy: mañana y pasado mañana.
  p = await pantalla('27T15:30:00', [T(27, '7:00', '15:00'), T(28, '7:00', '15:00'), T(29, '7:00', '15:00')]);
  son(await p.dias(), 'Mañana | 7:00 a 15:00 | Edificio Sur // Pasado mañana | 7:00 a 15:00 | Edificio Sur', 'acabado el de hoy'); await p.context().close();
  // 4 · De madrugada, el turno que empezó anoche sigue ahí.
  p = await pantalla('28T03:10:00', [T(27, '23:00', '7:00'), T(28, '23:00', '7:00'), T(29, '23:00', '7:00')], { cap: 'p5-anoche' });
  son(await p.dias(), 'Ahora | 23:00 a 7:00 | Edificio Sur // Hoy, lunes | 23:00 a 7:00 | Edificio Sur', 'de madrugada, el de anoche en «Ahora» y el de hoy aparte');
  await p.click('#cons-ver'); await p.waitForTimeout(300); ok(/^Martes 29/.test((await p.locator('#cons-proximos .fila').first().innerText()).replace(/\s+/g, ' ').trim()), 'mañana, el primero de «Ver más días»'); await p.context().close();
  // v0.75 · El caso de la captura: 20:00 a 8:00 en curso a las 0:35 y 22:30 a 8:30 esta noche. Y con el día libre después.
  p = await pantalla('28T00:35:00', [T(27, '20:00', '8:00'), T(28, '22:30', '8:30'), T(29, '22:30', '8:30'), T(30, '22:30', '8:30')], { vista: 'previa', cap: 'p10-ahora' });
  son(await p.dias(), 'Ahora | 20:00 a 8:00 | Edificio Sur | Fichar entrada // Hoy, lunes | 22:30 a 8:30 | Edificio Sur', 'cada turno en su bloque'); await p.context().close();
  p = await pantalla('28T03:00:00', [T(27, '20:00', '8:00'), T(29, '7:00', '15:00')], { cap: 'p11-ahora-libre' });
  son(await p.dias(), 'Ahora | 20:00 a 8:00 | Edificio Sur // Hoy, lunes | Día libre | Su próximo turno: mañana a las 7:00, en Edificio Sur.', 'sale de noche y hoy libra'); await p.context().close();
  p = await pantalla('28T08:05:00', [T(27, '20:00', '8:00'), T(28, '22:30', '8:30'), T(29, '22:30', '8:30')], {});
  son(await p.dias(), 'Hoy | 22:30 a 8:30 | Edificio Sur // Mañana | 22:30 a 8:30 | Edificio Sur', 'terminado, vuelve a hoy y mañana'); await p.context().close();
  // 5 · Días libres, vacaciones y cuándo vuelve.
  p = await pantalla('27T10:00:00', [T(31, '7:00', '15:00')], { cap: 'p6-libre' });
  son(await p.dias(), 'Hoy | Día libre // Mañana | Día libre | Su próximo turno: jueves 31 a las 7:00, en Edificio Sur.', 'dos días libres'); ok(await p.locator('.cs-acc').count() === 0, 'el día libre, sin clima ni mapa'); await p.context().close();
  p = await pantalla('27T10:00:00', [T(28, '7:00', '15:00')], { ausencias: [{ motivo: 'vacaciones', desde: '2026-12-27', hasta: '2026-12-27' }] });
  son(await p.dias(), 'Hoy | Vacaciones // Mañana | 7:00 a 15:00 | Edificio Sur', 'vacaciones hoy'); await p.context().close();
  // 6 · Dos turnos el mismo día.
  p = await pantalla('27T06:00:00', [T(27, '7:00', '15:00'), T(27, '20:00', '23:00', { comunidad: 'Edificio Norte' })], { vista: 'previa' });
  son(await p.dias(), 'Hoy | 7:00 a 15:00 | Edificio Sur | Fichar entrada | 20:00 a 23:00 | Edificio Norte // Mañana | Día libre', 'dos turnos hoy'); ok(await p.ancho(), 'y no se sale'); await p.context().close();
  // 7 · Un cambio: el aviso, el día marcado y «Entendido».
  p = await pantalla('27T10:00:00', SEMANA, { cambios: [{ fecha: '2026-12-28', texto: 'Lunes 28: ahora de 22:30 a 8:30, en Edificio Sur.' }], cap: 'p7-cambio' });
  ok(await p.locator('#cons-cambio').isVisible() && await p.locator('.cs-dia.cambiado').count() === 1, 'aviso de cambio y mañana marcado');
  await p.click('#cons-entendido'); ok(await p.locator('.cambiado').count() === 0 && await p.evaluate(() => window._visto) === 1, '«Entendido» lo quita y lo guarda'); await p.context().close();
  // v0.99 · Mes sin publicar: «Aún no hay turnos», nunca «Día libre».
  { const mas = (a, b) => { const o = []; for (let d = a; d <= b; d++) o.push('2026-12-' + d); return o; }, V = ' | Los verá aquí cuando su empresa los publique.';
    p = await pantalla('27T10:00:00', [], { faltan: mas(27, 31), cap: 'p12-falta' });
    son(await p.dias(), 'Hoy | Aún no hay turnos' + V + ' // Mañana | Aún no hay turnos', 'nada publicado'); ok(await p.ancho() && await p.locator('.cs-falta').first().evaluate((e) => getComputedStyle(e).color) === 'rgb(75, 82, 96)', 'en gris y cabe');
    await p.click('#cons-ver'); await p.waitForTimeout(300); ok(/^Aún no hay turnos de los días siguientes/.test(await p.locator('#cons-fin-pub').innerText()), 'los demás días, también'); await p.context().close();
    p = await pantalla('27T10:00:00', [T(30, '7:00', '15:00')], { faltan: mas(28, 31), letra: true, cap: 'p13-falta-mitad' });   // un sitio enviado y otro no
    son(await p.dias(), 'Hoy | Día libre // Mañana | Aún no hay turnos' + V, 'hoy libre de verdad, mañana sin publicar, y no adelanta cuál es el próximo'); ok(await p.ancho(), 'cabe al 130 %');
    await p.click('#cons-ver'); await p.waitForTimeout(300); const l = (await p.locator('#cons-proximos').innerText()).replace(/\s+/g, ' '); ok(/Martes 29 Aún no hay turnos.*Miércoles 30.*7:00 a 15:00/.test(l) && !/libre/i.test(l) && await p.ancho(), 'en la lista: ' + l); await p.screenshot({ path: CAP + '/p14-falta-lista.png' }); await p.context().close();
    p = await pantalla('27T10:00:00', [], { faltan: mas(27, 31), ausencias: [{ motivo: 'vacaciones', desde: '2026-12-27', hasta: '2026-12-27' }] });
    son(await p.dias(), 'Hoy | Vacaciones // Mañana | Aún no hay turnos' + V, 'las vacaciones, igual');
    const cam = await p.evaluate(() => { const C = window.TurnosConserje, a = new Date('2026-12-27T10:00'), t = (f) => ({ fecha: f, franja: 'manana', desde: '7:00', hasta: '15:00', comunidad: 'Edificio Sur' }), f = ['2026-12-28', '2026-12-29'];
      const sin = C.foto({ turnos: [t('2026-12-30')], sin_publicar: f }, a), con = C.foto({ turnos: [t('2026-12-28'), t('2026-12-30')] }, a);
      return [C.cambios(sin, { turnos: [t('2026-12-28'), t('2026-12-30')] }, a).length, C.cambios(con, { turnos: [t('2026-12-30')], sin_publicar: f }, a).map((x) => x.texto).join()]; });
    ok(cam[0] === 0 && cam[1] === 'Lunes 28: ya no tiene ese turno.', 'publicar no es un cambio; quitar un turno, sí: ' + cam); await p.context().close(); }
  // 8 · Letra del móvil al 130 % y un nombre largo.
  p = await pantalla('27T18:00:00', [T(27, '17:30', '22:30', { comunidad: 'Residencial Jardines de la Constitución' }), T(28, '22:30', '10:30'), T(30, '17:30', '22:30', { comunidad: 'Residencial Jardines de la Constitución' })], { letra: true, vista: 'previa', cap: 'p8-grande' });
  ok(await p.ancho(), 'con letra grande y nombre largo nada se sale'); await p.click('#cons-ver'); await p.waitForTimeout(400); ok(await p.ancho(), 'ni la lista');
  // v0.74: la hora, en un renglón y sin salirse de su sitio, también con la letra a tope y en un móvil estrecho.
  const renglon = () => p.$$eval('.cs-h, #cons-proximos .fila > .h', (xs) => xs.filter((x) => /\d a \d/.test(x.innerText)).map((x) => { const r = document.createRange(); r.selectNodeContents(x); const c = r.getBoundingClientRect(), b = x.getBoundingClientRect(); return [r.getClientRects().length === 1 && c.width <= b.width + .5, parseFloat(getComputedStyle(x).fontSize)]; }));
  for (const [zoom, ancho] of [[1.3, 390], [1.5, 390], [1.3, 320], [1, 390]]) {
    await p.addStyleTag({ content: '.conserje { zoom: ' + zoom + ' !important }' }); await p.setViewportSize({ width: ancho, height: 760 }); await p.waitForTimeout(200);
    const r = await renglon(); ok(r.length === 3 && r.every((x) => x[0]) && r[0][1] === r[1][1] && r.every((x) => x[1] >= 17), 'la hora en un renglón, letra ' + zoom + ', ancho ' + ancho + ': ' + JSON.stringify(r));
    if (zoom === 1.3) await p.evaluate(() => window.scrollTo(0, 0)), await p.screenshot({ path: CAP + '/h-' + ancho + '.png' }), ancho === 320 && (await p.locator('#cons-proximos').scrollIntoViewIfNeeded(), await p.waitForTimeout(100), await p.screenshot({ path: CAP + '/h-320-lista.png' }));
    if (zoom === 1) ok(r[0][1] === 46 && r[2][1] === 22, 'con la letra normal no encoge'); }
  await p.addStyleTag({ content: '.conserje { zoom: 1.3 !important }' }); await p.waitForTimeout(200); await p.locator('#cons-proximos').scrollIntoViewIfNeeded(); await p.screenshot({ path: CAP + '/p9-grande-dias.png' }); await p.context().close();
  await b.close(); srv.close();
  ok(!errores.length, 'errores de la página: ' + errores.join(' | '));
  if (fallan) { console.log('CONSERJE_FALLA ' + fallan + ' de ' + n); process.exit(1); }
  console.log('CONSERJE_OK ' + n);
})().catch((e) => { console.error(e); process.exit(1); });
