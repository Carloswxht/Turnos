/* Turnos · tablero en directo, para enseñar el servicio a un cliente (v0.94).
   Carlos, 30 dic: «una tabla gráfica, un tablero donde estén los turnos de cada comunidad y cuando el conserje fiche se ponga
   un bombillito verde». Por ahora es una DEMOSTRACIÓN: comunidades, nombres y fichajes inventados, con el logo y el color de la
   empresa; no lee ni guarda nada. Las luces de verdad, cuando Turnos se una con Fichaje. */
(function (raiz) {
  'use strict';
  var U = raiz.TurnosUI, h = U.h;
  // [comunidad, turnos [de, a, quién], minuto del día en que ficha el de las 7:00]
  var DEMO = [
    ['Residencial Los Olivos', [[23, 7, 'Rosa'], [7, 15, 'Ana'], [15, 23, 'Luis']], 414],
    ['Edificio Sur', [[7, 19, 'Pedro'], [19, 23, 'Marta']], 416],
    ['Jardines del Río', [[7, 15, 'Elena'], [15, 23, 'Diego']], 417],
    ['Torre Norte', [[23, 7, 'Juan'], [7, 15, 'Carmen'], [15, 23, 'Raúl']], 418],
    ['Las Palmeras', [[7, 15, 'Iván'], [15, 22, 'Sofía']], 419],
    ['Plaza Mayor', [[7, 15, 'Lucía'], [15, 23, 'Tomás']], 420]];
  var EMPIEZA = 412, ACABA = 424, RITMO = 1700;   // de 6:52 a 7:04, un minuto cada 1,7 s
  function hora(m) { return Math.floor(m / 60) + ':' + ('0' + m % 60).slice(-2); }
  function tramo(t) { return 'de ' + t[0] + ':00 a ' + t[1] + ':00'; }

  function abrir(marca) {
    if (document.getElementById('tablero')) return;
    marca = marca || {};
    var min, reloj = null, idA = null, antes = document.activeElement;
    var avatar = h('div', { clase: 'tb-logo', 'aria-hidden': 'true' });
    var elHora = h('div', { clase: 'tb-hora' }), elNum = h('b'), elTxt = h('p'), elSub = h('small'), elUlt = h('div', { clase: 'tb-ult', 'aria-live': 'polite' });
    var rejilla = h('div', { clase: 'tb-rejilla' });

    var fichas = DEMO.map(function (d) {
      var f = { nombre: d[0], dia: d[1].filter(function (t) { return t[0] === 7; })[0], noche: d[1].filter(function (t) { return t[0] === 23; })[0], a: d[2], fichado: null, trozos: [] };
      f.quien = h('span'); f.estado = h('div', { clase: 'tb-est' }); f.ahora = h('i', { clase: 'tb-ahora' });
      var luz = h('i', { clase: 'tb-luz' });
      luz.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#06331C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.4 5.9 10 11 4.4"/></svg>';
      var barra = h('div', { clase: 'tb-barra', 'aria-hidden': 'true' });
      d[1].forEach(function (t) {
        (t[0] > t[1] ? [[0, t[1]], [t[0], 24]] : [[t[0], t[1]]]).forEach(function (p) {
          var s = h('i', { clase: 'tb-trozo' }); s.style.left = 'calc(' + p[0] / 24 * 100 + '% + 1px)'; s.style.width = 'calc(' + (p[1] - p[0]) / 24 * 100 + '% - 2px)';
          barra.appendChild(s); if (p[0] !== 23) f.trozos.push([t, s]);
        });
      });
      barra.appendChild(f.ahora);
      f.el = h('button', { type: 'button', clase: 'tb-com', onclick: function () { if (f.fichado == null) { fichar(f); pintar(); } } },
        h('div', { clase: 'tb-arriba' }, luz, h('div', { clase: 'tb-nom' }, h('b', { texto: d[0] }), f.quien), f.estado), barra,
        h('div', { clase: 'tb-horas', 'aria-hidden': 'true' }, ['0:00', '6:00', '12:00', '18:00', '24:00'].map(function (x) { return h('span', { texto: x }); })));
      f.el.addEventListener('animationend', function (e) { if (e.animationName === 'tb-onda') f.el.classList.remove('ya'); });
      rejilla.appendChild(f.el);
      return f;
    });

    function fichar(f) {
      f.fichado = min;
      elUlt.innerHTML = ''; [h('b', { texto: f.dia[2] }), ' acaba de fichar en ', h('b', { texto: f.nombre }), ' · ' + hora(min)].forEach(function (x) { elUlt.append(x); });
      f.el.classList.remove('ya'); void f.el.offsetWidth; f.el.classList.add('ya');
    }
    function pintar() {
      var n = 0;
      fichas.forEach(function (f) {
        var t = f.fichado != null ? f.dia : f.noche || null;   // el de noche sigue hasta que llega el relevo
        if (t) n++;
        f.el.classList.toggle('on', !!t);
        f.quien.textContent = t ? t[2] + ' · ' + tramo(t) : f.dia[2] + ' · empieza a las 7:00';
        f.estado.textContent = t ? 'En su puesto desde ' + (f.fichado != null ? 'las ' + hora(f.fichado) : 'anoche') : 'Próximo turno';
        f.trozos.forEach(function (x) { x[1].classList.toggle('act', x[0] === t); });
        f.ahora.style.left = min / 1440 * 100 + '%';
      });
      elHora.textContent = hora(min); elNum.textContent = n;
      elTxt.firstChild.data = n === fichas.length ? 'Todas las comunidades, con su conserje' : 'comunidades con su conserje ahora';
      elSub.textContent = n === fichas.length ? 'Confirmado por ellos mismos al fichar' : 'Se encienden solas cuando el conserje ficha';
    }
    function parar() { clearInterval(reloj); reloj = null; }
    function empezar() {
      parar(); min = EMPIEZA; elUlt.textContent = 'Esperando el relevo de las 7:00';
      fichas.forEach(function (f) { f.fichado = null; f.el.classList.remove('ya'); }); pintar();
      reloj = setInterval(function () {
        min++; fichas.forEach(function (f) { if (f.fichado == null && min >= f.a) fichar(f); }); pintar();
        if (min >= ACABA) parar();
      }, RITMO);
    }
    function tecla(e) { if (e.key === 'Escape') cerrar(); }
    function cerrar() {
      parar(); capa.remove(); document.body.classList.remove('sin-scroll'); document.removeEventListener('keydown', tecla);
      if (idA != null) U.atrasQuitar(idA); idA = null;
      if (antes && antes.focus && document.contains(antes)) antes.focus({ preventScroll: true });
    }

    elTxt.append('', elSub);
    if (!elTxt.firstChild || elTxt.firstChild.nodeType !== 3) elTxt.insertBefore(document.createTextNode(''), elTxt.firstChild);
    var x = h('button', { type: 'button', clase: 'tb-x', id: 'tb-cerrar', 'aria-label': 'Cerrar el tablero', onclick: cerrar }, '×');
    // «ct-pantalla»: con el tablero abierto, ni la app se recarga sola ni sale el aviso de instalar.
    var capa = h('div', { clase: 'tb ct-pantalla', id: 'tablero', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tablero en directo, demostración' },
      h('div', { clase: 'tb-dentro' },
        h('div', { clase: 'tb-cab' }, avatar, h('div', { clase: 'tb-emp' }, h('b', { texto: marca.nombre || 'Turnos' }), h('span', { texto: U.fechaLarga(U.hoy()) })), elHora, x),
        h('div', { clase: 'tb-res' }, h('div', { clase: 'tb-num' }, elNum, h('i', { texto: '/' + fichas.length })), elTxt),
        rejilla,
        h('div', { clase: 'tb-pie' }, elUlt, h('button', { type: 'button', id: 'tb-repetir', onclick: empezar }, 'Repetir')),
        h('p', { clase: 'tb-demo', texto: 'Demostración: comunidades, nombres y fichajes inventados' })));
    if (raiz.TurnosMarca) raiz.TurnosMarca.aplicar(marca, { avatar: avatar });
    document.body.appendChild(capa); document.body.classList.add('sin-scroll'); document.addEventListener('keydown', tecla);
    if (U.atrasAbrir) idA = U.atrasAbrir(function () { idA = null; cerrar(); });
    empezar(); x.focus({ preventScroll: true });
  }
  raiz.TurnosTablero = { abrir: abrir };
})(this);
