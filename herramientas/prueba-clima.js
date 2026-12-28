// v0.76 · El clima del turno del conserje, a 390 px, con el servicio del tiempo de mentira (misma forma que el de verdad).
// Uso: NODE_PATH=<playwright> CAP=<capturas> node herramientas/prueba-clima.js → CLIMA_OK (no necesita Postgres)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } }); }).listen(8773);
let n = 0; const fallos = [], errores = [];
const ok = (si, txt) => { n++; if (!si) fallos.push(txt); if (!si || process.env.VER) console.log(si ? ' bien:' : 'FALLA:', txt); };
const T = (o) => Object.assign({ fecha: '2026-12-28', franja: 'manana', desde: '7:00', hasta: '15:00', comunidad: 'Edificio Sur', direccion: 'Calle Inventada, 5, 41999 Sevilla', lat: null, lng: null }, o);

// AEMET de mentira, con la forma de verdad, y la Edge Function clima-turnos de verdad.
const ESP = (ms) => new Date(ms + 36e5).toISOString();   // hora de España en invierno
function xmlAemet(ahora, lluvia, tramos) {   // tramos: { '0713': 80, … }
  const hoy = Date.parse(ESP(ahora).slice(0, 10) + 'T00:00:00Z'), desde = +ESP(ahora).slice(11, 13), d2 = (x) => ('0' + x).slice(-2); let x = '<root id="41091">';
  for (let i = 0; i < 3; i++) {
    x += '<dia fecha="' + new Date(hoy + i * 864e5).toISOString().slice(0, 10) + '" orto="08:37" ocaso="18:14">';
    const hs = []; for (let k = i ? 0 : desde; k < (i === 2 ? 7 : 24); k++) hs.push(k);
    for (const k of hs) x += '<estado_cielo periodo="' + d2(k) + '" descripcion="x">' + (lluvia.includes(k) ? '43' : k < 8 || k > 18 ? '11n' : k < 12 ? '15' : '13') + (lluvia.includes(k) && (k < 8 || k > 18) ? 'n' : '') + '</estado_cielo>\n';
    for (const k of hs) x += '<precipitacion periodo="' + d2(k) + '">0</precipitacion><temperatura periodo="' + d2(k) + '">' + Math.round(4 + k * 0.6) + '</temperatura><viento periodo="' + d2(k) + '">\n<direccion>N</direccion>\n<velocidad>7</velocidad></viento>';
    for (const q of ['0107', '0713', '1319', '1901']) x += '<prob_precipitacion periodo="' + q + '">' + ((tramos || {})[q] || 0) + '</prob_precipitacion>';
    x += '</dia>';
  }
  return x + '</root>';
}
let aemet = null;   // (url) => Response, lo que contesta aemet.es
async function pieza() {
  const tmp = path.join(CAP, 'clima-turnos-prueba.mjs'); fs.writeFileSync(tmp, require('module').stripTypeScriptTypes(fs.readFileSync(path.join(RAIZ, 'supabase/functions/clima-turnos/index.ts'), 'utf8')));
  let atender; globalThis.Deno = { serve: (f) => { atender = f; }, env: { get: () => 'https://base' } }; const real = globalThis.fetch;
  globalThis.fetch = (u, o) => /aemet\.es/.test(u) ? Promise.resolve(aemet(u)) : /auth\/v1\/user/.test(u) ? Promise.resolve(new Response(o.headers.Authorization === 'Bearer sesion-buena' && o.headers.apikey ? '{"id":"x"}' : '{}', { status: o.headers.Authorization === 'Bearer sesion-buena' ? 200 : 401 })) : real(u, o);
  await import('file://' + tmp + '?' + Date.now()); return atender;
}

