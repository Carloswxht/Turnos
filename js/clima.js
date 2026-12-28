/* Turnos · el clima del turno del conserje (v0.70; Carlos, 27 dic: «arriba del mapa pon otro botón que diga clima… y salga
   el clima una hora antes hasta una hora después de su turno»). Hora a hora, en una hoja que sube desde abajo.
   El tiempo lo da MET Norway (api.met.no: gratis también para uso comercial, citando la fuente, sin clave). Solo se le manda
   la zona redondeada (1 km). Si la comunidad no tiene ubicación guardada, se busca en OpenStreetMap solo por su código postal
   o su ciudad (nunca la calle, ni la empresa, ni quién pregunta), una vez por móvil. No pasa por nuestra base.
   v0.76 (Carlos, 28 dic): primero AEMET, que da la probabilidad de lluvia (por tramos de 6 horas), por la Edge Function
   clima-turnos, a la que solo llega el código del municipio. MET Norway queda de reserva y para las horas que AEMET aún no da.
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

  async function pedir(url, cab) {
    var ctl = new AbortController(), r = setTimeout(function () { ctl.abort(); }, PLAZO);
    try {
      var x = await fetch(url, { signal: ctl.signal, credentials: 'omit', headers: cab || {} });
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
  // Una previsión: la guardada si tiene menos de una hora; si no hay red, la última guardada y su hora. Guarda las 4 últimas.
  async function conCopia(cajon, k, traer) {
    var c = leer(), v = c[cajon] && c[cajon][k];
    if (v && Date.now() - v.t < FRESCO && v.t <= Date.now()) return { l: v.l, t: v.t, vieja: false };
    try {
      var l = await traer(); if (!l.length) throw new Error('CLIMA_VACIO');
      c = leer(); var otros = c[cajon] || {}, nuevo = {}; nuevo[k] = { t: Date.now(), l: l };
      Object.keys(otros).filter(function (x) { return x !== k; }).sort(function (a, b) { return otros[b].t - otros[a].t; }).slice(0, 3).forEach(function (x) { nuevo[x] = otros[x]; });
      c[cajon] = nuevo; guardar(c);
      return { l: l, t: Date.now(), vieja: false };
    } catch (e) {
      if (v) return { l: v.l, t: v.t, vieja: true };
      throw e;
    }
  }
  // Cada hora: [ms, grados, cielo, mm, viento m/s, % de lluvia (solo AEMET)].
  async function prevision(p) {
    var la = p.lat.toFixed(2), lo = p.lon.toFixed(2);
    return conCopia('prev', la + ',' + lo, async function () {
      var d = await pedir('https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=' + la + '&lon=' + lo);
      return d.properties.timeseries.filter(function (x) { return x.data.next_1_hours; }).map(function (x) {
        var i = x.data.instant.details, u = x.data.next_1_hours;
        return [Date.parse(x.time), i.air_temperature, u.summary.symbol_code, (u.details || {}).precipitation_amount || 0, i.wind_speed || 0];
      });
    });
  }

  // ---------- v0.76 · AEMET ----------
  function llano(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  // El municipio (código del INE) sale de una lista propia (datos/municipios), sin preguntar a nadie de fuera.
  var listas = {};
  function lista(n) { return listas[n] || (listas[n] = pedir('datos/municipios/' + n + '.json').catch(function (e) { delete listas[n]; throw e; })); }
  async function municipio(t) {
    var l = lugar({ direccion: t.direccion }); if (!l) return null;
    var pueblo = l.ciudad || (new RegExp(l.cp + '\\s*,?\\s*([^,(]+)').exec(t.direccion) || [])[1] || '';
    var k = (l.cp || '') + '|' + llano(pueblo), c = leer();
    if (c.muni && c.muni[k]) return c.muni[k];
    var varios = l.cp ? (await lista(l.cp.slice(0, 2)))[l.cp] || [] : [], m = varios.length === 1 ? varios[0] : null;
    if (!m && pueblo) {
      var ns = await lista('nombres'), q = llano(pueblo), n = ns[q] || ns[q.replace(/^(el|la|los|las) /, '')] || null;
      if (n && (!l.cp || n.slice(0, 2) === l.cp.slice(0, 2))) m = n;
    }
    m = m || varios[0] || null;
    if (m) { c = leer(); c.muni = c.muni || {}; c.muni[k] = m; guardar(c); }
    return m;
  }
  function msDe(k) {   // «2026-12-28 09», hora de España
    var x = Date.parse(k.replace(' ', 'T') + ':00:00Z');
    return claveEspana(x - HORA) === k ? x - HORA : x - 2 * HORA;
  }
  function aemet(m) {
    return conCopia('aemet', m, async function () {
      var B = raiz.TurnosBase, s = await Promise.race([B.cliente.auth.getSession(), new Promise(function (x) { setTimeout(x, 5000); })]);
      var tk = s && s.data && s.data.session && s.data.session.access_token;
      if (!tk) throw new Error('SIN_SESION');   // la demostración, sin cuenta: MET Norway
      var d = await pedir(B.url + '/functions/v1/clima-turnos?m=' + m, { apikey: B.clave, Authorization: 'Bearer ' + tk });
      return d.l.map(function (x) { return [msDe(x[0]), x[1], 'a' + x[2], x[3], x[4] / 3.6, x[5]]; });
    });
  }
  async function deAemet(t) {
    var m = await municipio(t); if (!m) return null;
    var k = 'a' + m;
    if (!enCurso[k]) { enCurso[k] = aemet(m); var fin = function () { delete enCurso[k]; }; enCurso[k].then(fin, fin); }
    return enCurso[k];
  }
  // AEMET; si no responde, MET Norway. Si AEMET aún no da las últimas horas del turno (publica hasta la mañana de pasado
  // mañana), esas salen de MET Norway, sin porcentaje. null si no se sabe el sitio.
  async function serie(t) {
    var a = null, b = null, fallo = null;
    try { a = await deAemet(t); } catch (e) { fallo = e; }
    if (a) a.de = 'AEMET';
    if (a && !a.vieja && !filasDe(a.l, t, Date.now()).faltan) return a;
    var l = lugar(t);
    try { b = l && await deLugar(l); } catch (e) { fallo = e; }
    if (b) b.de = 'MET Norway y lugares de © OpenStreetMap';
    if (!a || !b) { if (a || b) return a || b; if (fallo) throw fallo; return null; }
    if (a.vieja) return b.vieja && b.t < a.t ? a : b;
    if (b.vieja) return a;
    var ult = a.l[a.l.length - 1][0];
    return { l: a.l.concat(b.l.filter(function (x) { return x[0] > ult; })), t: Math.min(a.t, b.t), vieja: false, de: 'AEMET y MET Norway' };
  }

  // ---------- cómo se dice y cómo se dibuja ----------
  function tipo(s) {
    s = String(s || '');
    var a = /^a(\d)(\d)(n?)$/.exec(s);   // los códigos del cielo de AEMET
    if (a) {
      if (a[1] === '5' || a[1] === '6') return ['tormenta', 'Tormenta'];
      if (a[1] === '3' || a[1] === '7') return ['nieve', 'Nieve'];
      if (a[1] === '2') return ['lluvia', 'Lluvia'];
      if (a[1] === '4') return ['lluvia', 'Lluvia débil'];
      if (a[1] === '8') return ['niebla', a[2] === '3' ? 'Calima' : 'Niebla'];
      if (a[2] === '1') return [a[3] ? 'luna' : 'sol', a[3] ? 'Despejado' : 'Sol'];
      if (/[237]/.test(a[2])) return [a[3] ? 'lunanube' : 'solnube', 'Algunas nubes'];
      return ['nube', a[2] === '6' ? 'Cubierto' : 'Nublado'];
    }
    var b = s.replace(/_.*/, ''), noche = /_night/.test(s);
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
    var pr = Math.max.apply(null, filas.map(function (f) { return f.prob || 0; }));
    var cuando = tramos.length > 2 ? 'a ratos' : tramos.map(function (x) { return 'de ' + hh(x.desde) + ' a ' + hh(x.hasta); }).join(' y ');
    return {
      temp: a === b ? grados(a) : 'Entre ' + grados(a) + ' y ' + grados(b),
      agua: tramos.length ? (nieve ? 'Abríguese: nieve ' : 'Lleve paraguas: lluvia ') + cuando : pr >= 40 ? 'Lleve paraguas: puede llover' : pr >= 15 ? 'Poca probabilidad de lluvia' : 'No se espera lluvia',
      moja: !!tramos.length || pr >= 40,
      viento: filas.some(function (f) { return f.viento >= 11; }) ? 'Habrá viento fuerte' : ''
    };
  }
  function filasDe(serie, t, ahora) {
    var quiero = horas(t), por = {}, yaMs = Math.floor(ahora / HORA) * HORA;
    serie.forEach(function (x) { var k = claveEspana(x[0]); if (x[0] >= yaMs && !por[k]) por[k] = x; });
    var hoy = claveEspana(ahora);
    var filas = quiero.filter(function (k) { return por[k]; }).map(function (k) {
      var x = por[k], q = tipo(x[2]);
      return { k: k, ms: x[0], hora: k === hoy ? 'Ahora' : +k.slice(11) + ':00', temp: x[1], q: q[0], txt: q[1], viento: x[4], prob: x[5] == null ? null : x[5], noche: /_night|^a\d\dn$/.test(x[2]) || (/^a|_day/.test(x[2]) ? false : +k.slice(11) < 8 || +k.slice(11) > 19) };
    });
    return { filas: filas, faltan: quiero.some(function (k) { return k > hoy && !por[k]; }) };
  }

  // v0.76 · La tarjeta del clima (Carlos, 28 dic: «algo más bonito, más llamativo»): en el centro, con el cielo de fondo, una
  // figura que se mueve, y las horas que se pasan con el dedo, cada una con su probabilidad de lluvia. Sin la línea de la
  // temperatura («quítala, que quede más sencillo»).
  var L2 = '<path d="M41 38A18 18 0 0 1 24 13a19 19 0 1 0 24 24 18 18 0 0 1-7 1z" fill="#CFE0EA" class="f-luna"/>';
  var S2 = '<path class="f-gira" d="M32 6v7M32 51v7M6 32h7M51 32h7M13.6 13.6l5 5M45.4 45.4l5 5M13.6 50.4l5-5M45.4 18.6l5-5" stroke="#FFD35C" stroke-width="4"/><circle cx="32" cy="32" r="13" fill="#FFC933"/>';
  function n2(y, c) { return '<g transform="translate(0 ' + y + ')"><path class="f-nube" d="M20 52a9 9 0 0 1-1-18 13 13 0 0 1 25-2 10 10 0 0 1 0 20z" fill="' + (c || '#fff') + '"/></g>'; }
  var FIG = {
    sol: S2, luna: L2, nube: n2(-6, '#EDF2F7'), solnube: '<g transform="translate(9 -7) scale(.88)">' + S2 + '</g>' + n2(5), lunanube: '<g transform="translate(9 -5) scale(.9)">' + L2 + '</g>' + n2(5),
    lluvia: '<g stroke="#8CCBFF" stroke-width="3.6"><path class="f-gota" d="M23 46l-2 7"/><path class="f-gota g2" d="M33 46l-2 7"/><path class="f-gota g3" d="M43 46l-2 7"/></g>' + n2(-9, '#E6EDF5'),
    tormenta: '<path class="f-rayo" d="M34 40l-8 11h8l-4 10" stroke="#FFD35C" stroke-width="4"/>' + n2(-9, '#D5DEE9'),
    nieve: '<g stroke="#fff" stroke-width="6"><path class="f-gota" d="M22 50h.01"/><path class="f-gota g2" d="M32 50h.01"/><path class="f-gota g3" d="M42 50h.01"/></g>' + n2(-9, '#E6EDF5'),
    niebla: '<path class="f-nube" d="M12 22h40M16 32h32M12 42h40" stroke="#E6EDF5" stroke-width="5"/>'
  };
  function figura(q, tam) {
    var s = h('span', { clase: 'cl-fig' });
    s.innerHTML = '<svg viewBox="0 0 64 64" width="' + tam + '" height="' + tam + '" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + FIG[q] + '</svg>';
    return s;
  }
  function gota() { var s = h('span', { clase: 'cl-gota' }); s.innerHTML = '<svg width="13" height="17" viewBox="0 0 13 17" aria-hidden="true"><path d="M6.5.8C8.5 4.2 12 7.4 12 11a5.5 5.5 0 0 1-11 0C1 7.4 4.5 4.2 6.5.8z" fill="#8CCBFF"/></svg>'; return s; }
  // La hora que representa al turno: la primera con tormenta, nieve o lluvia; si no, la de entrar, o la de ahora si ya empezó.
  function principal(filas, t, ahora) {
    var moja = ['tormenta', 'nieve', 'lluvia'], de = null, entra = horas(t)[1];
    for (var i = 0; i < moja.length && !de; i++) de = filas.filter(function (f) { return f.q === moja[i]; })[0];
    return de || filas.filter(function (f) { return f.k === entra; })[0] || (entra < claveEspana(ahora) ? filas[0] : null) || null;
  }

  // v0.78 (Carlos, 28 dic): la frase pequeña arriba del todo, sin la figura grande, y «Entre 7° y 10°» debajo de las horas,
  // encima de «Probabilidad de lluvia». En false, la tarjeta de la v0.76.
  var CLIMA_CORTO = true;
  function pintar(caja, t, v, poner) {
    var ahora = Date.now(), r = filasDe(v.l, t, ahora);
    caja.innerHTML = '';
    if (!r.filas.length) {
      caja.appendChild(h('p', { clase: 'cl-aviso', texto: v.vieja ? 'No hay conexión. Vuelva a intentarlo cuando tenga internet.' : 'Todavía no hay previsión para ese día. Sale unos dos días antes del turno.' }));
      return;
    }
    var s = resumen(r.filas), p = principal(r.filas, t, ahora) || r.filas[0];
    poner(MOJA[p.q] || p.q === 'niebla' || (p.q === 'nube' && !p.noche) ? 'gris' : p.noche ? 'noche' : 'dia');
    if (v.vieja) {
      var k = claveEspana(v.t), d = new Date(v.t);
      caja.appendChild(h('p', { clase: 'cl-vieja', texto: 'Sin conexión · previsión ' + (k.slice(0, 10) === claveEspana(ahora).slice(0, 10) ? 'de hoy' : 'del ' + +k.slice(8, 10)) + ' a las ' + d.getHours() + ':' + dos(d.getMinutes()) }));
    }
    if (!CLIMA_CORTO) caja.appendChild(figura(p.q, 116));
    caja.appendChild(h('div', { clase: 'cl-res' }, CLIMA_CORTO ? null : h('b', { texto: s.temp }), h('p', { clase: s.moja ? 'moja' : '', texto: s.agua }), s.viento ? h('p', { texto: s.viento }) : null));
    var ul = h('ul', { clase: 'cl-horas', tabindex: '0', 'aria-label': 'Hora a hora' }), con = r.filas.some(function (f) { return f.prob != null; });
    r.filas.forEach(function (f) {
      ul.appendChild(h('li', { 'data-tiempo': f.q }, h('span', { clase: 'cl-h', texto: f.hora }), figura(f.q, 50), h('span', { clase: 'cl-t', texto: f.txt }), h('b', { texto: grados(f.temp) }),
        !con ? null : f.prob == null ? h('span', { clase: 'cl-p' }) : h('span', { clase: 'cl-p' + (f.prob >= 40 ? ' si' : '') }, gota(), f.prob + ' %')));
    });
    caja.appendChild(ul);
    if (CLIMA_CORTO) caja.appendChild(h('p', { clase: 'cl-temp', texto: s.temp }));
    if (con) caja.appendChild(h('p', { clase: 'cl-ley' }, gota(), 'Probabilidad de lluvia'));
    if (r.faltan) caja.appendChild(h('p', { clase: 'cl-fuente', texto: 'Las demás horas saldrán cuando se acerque el turno.' }));
    caja.appendChild(h('p', { clase: 'cl-fuente', texto: 'Previsión de ' + v.de }));
  }

  function abrir(t) {
    var caja = h('div', { clase: 'cl-caja', id: 'clima-caja', 'aria-live': 'polite' });
    var hoy = claveEspana(Date.now()).slice(0, 10), man = claveEspana(Date.parse(hoy + 'T12:00:00Z') + 24 * HORA).slice(0, 10);
    var x = h('button', { type: 'button', clase: 'cl-x', id: 'clima-cerrar', 'aria-label': 'Cerrar', onclick: function () { U.cerrarHoja(); } });
    x.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
    var frase = h('p', { clase: 'cl-fr' + (CLIMA_CORTO ? ' arriba' : ''), texto: 'El clima en su turno' + (t.fecha === hoy ? ' de hoy' : t.fecha === man ? ' de mañana' : t.fecha > man ? ' del ' + U.diaNombre(t.fecha).toLowerCase() : '') });
    var card = h('div', { clase: 'clima', 'data-cielo': 'noche' }, x, CLIMA_CORTO ? frase : null, h('h3', { texto: t.comunidad }), h('p', { clase: 'cl-tu', texto: t.desde + ' a ' + t.hasta }),
      CLIMA_CORTO ? null : frase, caja);
    U.abrirHoja(null, card, 'velo-clima');
    if (!lugar(t)) { caja.appendChild(h('p', { clase: 'cl-aviso', texto: 'No se puede ver el clima: falta la ciudad en la dirección de ' + t.comunidad + '. Dígaselo a su encargado.' })); return; }
    async function cargar() {
      caja.innerHTML = ''; caja.appendChild(h('p', { clase: 'cl-aviso', texto: 'Cargando el clima…' }));
      try {
        var v = await serie(t);
        if (!v) { caja.innerHTML = ''; caja.appendChild(h('p', { clase: 'cl-aviso', texto: 'No se ha encontrado la ciudad de ' + t.comunidad + '. Dígaselo a su encargado.' })); return; }
        pintar(caja, t, v, function (cielo) { card.dataset.cielo = cielo; });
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
    if (!lugar(t)) return null;
    try {
      var v = await serie(t), ahora = Date.now();
      if (!v || (v.vieja && Math.abs(ahora - v.t) > 6 * HORA)) return null;
      var r = filasDe(v.l, t, ahora), de = principal(r.filas, t, ahora);
      if (de && MOJA[de.q]) return { q: de.q, txt: de.q };
      return de && !r.faltan ? { q: de.q, txt: de.txt.toLowerCase() + ', sin lluvia' } : null;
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
  raiz.TurnosClima = { boton: boton, enlace: enlace, icono: icono, lugar: lugar, horas: horas, filas: filasDe, resumen: resumen, tipo: tipo, municipio: municipio, serie: serie };
})(typeof window !== 'undefined' ? window : this);
