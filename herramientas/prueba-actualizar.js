const path = require('path');
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs');
// v0.20.3: la app abierta desde hace horas se recarga sola, una vez, cuando hay otra versión publicada.
const RAIZ = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/index.html'; const f = path.join(RAIZ, u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(d); }); }).listen(8799);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); let cargas = 0, version = null;
  p.on('load', () => cargas++);
  await p.addInitScript(() => { window.TURNOS_AUTO_PRUEBA = true; });
  await p.route(/index\.html\?nv=/, async (rt) => { const t = fs.readFileSync(RAIZ + '/index.html', 'utf8'); await rt.fulfill({ body: version ? t.replace(/· v[0-9.]+</, '· v' + version + '<') : t, contentType: 'text/html' }); });
  await p.goto('http://localhost:8799/?ejemplo'); await p.waitForTimeout(4500);
  const sinCambio = cargas;
  version = '9.9.9'; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(2500); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(4000);
  const ok = sinCambio === 1 && cargas === 2; console.log(JSON.stringify({ sinCambio, trasVersionNueva: cargas }), ok ? 'ACTUALIZAR_OK' : 'ACTUALIZAR_MAL'); if (!ok) process.exitCode = 1;
  await b.close(); srv.close();
})();
