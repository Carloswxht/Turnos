/* Turnos · funciona aunque falle la conexión (la voz sí necesita internet). */
var VERSION = 'turnos-v0.68';
var ARCHIVOS = ['./', 'index.html', 'css/turnos.css?v=0.68', 'js/vendor/supabase-2.120.0.js', 'js/conexion.js?v=0.68', 'js/marca.js?v=0.68', 'js/cuadrante.js?v=0.68',
  'js/datos-ejemplo.js?v=0.68', 'js/respuestas.js?v=0.68', 'js/ui.js?v=0.68', 'js/instalar.js?v=0.68', 'js/conserje.js?v=0.68', 'js/tareas.js?v=0.68', 'js/encargado.js?v=0.68', 'js/todos.js?v=0.68', 'js/informe-pdf.js?v=0.68', 'js/excel.js?v=0.68', 'js/gestion.js?v=0.68', 'js/app.js?v=0.68',
  'fuentes/inter.woff2', 'manifest.json', 'icons/icono-192.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ARCHIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Primero la red (siempre lo último); si no hay, la copia guardada.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).searchParams.has('nv')) return;   // v0.20.3: la consulta de versión, siempre a la red y sin guardar
  // v0.66: si la red tarda más de 4 s y hay copia, la copia (con mala señal la app no se queda en blanco).
  var guardada = caches.match(e.request).then(function (r) { return r || (e.request.mode === 'navigate' ? caches.match('index.html') : undefined); });
  var deRed = fetch(e.request).then(function (r) {
    if (r.ok) { var copia = r.clone(); caches.open(VERSION).then(function (c) { c.put(e.request, copia); }); }
    return r;
  });
  e.respondWith(new Promise(function (bien, mal) {
    var plazo = setTimeout(function () { guardada.then(function (r) { if (r) bien(r); }); }, 4000);
    deRed.then(function (r) { clearTimeout(plazo); bien(r); }, function (err) { clearTimeout(plazo); guardada.then(function (r) { if (r) bien(r); else mal(err); }); });
  }));
});
