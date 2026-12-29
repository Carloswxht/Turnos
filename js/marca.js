/* Turnos · aspecto de cada empresa (nombre, color y logo), guardado en la base por el dueño.
   La app del encargado y el panel llevan el nombre y el color de la empresa; «Turnos de autonomIA Lab», pequeño.
   Se guarda una copia en el móvil para que al abrir salga ya con su aspecto. */
(function (raiz) {
  'use strict';
  var AZUL = '#1F4E99';
  var CLAVE = 'turnos-marca';

  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function luz(hex) {
    return rgb(hex).map(function (c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); })
      .reduce(function (s, c, i) { return s + c * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  // Contraste con el blanco (1 a 21). Con menos de 4,5 el texto blanco no se lee bien.
  function contrasteBlanco(hex) { return 1.05 / (luz(hex) + 0.05); }
  function oscurecer(hex, f) {
    var n = parseInt(hex.slice(1), 16), r = Math.round((n >> 16 & 255) * f), g = Math.round((n >> 8 & 255) * f), b = Math.round((n & 255) * f);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  function valido(hex) { return /^#[0-9a-fA-F]{6}$/.test(hex || ''); }

  function inicial(nombre) {
    var palabras = String(nombre || '').replace(/^(conserjer[ií]a|limpiezas?|servicios|seguridad|grupo|empresa)\s+/i, '').trim();
    return (palabras.charAt(0) || 'T').toUpperCase();
  }

  // Pone el aspecto: color en la variable --azul (si se lee bien sobre blanco), avatar y título.
  function aplicar(marca, partes) {
    marca = marca || {};
    var color = valido(marca.color) ? marca.color : AZUL;
    var legible = contrasteBlanco(color) >= 4.5;
    var raizCss = document.documentElement.style;
    raizCss.setProperty('--azul', legible ? color : AZUL);
    // v0.26 (diseño premium): el oscuro de la zona de arriba, el color de la empresa oscurecido (sin degradados).
    raizCss.setProperty('--oscuro', oscurecer(legible ? color : AZUL, 0.6));
    if (partes.avatar) {
      var a = partes.avatar;
      a.innerHTML = '';
      a.style.background = color;
      a.style.color = legible ? '#fff' : '#15171A';
      var letra = document.createTextNode(inicial(marca.nombre));
      if (marca.logo && /^(https:\/\/|blob:)/.test(marca.logo)) {   // blob: la vista previa del logo recién elegido (v0.69)
        var img = document.createElement('img');
        img.alt = ''; img.referrerPolicy = 'no-referrer'; img.src = marca.logo;
        img.onerror = function () { a.innerHTML = ''; a.appendChild(letra); a.classList.remove('con-logo'); };
        a.classList.add('con-logo');
        a.appendChild(img);
      } else {
        a.classList.remove('con-logo');
        a.appendChild(letra);
      }
    }
    if (partes.titulo && marca.nombre) partes.titulo.textContent = marca.nombre;
    // v0.10.13: con la cabecera a la vista, la barra del móvil del mismo color que ella.
    var cab = document.getElementById('cab'), meta = document.querySelector('meta[name="theme-color"]');
    if (cab && !cab.hidden && meta) meta.setAttribute('content', legible ? color : AZUL);
  }

  function guardar(marca) { try { localStorage.setItem(CLAVE, JSON.stringify(marca || null)); } catch (e) { /* sin sitio: no pasa nada */ } }
  function guardada() { try { return JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { return null; } }
  function olvidar() { try { localStorage.removeItem(CLAVE); } catch (e) { /* nada */ } }

  // Enlace de cada empresa: ?e=SLUG (https://turnos.autonomialab.es/?e=timon y /panel/?e=timon).
  // Se lee al abrir la página, antes de que se quite nada de la dirección.
  var SLUG = (function () {
    try { var e = (new URLSearchParams(location.search).get('e') || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9-]{1,39}$/.test(e) ? e : null; }
    catch (x) { return null; }
  })();
  // v0.17: se recuerda el enlace de la empresa en este móvil (para el manifiesto, aunque luego se abra sin él).
  var CLAVE_SLUG = 'turnos-enlace';
  try { if (SLUG) localStorage.setItem(CLAVE_SLUG, SLUG); } catch (x) { /* nada */ }
  // v0.68: al entrar manda la cuenta (yo_turnos da su enlace): vale aunque abriera sin él o con el de otra empresa.
  var slugCuenta = null;
  function deCuenta(s) {
    slugCuenta = /^[a-z0-9][a-z0-9-]{1,39}$/.test(s || '') ? s : null;
    try { if (slugCuenta) localStorage.setItem(CLAVE_SLUG, slugCuenta); } catch (x) { /* nada */ }
  }
  function slugConocido() { if (slugCuenta) return slugCuenta; if (SLUG) return SLUG; try { var s = localStorage.getItem(CLAVE_SLUG) || ''; return /^[a-z0-9][a-z0-9-]{1,39}$/.test(s) ? s : null; } catch (x) { return null; } }
  function enlace() { return SLUG; }
  // La misma página con el enlace de la empresa (para la vuelta de los correos).
  function conEnlace(ruta) { return ruta + (SLUG ? '?e=' + SLUG : ''); }
  // Imagen pública de la empresa del enlace (nombre, color y logo; sin cuenta). null si no hay enlace o no existe.
  function delEnlace(base) {
    if (!SLUG || !base) return Promise.resolve(null);
    return base.llamar('marca_publica_turnos', { p_slug: SLUG }).catch(function () { return null; });
  }


  // El acceso directo del móvil lleva el nombre de la empresa (p. ej. «Timón»), no «Turnos»:
  // título de la página, título para iPhone y un manifiesto hecho al momento con su nombre y su enlace.
  // v0.68: el iPhone no mira el icono del manifiesto si la página lleva apple-touch-icon, y ese era siempre la «T».
  // Se lee el mismo manifiesto y se pone ahí el icono de la empresa; sin icono propio o sin red, sigue la «T».
  var ICONO_IPHONE = true, iconoLeido = null, iconoT = null;
  function esIphone() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); }
  function ponerIconoIphone(src) {   // sin src (o si no es https), la «T» de Turnos
    var l = document.querySelector('link[rel="apple-touch-icon"]');
    if (!l || !ICONO_IPHONE || !esIphone()) return;
    if (!iconoT) iconoT = l.href;
    l.href = /^https:\/\//.test(src || '') ? src : iconoT;
  }
  function iconoIphone(url, nombre) {
    if (!ICONO_IPHONE || !esIphone()) return;
    if (!url) { iconoLeido = null; ponerIconoIphone(null); return; }
    var cual = url + ' ' + nombre;
    if (iconoLeido === cual) return;
    iconoLeido = cual;
    fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (m) {
      if (iconoLeido !== cual) return;
      // Nunca el icono de otra empresa: si entró una cuenta de otra distinta a la del enlace, la «T».
      // Sin icono propio, el manifiesto trae los de Turnos (varios): la «T» de 180 px de siempre.
      var suyo = m && m.name === nombre && m.icons && m.icons.length === 1;
      ponerIconoIphone(suyo ? m.icons[0].src : null);
    }).catch(function () { if (iconoLeido === cual) iconoLeido = null; });   // sin red: se prueba otra vez
  }

  // v0.69: cambió el logo o el icono: se vuelve a leer cuál toca.
  function releerIcono() { iconoLeido = null; }

  var manifiestoBase = null;
  var MANIFIESTO_BASE = true;
  function instalable(marca) {
    var nombre = marca && String(marca.nombre || '').trim();
    if (!nombre || typeof document === 'undefined') return;
    document.title = nombre;
    var apple = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (!apple) { apple = document.createElement('meta'); apple.name = 'apple-mobile-web-app-title'; document.head.appendChild(apple); }
    apple.content = nombre;
    var link = document.querySelector('link[rel="manifest"]');
    if (!link) return;
    if (!manifiestoBase) manifiestoBase = link.href;
    // v0.17 (Carlos, 19 dic: en la vista de ventanas de Android no se veía el contenido): el manifiesto lo sirve la
    // base (public.manifiesto_turnos), con una dirección de verdad: así Chrome la instala como app (WebAPK).
    // Sin enlace de empresa conocido, el manifest.json de Turnos. En false, el manifiesto «data:» de la v0.9.1.
    if (MANIFIESTO_BASE) {
      var tb = raiz.TurnosBase, slug = slugConocido();
      var url = (slug && tb && tb.url && tb.clave) ? tb.url + '/rest/v1/rpc/manifiesto_turnos?p_slug=' + encodeURIComponent(slug) + '&apikey=' + encodeURIComponent(tb.clave) : manifiestoBase;
      if (link.href !== url) link.href = url;
      iconoIphone(url !== manifiestoBase ? url : null, nombre);
      return;
    }
    var base = new URL('./', manifiestoBase).href;
    var inicio = base + (SLUG ? '?e=' + SLUG : '');
    var color = valido(marca.color) ? marca.color : AZUL;
    var m = {
      id: inicio, name: nombre, short_name: nombre.length > 12 ? (nombre.split(/\s+/)[0] || nombre).slice(0, 12) : nombre,
      description: 'Los turnos de ' + nombre + ', en el móvil.', lang: 'es',
      start_url: inicio, scope: base, display: 'standalone', orientation: 'portrait',
      background_color: '#F3F4F6', theme_color: color,
      icons: [
        { src: base + 'icons/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: base + 'icons/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: base + 'icons/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    };
    link.href = 'data:application/manifest+json;charset=utf-8,' + encodeURIComponent(JSON.stringify(m));
  }

  raiz.TurnosMarca = { AZUL: AZUL, aplicar: aplicar, guardar: guardar, guardada: guardada, olvidar: olvidar,
    contrasteBlanco: contrasteBlanco, valido: valido, inicial: inicial, enlace: enlace, conEnlace: conEnlace, delEnlace: delEnlace,
    instalable: instalable, ponerIconoIphone: ponerIconoIphone, releerIcono: releerIcono, deCuenta: deCuenta, conocido: slugConocido };
})(this);