(async () => {
  const b = await chromium.launch();
  let atender = await pieza();
  async function pagina(hora, letra, tabla, sinAemet) {   // tabla: la pantalla de la v0.70, que llega a pasado mañana
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' });
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.pedidos = []; p.red = 'bien'; p.lluvia = [9, 10, 11];
    await p.clock.install({ time: new Date(hora) });
    p.aemet = !sinAemet; p.tramos = null; p.municipios = [];
    p.on('pageerror', (e) => errores.push(e.message));
    p.on('console', (m) => m.type() === 'error' && p.red === 'bien' && !(m.location().url || '').includes('clima-turnos') && errores.push(m.text()));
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
    await ctx.route(/clima-turnos/, async (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey' } });
      const u = r.request().url(); p.pedidos.push(u); p.municipios.push(new URL(u).searchParams.get('m'));
      if (p.red !== 'bien') return r.abort();
      atender = await pieza();   // sin lo guardado de otra página
      aemet = () => p.aemet ? new Response(xmlAemet(p.ahora(), p.lluvia, p.tramos)) : new Response('', { status: 503 });
      const x = await atender(new Request(u, { headers: r.request().headers() })); return r.fulfill({ status: x.status, headers: Object.fromEntries(x.headers), body: await x.text() });
    });
    p.ahora = () => p._t; p._t = Date.parse(hora);
    await p.addInitScript(() => { let b; Object.defineProperty(window, 'TurnosBase', { configurable: true, get: () => b, set: (x) => { x.cliente.auth.getSession = async () => ({ data: { session: { access_token: 'sesion-buena' } } }); b = x; } }); });   // como si hubiera entrado
    if (tabla) await p.addInitScript(() => { window.TURNOS_CONSERJE_TABLA = true; });
    await p.goto('http://localhost:8773/?ejemplo=conserje'); await p.waitForSelector('.conserje');
    if (letra) await p.addStyleTag({ content: '.conserje, .hoja { zoom: 1.3 }' });
    // Los turnos que hacen falta en cada caso, en la pantalla de verdad.
    p.limpio = async () => { await p.waitForTimeout(250); await p.evaluate(() => localStorage.removeItem('turnos-copia:clima')); };   // quita lo que pidió la demostración al abrir
    p.poner = (ts) => p.evaluate((x) => { const c = document.querySelector('.conserje'); window.TurnosConserje.pintar(c, { persona: 'Ana Prueba', franjas: null, turnos: x, ausencias: [], demo: true }); }, ts);
    p.abrir = async () => { await p.click('.clima-btn'); await p.waitForFunction(() => { const c = document.querySelector('#clima-caja'); return c && c.children.length && !/Cargando/.test(c.textContent); }); };
    p.horas = () => p.$$eval('.cl-horas .cl-h', (x) => x.map((y) => y.textContent));
    p.texto = () => p.locator('#clima-caja').innerText();
    return p;
  }

  // 1 · Un turno de mañana, 7:00 a 15:00: de 6:00 a 16:00.
  let p = await pagina('2026-12-27T20:10:00+01:00');
  await p.waitForTimeout(250); await p.evaluate(() => localStorage.removeItem('turnos-copia:clima')); p.pedidos.length = 0;   // lo que pidió la demostración al abrir
  p.tramos = { '0107': 20, '0713': 80, '1319': 35 }; await p.poner([T()]);
  ok(await p.locator('.cs-acc').count() === 1, 'una línea debajo del turno');
  const caja = async (s) => p.locator(s).first().boundingBox();
  await p.waitForSelector('.clima-btn[data-tiempo]'); ok(p.pedidos.length === 1, 'para el dibujo, solo una petición: ' + p.pedidos);
  const cl = await caja('.clima-btn'), ma = await caja('.como-llegar');
  ok(await p.locator('.clima-btn').count() === 1 && Math.abs(cl.y - ma.y) < 2 && cl.x + cl.width <= ma.x && Math.abs((cl.x + ma.x + ma.width) / 2 - 195) < 3, '«Clima» y «Cómo llegar» en la misma línea y centrados');
  ok(cl.height >= 44 && ma.height >= 44, 'los dos se tocan bien con el dedo (44 px)');
  await p.screenshot({ path: CAP + '/k1-boton.png' });
  await p.abrir();
  let hs = await p.horas();
  ok(hs.join() === '6:00,7:00,8:00,9:00,10:00,11:00,12:00,13:00,14:00,15:00,16:00', 'de una hora antes a una hora después: ' + hs);
  ok(/lluvia de 9:00 a 12:00/.test(await p.texto()) && /Entre 8° y 14°/.test(await p.texto()), 'arriba, el resumen: ' + (await p.texto()).slice(0, 70));
  ok(!p.pedidos.some((u) => /Inventada|Sur|Ana|Prueba/i.test(decodeURIComponent(u))) && /clima-turnos\?m=41091$/.test(p.pedidos.join()), 'fuera solo va el código del municipio: ' + p.pedidos);
  const pr = await p.$$eval('.cl-horas .cl-p', (x) => x.map((y) => y.textContent));
  ok(pr.join() === '20 %,80 %,80 %,80 %,80 %,80 %,80 %,35 %,35 %,35 %,35 %' && /Probabilidad de lluvia/.test(await p.texto()), 'la probabilidad de cada hora, por tramos: ' + pr);
  ok(/^El clima en su turno de mañana\s+Edificio Sur\s+7:00 a 15:00/.test((await p.locator('.clima').innerText()).trim()) && await p.locator('.clima').getAttribute('data-cielo') === 'gris' && /Previsión de AEMET$/.test((await p.texto()).trim()), 'título, turno, cielo de lluvia y AEMET');
  ok(await p.locator('.clima path[d^="M39"], .clima circle[r="5"], .clima polyline').count() === 0 && await p.evaluate(() => getComputedStyle(document.querySelector('.cl-horas .f-gota')).animationName) === 'cl-cae', 'sin la línea de la temperatura y con los dibujos en movimiento');
  const v78 = await p.evaluate(() => { const y = (q) => document.querySelector('.clima ' + q).getBoundingClientRect(), f = y('.cl-fr'), x = y('.cl-x'); const rg = document.createRange(); rg.selectNodeContents(document.querySelector('.cl-fr')); const t = rg.getBoundingClientRect();
    return { grande: document.querySelectorAll('.cl-caja > .cl-fig').length, orden: f.bottom <= y('h3').top && y('.cl-horas').bottom <= y('.cl-temp').top && y('.cl-temp').bottom <= y('.cl-ley').top, x: t.right <= x.left, temp: document.querySelector('.cl-temp').textContent }; });
  ok(v78.grande === 0 && v78.orden && v78.x && /^Entre \d+° y \d+°$/.test(v78.temp), 'v0.78: la frase arriba, sin figura grande y los grados entre las horas y la probabilidad: ' + JSON.stringify(v78));
  const cj = await caja('.clima'); ok(cj.x >= 10 && cj.x + cj.width <= 380 && cj.y > 20 && cj.y + cj.height < 824, 'la tarjeta, en el centro: ' + JSON.stringify(cj));
  await p.waitForTimeout(400); await p.screenshot({ path: CAP + '/k2-clima.png' });
  const des = await p.evaluate(() => { const u = document.querySelector('.cl-horas'), a = u.scrollLeft; u.scrollLeft = 9999; const z = u.lastChild.getBoundingClientRect(), c = u.getBoundingClientRect(); return [a, u.scrollLeft > 200, z.right <= c.right + 1, document.documentElement.scrollWidth <= 390]; });
  ok(des.join() === '0,true,true,true', 'las horas se pasan hacia los lados y se llega a la última: ' + des);
  // La hoja entera se puede leer hasta el final.
  await p.locator('#clima-cerrar').scrollIntoViewIfNeeded(); const cb = await caja('#clima-cerrar');
  ok(cb.y >= 0 && cb.y + cb.height <= 844 && cb.width >= 48 && cb.height >= 48, 'la X se toca bien');
  // «Atrás» la cierra y no sale de la app.
  await p.goBack().catch(() => 0); await p.waitForTimeout(200);
  ok(await p.locator('#clima-caja').count() === 0 && await p.locator('.clima-btn').isVisible(), '«Atrás» cierra la hoja');
  // Otra vez dentro de la hora: no vuelve a pedir nada.
  await p.abrir(); ok(p.pedidos.length === 1, 'en la misma hora usa lo guardado'); await p.click('#clima-cerrar');
  // Sin internet y pasada una hora: lo guardado, con su aviso.
  p.red = 'corte'; await p.clock.fastForward('02:00:00'); await p.abrir();
  ok(/Sin conexión · previsión de hoy a las 20:1/.test(await p.texto()) && (await p.horas()).length === 11, 'sin internet, la última guardada y su hora');
  await p.screenshot({ path: CAP + '/k3-sin-red.png' });
  await p.context().close();

  // 2 · Turno de noche que pasa de medianoche, en curso: desde «Ahora» y hasta las 8:00 del día siguiente.
  p = await pagina('2026-12-28T01:20:00+01:00'); p.lluvia = [];
  await p.poner([T({ fecha: '2026-12-27', franja: 'noche', desde: '23:00', hasta: '7:00' })]); await p.abrir();
  hs = await p.horas(); ok(hs.join() === 'Ahora,2:00,3:00,4:00,5:00,6:00,7:00,8:00', 'noche en curso: ' + hs);
  ok(/No se espera lluvia/.test(await p.texto()) && await p.locator('.clima').getAttribute('data-cielo') === 'noche' && await p.locator('.cl-horas li[data-tiempo="luna"]').count() === 7, 'de noche, cielo de noche, luna y sin lluvia');
  await p.waitForTimeout(400); await p.screenshot({ path: CAP + '/k5-noche.png' });
  await p.context().close();

  // 3 · Horas con minutos, turno lejano, dirección sin ciudad, sin dirección, ubicación exacta, y sin red desde el principio.
  p = await pagina('2026-12-28T10:00:00+01:00'); p.lluvia = [];
  await p.limpio(); await p.poner([T({ desde: '12:00', hasta: '18:00' })]); await p.abrir(); await p.waitForTimeout(400); await p.screenshot({ path: CAP + '/k6-sol.png' });
  ok(await p.locator('.clima').getAttribute('data-cielo') === 'dia', 'con sol, cielo de día'); await p.click('#clima-cerrar'); p.lluvia = [9, 10, 11];
  await p.poner([T({ franja: 'tarde', desde: '17:30', hasta: '22:30' })]); await p.abrir();
  hs = await p.horas(); ok(hs[0] === '16:00' && hs[hs.length - 1] === '23:00', 'de 17:30 a 22:30: ' + hs); await p.click('#clima-cerrar');
  await p.waitForTimeout(100); const antes = p.pedidos.length;
  await p.poner([T({ direccion: 'calle Inventada, 40' })]); await p.abrir();
  ok(/falta la ciudad en la dirección/.test(await p.texto()) && p.pedidos.length === antes, 'sin ciudad no se inventa ni se pregunta fuera'); await p.click('#clima-cerrar');
  await p.poner([T({ direccion: null })]); ok(await p.locator('.cs-acc').count() === 0, 'sin dirección, ni clima ni mapa');
  await p.poner([T({ direccion: null, lat: 36.123456, lng: -5.445678 })]); await p.abrir();
  ok(await p.locator('.cl-gota').count() === 0 && /MET Norway/.test(await p.texto()), 'solo con ubicación: MET Norway, sin porcentaje');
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

  // v0.76 · AEMET no responde: MET Norway, sin porcentaje. Turno de mañana por la noche: las últimas horas, de MET Norway.
  p = await pagina('2026-12-27T20:10:00+01:00', false, false, true); await p.poner([T()]); await p.abrir();
  ok((await p.horas()).length === 11 && await p.locator('.cl-gota').count() === 0 && /Previsión de MET Norway/.test(await p.texto()), 'si AEMET falla, la reserva y sin porcentaje'); await p.context().close();
  p = await pagina('2026-12-28T10:00:00+01:00'); p.lluvia = []; p.tramos = { '1901': 45, '0107': 10 };
  await p.limpio();
  await p.poner([T({ fecha: '2026-12-29', franja: 'noche', desde: '22:30', hasta: '8:30' })]); await p.abrir();
  const pn = await p.$$eval('.cl-horas .cl-p', (x) => x.map((y) => y.textContent)), hn = await p.horas();
  ok(hn[0] === '21:00' && hn[hn.length - 1] === '9:00' && hn.length === 13 && pn.slice(0, 11).join() === '45 %,45 %,45 %,45 %,10 %,10 %,10 %,10 %,10 %,10 %,' && pn[12] === '' && /AEMET y MET Norway/.test(await p.texto()), 'lo que falta de la noche: ' + hn + ' ' + pn);
  ok(/puede llover/.test(await p.texto()), '45 % sin lluvia dibujada: «puede llover»'); await p.context().close();
  // La pieza: solo un municipio válido, y el municipio de cada dirección.
  aemet = () => new Response('', { status: 404 });
  ok((await atender(new Request('https://x/?m=../../a'))).status === 400 && (await atender(new Request('https://x/?m=99001'))).status === 400 && (await atender(new Request('https://x/?m=41091'))).status === 401 && (await atender(new Request('https://x/?m=41091', { headers: { apikey: 'k', authorization: 'Bearer falsa' } }))).status === 401 && (await atender(new Request('https://x/?m=41999', { headers: { apikey: 'k', authorization: 'Bearer sesion-buena' } }))).status === 404 && (await atender(new Request('https://x/?m=41091', { method: 'POST' }))).status === 405, 'la pieza solo acepta un municipio, y solo de quien ha entrado');
  p = await pagina('2026-12-28T10:00:00+01:00');
  const mu = await p.evaluate(() => Promise.all(['Calle X, 5, 41500 Alcalá de Guadaíra', 'Calle X, 5, Sevilla', 'Calle X, 3, 28013 Madrid', 'Rúa X, 1, La Coruña', 'Calle X, 2, Las Palmas de Gran Canaria', 'Calle X, 5, Villainventada', 'Calle X, 4, 41999 Sevilla', 'Calle X, 7'].map((d) => window.TurnosClima.municipio({ direccion: d }))));
  ok(mu.join() === '41004,41091,28079,15030,35016,,41091,', 'el municipio de cada dirección: ' + mu); await p.context().close();

  // v0.72 · El dibujo: lluvia si llueve en algún momento del turno; si no, el de la hora de entrar; si no se sabe, ninguno.
  const dib = async (hora, t, lluvia, red) => { const q = await pagina(hora); q.lluvia = lluvia; if (red) q.red = red;
    await q.evaluate(() => localStorage.removeItem('turnos-copia:clima')); await q.poner([t]); await q.waitForTimeout(400);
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
  await p.waitForTimeout(400); await p.screenshot({ path: CAP + '/k7-grande-clima.png' });
  ok(await p.evaluate(() => { const c = document.querySelector('.clima').getBoundingClientRect(), z = document.querySelector('#clima-cerrar').getBoundingClientRect(), h = document.querySelector('.velo .hoja'); h.scrollTop = 9999; const u = document.querySelector('.cl-fuente').getBoundingClientRect(); return c.right <= 391 && z.top >= 0 && z.right <= 390 && u.bottom <= 845; }), 'ni la tarjeta, y se llega al final');
  await b.close(); srv.close();
  ok(!errores.length, 'errores de la página: ' + errores.join(' | '));
  if (fallos.length) { console.log('CLIMA_FALLA ' + fallos.length + ' de ' + n); process.exit(1); }
  console.log('CLIMA_OK ' + n);
})().catch((e) => { console.error(e); process.exit(1); });
