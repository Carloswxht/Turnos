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
    p.on('pageerror', (e) => errores.push(e.message)); p.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    await p.goto('http://localhost:8774/?ejemplo=conserje'); await p.waitForSelector('.conserje');
    if (o.letra) await p.addStyleTag({ content: '.conserje, .hoja { zoom: 1.3 }' });
    await p.evaluate(([turnos, o]) => { window._visto = 0;
      window.TurnosConserje.pintar(document.querySelector('.conserje'), { persona: 'Antonio Ejemplo', franjas: null, turnos, ausencias: o.ausencias || [], vistaPrevia: o.vista === 'previa', _cambios: o.cambios, _alVer: () => { window._visto++; } }); }, [turnos, { ausencias: o.ausencias, vista: o.vista, cambios: o.cambios }]);
    await p.waitForTimeout(150);
    p.dias = () => p.$$eval('.cs-dia', (x) => x.map((y) => y.innerText.replace(/\s*\n+\s*/g, ' | ')));
    p.ancho = () => p.evaluate(() => { const d = document.documentElement; return d.scrollWidth <= d.clientWidth && [...document.querySelectorAll('.conserje *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.right <= 391 || r.width <= 1; }); });
    if (o.cap) await p.screenshot({ path: CAP + '/' + o.cap + '.png' });
    return p;
  }
  const son = (d, e, txt) => ok(d.join(' // ').toUpperCase() === e.toUpperCase(), txt + ': ' + d.join(' // '));

  // 1 · Lo que ve un conserje de verdad: dos días y «Ver más días»; nada más.
  let p = await pantalla('27T18:00:00', SEMANA, { cap: 'p1-real' });
  son(await p.dias(), 'Hoy | 20:00 a 8:00 | Edificio Sur // Mañana | 22:30 a 8:30 | Edificio Sur', 'hoy y mañana');
  ok(!await p.locator('#cab').isVisible() && !/Antonio|Clima|Cómo llegar|Fichar|diciembre|Edificio Norte/.test(await p.locator('#app').innerText().then((t) => t.replace(/^Antonio Ejemplo/, ''))), 'sin cabecera, nombre, fechas, clima, mapa ni fichar');
  const ver = await p.locator('#cons-ver').boundingBox();
  ok(await p.locator('#cons-ver').innerText() === 'Ver más días' && ver.y + ver.height <= 761 && await p.evaluate(() => document.documentElement.scrollHeight) <= 761, 'todo cabe sin deslizar: ' + JSON.stringify(ver));
  ok(await p.ancho(), 'nada se sale');
  // Ver más días: desde pasado mañana, y «Atrás» lo pliega.
  await p.click('#cons-ver'); await p.waitForTimeout(500);
  const lista = (await p.locator('#cons-proximos').innerText()).replace(/\s*\n+\s*/g, ' ');
  ok(/29.*Edificio Norte.*7:00 a 15:00/.test(lista) && /31 Edificio Sur/.test(lista) && !/22:30/.test(lista) && await p.locator('#cons-ver').innerText() === 'Ver menos días', 'los demás días: ' + lista.slice(0, 90));
  await p.screenshot({ path: CAP + '/p2-mas-dias.png' });
  await p.goBack().catch(() => 0); await p.waitForTimeout(200); ok(!await p.locator('#cons-proximos').isVisible(), '«Atrás» vuelve a plegarlos');
  // Al tocar un turno: su día, cómo llegar y el clima.
  await p.locator('button.cs-turno').nth(1).click(); const hoja = await p.locator('#hoja, .hoja').first().innerText();
  ok(/Edificio Sur/.test(hoja) && /22:30 a 8:30/.test(hoja) && /28/.test(hoja) && /Cómo llegar/.test(hoja) && /Clima/.test(hoja), 'la hoja del turno: ' + hoja.replace(/\n+/g, ' | '));
  ok(/google\.com\/maps/.test(await p.locator('.como-llegar').getAttribute('href')), 'lleva al mapa');
  await p.screenshot({ path: CAP + '/p3-turno.png' });
  await p.goBack().catch(() => 0); await p.waitForTimeout(200); ok(await p.locator('.cs-hoja').count() === 0, '«Atrás» cierra la hoja del turno');
  await p.context().close();

  // 2 · «Ver como» del dueño: con «Fichar entrada» solo en hoy.
  p = await pantalla('27T18:00:00', SEMANA, { vista: 'previa', cap: 'p4-fichar' });
  ok(await p.locator('.fichar-btn').count() === 1 && await p.locator('.cs-dia').first().locator('.fichar-btn').count() === 1 && (await p.locator('.fichar-btn').boundingBox()).height >= 70 && (await p.locator('.fichar-btn').boundingBox()).width > 330 && await p.locator('.fichar-btn').evaluate((e) => getComputedStyle(e).color === 'rgb(255, 255, 255)' && getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'), 'fichar, grande y solo hoy');
  const v2 = await p.locator('#cons-ver').boundingBox(); ok(v2.y + v2.height <= 761, 'con el botón también cabe');
  await p.click('.fichar-btn'); ok(await p.locator('.fichar-nota').isVisible() && await p.locator('.cs-hoja').count() === 0, 'tocar fichar no abre el turno');
  await p.context().close();

  // 3 · Terminado el turno de hoy: mañana y pasado mañana.
  p = await pantalla('27T15:30:00', [T(27, '7:00', '15:00'), T(28, '7:00', '15:00'), T(29, '7:00', '15:00')]);
  son(await p.dias(), 'Mañana | 7:00 a 15:00 | Edificio Sur // Pasado mañana | 7:00 a 15:00 | Edificio Sur', 'acabado el de hoy'); await p.context().close();
  // 4 · De madrugada, el turno que empezó anoche sigue ahí.
  p = await pantalla('28T03:10:00', [T(27, '23:00', '7:00'), T(28, '23:00', '7:00'), T(29, '23:00', '7:00')], { cap: 'p5-anoche' });
  son(await p.dias(), 'Hoy | 23:00 a 7:00 | Edificio Sur | Desde anoche | 23:00 a 7:00 | Edificio Sur // Mañana | 23:00 a 7:00 | Edificio Sur', 'desde anoche'); await p.context().close();
  // 5 · Días libres, vacaciones y cuándo vuelve.
  p = await pantalla('27T10:00:00', [T(31, '7:00', '15:00')], { cap: 'p6-libre' });
  son(await p.dias(), 'Hoy | Día libre // Mañana | Día libre | Su próximo turno: jueves 31 a las 7:00, en Edificio Sur.', 'dos días libres'); ok(await p.locator('button.cs-turno').count() === 0, 'el día libre no se toca'); await p.context().close();
  p = await pantalla('27T10:00:00', [T(28, '7:00', '15:00')], { ausencias: [{ motivo: 'vacaciones', desde: '2026-12-27', hasta: '2026-12-27' }] });
  son(await p.dias(), 'Hoy | Vacaciones // Mañana | 7:00 a 15:00 | Edificio Sur', 'vacaciones hoy'); await p.context().close();
  // 6 · Dos turnos el mismo día.
  p = await pantalla('27T06:00:00', [T(27, '7:00', '15:00'), T(27, '20:00', '23:00', { comunidad: 'Edificio Norte' })], { vista: 'previa' });
  son(await p.dias(), 'Hoy | 7:00 a 15:00 | Edificio Sur | Fichar entrada | 20:00 a 23:00 | Edificio Norte // Mañana | Día libre', 'dos turnos hoy'); ok(await p.ancho(), 'y no se sale'); await p.context().close();
  // 7 · Un cambio: el aviso, el día marcado y «Entendido».
  p = await pantalla('27T10:00:00', SEMANA, { cambios: [{ fecha: '2026-12-28', texto: 'Lunes 28: ahora de 22:30 a 8:30, en Edificio Sur.' }], cap: 'p7-cambio' });
  ok(await p.locator('#cons-cambio').isVisible() && await p.locator('.cs-dia.cambiado').count() === 1, 'aviso de cambio y mañana marcado');
  await p.click('#cons-entendido'); ok(await p.locator('.cambiado').count() === 0 && await p.evaluate(() => window._visto) === 1, '«Entendido» lo quita y lo guarda'); await p.context().close();
  // 8 · Letra del móvil al 130 % y un nombre largo.
  p = await pantalla('27T18:00:00', [T(27, '17:30', '22:30', { comunidad: 'Residencial Jardines de la Constitución' }), T(28, '22:30', '10:30')], { letra: true, vista: 'previa', cap: 'p8-grande' });
  ok(await p.ancho(), 'con letra grande y nombre largo nada se sale'); await p.locator('button.cs-turno').first().click(); await p.waitForTimeout(100);
  ok(await p.evaluate(() => { const h = document.querySelector('.cs-hoja'); return h.scrollWidth <= h.clientWidth + 1; }), 'ni la hoja del turno'); await p.context().close();
  await b.close(); srv.close();
  ok(!errores.length, 'errores de la página: ' + errores.join(' | '));
  if (fallan) { console.log('CONSERJE_FALLA ' + fallan + ' de ' + n); process.exit(1); }
  console.log('CONSERJE_OK ' + n);
})().catch((e) => { console.error(e); process.exit(1); });
