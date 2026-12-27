// v0.70 · El clima del turno del conserje, a 390 px, con el servicio del tiempo de mentira (misma forma que el de verdad).
// Uso: NODE_PATH=<playwright> CAP=<capturas> node herramientas/prueba-clima.js → CLIMA_OK (no necesita Postgres)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } }); }).listen(8773);
let n = 0; const fallos = [], errores = [];
const ok = (si, txt) => { n++; if (!si) fallos.push(txt); if (!si || process.env.VER) console.log(si ? ' bien:' : 'FALLA:', txt); };
const T = (o) => Object.assign({ fecha: '2026-12-28', franja: 'manana', desde: '7:00', hasta: '15:00', comunidad: 'Edificio Sur', direccion: 'Calle Inventada, 5, 41999 Sevilla', lat: null, lng: null }, o);

(async () => {
  const b = await chromium.launch();
  async function pagina(hora, letra, tabla) {   // tabla: la pantalla de la v0.70, que llega a pasado mañana
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' });
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.pedidos = []; p.red = 'bien'; p.lluvia = [9, 10, 11];
    await p.clock.install({ time: new Date(hora) });
    p.on('pageerror', (e) => errores.push(e.message));
    p.on('console', (m) => m.type() === 'error' && p.red === 'bien' && errores.push(m.text()));
    await ctx.route(/nominatim\.openstreetmap\.org|api\.met\.no/, (r) => {
      const u = new URL(r.request().url()); p.pedidos.push(u.href);
      if (p.red !== 'bien') return r.abort();
      const json = (x) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(x) });
      if (u.host.startsWith('nominatim')) return json(u.searchParams.get('postalcode') === '00000' ? [] : [{ lat: '37.38765', lon: '-5.98123' }]);
      const ini = Math.floor(p.ahora() / 36e5) * 36e5, ts = [];
      for (let i = 0; i < 64; i++) {
        const ms = ini + i * 36e5, hh = new Date(ms).getUTCHours() + 1;   // hora de España en invierno
        const s = p.lluvia.includes(hh) ? 'lightrain' : hh < 8 || hh > 18 ? 'clearsky_night' : hh < 12 ? 'cloudy' : 'partlycloudy_day';
        const d = { instant: { details: { air_temperature: 4 + hh * 0.6, wind_speed: 2 } } };
        if (i < 60) d.next_1_hours = { summary: { symbol_code: s }, details: { precipitation_amount: p.lluvia.includes(hh) ? 0.6 : 0 } };
        ts.push({ time: new Date(ms).toISOString().replace('.000', ''), data: d });
      }
      return json({ properties: { timeseries: ts } });
    });
    p.ahora = () => p._t; p._t = Date.parse(hora);
    if (tabla) await p.addInitScript(() => { window.TURNOS_CONSERJE_TABLA = true; });
    await p.goto('http://localhost:8773/?ejemplo=conserje'); await p.waitForSelector('.conserje');
    if (letra) await p.addStyleTag({ content: '.conserje, .hoja { zoom: 1.3 }' });
    // Los turnos que hacen falta en cada caso, en la pantalla de verdad.
    p.poner = (ts) => p.evaluate((x) => { const c = document.querySelector('.conserje'); window.TurnosConserje.pintar(c, { persona: 'Ana Prueba', franjas: null, turnos: x, ausencias: [], demo: true }); }, ts);
    p.abrir = async () => { await p.click('.clima-btn'); await p.waitForFunction(() => { const c = document.querySelector('#clima-caja'); return c && c.children.length && !/Cargando/.test(c.textContent); }); };
    p.horas = () => p.$$eval('.cl-horas .cl-h', (x) => x.map((y) => y.textContent));
    p.texto = () => p.locator('#clima-caja').innerText();
    return p;
  }

  // 1 · Un turno de mañana, 7:00 a 15:00: de 6:00 a 16:00.
  let p = await pagina('2026-12-27T20:10:00+01:00');
  await p.waitForTimeout(250); await p.evaluate(() => localStorage.removeItem('turnos-copia:clima')); p.pedidos.length = 0;   // lo que pidió la demostración al abrir
  await p.poner([T()]);
  ok(await p.locator('.cs-acc').count() === 1, 'una línea debajo del turno');
  const caja = async (s) => p.locator(s).first().boundingBox();
  await p.waitForSelector('.clima-btn[data-tiempo]'); ok(p.pedidos.length === 2, 'para el dibujo, solo dos peticiones');
  const cl = await caja('.clima-btn'), ma = await caja('.como-llegar');
  ok(await p.locator('.clima-btn').count() === 1 && Math.abs(cl.y - ma.y) < 2 && cl.x + cl.width <= ma.x && Math.abs((cl.x + ma.x + ma.width) / 2 - 195) < 3, '«Clima» y «Cómo llegar» en la misma línea y centrados');
  ok(cl.height >= 44 && ma.height >= 44, 'los dos se tocan bien con el dedo (44 px)');
  await p.screenshot({ path: CAP + '/k1-boton.png' });
  await p.abrir();
  let hs = await p.horas();
  ok(hs.join() === '6:00,7:00,8:00,9:00,10:00,11:00,12:00,13:00,14:00,15:00,16:00', 'de una hora antes a una hora después: ' + hs);
  ok(/lluvia de 9:00 a 12:00/.test(await p.texto()) && /Entre 8° y 14°/.test(await p.texto()), 'arriba, el resumen: ' + (await p.texto()).slice(0, 70));
  ok(!p.pedidos.some((u) => /Inventada|Sur|Ana|Prueba/i.test(decodeURIComponent(u))) && /postalcode=41999$/.test(p.pedidos[0]) && /lat=37\.39&lon=-5\.98$/.test(p.pedidos[1]), 'fuera solo van el código postal y la zona redondeada: ' + p.pedidos);
  await p.screenshot({ path: CAP + '/k2-clima.png' });
  // La hoja entera se puede leer hasta el final.
  await p.locator('#clima-cerrar').scrollIntoViewIfNeeded(); const cb = await caja('#clima-cerrar');
  ok(cb.y + cb.height <= 844, 'se llega al botón Cerrar');
  // «Atrás» la cierra y no sale de la app.
  await p.goBack().catch(() => 0); await p.waitForTimeout(200);
  ok(await p.locator('#clima-caja').count() === 0 && await p.locator('.clima-btn').isVisible(), '«Atrás» cierra la hoja');
  // Otra vez dentro de la hora: no vuelve a pedir nada.
  await p.abrir(); ok(p.pedidos.length === 2, 'en la misma hora usa lo guardado'); await p.click('#clima-cerrar');
  // Sin internet y pasada una hora: lo guardado, con su aviso.
  p.red = 'corte'; await p.clock.fastForward('02:00:00'); await p.abrir();
  ok(/Sin conexión · previsión de hoy a las 20:1/.test(await p.texto()) && (await p.horas()).length === 11, 'sin internet, la última guardada y su hora');
  await p.screenshot({ path: CAP + '/k3-sin-red.png' });
  await p.context().close();

  // 2 · Turno de noche que pasa de medianoche, en curso: desde «Ahora» y hasta las 8:00 del día siguiente.
  p = await pagina('2026-12-28T01:20:00+01:00'); p.lluvia = [];
  await p.poner([T({ fecha: '2026-12-27', franja: 'noche', desde: '23:00', hasta: '7:00' })]); await p.abrir();
  hs = await p.horas(); ok(hs.join() === 'Ahora,2:00,3:00,4:00,5:00,6:00,7:00,8:00', 'noche en curso: ' + hs);
  ok(/No se espera lluvia/.test(await p.texto()) && /Despejado/.test(await p.texto()), 'de noche, «Despejado» y sin lluvia');
  await p.context().close();

  // 3 · Horas con minutos, turno lejano, dirección sin ciudad, sin dirección, ubicación exacta, y sin red desde el principio.
  p = await pagina('2026-12-28T10:00:00+01:00');
  await p.poner([T({ franja: 'tarde', desde: '17:30', hasta: '22:30' })]); await p.abrir();
  hs = await p.horas(); ok(hs[0] === '16:00' && hs[hs.length - 1] === '23:00', 'de 17:30 a 22:30: ' + hs); await p.click('#clima-cerrar');
  await p.waitForTimeout(100); const antes = p.pedidos.length;
  await p.poner([T({ direccion: 'calle Inventada, 40' })]); await p.abrir();
  ok(/falta la ciudad en la dirección/.test(await p.texto()) && p.pedidos.length === antes, 'sin ciudad no se inventa ni se pregunta fuera'); await p.click('#clima-cerrar');
  await p.poner([T({ direccion: null })]); ok(await p.locator('.cs-acc').count() === 0, 'sin dirección, ni clima ni mapa');
  await p.poner([T({ direccion: null, lat: 36.123456, lng: -5.445678 })]); await p.abrir();
  ok(/lat=36\.12&lon=-5\.45$/.test(p.pedidos[p.pedidos.length - 1]), 'con ubicación guardada, redondeada'); await p.click('#clima-cerrar');
  p.red = 'corte'; await p.poner([T({ direccion: 'Plaza Inventada, 1, 28999 Madrid' })]); await p.abrir();
  ok(/Ahora no se puede ver el clima/.test(await p.texto()), 'sin red y sin nada guardado, lo dice');
  p.red = 'bien'; await p.click('#clima-otra'); await p.waitForSelector('.cl-horas');
  ok((await p.horas())[0] === 'Ahora', '«Volver a intentarlo» funciona'); await p.click('#clima-cerrar');
  await p.context().close();
  p = await pagina('2026-12-28T10:00:00+01:00', false, true);
  await p.poner([T({ fecha: '2026-12-30', desde: '18:00', hasta: '23:00' })]); await p.abrir();
  ok((await p.horas()).join() === '17:00,18:00,19:00,20:00,21:00' && /Las demás horas saldrán/.test(await p.texto()), 'si faltan horas, lo dice'); await p.click('#clima-cerrar');
  await p.context().close();
  p = await pagina('2026-12-28T10:00:00+01:00', false, true); await p.poner([T({ fecha: '2026-12-30', franja: 'noche', desde: '23:00', hasta: '7:00' })]); await p.abrir();
  ok(/Todavía no hay previsión/.test(await p.texto()), 'un turno lejano: aún no hay previsión');
  // Lugares: ciudad al final, número de portal que no es código postal, bloque.
  const lug = await p.evaluate(() => [['Calle X, 5, Sevilla'], ['Calle X, 5, bloque B'], ['Avenida 41003, 7'], ['Polígono Y, 41500 Pueblo, Sevilla']].map(([d]) => window.TurnosClima.lugar({ direccion: d })));
  ok(JSON.stringify(lug) === '[{"ciudad":"Sevilla"},null,null,{"cp":"41500"}]', 'de dónde sale la ciudad: ' + JSON.stringify(lug));
  await p.context().close();

  // v0.72 · El dibujo: lluvia si llueve en algún momento del turno; si no, el de la hora de entrar; si no se sabe, ninguno.
  const dib = async (hora, t, lluvia, red) => { const q = await pagina(hora); q.lluvia = lluvia; if (red) q.red = red;
    await q.evaluate(() => localStorage.removeItem('turnos-copia:clima')); await q.poner([t]); await q.waitForTimeout(250);
    const r = await q.evaluate(() => { const b = document.querySelector('.clima-btn'); return [b.dataset.tiempo || 'nada', b.innerText.trim(), b.querySelectorAll('svg').length, b.getAttribute('aria-label')].join('|'); }); await q.context().close(); return r; };
  const D = '2026-12-27T20:10:00+01:00', N = { franja: 'noche', desde: '22:00', hasta: '6:00' };
  for (const [que, espero, ...a] of [['entra seco y llueve después', 'lluvia', D, T({ desde: '7:00', hasta: '15:00' }), [13]], ['de noche despejado', 'luna', D, T(N), []], ['de noche, lluvia de madrugada', 'lluvia', D, T(N), [4]],
    ['llueve otro rato del día', 'nube', D, T({ desde: '9:00', hasta: '15:00' }), [20, 21]], ['de tarde, sol y nubes', 'solnube', D, T({ desde: '15:00', hasta: '18:00' }), []], ['ya empezado y ya no llueve', 'solnube', '2026-12-28T12:30:00+01:00', T(), [8]],
    ['sin red', 'nada', D, T(), [], 'corte'], ['sin ciudad', 'nada', D, T({ direccion: 'calle Inventada, 40' }), [10]]]) {
    const r = await dib(...a); ok(r.startsWith(espero + '|Clima|' + (espero === 'nada' ? 0 : 1)), 'dibujo, ' + que + ': ' + r); }

  // 4 · Letra del móvil al 130 %: nada se sale.
  p = await pagina('2026-12-27T20:10:00+01:00', true); await p.poner([T({ comunidad: 'Residencial Los Remedios', desde: '17:30', hasta: '22:30' })]);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'con letra grande no se sale el botón');
  await p.screenshot({ path: CAP + '/k4-grande.png' }); await p.abrir();
  ok(await p.evaluate(() => { const h = document.querySelector('.cl-horas'); return h.scrollWidth <= h.clientWidth + 1; }), 'ni la hoja');
  await b.close(); srv.close();
  ok(!errores.length, 'errores de la página: ' + errores.join(' | '));
  if (fallos.length) { console.log('CLIMA_FALLA ' + fallos.length + ' de ' + n); process.exit(1); }
  console.log('CLIMA_OK ' + n);
})().catch((e) => { console.error(e); process.exit(1); });
