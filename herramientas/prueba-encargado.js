/* v0.61 · prueba fija del encargado: aviso y «N sin cubrir», «Desde anoche» de madrugada y «Ahora» (con el reloj fijado).
   Uso: CAP=<carpeta> node herramientas/prueba-encargado.js  (acaba en ENCARGADO_OK) */
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2] || path.join(__dirname, '..'), out = process.argv[3] || process.env.CAP || require('os').tmpdir();
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } const t = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' }[path.extname(f)] || 'application/octet-stream'; r.writeHead(200, { 'Content-Type': t }); r.end(b); }); }).listen(8797, async () => {
  const b = await chromium.launch(); const res = {}; const errores = [];
  async function caso(nombre, hora, hueco) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.on('pageerror', e => errores.push(nombre + ': ' + e.message));
    await p.clock.setFixedTime(new Date(hora));
    await p.addInitScript((hueco) => {
      let real; Object.defineProperty(window, 'TurnosDatos', { configurable: true, get() { return real; }, set(v) {
        const orig = v.crearCuadranteEjemplo; v.crearCuadranteEjemplo = function (a) { const c = orig(a);
          if (hueco) { const k = v.clave(v.soloDia(a || new Date())); c.turnos.forEach(t => { if (t.fecha === k && t.comunidad === 'triana' && t.franja === 'tarde') t.trabajador = null; }); }
          return c; }; real = v; } });
    }, hueco);
    await p.goto('http://localhost:8797/?ejemplo'); await p.waitForSelector('#enc-dias button'); await p.waitForTimeout(500);
    await p.screenshot({ path: out + '/' + nombre + '.png' });
    return p;
  }
  let p = await caso('dia', '2026-12-28T10:30:00', true);
  res.dia = { aviso: (await p.locator('#enc-falta').count()) ? (await p.locator('#enc-falta').innerText()).replace(/\n+/g, ' | ') : null,
    badges: await p.locator('.enc-sc').allInnerTexts(), ahora: await p.locator('.enc-ya').allInnerTexts() };
  await p.click('#enc-falta'); await p.waitForTimeout(300);
  res.dia.abre = await p.locator('.hoyl-cab h2').innerText(); res.dia.panel = (await p.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | ');
  await p.screenshot({ path: out + '/dia-triana.png' });
  // mañana: sin aviso, pero el botón de Triana no cuenta (el hueco es de hoy)
  await p.click('#enc-dias button >> nth=1'); await p.waitForTimeout(300); res.dia.mananaAviso = await p.locator('#enc-falta').count();
  // a las 16:00 el turno de mañana de Triana ya terminó, el de tarde sigue sin cubrir
  p = await caso('madrugada', '2026-12-29T03:10:00', false);
  for (const com of ['Nervión']) { await p.click('.hoyl-barra button:has-text("' + com + '")'); await p.waitForTimeout(300); }
  res.madrugada = { panel: (await p.locator('.hoyl-turnos').innerText()).replace(/\n+/g, ' | '), aviso: await p.locator('#enc-falta').count() };
  await p.screenshot({ path: out + '/madrugada.png' });
  // a las 23:30 el hueco de 15–23 ya terminó: no cuenta
  p = await caso('noche', '2026-12-28T23:30:00', true);
  res.noche = { aviso: await p.locator('#enc-falta').count(), badges: await p.locator('.enc-sc').allInnerTexts() };
  // letra grande 130 %
  p = await caso('grande', '2026-12-28T10:30:00', true);
  await p.addStyleTag({ content: 'html{font-size:130%} body{zoom:1.3}' }); await p.waitForTimeout(300);
  res.grande = await p.evaluate(() => document.documentElement.scrollWidth <= 390 * 1.0 + 1);
  await p.screenshot({ path: out + '/grande.png' });
  // v0.96: la app abierta con la pantalla encendida pasa la medianoche (30 dic, miércoles → 31, jueves) y cambia sola de día
  async function medianoche(nombre, antes, durante) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.on('pageerror', e => errores.push(nombre + ': ' + e.message));
    await p.clock.install({ time: new Date('2026-12-30T23:50:00') });
    await p.addInitScript(() => { let real; window.lecturas = 0; Object.defineProperty(window, 'TurnosDatos', { configurable: true, get() { return real; }, set(v) {
      const orig = v.crearCuadranteEjemplo; v.crearCuadranteEjemplo = function (a) { window.lecturas++; return orig(a); }; real = v; } }); });
    await p.goto('http://localhost:8797/?ejemplo'); await p.waitForSelector('#enc-dias button'); await p.clock.runFor(1000);
    if (antes) { await antes(p); await p.clock.runFor(500); }
    const lee = () => p.evaluate(() => ({ fecha: document.querySelector('.enc-fecha').innerText.replace(/\s+/g, ' ').toUpperCase(), com: document.querySelector('.enc-cab h2').innerText,
      on: (document.querySelector('#enc-dias .on') || { innerText: '' }).innerText, filas: document.querySelector('.hoyl-turnos').innerText.replace(/\n+/g, ' | '), lecturas: window.lecturas, cal: !!document.getElementById('enc-cal'), scroll: document.querySelector('.hoyl-turnos').scrollTop }));
    const r = { antes: await lee() };
    await p.clock.runFor(20 * 60 * 1000); r.despues = await lee();
    if (durante) { await durante(p); await p.clock.runFor(20 * 1000); r.final = await lee(); }
    await p.screenshot({ path: out + '/' + nombre + '.png' }); await p.close();
    return r;
  }
  const boton = n => p => p.click('#enc-dias button >> nth=' + n);
  const M = res.medianoche = {
    hoy: await medianoche('media-hoy', p => p.click('.hoyl-barra button:has-text("Nervión")')),
    manana: await medianoche('media-manana', boton(1)),
    otro: await medianoche('media-otro', async p => { await boton(0)(p); await p.click('#enc-cal button[aria-label^="Sábado 2 "]');
      await p.evaluate(() => { const l = document.querySelector('.hoyl-turnos'); l.style.maxHeight = '90px'; l.scrollTop = 30; }); }),
    calendario: await medianoche('media-calendario', boton(0), p => p.click('.enc-cal-x')) };
  const jueves = r => /^HOY JUEVES 31 DE DICIEMBRE/.test(r.fecha) && r.on === 'Hoy';
  const okNoche = /^HOY MIÉRCOLES 30/.test(M.hoy.antes.fecha) && jueves(M.hoy.despues) && M.hoy.despues.com === 'Nervión' && /DESDE ANOCHE/.test(M.hoy.despues.filas)
    && M.hoy.despues.lecturas === M.hoy.antes.lecturas + 1 && /^MAÑANA JUEVES 31/.test(M.manana.antes.fecha) && jueves(M.manana.despues)
    && /^SÁBADO 2 DE ENERO/.test(M.otro.antes.fecha) && M.otro.despues.fecha === M.otro.antes.fecha && M.otro.despues.com === M.otro.antes.com && M.otro.despues.lecturas === M.otro.antes.lecturas + 1
    && M.calendario.despues.cal && M.calendario.despues.lecturas === M.calendario.antes.lecturas && !M.calendario.final.cal && jueves(M.calendario.final);
  const ok = okNoche && !errores.length && res.dia.aviso === 'Hoy hay 1 turno sin cubrir | En Triana, de 15:00 a 23:00.' && res.dia.badges.join() === '1 sin cubrir'
    && /^AHORA/.test(res.dia.ahora[0] || '') && res.dia.abre === 'Triana' && res.dia.mananaAviso === 0
    && /^AHORA \| DESDE ANOCHE \| 23:00 a 7:00 \| Paco Mena/.test(res.madrugada.panel) && res.noche.aviso === 0 && !res.noche.badges.length && res.grande;
  console.log(JSON.stringify({ res, errores }, null, 1)); console.log(ok ? 'ENCARGADO_OK' : 'ENCARGADO_MAL'); process.exitCode = ok ? 0 : 1; await b.close(); srv.close();
});
