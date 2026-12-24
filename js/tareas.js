/* Turnos v0.43 · Tareas que el dueño apunta a una persona de su equipo («Su equipo», paso 2).
   Carlos, 24 dic 2026: «María, pendiente de cubrir tales plazas… Mari Carmen, pendiente de subir datos del último mes»;
   «Sí, hazlo». El dueño las apunta desde «Su equipo»; quien las recibe (Administración, Encargado, Contabilidad) las ve
   en su app con un botón grande «Hecha». Aquí solo se pinta: quién puede qué lo decide la base (tareas_turnos,
   guardar_tarea_turnos, cerrar_tarea_turnos). */
(function (raiz) {
  'use strict';
  var U = raiz.TurnosUI, B = raiz.TurnosBase, h = U.h, ic = U.ic;

  function sumar(k, n) { var d = U.deClave(k); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function vencida(t) { return t.estado === 'abierta' && !!t.para && t.para < U.hoy(); }
  // «Para hoy», «Para mañana», «Para el lunes 28 de diciembre», «Era para el lunes 21 de diciembre».
  function cuando(t) {
    if (!t.para) return 'Sin fecha';
    var hoy = U.hoy();
    if (t.para === hoy) return 'Para hoy';
    if (t.para === sumar(hoy, 1)) return 'Para mañana';
    return (t.para < hoy && t.estado === 'abierta' ? 'Era para el ' : 'Para el ') + U.fechaLarga(t.para);
  }
  function horaHecha(t) {
    if (!t.cerrado_en) return '';
    var d = new Date(t.cerrado_en), k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    var hh = d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2), hoy = U.hoy();
    return (k === hoy ? 'hoy' : k === sumar(hoy, -1) ? 'ayer' : U.fechaLarga(k)) + ', ' + hh;
  }
  function leer() { return B.llamar('tareas_turnos'); }
  function cerrar(t, estado) { return B.llamar('cerrar_tarea_turnos', { p_id: t.id, p_estado: estado }); }

  // Una tarea de quien la recibe: el texto grande, cuándo, y a la derecha el botón «Hecha» (o «Deshacer» si ya está).
  function fila(t, alCambiar) {
    var hecha = t.estado === 'hecha';
    var boton = h('button', { type: 'button', clase: 'tr-btn' + (hecha ? ' des' : ''), 'data-tarea': String(t.id),
      'aria-label': hecha ? 'Volver a abrir la tarea' : 'Marcar como hecha',
      onclick: function () {
        boton.disabled = true;
        cerrar(t, hecha ? 'abierta' : 'hecha').then(function () {
          U.avisar(hecha ? 'Tarea abierta otra vez.' : 'Hecha. El dueño ya lo ve.');
          alCambiar();
        }, function (e) { boton.disabled = false; U.avisar(B.mensaje(e)); });
      } }, hecha ? 'Deshacer' : h('span', {}, ic('check', 18), ' Hecha'));
    return h('div', { clase: 'tr-fila' + (hecha ? ' hecha' : vencida(t) ? ' vence' : ''), id: 'tr-' + t.id },
      h('div', { clase: 'tr-txt' }, h('b', { texto: t.texto }),
        h('small', { texto: hecha ? 'Hecha ' + horaHecha(t) : cuando(t) })), boton);
  }

  // El bloque «Tareas del dueño» dentro de una pantalla. Si no tiene ninguna, no sale nada (salvo con o.siempre).
  // Devuelve la promesa de la lectura.
  function bloque(cont, o) {
    o = o || {};
    var caja = h('div', { clase: 'tr-bloque', id: o.id || 'tr-bloque', hidden: true });
    cont.appendChild(caja);
    function pintar(lista) {
      caja.innerHTML = '';
      var mias = (lista || []).filter(function (t) { return t.mia; });
      var abiertas = mias.filter(function (t) { return t.estado === 'abierta'; });
      if (!mias.length && !o.siempre) { caja.hidden = true; return; }
      caja.hidden = false;
      caja.appendChild(h('div', { clase: 'tr-cab' }, o.sinTitulo ? h('span') : h('h2', { texto: o.titulo || 'Tareas del dueño' }),
        h('span', { clase: 'tr-n' + (abiertas.length ? '' : ' ok'), texto: abiertas.length ? (abiertas.length === 1 ? '1 por hacer' : abiertas.length + ' por hacer') : 'Al día' })));
      if (!mias.length) caja.appendChild(h('p', { clase: 'tr-vacio', texto: 'No tiene tareas. Cuando el dueño le apunte una, la verá aquí.' }));
      mias.forEach(function (t) { caja.appendChild(fila(t, recargar)); });
    }
    function recargar() { return leer().then(pintar, function () { if (o.siempre) { caja.hidden = false; caja.innerHTML = ''; caja.appendChild(h('p', { clase: 'tr-vacio', texto: 'Ahora no puedo leer sus tareas. Compruebe que el móvil tiene internet.' })); } }); }
    return recargar();
  }

  raiz.TurnosTareas = { leer: leer, cerrar: cerrar, bloque: bloque, cuando: cuando, vencida: vencida, horaHecha: horaHecha };
})(this);
