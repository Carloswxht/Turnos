/* Turnos · v0.67 (bases v28, punto 6): la app pide que la pongan en la pantalla de inicio, con los pasos de cada móvil.
   Instalada, el móvil no borra lo guardado (el iPhone borra lo de las webs que no se abren en unos días) y se abre con un toque.
   - Android: si el navegador lo permite (beforeinstallprompt), un solo botón; si no, los pasos de su navegador.
   - iPhone: siempre a mano, con los pasos de Safari o de Chrome.
   Sin agobiar: solo tras entrar, con internet, sin nada abierto y sin estar tocando la pantalla; con «Ahora no» vuelve a los
   3 días, luego a los 7 y después cada 14. Nunca si ya está instalada, en la demostración, en «Ver como» o en un ordenador.
   PEDIR_INSTALAR = false lo apaga. */
(function (raiz) {
  'use strict';
  var PEDIR_INSTALAR = true;
  var CLAVE = 'turnos-instalar', DIA = 86400000, VUELVE = [3, 7, 14];   // días hasta volver a pedirlo
  var AL_ENTRAR = 3000, QUIETO = 4000, SIN_BOTON = 15000;                // ms: tras entrar, sin tocar, y esperando el botón de Android
  var U = raiz.TurnosUI, h = U.h;
  var ua = navigator.userAgent || '';
  var iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var android = /Android/.test(ua);
  // Navegadores metidos dentro de otra app (Facebook, Instagram…): ahí no se puede instalar.
  var dentroDeOtra = /; wv\)|FBAN|FBAV|Instagram/.test(ua);
  var evento = null, reloj = null, estado = null, entrada = 0, ultimoToque = 0, caja = null;

  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; } catch (e) { return {}; } }
  function apuntar(x) { try { localStorage.setItem(CLAVE, JSON.stringify(Object.assign(leer(), x))); } catch (e) { /* sin sitio */ } }
  function instalada() { return navigator.standalone === true || !!(raiz.matchMedia && raiz.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)').matches); }
  function sePuede() { return PEDIR_INSTALAR && (iphone || android) && !dentroDeOtra && !instalada(); }

  if (instalada()) apuntar({ hecha: true });   // en Android el icono y Chrome comparten lo guardado: Chrome ya no lo pide

  raiz.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault(); evento = ev;
    if (leer().hecha) apuntar({ hecha: false });   // Android solo lo ofrece si no está instalada: la quitó
    if (caja && caja.isConnected) pintar();        // estaba viendo los pasos: ahora basta un botón
  });
  raiz.addEventListener('appinstalled', function () {
    evento = null; apuntar({ hecha: true });
    if (caja && caja.isConnected) U.cerrarHoja();
    U.avisar('Hecho. Ya tiene la app en su pantalla de inicio.');
  });
  ['pointerdown', 'touchmove', 'keydown', 'scroll'].forEach(function (n) { document.addEventListener(n, function () { ultimoToque = Date.now(); }, { capture: true, passive: true }); });

  function paso(n, txt, sub, dibujo) {
    return h('li', {}, h('span', { clase: 'ins-n', texto: String(n) }), h('div', {}, h('b', { texto: txt }), sub ? h('small', { texto: sub }) : null), dibujo ? dibujar(dibujo) : null);
  }
  var DIBUJOS = {
    compartir: '<path d="M12 15V3M8 6.5 12 2.5l4 4"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/>',
    puntos: '<g fill="currentColor" stroke="none"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></g>',
    rayas: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    anadir: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>'
  };
  function dibujar(n) { var s = document.createElement('span'); s.className = 'ins-dib'; s.innerHTML = '<svg class="ico" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">' + DIBUJOS[n] + '</svg>'; return s; }
  function pasos() {
    if (iphone) {
      var otro = /CriOS|FxiOS|EdgiOS/.test(ua);
      return [paso(1, 'Toque el botón de compartir', otro ? 'Está arriba, junto a la dirección, o en el menú de los tres puntos.' : 'Está en la barra de Safari. Si no lo ve, toque antes los tres puntos.', 'compartir'),
        paso(2, 'Toque «Añadir a pantalla de inicio»', 'Si no lo ve, deslice la lista hacia arriba.', 'anadir'),
        paso(3, 'Toque «Añadir»', 'Está arriba, a la derecha.')];
    }
    if (/SamsungBrowser/.test(ua)) return [paso(1, 'Toque el menú de las tres rayas', 'Está abajo, a la derecha.', 'rayas'),
      paso(2, 'Toque «Añadir página a»', null, 'anadir'), paso(3, 'Toque «Pantalla de inicio»', 'Y después «Añadir».')];
    return [paso(1, 'Toque los tres puntos', 'Están en una esquina del navegador.', 'puntos'),
      paso(2, 'Toque «Añadir a pantalla de inicio»', 'En algunos móviles pone «Instalar aplicación».', 'anadir'), paso(3, 'Toque «Instalar» o «Añadir»')];
  }

  function pintar() {
    caja.innerHTML = '';
    var otroDia = h('button', { type: 'button', clase: 'btn sec', id: 'ins-no', onclick: function () { U.cerrarHoja(); } }, 'Ahora no');
    caja.appendChild(h('p', { clase: 'ins-txt', texto: 'La abrirá con un toque y podrá ver lo último guardado aunque no haya internet.' }));
    if (evento) {
      var b = h('button', { type: 'button', clase: 'btn', id: 'ins-si', onclick: function () {
        var ev = evento; evento = null; b.disabled = true;   // el navegador solo deja usarlo una vez
        Promise.resolve().then(function () { return ev.prompt(); }).then(function () { return ev.userChoice; }).then(function (r) {
          if (r && r.outcome === 'accepted') apuntar({ hecha: true });
          if (caja && caja.isConnected) U.cerrarHoja();
        }).catch(function () { if (caja && caja.isConnected) pintar(); });   // no quiso: los pasos a mano
      } }, 'Ponerla en mi móvil');
      caja.appendChild(b); caja.appendChild(otroDia); return;
    }
    caja.appendChild(h('ol', { clase: 'ins-pasos', id: 'ins-pasos' }, pasos()));
    // El iPhone separa lo guardado en Safari y en el icono: la primera vez hay que entrar de nuevo.
    caja.appendChild(h('p', { clase: 'ins-nota', texto: iphone ? 'Después, ábrala siempre desde el icono nuevo. La primera vez tendrá que entrar otra vez.' : 'Después, ábrala siempre desde el icono nuevo.' }));
    caja.appendChild(h('button', { type: 'button', clase: 'btn', id: 'ins-ya', onclick: function () { apuntar({ hecha: true }); U.cerrarHoja(); } }, 'Ya la he puesto'));
    caja.appendChild(otroDia);
  }
  function abrir() {
    caja = h('div', { clase: 'instalar', id: 'instalar' });
    pintar();
    U.abrirHoja('Ponga la app en su pantalla de inicio', caja);
  }

  function libre() {   // que no esté haciendo nada
    if (document.hidden || !navigator.onLine || (raiz.TurnosBase && raiz.TurnosBase.red().sin)) return false;
    var velo = document.getElementById('velo');
    if (!velo.hidden || document.querySelector('#preg, #perfil-menu, #desplegable, #siguiente, .ct-pantalla, .cal-enc:not([hidden]), #vista form, #vista input, #vista select, #vista textarea, #preguntar:not([hidden]), #vista .cargando')) return false;
    var ya = Date.now();
    return ya - entrada >= AL_ENTRAR && ya - ultimoToque >= QUIETO;
  }
  function mirar() {
    var g = leer();
    if (!estado || !estado() || !sePuede() || g.hecha || (g.cuando || 0) > Date.now()) return;
    if (!iphone && !evento && Date.now() - entrada < SIN_BOTON) return;   // Android: un momento por si llega el botón
    if (!libre()) return;
    var v = g.veces || 0;
    apuntar({ veces: v + 1, cuando: Date.now() + VUELVE[Math.min(v, VUELVE.length - 1)] * DIA });
    abrir();
  }
  // Al entrar en la app con su cuenta. si() dice si ahora toca (no en la demostración ni en «Ver como»).
  function entro(si) { estado = si; entrada = Date.now(); if (!reloj && sePuede()) reloj = setInterval(mirar, 1000); }

  raiz.TurnosInstalar = { entro: entro, sePuede: sePuede, abrir: abrir, instalada: instalada };
})(window);
