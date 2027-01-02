/* Turnos · pantalla del conserje (Carlos, 13 dic: «solo tu turno: hoy, abajo mañana y los próximos 7 días,
   más pequeños; no ve más pantallas»). Sus datos llegan de mis_turnos_turnos: solo sus turnos, sin nombres de
   compañeros. Cada turno lleva la dirección del cliente y el botón «Cómo llegar». */
(function (raiz) {
  'use strict';
  var U = raiz.TurnosUI, CU = raiz.TurnosCuadrante;
  var h = U.h, ic = U.ic;
  // v0.10.28 (Carlos, 16 dic: «hoy, mañana y pasado mañana. Y abajo, próximos turnos, pero que esté oculto. Y si lo
  // toca, se despliega»): una tercera tarjeta «Pasado mañana» y la lista de los días siguientes tras un botón grande,
  // cerrada cada vez que se vuelve a la app. En false, lo de antes (Hoy, Mañana y «Próximos días» siempre a la vista).
  var PASADO_MANANA = true;
  var PROXIMOS_PLEGADO = true;
  var proxAbierto = false, proxAtras = null, proxPoner = null;
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function () {
    if (!document.hidden) return;
    proxAbierto = false;
    if (proxAtras != null && raiz.TurnosUI && raiz.TurnosUI.atrasQuitar) { raiz.TurnosUI.atrasQuitar(proxAtras); proxAtras = null; }
  });
  // v0.10.29 (Carlos, 16 dic: «algo recto, como celdas de Excel, todas pegadas, cuadradas… que no haya diferencia
  // entre ellas»; «el turno de hoy lo vio ayer… ¿cuál ve primero?»): una tabla de tres filas iguales. Empieza por hoy
  // mientras su turno de hoy no haya terminado; cuando termina, empieza por mañana. La dirección, solo en la primera
  // fila. En false, las tarjetas de la v0.10.28.
  var CONSERJE_TABLA = true;
  // v0.10.29b (Carlos, 16 dic: «una columna… hoy y la fecha en una banda gris y abajo el turno y la comunidad»):
  // cada día es una banda gris con el día y la fecha, y debajo la hora y la comunidad. En false, dos columnas.
  // La dirección en los tres días, con «Mapa» en letras al final (Carlos: «cámbialo de la ubicación»).
  var CONSERJE_BANDAS = !(typeof window !== 'undefined' && window.TURNOS_CONSERJE_BANDAS === false);
  var MOTIVO = { vacaciones: 'Vacaciones', permiso: 'Permiso', ausencia: 'Ausencia' };

  function hora(F, franja, cual) { return (F[franja] || {})[cual] || ''; }
  function minutos(hhmm) { var m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ''); return m ? +m[1] * 60 + +m[2] : 0; }
  function ausenciaDe(datos, k) {
    var as = datos.ausencias || [];
    for (var i = 0; i < as.length; i++) if (as[i].desde <= k && k <= as[i].hasta) return as[i];
    return null;
  }
  // v0.99 (Carlos, 2 ene 2027: «día libre lo confunde»): un día cuyo mes aún no está enviado en todas las comunidades donde suele
  // trabajar dice «Aún no hay turnos» (en gris), nunca «Día libre». Qué días son lo dice la base (sin_publicar). En false, como antes.
  var SIN_PUBLICAR = true, FALTAN = 'Aún no hay turnos', FALTAN_TXT = 'Los verá aquí cuando su empresa los publique.';
  function falta(datos, k) { return SIN_PUBLICAR && (datos.sin_publicar || []).indexOf(k) >= 0; }
  function delDia(datos, k) {
    var F = CU.franjas(datos.franjas), orden = { manana: 1, tarde: 2, noche: 3 };
    return (datos.turnos || []).filter(function (t) { return t.fecha === k; })
      .map(function (t) { return Object.assign({}, t, { desde: t.desde || hora(F, t.franja, 'desde'), hasta: t.hasta || hora(F, t.franja, 'hasta') }); })
      .sort(function (a, b) { return (orden[a.franja] - orden[b.franja]) || CU.ordenHora(a.desde) - CU.ordenHora(b.desde); });
  }
  function botonMapa(t, grande) {
    var url = U.mapa(t);
    if (!url) return null;
    if (grande) return h('a', { clase: 'ir', href: url, target: '_blank', rel: 'noopener' }, ic('nav', 20), 'Cómo llegar');
    return h('a', { clase: 'mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Cómo llegar a ' + t.comunidad }, ic('nav', 22), h('small', {}, 'Cómo', h('br'), 'llegar'));
  }
  // La dirección es el enlace al mapa: chincheta, la calle y una flecha discreta al final (sin botón grande).
  // v0.10.30 (Carlos: «la dirección abajo pequeña, una barra y Mapa, con el iconito de Google Maps»): una chincheta
  // con los colores de los mapas (dibujo propio, no el logo de Google).
  function pinMapas() {
    var s = document.createElement('span'); s.className = 'pin-g';
    s.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z" fill="#EA4335"/><path d="M12 2a7 7 0 0 0-5 2.1l5 5V2z" fill="#4285F4"/><path d="M5 9c0 1.4.4 2.9 1.1 4.3L12 9 7 4.1A7 7 0 0 0 5 9z" fill="#FBBC04"/><path d="M6.1 13.3C8 17 12 22 12 22s7-8 7-13c0-.7-.1-1.3-.3-1.9L6.1 13.3z" fill="#34A853"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>';
    return s;
  }
  // v0.10.32 (Carlos, 18 dic: «quita solo el código postal de la pantalla del conserje»): en pantalla, la dirección
  // sin el código postal; el mapa sigue usando la dirección completa guardada.
  var SIN_CODIGO_POSTAL = true;
  // v0.10.34 (Carlos, 18 dic: «quita la fecha hasta el 8 de enero… no es necesaria»): «Ver mis próximos turnos» sin «Hasta el…».
  var PROX_HASTA = false;
  function verDireccion(d) {
    if (!d || !SIN_CODIGO_POSTAL) return d;
    return d.replace(/\b\d{5}\b\s*/g, '').replace(/\s*,\s*,/g, ',').replace(/[\s,]+$/, '').trim() || d;
  }
  function lineaDireccion(t, conTexto) {
    var url = U.mapa(t);
    if (!t.direccion && !url) return null;
    var texto = h('span', { clase: 'txt', texto: verDireccion(t.direccion) || 'Ver en el mapa' });
    if (!url) return h('div', { clase: 'dir' }, ic('pin', 18), texto);
    return h('a', { clase: 'dir enlace-mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Cómo llegar a ' + (t.comunidad || '') + (t.direccion ? ', ' + t.direccion : '') },
      ic('pin', 18), texto, conTexto ? h('span', { clase: 'ir-txt', 'aria-hidden': 'true' }, h('i', { clase: 'sep' }), pinMapas(), 'Mapa') : h('span', { clase: 'ir-mini', 'aria-hidden': 'true' }, ic('nav', 16)));
  }
  // v0.50 (Carlos, 25 dic: «quitemos la dirección… ubica el botón mapa en el punto más intuitivo y el botón fichar»):
  // sin la dirección escrita; «Mapa» a la derecha de cada turno (lleva a la dirección guardada) y, en el turno de hoy,
  // el botón grande «Fichar entrada» abajo, lejos del mapa. El botón aún no ficha: solo se ve en la demostración y en
  // «Ver como» del dueño (o con window.TURNOS_FICHAR). En false, la dirección escrita de la v0.10.30.
  var SIN_DIRECCION = !(typeof window !== 'undefined' && window.TURNOS_CONSERJE_DIRECCION);
  var FICHAR_BOTON = true;
  function mapaTurno(t) {
    var url = U.mapa(t);
    if (!url) return null;
    return h('a', { clase: 'mapa-t enlace-mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Cómo llegar a ' + (t.comunidad || '') }, pinMapas(), 'Mapa');
  }
  // v0.51 (Carlos, 25 dic; maquetas aprobadas): el turno de hoy en el verde claro de la empresa, con «Cómo llegar» (chincheta
  // pequeña, sin botón) debajo de la comunidad y «Fichar entrada» debajo; las franjas de los demás días en gris neutro y
  // sin mapa. En false, la v0.50 («Mapa» en cada turno).
  var HOY_DESTACADO = true;
  var LLEGAR_ARRIBA = true;
  // v0.55 (Carlos: «mañana, pasado y otros turnos… un poquito más apagado… lo más importante es el turno de hoy y fichar»):
  // los días de después de hoy, con la hora algo más pequeña y en gris muy oscuro, y la comunidad en gris medio.
  var OTROS_SUAVES = true;
  function comoLlegar(t) {
    var url = U.mapa(t);
    if (!url) return null;
    var pin = pinMapas(); var sv = pin.querySelector('svg'); sv.setAttribute('width', '18'); sv.setAttribute('height', '18');
    return h('a', { clase: 'como-llegar enlace-mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Cómo llegar a ' + (t.comunidad || '') }, pin, 'Cómo llegar');
  }
  // v0.70 (Carlos, 27 dic: «arriba del mapa pon otro botón que diga clima»): encima de «Cómo llegar», el clima hora a hora
  // de una hora antes a una hora después de ese turno (js/clima.js). En false, sin botón.
  var CLIMA_BOTON = true;
  function botonClima(t) { return CLIMA_BOTON && raiz.TurnosClima ? raiz.TurnosClima.boton(t) : null; }
  function botonFichar() {
    var nota = h('p', { clase: 'fichar-nota', hidden: true, texto: 'Vista previa: el fichaje aún no está activo.' });
    var b = h('button', { type: 'button', clase: 'fichar-btn', id: 'cons-fichar' }, ic('reloj', 24), 'Fichar entrada');
    b.onclick = function () { nota.hidden = false; };
    return h('div', { clase: 'fichar' }, b, nota);
  }
  // v0.71 (Carlos, 27 dic: «no se entiende nada, hay muchas cosas ahí»; maqueta de lo mínimo, «Sí, hazla así en la app»):
  // solo dos días grandes (hoy y mañana; terminado el turno de hoy, mañana y pasado mañana) con la hora y el sitio,
  // «Fichar entrada» en el de hoy y «Ver más días». Sin cabecera, nombre, fechas, clima ni mapa a la vista: el clima y
  // «Cómo llegar» salen al tocar el turno. En false (o con window.TURNOS_CONSERJE_TABLA), la tabla de la v0.70.
  var CONSERJE_SIMPLE = !(typeof window !== 'undefined' && window.TURNOS_CONSERJE_TABLA);
  // v0.72 (Carlos, 27 dic: «clima y cómo llegar en una misma línea y con letras pequeñas, sin botones… en el centro y le pones
  // icono a cada uno»): debajo de cada turno, en letra, «Clima» (con el dibujo del tiempo) y «Cómo llegar»; el turno ya no se
  // toca ni lleva flecha. En false, la hoja de la v0.71.
  var ACCIONES_LINEA = true;
  function lineaAcciones(t) {
    var c = CLIMA_BOTON && raiz.TurnosClima ? raiz.TurnosClima.enlace(t) : null, m = comoLlegar(t);
    return c || m ? h('div', { clase: 'cs-acc' }, c, m) : null;
  }
  // v0.73 (Carlos, 27 dic: «pon el encabezado como en la foto»; «el nombre del día completo y abajo el número»): la cabecera de
  // siempre (logo y «TURNOS») y, en «Ver más días», «Martes» y debajo «29». En false, sin cabecera y «Mar 29».
  var CONSERJE_CABECERA = true, DIA_COMPLETO = true;
  function hojaTurno(t) {
    U.abrirHoja(t.comunidad, h('div', { clase: 'cs-hoja', id: 'cs-hoja' },
      h('p', { clase: 'cs-sub', texto: U.mayus(U.fechaBanda(t.fecha)) + ' · ' + t.desde + ' a ' + t.hasta }),
      comoLlegar(t), botonClima(t),
      h('button', { type: 'button', clase: 'btn sec', id: 'cs-cerrar', texto: 'Cerrar', onclick: function () { U.cerrarHoja(); } })));
  }
  function turnoSimple(t, hoy, deNoche) {
    var dentro = [h('span', { clase: 'cs-txt' }, h('span', { clase: 'cs-h', texto: t.desde + ' a ' + t.hasta }), h('span', { clase: 'cs-c', texto: t.comunidad }),
      U.noche(t.fecha, t.desde) ? h('span', { clase: 'cs-n cs-noche', texto: U.noche(t.fecha, t.desde) }) : null,
      deNoche ? h('span', { clase: 'cs-n', texto: 'Desde anoche' }) : null)];
    if (ACCIONES_LINEA || !U.mapa(t)) return h('div', { clase: 'cs-turno' }, dentro[0]);
    return h('button', { type: 'button', clase: 'cs-turno', 'aria-haspopup': 'dialog', onclick: function () { hojaTurno(t); } }, dentro[0], h('i', { clase: 'cs-fl', 'aria-hidden': 'true' }, ic('der', 24)));
  }
  // v0.75 (Carlos, 28 dic, 0:35: «aparece un turno montado»): de madrugada, el turno que empezó ayer y sigue salía junto al de hoy,
  // los dos bajo «Hoy». Ahora van en bloques aparte: «Ahora» (el que está haciendo) y «Hoy, lunes»; mañana, en «Ver más días».
  // En false, los dos en «Hoy» con «Desde anoche».
  var AHORA_APARTE = true;
  function diasSimples(datos, inicio, hoy, hoyTs, hoyAcabado, cambiados, noche) {
    var caja = h('div', { clase: 'cs-dias', id: 'cons-tabla' }), alguno = false, dicho = false, fichaPuesto = false;
    var verFichar = FICHAR_BOTON && !!(datos.demo || datos.vistaPrevia || (typeof window !== 'undefined' && window.TURNOS_FICHAR));
    for (var n = 0; n < 2; n++) {
      var k = CU.sumar(inicio, noche ? n - 1 : n), ts = noche ? (n ? delDia(datos, k) : noche) : k === hoy ? hoyTs : delDia(datos, k);
      var dia = h('section', { clase: 'cs-dia' + (n ? ' otro' : '') + (cambiados[k] ? ' cambiado' : '') },
        h('h2', { texto: noche ? (n ? 'Hoy, ' + U.diaNombre(k) : 'Ahora') : k === hoy ? 'Hoy' : k === CU.sumar(hoy, 1) ? 'Mañana' : 'Pasado mañana' }));
      ts.forEach(function (t) {
        alguno = true;
        dia.appendChild(turnoSimple(t, hoy, k === hoy && t.fecha !== hoy));
        if (verFichar && !fichaPuesto && (noche ? !n : k === hoy) && !hoyAcabado) { fichaPuesto = true; dia.appendChild(botonFichar()); }
        var acc = ACCIONES_LINEA ? lineaAcciones(t) : null; if (acc) dia.appendChild(acc);
      });
      if (!ts.length) {
        var aus = ausenciaDe(datos, k);
        dia.appendChild(h('div', { clase: 'cs-turno' }, h('span', { clase: 'cs-txt' }, h('span', { clase: 'cs-h ' + (!aus && falta(datos, k) ? 'cs-falta' : 'cs-libre'), texto: aus ? MOTIVO[aus.motivo] || 'Ausencia' : falta(datos, k) ? FALTAN : 'Día libre' }),
          !aus && falta(datos, k) && !dicho ? h('span', { clase: 'cs-n', texto: FALTAN_TXT }) : null)));
        if (!aus && falta(datos, k)) dicho = true;
        // Si no trabaja ninguno de los dos días, dice cuándo y dónde vuelve.
        if (n === 1 && (!alguno || noche)) { var v = proximoCorto(datos, k, hoy); if (v) dia.appendChild(v); }
      }
      caja.appendChild(dia);
    }
    return caja;
  }
  function banda(clase, titulo, fecha) { return h('div', { clase: clase }, titulo, h('i', { clase: 'sep' }), fecha); }

  // El próximo turno después de hoy, para «Su próximo turno es mañana, a las 7:00, en Los Remedios».
  function proximo(datos, hoy) {
    for (var k = CU.sumar(hoy, 1), n = 0; n < 10; k = CU.sumar(k, 1), n++) {
      var ts = delDia(datos, k);
      if (ts.length) {
        var cuando = n === 0 ? 'mañana' : n === 1 ? 'pasado mañana' : 'el ' + U.diaNombre(k) + ' ' + U.deClave(k).getDate();
        return 'Su próximo turno es ' + cuando + ', a las ' + ts[0].desde + ', en ' + ts[0].comunidad + '.';
      }
    }
    return '';
  }

  // v0.60 (Carlos, 25 dic: «Sí, hazlos los cuatro y fusiona», tras la opinión y la maqueta):
  // 1 · si la tabla empieza con días libres, el primero dice cuándo y dónde vuelve; 2 · «Cómo llegar» en el primer día
  // con turno (no solo en el primero de la tabla); 3 · al final de la lista, que no hay más días publicados;
  // 4 · aviso «Tiene un cambio en sus turnos» hasta que toca «Entendido» (la foto de lo visto se guarda en la base).
  var VUELVE_LIBRE = true, LLEGAR_PRIMER_TURNO = true, FIN_PUBLICADO = true, AVISO_CAMBIO = true;
  var AUS_TXT = { vacaciones: 'ahora está de vacaciones', permiso: 'ahora tiene permiso', ausencia: 'ahora tiene una ausencia' };
  function proximoCorto(datos, k, hoy) {
    for (var d = CU.sumar(k, 1), n = 0; n < 31; d = CU.sumar(d, 1), n++) {
      var ts = delDia(datos, d);
      if (!ts.length && falta(datos, d)) return null;   // antes hay días sin publicar: no se sabe cuál es el próximo
      if (ts.length) {
        var cuando = d === CU.sumar(hoy, 1) ? 'mañana' : d === CU.sumar(hoy, 2) ? 'pasado mañana' : U.diaNombre(d) + ' ' + U.deClave(d).getDate();
        return h('div', { clase: 'vuelve', id: 'cons-vuelve' }, 'Su próximo turno: ', h('b', { texto: cuando + ' a las ' + ts[0].desde }), ', en ' + ts[0].comunidad + '.');
      }
    }
    return null;
  }
  // Lo que tiene un día, en una línea que se puede comparar: «Edificio Sur 7:00-15:00», «aus:permiso» o «libre».
  function textoDia(datos, k) {
    var ts = delDia(datos, k);
    if (ts.length) return ts.map(function (t) { return t.comunidad + ' ' + t.desde + '-' + t.hasta; }).join(' | ');
    var a = ausenciaDe(datos, k);
    return a ? 'aus:' + a.motivo : falta(datos, k) ? 'sin' : 'libre';
  }
  // El último día con algo suyo (lo publicado), como mucho 30 días desde hoy.
  function ultimoDia(datos, hoy) {
    var tope = CU.sumar(hoy, 30), u = hoy;
    (datos.turnos || []).forEach(function (t) { if (t.fecha > u && t.fecha <= tope) u = t.fecha; });
    (datos.ausencias || []).forEach(function (a) { var fin = a.hasta > tope ? tope : a.hasta; if (fin > u) u = fin; });
    return u;
  }
  function foto(datos, ahora) {
    var hoy = CU.clave(ahora || new Date()), hasta = ultimoDia(datos, hoy), dias = {};
    for (var k = hoy; k <= hasta; k = CU.sumar(k, 1)) dias[k] = textoDia(datos, k);
    return { hasta: hasta, dias: dias };
  }
  // Los días de hoy en adelante que han cambiado desde la foto que ya vio (solo dentro de lo que ya estaba publicado).
  function cambios(vieja, datos, ahora) {
    if (!vieja || !vieja.dias) return [];
    var hoy = CU.clave(ahora || new Date()), out = [];
    for (var k = hoy; vieja.hasta && k <= vieja.hasta; k = CU.sumar(k, 1)) {
      var antes = vieja.dias[k] || 'libre', ya = textoDia(datos, k);
      if (antes === ya || antes === 'sin' || (ya === 'sin' && antes === 'libre')) continue;   // publicar un mes no es un cambio
      var ts = delDia(datos, k), txt;
      if (ts.length) txt = 'ahora ' + ts.map(function (t) { return 'de ' + t.desde + ' a ' + t.hasta + ', en ' + t.comunidad; }).join(' y ');
      else if (ya === 'sin') txt = /^aus:/.test(antes) ? 'ya no tiene esa ausencia' : 'ya no tiene ese turno';
      else { var a = ausenciaDe(datos, k); txt = a ? AUS_TXT[a.motivo] || AUS_TXT.ausencia : 'ahora es día libre'; }
      out.push({ fecha: k, texto: U.mayus(U.diaNombre(k)) + ' ' + U.deClave(k).getDate() + ': ' + txt + '.' });
    }
    return out;
  }
  function avisoCambio(lista, alVer) {
    var caja = h('div', { clase: 'cons-cambio', id: 'cons-cambio', role: 'status' }, h('b', { texto: lista.length > 1 ? 'Tiene cambios en sus turnos' : 'Tiene un cambio en sus turnos' }));
    lista.slice(0, 3).forEach(function (c) { caja.appendChild(h('p', { texto: c.texto })); });
    if (lista.length > 3) caja.appendChild(h('p', { texto: 'Y ' + (lista.length - 3) + ' más: mírelos en «' + (CONSERJE_SIMPLE ? 'Ver más días' : 'Ver mis próximos turnos') + '».' }));
    var b = h('button', { type: 'button', clase: 'cons-entendido', id: 'cons-entendido', texto: 'Entendido' });
    b.onclick = function () { caja.remove(); document.querySelectorAll('.conserje .cambiado').forEach(function (x) { x.classList.remove('cambiado'); }); if (alVer) alVer(); };
    caja.appendChild(b);
    return caja;
  }

  // v0.74 (Carlos, 27 dic: «que el horario más grande no quede de 2 renglones, sino siempre de un renglón»): si alguna hora no cabe
  // (letra grande del móvil, pantalla estrecha), baja lo justo, y todas las de su bloque a la vez para que sigan iguales.
  var HORA_UN_RENGLON = true, vigia = null;
  function ajustarHoras(cont) {
    var lista = cont.querySelector('#cons-proximos');
    if (lista) lista.classList.remove('estrecha');
    ['.cs-h', '.cp-h', '#cons-proximos .fila > .h'].forEach(function (sel) {
      var xs = [].slice.call(cont.querySelectorAll(sel)).filter(function (x) { return !x.querySelector('.pill') && !x.classList.contains('cs-falta'); }), f = 1;
      xs.forEach(function (x) { x.style.fontSize = ''; });
      if (!xs.length || !xs[0].getBoundingClientRect().width) return;   // la lista, plegada
      var base = parseFloat(getComputedStyle(xs[0]).fontSize), r = document.createRange();
      var medir = function () { f = 1; xs.forEach(function (x) { r.selectNodeContents(x); f = Math.min(f, x.getBoundingClientRect().width / r.getBoundingClientRect().width); }); };
      medir();
      if (f < .8 && lista && lista.contains(xs[0])) { lista.classList.add('estrecha'); medir(); }   // quedaría pequeña: debajo del día
      if (f < 1) xs.forEach(function (x) { x.style.fontSize = Math.floor(base * f * 10 - 1) / 10 + 'px'; });
    });
  }
  function vigilarHoras(cont) {
    if (!HORA_UN_RENGLON) return;
    ajustarHoras(cont);
    if (vigia) vigia.disconnect();
    if (raiz.ResizeObserver) { vigia = new raiz.ResizeObserver(function () { ajustarHoras(cont); }); [].forEach.call(cont.querySelectorAll('.cs-h, #cons-proximos'), function (x) { vigia.observe(x); }); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ajustarHoras(cont); });
  }
  // v0.89 · «Preguntar por la app» (Carlos, 29 dic): si le preguntan por un turno, lo ve arriba, en grande, con «Sí, puedo» y
  // «No puedo». «Sí» pregunta una vez más y la base lo pone sola (si sigue haciendo falta y la persona sigue libre). Las
  // preguntas que dejan de valer desaparecen solas. js/app.js las lee y las pasa con «preguntas»; el interruptor está allí.
  var pregs = [], pregFin = null, pregCaja = null, pregEst = {};   // pregEst: enviando o el último error de cada una
  function cuandoPreg(p) { return (p.fecha === U.hoy() ? 'Hoy, ' : '') + (p.fecha === U.hoy() ? U.fechaLarga(p.fecha) : U.mayus(U.fechaLarga(p.fecha))); }
  function dondePreg(p) { return cuandoPreg(p) + ', de\u00a0' + p.desde + '\u00a0a\u00a0' + p.hasta + ', en ' + p.comunidad + '.'; }
  function pintarPreguntas() {
    if (!pregCaja) return;
    pregCaja.innerHTML = '';
    if (pregFin) {
      pregCaja.appendChild(h('div', { clase: 'cp cp-fin' + (pregFin.bien ? ' bien' : ''), role: 'status', id: 'preg-fin' }, h('h2', { texto: pregFin.t }), pregFin.s ? h('p', { clase: 'cp-s', texto: pregFin.s }) : null,
        h('button', { type: 'button', clase: 'cp-no', id: 'preg-entendido', texto: 'Entendido', onclick: function () { pregFin = null; pintarPreguntas(); } })));
    }
    pregs.forEach(function (p) {
      var est = pregEst[p.id] || (pregEst[p.id] = {});
      async function contestar(si) {
        if (est.va || raiz.document.getElementById('preg')) return;
        if (si && !(await U.preguntar({ titulo: '¿Seguro que puede hacer este turno?', texto: dondePreg(p), si: 'Sí, lo hago', no: 'Volver' }))) return;
        est.va = true; est.err = ''; pintarPreguntas();
        try {
          var r = await raiz.TurnosBase.llamar('contestar_pregunta_turnos', { p_id: Number(p.id), p_si: si });
          pregs = pregs.filter(function (x) { return x.id !== p.id; }); delete pregEst[p.id];
          var donde = dondePreg(p);
          pregFin = r.resultado === 'puesto' ? { bien: true, t: 'Hecho. El turno es suyo.', s: donde + (r.enviado === false ? ' Lo verá en sus turnos cuando su encargado publique ese mes.' : '') }
            : r.resultado === 'no' ? { t: 'Gracias por contestar.', s: 'Su encargado buscará a otra persona.' }
            : r.resultado === 'cubierto' ? { t: 'Ese turno ya está cubierto.', s: 'Gracias de todos modos.' } : { t: 'Ya no hace falta que lo haga.', s: 'Gracias de todos modos.' };
          pintarPreguntas(); window.scrollTo(0, 0);
          if (api.alContestar) api.alContestar(r.resultado === 'puesto' ? p.fecha : null);
        } catch (e) { est.va = false; est.err = raiz.TurnosBase.mensaje(e); pintarPreguntas(); }
      }
      var bSi = h('button', { type: 'button', clase: 'cp-si', texto: 'Sí, puedo', onclick: function () { contestar(true); } });
      var bNo = h('button', { type: 'button', clase: 'cp-no', texto: 'No puedo', onclick: function () { contestar(false); } });
      bSi.disabled = bNo.disabled = !!est.va;
      var noche = U.noche(p.fecha, p.desde);
      pregCaja.appendChild(h('div', { clase: 'cp', 'data-id': String(p.id) }, h('h2', { texto: '¿Puede hacer este turno?' }),
        h('p', { clase: 'cp-d', texto: cuandoPreg(p) }), h('p', { clase: 'cp-h', texto: p.desde + ' a ' + p.hasta }),
        noche ? h('p', { clase: 'cp-n', texto: noche }) : null, h('p', { clase: 'cp-c', texto: p.comunidad }), est.err ? h('p', { clase: 'cp-err', role: 'alert', texto: est.err }) : null, bSi, bNo));
    });
    ajustarHoras(pregCaja);
  }
  function preguntas(l) { pregs = l || []; pintarPreguntas(); }

  function pintar(cont, datos, ahora) {
    ahora = ahora || new Date();
    pregCaja = null;
    var hoy = CU.clave(ahora), manana = CU.sumar(hoy, 1);
    cont.innerHTML = '';
    cont.className = 'vista conserje' + (CONSERJE_SIMPLE ? ' simple' + (CONSERJE_CABECERA ? ' con-cab' : '') : '');
    cont.appendChild(h('div', { clase: 'tit' }, h('h1', { texto: datos.persona || datos.nombre || '' })));
    var cuerpo = h('div', { clase: 'cuerpo' });
    cont.appendChild(cuerpo);

    if (!datos.persona) {
      cuerpo.appendChild(h('div', { clase: 'card vacio' }, h('h2', { texto: 'Aún no tiene turnos aquí' }),
        'Su cuenta todavía no está unida a su nombre en el cuadrante. Dígaselo a su encargado.'));
      return;
    }

    if (!datos.demo && !datos.vistaPrevia) { pregCaja = h('div', { id: 'cons-preguntas' }); cuerpo.appendChild(pregCaja); pintarPreguntas(); }
    var cambiados = {};
    if (AVISO_CAMBIO && datos._cambios && datos._cambios.length) {
      datos._cambios.forEach(function (c) { cambiados[c.fecha] = true; });
      cuerpo.appendChild(avisoCambio(datos._cambios, datos._alVer));
    }
    // ---- HOY (y el turno de noche de ayer, si aún no ha terminado) ----
    var hoyTs = delDia(datos, hoy);
    var ayerNoche = delDia(datos, CU.sumar(hoy, -1)).filter(function (t) {
      var fin = minutos(t.hasta), ini = minutos(t.desde);
      return fin < ini && ahora.getHours() * 60 + ahora.getMinutes() < fin;
    });
    hoyTs = ayerNoche.concat(hoyTs);
    // HOY y MAÑANA: la misma tarjeta, del mismo tamaño. Hoy, rellena con el color de la empresa;
    // mañana, blanca con el borde del color. Arriba, «HOY» o «MAÑANA» bien grande (no solo el color).
    function tarjetaDia(titulo, k, ts, clara) {
      var clase = 'hero' + (clara ? ' claro' : '');
      if (ts.length) {
        var t0 = h('div', { clase: clase }, banda('r', titulo, U.fechaBanda(k)));
        ts.forEach(function (t) {
          t0.appendChild(h('div', { clase: 'cu' },
            h('div', { clase: 'sitio', texto: t.comunidad }),
            h('div', { clase: 'hora' }, h('small', { texto: 'De' }), ' ' + t.desde + ' ', h('small', { texto: 'a' }), ' ' + t.hasta),
            lineaDireccion(t)));
        });
        return t0;
      }
      var aus = ausenciaDe(datos, k), sig = proximo(datos, k);
      if (aus) return h('div', { clase: clase + ' fuera' }, banda('r', titulo, U.fechaBanda(k)),
        h('div', { clase: 'cu' }, h('div', { clase: 'gran' }, ic('cal', 28), MOTIVO[aus.motivo] || 'Ausencia'),
          h('p', { texto: (aus.hasta > k ? 'Hasta el ' + U.fechaLarga(aus.hasta) + '. ' : '') + (clara ? '' : sig) })));
      return h('div', { clase: clase + ' libre' }, banda('r', titulo, U.fechaBanda(k)),
        h('div', { clase: 'cu' }, h('div', { clase: 'gran' }, falta(datos, k) ? null : ic('check', 28), falta(datos, k) ? FALTAN : 'Día libre'),
          clara || falta(datos, k) ? null : h('p', { texto: 'Descanse.' + (sig ? ' ' + sig : '') })));
    }
    var desdeProx = null;
    if (CONSERJE_TABLA || CONSERJE_SIMPLE) {
      var ya = ahora.getHours() * 60 + ahora.getMinutes();
      var hoyAcabado = hoyTs.length > 0 && hoyTs.every(function (t) {
        if (t.fecha !== hoy) return false;                                  // el de noche de ayer, aún en curso
        var ini = minutos(t.desde), fin = minutos(t.hasta);
        return fin > ini && ya >= fin;                                      // el que pasa de medianoche no ha acabado
      });
      var inicio = hoyAcabado ? manana : hoy;
      if (CONSERJE_SIMPLE) {
        var noche = AHORA_APARTE && ayerNoche.length ? ayerNoche : null;
        cuerpo.appendChild(diasSimples(datos, inicio, hoy, hoyTs, hoyAcabado, cambiados, noche));
        desdeProx = CU.sumar(inicio, noche ? 1 : 2);
      } else {
      // v0.52 (Carlos, 25 dic): hoy queda como una tarjeta aparte, separada de mañana por un hueco del color del fondo;
      // las esquinas del corte van rectas (abajo en hoy, arriba en mañana) para que se vea que es todo lo mismo. En false, una sola tabla.
      var HOY_SEPARADO = HOY_DESTACADO && SIN_DIRECCION && CONSERJE_BANDAS;
      var claseTabla = 'ctab' + (HOY_DESTACADO && SIN_DIRECCION && CONSERJE_BANDAS ? ' v51' : '');
      var grupo = HOY_SEPARADO ? h('div', { clase: 'ctab-grupo', id: 'cons-tabla' }) : null;
      var tabla = h('div', grupo ? { clase: claseTabla } : { clase: claseTabla, id: 'cons-tabla' });
      var yaGracias = false, fichaPuesto = false, llegarPuesto = false, hayTurnoAntes = false;
      var verFichar = FICHAR_BOTON && !!(datos.demo || datos.vistaPrevia || (typeof window !== 'undefined' && window.TURNOS_FICHAR));
      for (var n = 0; n < 3; n++) {
        var k = CU.sumar(inicio, n), ts = k === hoy ? hoyTs : delDia(datos, k);
        var nombre = k === hoy ? 'Hoy' : k === manana ? 'Mañana' : k === CU.sumar(hoy, 2) ? 'Pasado mañana' : U.mayus(U.diaNombre(k));
        var izq = h('div', { clase: 'ctab-d' }, h('b', { texto: nombre }),
          h('span', { texto: (nombre === U.mayus(U.diaNombre(k)) ? '' : U.diaCorto(k) + ' ') + U.deClave(k).getDate() + ' ' + U.diaMesC(k).replace(/^\d+ /, '') }));
        var der = h('div', { clase: 'ctab-t' });
        if (ts.length) ts.forEach(function (t) {
          var cc = h('div', { clase: 'c', texto: t.comunidad }), hh = h('div', { clase: 'hh', texto: t.desde + (SIN_DIRECCION ? ' a ' : ' – ') + t.hasta });
          if (SIN_DIRECCION && CONSERJE_BANDAS) {
            var ficha = verFichar && !fichaPuesto && k === hoy && !hoyAcabado;
            if (ficha) fichaPuesto = true;
            if (HOY_DESTACADO) {
              // v0.51: «Cómo llegar» solo en el primer día de la tabla (normalmente hoy), debajo de la comunidad.
              // v0.54 (Carlos: «Ver mapa… arriba, a la derecha… enfrente del horario y fichar debajo de la comunidad»):
              // «Cómo llegar» a la derecha de la hora y «Fichar entrada» justo debajo de la comunidad.
              var llegar = LLEGAR_PRIMER_TURNO ? (!llegarPuesto ? comoLlegar(t) : null) : (n === 0 ? comoLlegar(t) : null);
              if (llegar) llegarPuesto = true;
              if (LLEGAR_ARRIBA) der.appendChild(h('div', { clase: 'ctab-u' }, h('div', { clase: 'cu-fila llegar-arriba' }, h('div', { clase: 'cu-txt' }, hh, cc), llegar ? h('div', { clase: 'cu-acc' }, botonClima(t), llegar) : null), ficha ? botonFichar() : null));
              else der.appendChild(h('div', { clase: 'ctab-u' }, h('div', { clase: 'cu-txt' }, hh, cc, llegar), ficha ? botonFichar() : null));
              return;
            }
            der.appendChild(h('div', { clase: 'ctab-u' }, h('div', { clase: 'cu-fila' }, h('div', { clase: 'cu-txt' }, hh, cc), mapaTurno(t)), ficha ? botonFichar() : null));
            return;
          }
          der.appendChild(h('div', { clase: 'ctab-u' }, CONSERJE_BANDAS ? hh : cc, CONSERJE_BANDAS ? cc : hh, (CONSERJE_BANDAS || n === 0) ? lineaDireccion(t, CONSERJE_BANDAS) : null));
        });
        else {
          var aus = ausenciaDe(datos, k);
          // v0.20.3: el día libre, igual de alto que un día con turno; en el primero, una frase de agradecimiento.
          // v0.60: si la tabla aún no ha enseñado ningún turno, el primer día sin turno dice cuándo y dónde vuelve
          // (en lugar del agradecimiento); si ya trabajó antes en la tabla, el agradecimiento de siempre.
          var vuelve = VUELVE_LIBRE && CONSERJE_BANDAS && SIN_DIRECCION && !hayTurnoAntes && !yaGracias ? proximoCorto(datos, k, hoy) : null;
          var frase = !vuelve && LIBRE_GRACIAS && !aus && !yaGracias && !falta(datos, k) ? LIBRE_FRASE : null;
          if (frase || vuelve) yaGracias = true;
          der.appendChild(h('div', { clase: 'ctab-u' + (LIBRE_ALTO ? ' alto' : '') }, h('div', { clase: 'est ' + (aus ? 'av' : falta(datos, k) ? 'g' : 'ok'), texto: aus ? MOTIVO[aus.motivo] || 'Ausencia' : falta(datos, k) ? FALTAN : 'Día libre' }),
            vuelve || (frase ? h('div', { clase: 'gracias', texto: frase }) : null)));
        }
        if (ts.length) hayTurnoAntes = true;
        if (cambiados[k]) der.classList.add('cambiado');
        if (CONSERJE_BANDAS) {
          var semana = nombre === U.mayus(U.diaNombre(k));
          if (HOY_DESTACADO && SIN_DIRECCION && k === hoy) der.classList.add('hoy-dest');
          tabla.appendChild(semana ? h('div', { clase: 'ctab-b' + (HOY_DESTACADO && SIN_DIRECCION && k === hoy ? ' hoy-dest' : '') }, h('b', { texto: U.mayus(U.fechaBanda(k)) }))
            : h('div', { clase: 'ctab-b' + (HOY_DESTACADO && SIN_DIRECCION && k === hoy ? ' hoy-dest' : '') }, h('b', { texto: nombre }), h('span', { texto: '·' }), h('span', { texto: U.mayus(U.fechaBanda(k)) })));
          der.classList.add('una');
          tabla.appendChild(der);
          if (grupo && k === hoy && n < 2) { tabla.classList.add('arriba'); grupo.appendChild(tabla); tabla = h('div', { clase: claseTabla + ' abajo' + (OTROS_SUAVES ? ' suave' : '') }); }
        } else tabla.appendChild(h('div', { clase: 'ctab-f' }, izq, der));
      }
      if (grupo) { grupo.appendChild(tabla); cuerpo.appendChild(grupo); } else cuerpo.appendChild(tabla);
      desdeProx = CU.sumar(inicio, 3);
      }
    } else {
    cuerpo.appendChild(tarjetaDia('Hoy', hoy, hoyTs, false));
    cuerpo.appendChild(tarjetaDia('Mañana', manana, delDia(datos, manana), true));
    if (PASADO_MANANA) cuerpo.appendChild(tarjetaDia('Pasado mañana', CU.sumar(hoy, 2), delDia(datos, CU.sumar(hoy, 2)), true));
    }

    // ---- PRÓXIMOS DÍAS: todos los que hay en el cuadrante, desde pasado mañana hasta el último día con algo suyo ----
    var desde = desdeProx || CU.sumar(hoy, PASADO_MANANA ? 3 : 2), hasta = FIN_PUBLICADO ? CU.sumar(desde, -1) : desde;
    (datos.turnos || []).forEach(function (t) { if (t.fecha > hasta) hasta = t.fecha; });
    (datos.ausencias || []).forEach(function (a) { var fin = a.hasta > CU.sumar(hoy, 30) ? CU.sumar(hoy, 30) : a.hasta; if (fin > hasta) hasta = fin; });
    if (!FIN_PUBLICADO && hasta < CU.sumar(hoy, 8)) hasta = CU.sumar(hoy, 8);
    var fechas = U.deClave(desde).getMonth() === U.deClave(hasta).getMonth()
      ? U.deClave(desde).getDate() + ' al ' + U.diaMesC(hasta) : U.diaMesC(desde) + ' al ' + U.diaMesC(hasta);
    var lista = h('div', { clase: 'lista' });
    for (var k = desde; k <= hasta; k = CU.sumar(k, 1)) {
      // Cada lunes (salvo el primero), una línea con la semana, para no perderse en la lista.
      if (k !== desde && U.deClave(k).getDay() === 1) {
        var dom = CU.sumar(k, 6);
        var fin = dom > hasta ? hasta : dom;
        var ini = U.deClave(k).getMonth() === U.deClave(fin).getMonth() ? String(U.deClave(k).getDate()) : U.diaMesC(k);
        lista.appendChild(h('div', { clase: 'semana-sep', texto: 'Semana del ' + ini + ' al ' + U.diaMesC(fin) }));
      }
      var ts = delDia(datos, k);
      var dia = h('div', { clase: 'd' }, CONSERJE_SIMPLE && DIA_COMPLETO ? h('span', { texto: U.mayus(U.diaNombre(k)) }) : U.diaCorto(k) + ' ', h('b', { texto: String(U.deClave(k).getDate()) }));
      if (ts.length) ts.forEach(function (t, i) {
        lista.appendChild(h('div', { clase: 'fila' + (cambiados[k] ? ' cambiado' : '') }, i ? h('div', { clase: 'd' }) : dia,
          h('div', { clase: 'c' }, t.comunidad, U.noche(t.fecha, t.desde) ? h('small', { clase: 'noche-t', texto: U.noche(t.fecha, t.desde) }) : null), h('div', { clase: 'h', texto: t.desde + (SIN_DIRECCION ? ' a ' : ' – ') + t.hasta })));
      });
      else {
        var a = ausenciaDe(datos, k);
        lista.appendChild(h('div', { clase: 'fila' + (cambiados[k] ? ' cambiado' : '') }, dia, h('div', { clase: 'c' }),
          h('div', { clase: 'h' }, h('span', { clase: 'pill ' + (a ? 'av' : falta(datos, k) ? 'g' : 'ok'), texto: a ? MOTIVO[a.motivo] || 'Ausencia' : falta(datos, k) ? FALTAN : 'Día libre' }))));
      }
    }
    // v0.60: la lista llega hasta el último día publicado y lo dice, para que nadie piense que después no trabaja.
    // Si lo cargado llega al tope (30 días), los demás días los verá cuando se acerquen.
    var ultimo = hasta >= CU.sumar(hoy, 30), sinMas = desde > hasta && falta(datos, desde);
    if (FIN_PUBLICADO) lista.appendChild(h('p', { clase: 'cons-fin-pub', id: 'cons-fin-pub', texto: ultimo
      ? 'Los días siguientes los verá aquí cuando se acerque la fecha.'
      : sinMas ? FALTAN + ' de los días siguientes. ' + FALTAN_TXT
      : 'Hasta aquí está publicado. Cuando su encargado publique más días, los verá aquí.' }));
    var vacia = FIN_PUBLICADO && desde > hasta;
    var caja = h('div', { clase: (CONSERJE_TABLA ? 'ctab-prox' : 'card') + ' caja', id: 'cons-proximos' }, vacia ? null : banda('banda', 'Próximos días', fechas), lista);
    if (!PROXIMOS_PLEGADO) cuerpo.appendChild(caja);
    else {
      var txt = h('b'), sub = h('small', { texto: 'Hasta el ' + U.fechaLarga(hasta).replace(/^[^ ]+ /, '') });
      var btn = h('button', { type: 'button', clase: 'cons-ver' + (CONSERJE_TABLA ? ' recto' : ''), id: 'cons-ver' }, h('span', {}, txt, sub), h('i', { 'aria-hidden': 'true' }, ic('der', 24)));
      var poner = function () {
        caja.hidden = !proxAbierto;
        btn.classList.toggle('abierto', proxAbierto);
        btn.setAttribute('aria-expanded', proxAbierto ? 'true' : 'false');
        txt.textContent = CONSERJE_SIMPLE ? (proxAbierto ? 'Ver menos días' : 'Ver más días') : proxAbierto ? 'Ocultar mis próximos turnos' : 'Ver mis próximos turnos';
        sub.hidden = proxAbierto || !PROX_HASTA;
      };
      // v0.45 · «Atrás» del móvil vuelve a plegar «Mis próximos turnos» (después, sale de la app).
      btn.onclick = function () {
        proxAbierto = !proxAbierto; poner();
        if (U.atrasAbrir) {
          if (proxAbierto) proxAtras = U.atrasAbrir(function () { proxAtras = null; proxAbierto = false; if (proxPoner) { proxPoner(); window.scrollTo({ top: 0, behavior: 'smooth' }); } });
          else if (proxAtras != null) { U.atrasQuitar(proxAtras); proxAtras = null; }
        }
        if (proxAbierto && caja.scrollIntoView) caja.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      poner(); proxPoner = poner;
      cuerpo.appendChild(btn);
      cuerpo.appendChild(caja);
    }
    // v0.20.2 (Carlos: «debajo de ver mis próximos turnos, quita el resto. Solo pon una línea gris claro… al final de la
    // pantalla»): sin el aviso ni la versión, solo una línea fina. En false, como antes.
    if (CONSERJE_SIMPLE) { vigilarHoras(cont); return; }
    if (PIE_SOLO_LINEA) { cuerpo.appendChild(h('div', { clase: 'cons-fin', 'aria-hidden': 'true' })); return; }
    cuerpo.appendChild(h('p', { clase: 'aviso-pie', texto: 'Si su encargado cambia algo, lo verá aquí.' }));
    cuerpo.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));   // v0.10.16: la versión, al final
  }
  var PIE_SOLO_LINEA = true;
  // v0.20.3 (Carlos: «el día libre dejarlo del mismo grosor de todos los días… y abajo una frase… que le agradezca al
  // empleado»; «con la frase solo en el primer día libre»). En false, como antes.
  var LIBRE_ALTO = true, LIBRE_GRACIAS = true, LIBRE_FRASE = 'Gracias por su trabajo. Disfrute de su descanso.';

  // Demostración: los turnos de Luis Moreno en el cuadrante de ejemplo.
  function ejemplo(ahora) {
    var c = raiz.TurnosDatos.crearCuadranteEjemplo(ahora || new Date());
    var com = {};
    c.comunidades.forEach(function (x) { com[x.id] = x; });
    var quien = 'luis';
    return {
      persona: 'Luis Moreno', demo: true,
      franjas: null,
      turnos: c.turnos.filter(function (t) { return t.trabajador === quien; }).map(function (t) {
        var x = com[t.comunidad];
        return { fecha: t.fecha, franja: t.franja, comunidad: x.nombre, direccion: x.direccion ? U.mayus(x.direccion) + ', Sevilla' : null, lat: null, lng: null };
      }),
      ausencias: c.ausencias.filter(function (a) { return a.trabajador === quien; }).map(function (a) { return { motivo: a.tipo, desde: a.desde, hasta: a.hasta }; })
    };
  }

  var api = raiz.TurnosConserje = { preguntas: preguntas, olvidarPreguntas: function () { pregs = []; pregFin = null; pregEst = {}; }, alContestar: null, pintar: pintar, ejemplo: ejemplo, foto: foto, cambios: cambios, avisoCambio: AVISO_CAMBIO };
})(this);
