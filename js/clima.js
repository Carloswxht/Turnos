/* Turnos · el clima del turno del conserje (v0.70; Carlos, 27 dic: «arriba del mapa pon otro botón que diga clima… y salga
   el clima una hora antes hasta una hora después de su turno»). Hora a hora, en una hoja que sube desde abajo.
   El tiempo lo da MET Norway (api.met.no: gratis también para uso comercial, citando la fuente, sin clave). Solo se le manda
   la zona redondeada (1 km). Si la comunidad no tiene ubicación guardada, se busca en OpenStreetMap solo por su código postal
   o su ciudad (nunca la calle, ni la empresa, ni quién pregunta), una vez por móvil. No pasa por nuestra base.
   Nunca inventa: si no se sabe la ciudad, no hay red o aún no hay previsión, lo dice. */
(function (raiz) {
  'use strict';
  var U = raiz.TurnosUI, h = U ? U.h : null;
  var CLAVE = 'turnos-copia:clima';        // con «turnos-copia:» delante se borra sola al salir de la cuenta
  var FRESCO = 60 * 60000, PLAZO = 12000;  // la previsión vale una hora sin volver a pedirla
  var HORA = 3600000;

  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE) || 'null') || {}; } catch (e) { return {}; } }
  function guardar(c) { try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch (e) { /* sin sitio: da igual */ } }
  function dos(n) { return ('0' + n).slice(-2); }
  function min(hhmm) { var m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : null; }

  // Dónde está, con lo mínimo: la ubicación guardada, el código postal o la ciudad del final de la dirección.
  function lugar(t) {
    if (t.lat != null && t.lng != null && t.lat !== '' && t.lng !== '') return { lat: +t.lat, lon: +t.lng };
    var d = String(t.direccion || ''), cp = /\b((?:0[1-9]|[1-4]\d|5[0-2])\d{3})\b(?=\s*,?\s*[A-Za-zÀ-ÿ])/.exec(d);
    if (cp) return { cp: cp[1] };
    var partes = d.split(',').map(function (x) { return x.trim(); }).filter(Boolean), fin = partes.length > 1 ? partes[partes.length - 1] : '';
    return fin && !/\d/.test(fin) && !/^(bloque|portal|local|esc|piso|planta|bajo|nave|s\/n)/i.test(fin) ? { ciudad: fin } : null;
  }
  // Las horas que interesan, en hora de España: de una hora antes de entrar a una hora después de salir.
  function horas(t) {
    var ini = min(t.desde), fin = min(t.hasta);
    if (ini == null || fin == null) return [];
    if (fin <= ini) fin += 1440;
    var p = t.fecha.split('-'), out = [];
    for (var x = Math.floor((ini - 60) / 60), y = Math.floor((fin + 60) / 60); x <= y; x++) {
      var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], x));
      out.push(d.toISOString().slice(0, 10) + ' ' + dos(d.getUTCHours()));
    }
    return out;
  }
  var fmt = null;
  function claveEspana(ms) {
    if (!fmt) fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
    var o = {}; fmt.formatToParts(new Date(ms)).forEach(function (x) { o[x.type] = x.value; });
    return o.year + '-' + o.month + '-' + o.day + ' ' + o.hour;
  }

  async function pedir(url) {
    var ctl = new AbortController(), r = setTimeout(function () { ctl.abort(); }, PLAZO);
    try {
      var x = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
      if (!x.ok) throw new Error('CLIMA_' + x.status);
      return await x.json();
    } finally { clearTimeout(r); }
  }
  async function punto(l) {
    if (l.lat != null) return l;
    var k = l.cp || l.ciudad, c = leer();
    if (c.sitios && c.sitios[k]) return c.sitios[k];
    var r = await pedir('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=es&'
      + (l.cp ? 'postalcode=' + l.cp : 'featureType=settlement&q=' + encodeURIComponent(l.ciudad)));
    if (!r[0] || !isFinite(+r[0].lat) || !isFinite(+r[0].lon)) return null;
    c = leer(); c.sitios = c.sitios || {}; c.sitios[k] = { lat: +r[0].lat, lon: +r[0].lon }; guardar(c);
    return c.sitios[k];
  }
  // Si dos turnos del mismo sitio piden a la vez, sale una sola petición.
  var enCurso = {};
  function deLugar(l) {
    var k = JSON.stringify(l);
    if (!enCurso[k]) {
      enCurso[k] = punto(l).then(function (p) { return p ? prevision(p) : null; });
      var fin = function () { delete enCurso[k]; }; enCurso[k].then(fin, fin);
    }
    return enCurso[k];
  }
  // La previsión de un sitio: la guardada si tiene menos de una hora; si no hay red, la última guardada y su hora.
  async function prevision(p) {
    var la = p.lat.toFixed(2), lo = p.lon.toFixed(2), k = la + ',' + lo, c = leer(), v = c.prev && c.prev[k];
    if (v && Date.now() - v.t < FRESCO && v.t <= Date.now()) return { l: v.l, t: v.t, vieja: false };
    try {
      var d = await pedir('https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=' + la + '&lon=' + lo);
      var l = d.properties.timeseries.filter(function (x) { return x.data.next_1_hours; }).map(function (x) {
        var i = x.data.instant.details, u = x.data.next_1_hours;
        return [Date.parse(x.time), i.air_temperature, u.summary.symbol_code, (u.details || {}).precipitation_amount || 0, i.wind_speed || 0];
      });
      if (!l.length) throw new Error('CLIMA_VACIO');
      c = leer(); var otros = c.prev || {}, nuevo = {}; nuevo[k] = { t: Date.now(), l: l };
      Object.keys(otros).filter(function (x) { return x !== k; }).sort(function (a, b) { return otros[b].t - otros[a].t; }).slice(0, 3).forEach(function (x) { nuevo[x] = otros[x]; });
      c.prev = nuevo; guardar(c);
      return { l: l, t: Date.now(), vieja: false };
    } catch (e) {
      if (v) return { l: v.l, t: v.t, vieja: true };
      throw e;
    }
  }

  // ---------- cómo se dice y cómo se dibuja ----------
  function tipo(s) {
    s = String(s || ''); var b = s.replace(/_.*/, ''), noche = /_night/.test(s);
    if (/thunder/.test(b)) return ['tormenta', 'Tormenta'];
    if (/snow/.test(b)) return ['nieve', 'Nieve'];
    if (/sleet/.test(b)) return ['nieve', 'Aguanieve'];
    if (/rain/.test(b)) return ['lluvia', /^light/.test(b) ? 'Lluvia débil' : /^heavy/.test(b) ? 'Lluvia fuerte' : 'Lluvia'];
    if (b === 'fog') return ['niebla', 'Niebla'];
    if (b === 'cloudy') return ['nube', 'Nublado'];
    if (b === 'partlycloudy') return [noche ? 'lunanube' : 'solnube', 'Algunas nubes'];
    if (b === 'clearsky' || b === 'fair') return [noche ? 'luna' : 'sol', noche ? 'Despejado' : 'Sol'];
    return ['nube', ''];
  }
  var MOJA = { lluvia: 1, tormenta: 1, nieve: 1 };
  var SOL = '<circle cx="16" cy="16" r="6" fill="#F2A900"/><path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.1 2.1M22.4 22.4l2.1 2.1M7.5 24.5l2.1-2.1M22.4 9.6l2.1-2.1" stroke="#F2A900"/>';
  var LUNA = '<path d="M21 19.5A9 9 0 0 1 12.5 7a9.5 9.5 0 1 0 12 12 9 9 0 0 1-3.5.5z" fill="#5B6B8C"/>';
  function nube(c, y) { return '<path transform="translate(0 ' + (y || 0) + ')" d="M10 24a5 5 0 0 1-.5-10A7 7 0 0 1 23 13.2 5.4 5.4 0 0 1 22.5 24z" fill="' + c + '"/>'; }
  var DIB = {
    sol: SOL, luna: LUNA, nube: nube('#9AA3AF'),
    solnube: '<g transform="translate(5 -4) scale(.8)">' + SOL + '</g>' + nube('#AEB6C0', 2), lunanube: '<g transform="translate(9 -2) scale(.65)">' + LUNA + '</g>' + nube('#AEB6C0', 2),
    lluvia: nube('#8791A0', -4) + '<path d="M11 23l-1.5 4M16.5 23L15 27M22 23l-1.5 4" stroke="#1F6FC4"/>',
    tormenta: nube('#6B7482', -4) + '<path d="M17 19l-4 6h4l-2 5" stroke="#E09B00"/>',
    nieve: nube('#9AA3AF', -4) + '<path d="M11 25h.01M16 27h.01M21 25h.01" stroke="#5BA3E0" stroke-width="3.5"/>',
    niebla: '<path d="M6 11h20M8 16h16M6 21h20" stroke="#8791A0"/>'
  };
  function dibujo(q, tam) {
    var s = document.createElement('span'); s.className = 'cl-dib';
    s.innerHTML = '<svg viewBox="0 0 32 32" width="' + tam + '" height="' + tam + '" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + DIB[q] + '</svg>';
    return s;
  }
  function grados(n) { n = Math.round(n); return (n === 0 ? 0 : n) + '°'; }
  // «Lleve paraguas: lluvia de 10:00 a 13:00.»
  function resumen(filas) {
    var ts = filas.map(function (f) { return f.temp; }), a = Math.round(Math.min.apply(null, ts)), b = Math.round(Math.max.apply(null, ts));
    var tramos = [], ult = null, nieve = false;
    filas.forEach(function (f) {
      if (!MOJA[f.q]) { ult = null; return; }
      if (f.q === 'nieve') nieve = true;
      if (ult) ult.hasta = f.ms + HORA; else tramos.push(ult = { desde: f.ms, hasta: f.ms + HORA });
    });
    function hh(ms) { return +claveEspana(ms).slice(11) + ':00'; }
    var cuando = tramos.length > 2 ? 'a ratos' : tramos.map(function (x) { return 'de ' + hh(x.desde) + ' a ' + hh(x.hasta); }).join(' y ');
    return {
      temp: a === b ? grados(a) : 'Entre ' + grados(a) + ' y ' + grados(b),
      agua: tramos.length ? (nieve ? 'Abríguese: nieve ' : 'Lleve paraguas: lluvia ') + cuando + '.' : 'No se espera lluvia.',
      moja: !!tramos.length,
      viento: filas.some(function (f) { return f.viento >= 11; }) ? 'Habrá viento fuerte.' : ''
    };
  }
  function filasDe(serie, t, ahora) {
    var quiero = horas(t), por = {}, yaMs = Math.floor(ahora / HORA) * HORA;
    serie.forEach(function (x) { var k = claveEspana(x[0]); if (x[0] >= yaMs && !por[k]) por[k] = x; });
    var hoy = claveEspana(ahora);
    var filas = quiero.filter(function (k) { return por[k]; }).map(function (k) {
      var x = por[k], q = tipo(x[2]);
      return { k: k, ms: x[0], hora: k === hoy ? 'Ahora' : +k.slice(11) + ':00', temp: x[1], q: q[0], txt: q[1], viento: x[4] };
    });
    return { filas: filas, faltan: quiero.some(function (k) { return k > hoy && !por[k]; }) };
  }

  function pintar(caja, t, v) {
    var ahora = Date.now(), r = filasDe(v.l, t, ahora);
    caja.innerHTML = '';
    if (!r.filas.length) {
      caja.appendChild(h('p', { clase: 'cl-aviso', texto: v.vieja ? 'No hay conexión. Vuelva a intentarlo cuando tenga internet.' : 'Todavía no hay previsión para ese día. Sale unos dos días antes del turno.' }));
      return;
    }
    if (v.vieja) {
      var k = claveEspana(v.t), d = new Date(v.t);
      caja.appendChild(h('p', { clase: 'cl-vieja', texto: 'Sin conexión · previsión ' + (k.slice(0, 10) === claveEspana(ahora).slice(0, 10) ? 'de hoy' : 'del ' + +k.slice(8, 10)) + ' a las ' + d.getHours() + ':' + dos(d.getMinutes()) }));
    }
    var s = resumen(r.filas);
    caja.appendChild(h('div', { clase: 'cl-res' }, h('b', { texto: s.temp }), h('p', { clase: s.moja ? 'moja' : '', texto: s.agua }), s.viento ? h('p', { texto: s.viento }) : null));
    var ul = h('ul', { clase: 'cl-horas' });
    r.filas.forEach(function (f) {
      ul.appendChild(h('li', {}, h('span', { clase: 'cl-h', texto: f.hora }), dibujo(f.q, 32), h('span', { clase: 'cl-t', texto: f.txt }), h('b', { texto: grados(f.temp) })));
    });
    caja.appendChild(ul);
    if (r.faltan) caja.appendChild(h('p', { clase: 'cl-fuente', texto: 'Las demás horas saldrán cuando se acerque el turno.' }));
    caja.appendChild(h('p', { clase: 'cl-fuente', texto: 'Previsión de MET Norway · Lugares de © OpenStreetMap' }));
  }

  function abrir(t) {
    var caja = h('div', { clase: 'cl-caja', id: 'clima-caja', 'aria-live': 'polite' });
    var cerrar = h('button', { type: 'button', clase: 'btn', id: 'clima-cerrar', texto: 'Cerrar', onclick: function () { U.cerrarHoja(); } });
    U.abrirHoja('Clima en su turno', h('div', { clase: 'clima' },
      h('p', { clase: 'cl-sub', texto: U.mayus(U.fechaBanda(t.fecha)) + ' · ' + t.desde + ' a ' + t.hasta }), h('p', { clase: 'cl-sub', texto: t.comunidad }), caja, cerrar));
    var l = lugar(t);
    if (!l) { caja.appendChild(h('p', { clase: 'cl-aviso', texto: 'No se puede ver el clima: falta la ciudad en la dirección de ' + t.comunidad + '. Dígaselo a su encargado.' })); return; }
    async function cargar() {
      caja.innerHTML = ''; caja.appendChild(h('p', { clase: 'cl-aviso', texto: 'Cargando el clima…' }));
      try {
        var v = await deLugar(l);
        if (!v) { caja.innerHTML = ''; caja.appendChild(h('p', { clase: 'cl-aviso', texto: 'No se ha encontrado la ciudad de ' + t.comunidad + '. Dígaselo a su encargado.' })); return; }
        pintar(caja, t, v);
      } catch (e) {
        caja.innerHTML = '';
        caja.appendChild(h('p', { clase: 'cl-aviso', texto: 'Ahora no se puede ver el clima. Compruebe internet y vuelva a intentarlo.' }));
        caja.appendChild(h('button', { type: 'button', clase: 'btn', id: 'clima-otra', texto: 'Volver a intentarlo', onclick: cargar }));
      }
    }
    cargar();
  }
  // v0.72 · El dibujo del turno (Carlos, 27 dic: «con la lluvia si llueve en cualquier momento del turno»): tormenta, nieve o
  // lluvia si las hay en algún momento (las mismas horas que la hoja); si no, el tiempo de la hora de entrar (o el de ahora, si
  // ya empezó). null si no se sabe: sin previsión, sin ciudad, faltan horas o lo guardado tiene más de 6 horas.
  async function icono(t) {
    var l = lugar(t); if (!l) return null;
    try {
      var v = await deLugar(l), ahora = Date.now();
      if (!v || (v.vieja && Math.abs(ahora - v.t) > 6 * HORA)) return null;
      var r = filasDe(v.l, t, ahora), de = null, moja = ['tormenta', 'nieve', 'lluvia'];
      for (var i = 0; i < moja.length && !de; i++) de = r.filas.filter(function (f) { return f.q === moja[i]; })[0];
      if (de) return { q: de.q, txt: de.q };
      if (r.faltan) return null;
      var entra = horas(t)[1];
      de = r.filas.filter(function (f) { return f.k === entra; })[0] || (entra < claveEspana(ahora) ? r.filas[0] : null);
      return de ? { q: de.q, txt: de.txt.toLowerCase() + ', sin lluvia' } : null;
    } catch (e) { return null; }
  }
  // «Clima» en letra, con el dibujo cuando se sabe.
  function enlace(t) {
    if (!t.direccion && (t.lat == null || t.lng == null)) return null;
    var hueco = h('span', { clase: 'cl-hueco' }), b = h('button', { type: 'button', clase: 'clima-btn', 'aria-label': 'Clima durante su turno en ' + (t.comunidad || ''), onclick: function () { abrir(t); } }, hueco, 'Clima');
    icono(t).then(function (i) { if (!i) return; hueco.appendChild(dibujo(i.q, 27)); b.dataset.tiempo = i.q; b.setAttribute('aria-label', 'Clima durante su turno en ' + (t.comunidad || '') + ': ' + i.txt); });
    return b;
  }
  // El botón: solo si el turno tiene dirección o ubicación.
  function boton(t) {
    if (!t.direccion && (t.lat == null || t.lng == null)) return null;
    return h('button', { type: 'button', clase: 'clima-btn', 'aria-label': 'Ver el clima durante su turno en ' + (t.comunidad || ''), onclick: function () { abrir(t); } }, dibujo('solnube', 24), 'Clima');
  }
  raiz.TurnosClima = { boton: boton, enlace: enlace, icono: icono, lugar: lugar, horas: horas, filas: filasDe, resumen: resumen, tipo: tipo };
})(typeof window !== 'undefined' ? window : this);
