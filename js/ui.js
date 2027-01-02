/* Turnos · piezas comunes de la pantalla: crear elementos, iconos, fechas, la hoja que sube
   desde abajo, avisos y enlaces al mapa. Lo usan app.js, conserje.js y gestion.js. */
(function (raiz) {
  'use strict';
  var CU = raiz.TurnosCuadrante;
  var DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  var DIAS_C = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  var I = {
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>',
    camb: '<path d="m8 3-4 4 4 4M4 7h16M16 21l4-4-4-4M20 17H4"/>',
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
    vol: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    parar: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
    alerta: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    mas: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
    der: '<path d="m9 18 6-6-6-6"/>', abajo: '<path d="m6 9 6 6 6-6"/>', izq: '<path d="m15 18-6-6 6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    tel: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.5 2.7.6a2 2 0 0 1 1.7 2z"/>',
    // v0.84: WhatsApp, con su dibujo de siempre (globo y teléfono) en trazo fino como los demás.
    wa: '<path d="m3 21 1.65-3.8a9 9 0 1 1 3.4 2.9L3 21"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 20.5l1.6-4.8A8.4 8.4 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5z"/>',
    nav: '<path d="M3 11 22 2l-9 19-2-8z"/>',
    edif: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
    amanecer: '<path d="M12 2v8M4.93 10.93l1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2M8 6l4-4 4 4M16 18a4 4 0 0 0-8 0"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    pincel: '<path d="M9.06 11.9 17 4a2.1 2.1 0 0 1 3 3l-7.9 7.94"/><path d="M7 14a3 3 0 0 0-3 3c0 1.3-1 2-2 2 1 1.5 3 2 4.5 2A4.5 4.5 0 0 0 11 16.5 3 3 0 0 0 7 14z"/>',
    lapiz: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    imagen: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    ojo: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    casa: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
    ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    inf: '<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>',
    salir: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    copiar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };
  function ic(n, s) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'ico'); svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', s || 20); svg.setAttribute('height', s || 20); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = I[n];
    return svg;
  }

  // h('div', {clase:'x', onclick: fn, texto:'…'}, hijos…)
  function h(etiqueta, attrs) {
    var e = document.createElement(etiqueta);
    attrs = attrs || {};
    for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'texto') e.textContent = attrs[k];
      else if (k === 'clase') e.className = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
    }
    return e;
  }

  // ---------- fechas (claves AAAA-MM-DD) ----------
  function deClave(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function hoy() { return CU.clave(new Date()); }
  function mayus(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  function diaNombre(k) { return DIAS[(deClave(k).getDay() + 6) % 7]; }
  function diaCorto(k) { return DIAS_C[(deClave(k).getDay() + 6) % 7]; }
  function fechaLarga(k) { var d = deClave(k); return diaNombre(k) + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; }
  function fechaCorta(k) { var d = deClave(k); return d.getDate() + ' de ' + MESES[d.getMonth()]; }
  function fechaBanda(k) { var d = deClave(k); return diaNombre(k) + ' ' + d.getDate() + ' ' + MESES_C[d.getMonth()]; }
  function diaMesC(k) { var d = deClave(k); return d.getDate() + ' ' + MESES_C[d.getMonth()]; }
  // v0.87 (Carlos, 29 dic): un turno que empieza a las 0:00 se puede entender de dos noches. Se dice cuál es: «Noche del jueves
  // al viernes». Vacío si empieza a otra hora. En false, sin texto.
  var NOCHE_CLARA = true;
  function noche(k, desde) { return NOCHE_CLARA && k && /^0?0:/.test(desde || '') ? 'Noche del ' + diaNombre(CU.sumar(k, -1)) + ' al ' + diaNombre(k) : ''; }
  function nocheTxt(k, desde) { var n = noche(k, desde); return n ? ' (' + n.charAt(0).toLowerCase() + n.slice(1) + ')' : ''; }
  function mismoMes(a, b) { return deClave(a).getMonth() === deClave(b).getMonth(); }
  // «del 14 al 20 de diciembre», «del 28 de diciembre al 3 de enero»
  function rangoLargo(a, b) {
    if (a === b) return fechaLarga(a);
    return 'del ' + (mismoMes(a, b) ? deClave(a).getDate() : fechaCorta(a)) + ' al ' + fechaCorta(b);
  }
  // «Miércoles 16», «Del lunes 21 al domingo 27»
  function rangoDias(a, b) {
    var da = deClave(a), db = deClave(b);
    if (a === b) return mayus(diaNombre(a)) + ' ' + da.getDate() + (mismoMes(a, hoy()) ? '' : ' ' + MESES_C[da.getMonth()]);
    if (mismoMes(a, b)) return 'Del ' + diaNombre(a) + ' ' + da.getDate() + ' al ' + diaNombre(b) + ' ' + db.getDate();
    return 'Del ' + diaMesC(a) + ' al ' + diaMesC(b);
  }
  function iniciales(n) {
    var p = String(n || '').trim().split(/\s+/).filter(Boolean);
    return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase();
  }

  // ---------- mapa ----------
  // Con la ubicación guardada, el camino exacto; si no, se busca la dirección.
  function mapa(sitio) {
    if (!sitio) return null;
    if (sitio.lat != null && sitio.lng != null && sitio.lat !== '' && sitio.lng !== '') {
      return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(sitio.lat + ',' + sitio.lng);
    }
    if (sitio.direccion) return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(sitio.direccion);
    return null;
  }

  // ---------- v0.45 · el botón «Atrás» del móvil ----------
  // Carlos (24 dic): «en la mayoría de aplicaciones le das hacia atrás y se va a una pantalla anterior; en esta se sale
  // y hace cosas raras». Cada cosa que se abre (una hoja, un panel, el menú del perfil, otra pantalla) apunta una entrada
  // en el historial del navegador; «Atrás» cierra lo último que se abrió. Si se cierra desde la app (la X, tocar fuera,
  // Guardar), su entrada se quita sola. Una entrada que se quita y otra que se abre seguidas se reutilizan, sin moverse.
  // En false (o con window.TURNOS_SIN_ATRAS), como antes: «Atrás» sale de la app.
  var ATRAS = !raiz.TURNOS_SIN_ATRAS && !!(raiz.history && raiz.history.pushState);
  var pilaAtras = [], atrasN = 0, sobran = 0, ignorar = 0, vaciar = null;
  // «frena» (v0.82): función que dice si detrás de esta entrada hay un formulario a medias; entonces se pregunta antes.
  function atrasAbrir(alVolver, frena) {
    if (!ATRAS) return null;
    var id = ++atrasN;
    pilaAtras.push({ id: id, fn: alVolver, frena: frena });
    try {
      if (sobran > 0) { sobran--; history.replaceState({ turnosAtras: id }, ''); }
      else history.pushState({ turnosAtras: id }, '');
    } catch (e) {}
    return id;
  }
  function atrasQuitar(id) {
    if (!ATRAS || id == null) return;
    for (var i = pilaAtras.length - 1; i >= 0; i--) if (pilaAtras[i].id === id) break;
    if (i < 0) return;
    sobran += pilaAtras.length - i; pilaAtras.length = i;
    if (!vaciar) vaciar = setTimeout(function () {
      vaciar = null;
      if (sobran > 0) { var n = sobran; sobran = 0; ignorar++; history.go(-n); }
    }, 0);
  }
  function atrasVaciar() { if (pilaAtras.length) atrasQuitar(pilaAtras[0].id); }
  function atrasHay(id) { for (var i = 0; i < pilaAtras.length; i++) if (pilaAtras[i].id === id) return true; return false; }
  if (ATRAS) raiz.addEventListener('popstate', function (ev) {
    if (ignorar > 0) { ignorar--; return; }
    // v0.82: con un formulario a medias no se cierra nada: se vuelve a la entrada en la que estaba (sin apuntar otra nueva:
    // Chrome se salta las que se apuntan sin un toque) y se pregunta. «Atrás» con la pregunta abierta = «Seguir aquí».
    var ult = pilaAtras[pilaAtras.length - 1];
    if (ult && saliendo) { ignorar++; history.go(1); saliendo(); return; }
    if (ult && ult.frena && ult.frena()) {
      ignorar++; history.go(1);
      preguntarSalir().then(function (si) { if (si) { atrasQuitar(ult.id); ult.fn(); } });
      return;
    }
    var e = pilaAtras.pop();
    if (e) { try { e.fn(); } catch (err) { if (raiz.console) console.error(err); if (raiz.TurnosBase && raiz.TurnosBase.notar) raiz.TurnosBase.notar(err); } return; }
    // Entradas que quedaron de antes de recargarse la app (se actualizó sola o el móvil la cerró): se saltan solas.
    if (ev && ev.state && ev.state.turnosAtras) history.back();
  });
  function atrasCuenta() { return pilaAtras.length; }

  // ---------- v0.82 · «¿Salir sin guardar?» (bases v27, punto 3; Carlos, 29 dic: «Si») ----------
  // Si en un formulario se ha escrito o cambiado algo y se da a «Atrás», se toca fuera o se va a otra pantalla, la app
  // pregunta antes de perderlo. Se compara con cómo estaba al abrirse: si se deja igual, no pregunta. Mientras se está
  // guardando, tampoco. En false (o con window.TURNOS_SIN_PREGUNTAR_SALIR), se cierra sin preguntar, como antes.
  var SIN_GUARDAR = !raiz.TURNOS_SIN_PREGUNTAR_SALIR, vigilados = [], saliendo = null;
  function firmaForm(f) {
    return JSON.stringify(Array.prototype.map.call(f.querySelectorAll('input, select, textarea, [aria-pressed], [data-firma]'), function (e) {
      if (e.type === 'checkbox' || e.type === 'radio') return e.checked;
      return e.getAttribute('data-firma') || e.getAttribute('aria-pressed') || (e.type === 'file' ? '' : String(e.value || '').trim());
    }));
  }
  function vigilar(f) {
    vigilados = vigilados.filter(function (x) { return x.f !== f && document.contains(x.f); });
    vigilados.push({ f: f, firma: firmaForm(f) });
    return f;
  }
  function visto(e) { return e && !e.hidden && !e.disabled; }
  // ¿Hay algo escrito y sin guardar dentro de «donde»? También un logo o un icono elegido y sin guardar.
  function aMedias(donde) {
    if (!SIN_GUARDAR || !donde) return false;
    return vigilados.some(function (x) { return donde.contains(x.f) && !x.f.hasAttribute('data-guardando') && firmaForm(x.f) !== x.firma; }) ||
      Array.prototype.some.call(donde.querySelectorAll('#logo-guardar, #icono-guardar'), visto);
  }
  // Pregunta y, si dice que sí, deja de vigilar lo que había.
  function preguntarSalir() {
    if (saliendo) return Promise.resolve(false);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // que el teclado no tape la pregunta
    var p = preguntar({ titulo: '¿Salir sin guardar?', texto: 'Lo que ha escrito se perderá.', si: 'Salir sin guardar', no: 'Seguir aquí', quedarse: true });
    saliendo = function () { var b = document.getElementById('preg-no'); if (b) b.click(); };
    return p.then(function (si) {
      saliendo = null;
      if (si) { vigilados = []; Array.prototype.forEach.call(document.querySelectorAll('#logo-guardar, #icono-guardar'), function (b) { b.hidden = true; }); }
      return si;
    });
  }

  // ---------- hoja que sube desde abajo ----------
  var velo = document.getElementById('velo');
  var hojaCuerpo = document.getElementById('hoja');
  var hojaAtras = null;
  // v0.46: clase opcional para el velo (p. ej. «velo-pag», la hoja que se ve como una página entera).
  function abrirHoja(titulo, cuerpo, clase) {
    hojaCuerpo.innerHTML = '';
    velo.className = 'velo' + (clase ? ' ' + clase : '');
    if (titulo) hojaCuerpo.appendChild(typeof titulo === 'string' ? h('h3', { texto: titulo }) : titulo);
    hojaCuerpo.appendChild(cuerpo);
    if (velo.hidden || !atrasHay(hojaAtras)) hojaAtras = atrasAbrir(function () { hojaAtras = null; cerrarHoja(); }, function () { return aMedias(hojaCuerpo); });
    velo.hidden = false;
    velo.querySelector('.hoja').scrollTop = 0;
  }
  function cerrarHoja() { velo.hidden = true; velo.className = 'velo'; hojaCuerpo.innerHTML = ''; if (hojaAtras != null) { atrasQuitar(hojaAtras); hojaAtras = null; } }
  if (velo) velo.addEventListener('click', function (e) { if (e.target !== velo) return;
    if (aMedias(hojaCuerpo)) preguntarSalir().then(function (si) { if (si) cerrarHoja(); }); else cerrarHoja();
  });

  // v0.26.4 · Pregunta de la app (Carlos, 20 dic: «pasa las demás preguntas a la hoja de la app»): en lugar de la
  // ventana del navegador («turnos.autonomialab.es dice…»), una hoja propia encima de todo, que no pisa la hoja abierta.
  // o = { titulo, texto, aviso, si, no, peligro }. Devuelve una promesa con true (sí) o false (cancelar o tocar fuera).
  // v0.79: con o.opciones = [{ v, t, s, peligro }], un botón grande por opción en lugar de «Sí»; devuelve la «v» elegida.
  // v0.82: con o.quedarse, «no» va primero y en grande (lo seguro) y no apunta su propia entrada de «Atrás».
  function preguntar(o) {
    return new Promise(function (listo) {
      var viejo = document.getElementById('preg'); if (viejo) viejo.remove();
      var idA = null;
      var fin = function (r) { capa.remove(); document.removeEventListener('keydown', tecla); if (idA != null) atrasQuitar(idA); idA = null; listo(r); };
      var tecla = function (e) { if (e.key === 'Escape') fin(false); };
      var capa = h('div', { clase: 'velo velo-preg', id: 'preg' },
        h('div', { clase: 'hoja salir-preg preg', role: 'alertdialog', 'aria-modal': 'true' },
          h('div', { clase: 'asa' }),
          h('h3', { texto: o.titulo }),
          o.texto ? h('p', { texto: o.texto }) : null,
          o.mensaje ? h('p', { clase: 'preg-msj', id: 'preg-msj', texto: o.mensaje }) : null,   // v0.98: el mensaje que se va a enviar
          o.aviso ? h('p', { clase: 'preg-aviso', texto: o.aviso }) : null,
          o.opciones ? h('div', { clase: 'preg-ops' }, o.opciones.map(function (x) {
            // v0.91: con «href», un enlace (WhatsApp o llamada): la hoja sigue abierta y lo marca; al tocar todos, se cierra.
            if (x.href) { var en = h('a', { clase: 'preg-op', id: 'preg-' + x.v, href: x.href, target: /^tel:/.test(x.href) ? null : '_blank', rel: 'noopener', onclick: function () {
              if (x.hacer) x.hacer(); en.classList.add('hecho'); if (!capa.querySelector('a.preg-op:not(.hecho)')) setTimeout(function () { if (capa.isConnected) fin(x.v); }, 500);
            } }, x.ico ? h('span', { clase: 'preg-ico' }, ic(x.ico, 21)) : null, h('span', {}, h('b', { texto: x.t }), x.s ? h('small', { texto: x.s }) : null), h('i', { clase: 'preg-ok', 'aria-hidden': 'true' }, ic('check', 20))); return en; }
            return h('button', { type: 'button', clase: 'preg-op' + (x.peligro ? ' rojo' : ''), id: 'preg-' + x.v, onclick: function () { fin(x.v); } }, h('b', { texto: x.t }), x.s ? h('small', { texto: x.s }) : null);
          })) : o.quedarse || o.primeroNo ? null : h('button', { type: 'button', clase: 'btn' + (o.peligro ? ' preg-rojo' : ''), id: 'preg-si', onclick: function () { fin(true); } }, o.si || 'Sí'),
          h('button', { type: 'button', clase: 'btn' + (o.quedarse || o.primeroNo ? '' : ' sec'), id: 'preg-no', onclick: function () { fin(false); } }, o.no || 'Cancelar'),
          o.quedarse || o.primeroNo ? h('button', { type: 'button', clase: 'btn sec', id: 'preg-si', onclick: function () { fin(true); } }, o.si) : null));
      capa.addEventListener('click', function (e) { if (e.target === capa) fin(false); });
      document.addEventListener('keydown', tecla);
      document.body.appendChild(capa);
      if (!o.quedarse) idA = atrasAbrir(function () { idA = null; fin(false); });
    });
  }

  function avisar(txt) {
    var a = document.getElementById('aviso'); a.textContent = txt; a.hidden = false;
    clearTimeout(avisar.t); avisar.t = setTimeout(function () { a.hidden = true; }, 3000);
  }

  // ---------- formularios ----------
  function campo(etiqueta, control, ayuda) { return h('label', { clase: 'campo' }, h('span', { texto: etiqueta }), control, ayuda ? h('small', { texto: ayuda }) : null); }
  function entrada(nombre, valor, tipo, extra) {
    var e = h('input', Object.assign({ name: nombre, type: tipo || 'text', autocomplete: 'off' }, extra || {}));
    if (valor != null) e.value = valor;
    return e;
  }
  function selector(nombre, opciones, valor) {
    var s = h('select', { name: nombre });
    opciones.forEach(function (o) { var op = h('option', { value: o[0], texto: o[1] }); if (String(o[0]) === String(valor == null ? '' : valor)) op.selected = true; s.appendChild(op); });
    return s;
  }

  raiz.TurnosUI = { noche: noche, nocheTxt: nocheTxt, h: h, ic: ic, hoy: hoy, deClave: deClave, mayus: mayus, diaNombre: diaNombre, diaCorto: diaCorto,
    fechaLarga: fechaLarga, fechaCorta: fechaCorta, fechaBanda: fechaBanda, diaMesC: diaMesC, rangoLargo: rangoLargo, rangoDias: rangoDias,
    iniciales: iniciales, mapa: mapa, abrirHoja: abrirHoja, cerrarHoja: cerrarHoja, preguntar: preguntar, avisar: avisar, vigilar: vigilar, aMedias: aMedias, preguntarSalir: preguntarSalir,
    atrasAbrir: atrasAbrir, atrasQuitar: atrasQuitar, atrasHay: atrasHay, atrasVaciar: atrasVaciar, atrasCuenta: atrasCuenta,
    campo: campo, entrada: entrada, selector: selector, DIAS: DIAS, MESES: MESES };
})(this);
