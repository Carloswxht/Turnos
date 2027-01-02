/* Turnos · gestión para el dueño y la administración (v0.9): pestañas Preguntar, Semana, Horario, Cambios y
   Clientes; en el círculo de arriba, Equipo (solo quien gestiona el equipo), Personas, Aspecto (solo el dueño) y Salir.
   Todo pasa por las funciones *_turnos de la base; aquí no se decide quién puede qué. */
(function (raiz) {
  'use strict';
  var B = raiz.TurnosBase, CU = raiz.TurnosCuadrante, M = raiz.TurnosMarca, U = raiz.TurnosUI;
  var h = U.h, ic = U.ic, campo = U.campo, entrada = U.entrada, selector = U.selector;
  var $ = function (id) { return document.getElementById(id); };
  var vista = $('vista');
  // v0.65.1: avisa de que el deslizamiento lo hace la app (no encoge el título; ver js/app.js).
  var desliza = function () { if (window.TURNOS_DESLIZA_APP) window.TURNOS_DESLIZA_APP(); };

  var DIAS_L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  var FRANJAS = [['manana', 'Mañana'], ['tarde', 'Tarde'], ['noche', 'Noche']];
  var FR_MIN = { manana: 'mañana', tarde: 'tarde', noche: 'noche' };
  var MOTIVO = { vacaciones: ['Vacaciones', 'av'], permiso: ['Permiso', 'av'], ausencia: ['Ausencia', 'mal'] };
  // Clases de novedad (v0.12): nombre, color y ayuda. «Baja» nunca lleva la enfermedad ni el diagnóstico.
  var NOV = { vacaciones: ['Vacaciones', 'av', 'Sus días de vacaciones'], baja: ['Baja', 'mal', 'Enfermedad o accidente (sin poner el motivo)'],
    permiso: ['Permiso', 'm', 'Boda, nacimiento, mudanza, un familiar…'], asuntos_propios: ['Asuntos propios', 'm', 'Días de libre disposición'],
    formacion: ['Formación', 'ok', 'Un curso o una formación'], otra: ['Otra ausencia', 'g', 'Cualquier otro motivo'] };
  var NOV_ORDEN = ['vacaciones', 'baja', 'permiso', 'asuntos_propios', 'formacion', 'otra'];
  // v0.54 (Carlos, 25 dic: tras ver qué novedades van a la gestoría por ley, «Sí, hazlo»): «Permiso sin sueldo» y
  // «Falta sin justificar», que cambian la nómina. En la base son un permiso y otra ausencia con su matiz
  // (matices_turnos, solo quien cambia el cuadrante). En false, como la v0.53.
  var NOVEDAD_GESTORIA = true, matices = {};
  if (NOVEDAD_GESTORIA) {
    NOV.permiso_sin_sueldo = ['Permiso sin sueldo', 'm', 'Días sin cobrar, pedidos por la persona'];
    NOV.falta = ['Falta sin justificar', 'mal', 'No vino y no lo justificó'];
    NOV_ORDEN = ['vacaciones', 'baja', 'permiso', 'permiso_sin_sueldo', 'asuntos_propios', 'formacion', 'falta', 'otra'];
  }
  function novDe(c) {
    var m = NOVEDAD_GESTORIA && c && c.id != null ? matices[c.id] : null;
    if (m === 'sin_sueldo') return 'permiso_sin_sueldo';
    if (m === 'injustificada') return 'falta';
    var n = c.novedad || c.motivo; return NOV[n] ? n : 'otra';
  }
  var PERMISOS = { preguntar: 'Preguntar por voz', ver_cuadrante: 'Ver el cuadrante', editar_cuadrante: 'Cambiar el cuadrante',
    gestionar_equipo: 'Gestionar el equipo', mis_turnos: 'Ver solo sus turnos' };
  var COLORES = [['#1F4E99', 'Azul'], ['#0E3A5F', 'Azul marino'], ['#1E7B4F', 'Verde'], ['#0F6B6B', 'Verde azulado'], ['#8A1C2B', 'Granate'],
    ['#7A4A1E', 'Marrón'], ['#4B3B8F', 'Morado'], ['#3D4A5C', 'Pizarra'], ['#15171A', 'Negro']];

  var ctx = null, yo = null, datos = null, pestana = 'semana', lunes = null, diaSel = null, comSel = null, verPasados = false;
  var mesSel = null, pedir = null;   // Cuadrante: el mes que se ve (AAAA-MM-01) y el rango que se pide a la base

  function puede(p) { return ctx.puede(p); }
  function veCuadrante() { return puede('ver_cuadrante') || puede('editar_cuadrante'); }
  function porId(lista, id) { for (var i = 0; i < (lista || []).length; i++) if (String(lista[i].id) === String(id)) return lista[i]; return null; }
  function nombreCom(id) { var c = porId(datos.comunidades, id); return c ? c.nombre : '—'; }
  function nombreTra(id) { var t = porId(datos.trabajadores, id); return t ? t.nombre : '—'; }
  function F() { return CU.franjas(datos && datos.franjas); }
  // v0.51 (Carlos, 25 dic: «aplícalo en toda la app»): las horas con «a» («8:00 a 20:00»), no con guion. En false, el guion.
  // v0.53 (Carlos, 25 dic: «quita quién lo hace; suelen trabajar aquí a la derecha, otros libres a la derecha»): en «Cambiar turno»,
  // sin el título «¿Quién lo hace?» y los nombres de los grupos alineados a la derecha. En false, como la v0.46.
  var SIN_QUIEN_LO_HACE = true;
  var HORAS_CON_A = true, RANGO = HORAS_CON_A ? ' a ' : ' – ';
  function horario(f) { var x = F()[f]; return x.desde + RANGO + x.hasta; }
  function horasT(t) { return t.desde ? t.desde + RANGO + t.hasta : horario(t.franja); }
  function horasCortas(f) { var x = F()[f]; return x.desde.replace(':00', '') + '–' + x.hasta.replace(':00', ''); }
  function lunesDe(k) { return CU.sumar(k, 1 - CU.diaSemana(k)); }
  function activas() { return datos.comunidades.filter(function (c) { return c.activo; }); }
  function pestanaSec(t, sub) { return h('div', { clase: 'tit' }, sub ? h('small', { texto: sub }) : null, h('h1', { texto: t })); }

  // ---------- formulario en la hoja: guarda y enseña el error de la base sin cerrar ----------
  function formulario(campos, textoBoton, alGuardar, extras) {
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    var boton = h('button', { type: 'submit', clase: 'btn', texto: textoBoton });
    var f = h('form', { novalidate: true }, err, campos, boton, extras || null);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true; f.setAttribute('data-guardando', '');
      try { await alGuardar(f); } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; f.parentNode && f.parentNode.parentNode && (f.parentNode.parentNode.scrollTop = 0); }
      boton.disabled = false; f.removeAttribute('data-guardando');
    });
    return U.vigilar(f);   // v0.82: si se sale con algo escrito, pregunta
  }
  function valor(f, n) { var e = f.elements[n]; return e ? e.value.trim() : ''; }
  async function hecho(texto) { U.cerrarHoja(); U.avisar(texto); await recargar(); }
  function confirmar(texto) { return window.confirm(texto); }
  // v0.26.4 (Carlos, 20 dic: «pasa las demás preguntas a la hoja de la app… sí, hazlo»): cada pregunta sale en una hoja
  // propia de la app, corta, con el botón claro («Quitar», «Archivar»…; en rojo si quita algo). En false, la ventana de antes.
  var PREGUNTAS_HOJA = true;
  function preguntar(o, viejo) { return PREGUNTAS_HOJA ? U.preguntar(o) : Promise.resolve(confirmar(viejo)); }

  // v0.20.8 · Al salir de la app y volver, sigue donde estaba (Carlos: «cuando salga de la app y vuelva a ingresar
  // ponlo donde estaba»): si el móvil cierra la página o la app se actualiza sola, se guarda la sección, la comunidad,
  // el mes y por dónde iba la lista, y al volver a abrir (hasta 12 horas después) se pone igual. En false, abre en Inicio.
  var VOLVER_DONDE_ESTABA = true, scrollGuardado = null, yaVolvio = false;
  var VOLVER_POSICION_CORTA = true;   // v0.65: en false, el mes y la posición se recuerdan 12 h, como la v0.20.8
  var SITIOS_VOLVER = ['menu', 'cuadrante', 'novedades', 'personas', 'clientes', 'semana', 'cambios', 'horario'];
  function claveDonde() { return 'turnos-donde-' + ((yo && (yo.usuario_id || yo.id || yo.correo)) || ''); }
  function guardarDonde() {
    if (!VOLVER_DONDE_ESTABA || !datos || !ctx || verComoActivo()) return;
    try {
      var lista = document.querySelector('#vista .mesl, #vista .hoyl-turnos');
      localStorage.setItem(claveDonde(), JSON.stringify({ p: pestana, s: seccion, c: comSel, m: mesSel, y: window.scrollY || 0,
        l: lista ? lista.scrollTop : 0, t: Date.now() }));
    } catch (e) {}
  }
  function verComoActivo() { return !!(ctx && ctx.viendoComo && ctx.viendoComo()); }
  function volverDondeEstaba() {
    if (!VOLVER_DONDE_ESTABA || yaVolvio || !veCuadrante()) return;
    yaVolvio = true;
    try {
      var g = JSON.parse(localStorage.getItem(claveDonde()) || 'null');
      if (!g || Date.now() - g.t > 12 * 3600 * 1000 || SITIOS_VOLVER.indexOf(g.p) < 0) return;
      pestana = g.p; seccion = g.s || null; comSel = g.c || null;
      // v0.65 (fallo: abría el mes en el día 1 si se dejó la lista arriba): el mes y por dónde iba solo si vuelve en menos
      // de 30 min y el mismo día; si no, el mes de hoy abierto en hoy.
      var reciente = !VOLVER_POSICION_CORTA || (Date.now() - g.t <= 30 * 60 * 1000 && new Date(g.t).toDateString() === new Date().toDateString());
      if (!reciente) return;
      if (/^\d{4}-\d{2}-01$/.test(g.m || '')) mesSel = g.m;
      scrollGuardado = { y: g.y || 0, l: g.l || 0 };
    } catch (e) {}
  }
  function ponerScrollGuardado() {
    if (!scrollGuardado) return;
    var sg = scrollGuardado; scrollGuardado = null;
    setTimeout(function () {
      var lista = document.querySelector('#vista .mesl, #vista .hoyl-turnos');
      if (lista) { desliza(); lista.scrollTop = sg.l; }
      window.scrollTo(0, sg.y);
    }, 60);
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') guardarDonde(); });
  window.addEventListener('pagehide', guardarDonde);

  // ---------- arranque ----------
  function iniciar(c) {
    ctx = c; yo = c.yo;
    lunes = lunesDe(U.hoy()); diaSel = U.hoy();
    pestana = veCuadrante() ? (TRES_PESTANAS ? 'cuadrante' : 'semana') : (puede('gestionar_equipo') ? 'equipo' : 'preguntar');
    if (INICIO_ABAJO && ABRE_EN_INICIO && veCuadrante()) pestana = 'menu';
    volverDondeEstaba();
    pilaInicial();
    pintarTabs();
    if (pestana === 'equipo') { datos = { comunidades: [], trabajadores: [], fijos: [], cambios: [] }; ir('equipo'); return; }
    recargar();
  }

  function pintarTabs() {
    var t = [];
    if (PESTANA_PREGUNTAR && puede('preguntar')) t.push(['preguntar', 'Preguntar', 'mic']);
    if (veCuadrante() && TRES_PESTANAS) t.push(['cuadrante', 'Turnos', 'cal'], NOVEDADES ? ['novedades', 'Novedades', 'alerta'] : null, ['personas', 'Personas', 'user'], ['clientes', 'Comunidades', 'edif']);
    else if (veCuadrante()) t.push(['semana', SEMANA_COMPLETA ? 'Semana' : 'Hoy', 'cal'], ['cuadrante', 'Cuadrante', 'grid'], ['cambios', 'Cambios', 'camb'], ['clientes', 'Clientes', 'edif']);
    t = t.filter(Boolean);
    if (INICIO_ABAJO && !PESTANAS_ABAJO && veCuadrante()) {
      t = [['menu', 'Inicio', 'casa']];
      // v0.15: dentro de Turnos, la misma barra con «Inicio» primero y las opciones de Turnos.
      // v0.15.1: y lo mismo en las demás tarjetas, cada una con lo suyo primero y lo que va con ella.
      var B_MES = ['cuadrante', 'Mes', 'cal'], B_NOV = NOVEDADES ? ['novedades', 'Novedades', 'alerta', NOVEDADES_ARRIBA && DESPLEGABLE_ARRIBA ? panelNovedades : null] : null,
        B_PER = ['personas', 'Personas', 'user'], B_COM = ['clientes', 'Comunidades', 'edif'];
      // v0.15.2: en Turnos, «Comunidad» y «Mes» abren una lista para elegir (sin la barra gris de la derecha).
      var B_ECOM = ['elegir-com', 'Comunidad', 'edif', elegirComunidad], B_EMES = ['elegir-mes', 'Mes', 'cal', elegirMes];
      // v0.33: con los filtros arriba, la barra de abajo solo lleva adónde ir (igual en todas las secciones).
      var NAV = [['cuadrante', 'Turnos', 'cal', function () { seccion = 'turnos'; ir('cuadrante'); }], B_NOV,
        datosUno() ? ['personas', 'Datos', 'grid', function () { seccion = 'personas'; ir(datosPest); }] : ['personas', 'Personas', 'user', function () { seccion = 'personas'; ir('personas'); }],
        inicioDueno() && HORAS_DUENO ? ['horas', 'Informes', 'inf', function () { seccion = 'horas'; if (informesBarra()) { infTipo = 'resumen'; infCom = null; horasMesSel = null; } ir('horas'); }] : null];
      var SECCIONES = { turnos: mesAbajo(true) ? (MES_ANTES_COMUNIDAD ? [B_EMES, B_ECOM, B_NOV] : [B_ECOM, B_EMES, B_NOV]) : [B_MES, B_NOV, B_COM], novedades: [B_NOV, B_PER, B_MES], personas: [B_PER, B_NOV, B_COM], clientes: [B_COM, B_MES, B_PER] };
      // v0.32: en «Informes del mes», «Informes · Mes · Comunidad» (la comunidad, apagada en los informes de toda la empresa).
      if (informesBarra()) SECCIONES.horas = [['inf-tipo', 'Informes', 'inf', elegirInforme], ['inf-mes', 'Mes', 'cal', elegirMesInforme],
        ['inf-com', 'Comunidad', 'edif', elegirComInforme, !INF_TIPOS[infTipo][3]]];
      if (filtrosArriba()) { if (barraUnica() || (pestana !== 'menu' && seccion)) t = t.concat(NAV); }
      else if (BARRA_SECCION && TRES_PESTANAS && pestana !== 'menu' && SECCIONES[seccion] && (seccion === 'turnos' || BARRA_TODAS))
        t = t.concat(SECCIONES[seccion]);
      t = t.filter(Boolean);
    }
    var nav = $('tabs'); nav.innerHTML = '';
    nav.classList.toggle('solo-inicio', t.length === 1);
    nav.classList.toggle('barra-marca', INICIO_ABAJO && !PESTANAS_ABAJO && t[0] && t[0][0] === 'menu');
    if (!(t[0] && t[0][0] === 'menu') && (t.length < 2 || !PESTANAS_ABAJO)) { nav.hidden = true; document.body.classList.remove('con-tabs'); return; }
    t.forEach(function (x) {
      var b = h('button', { type: 'button', 'data-p': x[0], clase: (tabOn(x[0]) ? 'on' : '') + (x[4] ? ' apagado' : ''), 'aria-disabled': x[4] ? 'true' : null }, h('i', {}, ic(x[2], 23)), x[1]);
      b.addEventListener('click', function () { if (x[3]) x[3](); else ir(x[0]); });
      nav.appendChild(b);
    });
    nav.hidden = false; document.body.classList.add('con-tabs');
  }

  function tabOn(id) {
    // v0.39: con la barra igual en todas, «Inicio» se resalta en Inicio y en lo que se abre desde él (Pendiente, Comunidades…).
    if (id === 'menu' && barraUnica()) return !['cuadrante', 'novedades', 'personas', 'horas'].some(tabOn);
    return id === pestana || (id === 'horas' && pestana === 'horas-persona') || (id === 'personas' && (pestana === 'clientes' || (pestana === 'comunidad' && !fichaDesdeTurnos())) && datosUno()) || (id === 'cuadrante' && fichaDesdeTurnos()) || (id === 'novedades' && pestana === 'nueva-novedad') || (id === 'cuadrante' && pestana === 'horario') || (TRES_PESTANAS && pestana === 'cambios' && id === (NOVEDADES ? 'novedades' : 'personas'))
      || (id === 'elegir-mes' && (pestana === 'cuadrante' || pestana === 'horario')) || (id === 'inf-tipo' && pestana === 'horas');
  }
  // v0.33 (Carlos, 21 dic: «que se toque esa franja y pueda cambiar la comunidad… el mes»; «Hazlo así»): la comunidad
  // y el mes se eligen arriba, en la franja de color, tocando su nombre (con una flechita); la lista sube desde abajo
  // como antes. La barra de abajo solo lleva adónde ir: Inicio · Turnos · Novedades · Personas · Informes (el dueño).
  // En Informes, igual: comunidad, mes y tipo de informe arriba. En false, «Mes · Comunidad» en la barra (v0.32).
  var FILTROS_ARRIBA = true;
  // v0.39 (Carlos, 23 dic: «la casita en unos lados es más grande, en otros más pequeña… ¿no es mejor unificarlo?»; «Sí, hazlo»):
  // la misma barra de abajo en todas las pantallas, también en Inicio (antes, solo la casita); la elegida, oscura con su rayita.
  // En false, en Inicio solo la casita, como desde la v0.15.
  var BARRA_UNICA = true;
  // v0.40 (Carlos, 23 dic: «Nómbrala como datos. Y sí, hazla en un solo botón»): Personas y Comunidades en un solo botón
  // «Datos» de la barra, con dos pestañas arriba (Personas | Comunidades), como las de Informes. Se recuerda la última.
  // En false, el botón «Personas» y Comunidades solo desde Inicio.
  var DATOS_UN_BOTON = true, datosPest = 'personas';
  function datosUno() { return DATOS_UN_BOTON && barraUnica(); }
  function pestanasDatos(c, actual) {
    if (!datosUno()) return;
    datosPest = actual;
    var pest = h('div', { clase: 'inf-pest', id: 'datos-pest', role: 'tablist' }, [['personas', 'Personas'], ['clientes', 'Comunidades']].map(function (x) {
      return h('button', { type: 'button', role: 'tab', 'aria-selected': x[0] === actual ? 'true' : 'false', clase: x[0] === actual ? 'on' : '', 'data-datos-tab': x[0],
        texto: x[1], onclick: function () { if (x[0] === actual) return; seccion = 'personas'; ir(x[0]); } });
    }));
    c.appendChild(FIJOS_SUB ? h('div', { clase: 'fijo-sub', id: 'datos-sub' }, pest) : pest);
  }
  // v0.64 (Carlos, 25 dic: «en datos, comunidades y personas que quedaran fijos… en informes, los informes fijos»): las
  // pestañas de Datos y de Informes (y la comunidad del informe) van en un bloque que se queda pegado bajo el título.
  var FIJOS_SUB = true;
  function barraUnica() { return BARRA_UNICA && filtrosArriba(); }
  function filtrosArriba() { return FILTROS_ARRIBA && !window.TURNOS_FILTROS_ABAJO && MES_ELEGIR_ABAJO && BARRA_SECCION && TRES_PESTANAS && INICIO_ABAJO && !PESTANAS_ABAJO; }
  // v0.65 (Carlos, 26 dic: «quita turnos de siempre en turnos… a cuadrante búscale otro lugar… el encabezado de turnos con el
  // mismo tamaño de todos… quita el resumencito… en los botones pon comunidad y mes»): en Turnos, arriba solo la comunidad y el
  // mes, del mismo tamaño que en las demás pantallas y sin tocar; debajo, dos botones «Comunidad» y «Mes» que abren la lista de
  // siempre; sin la línea «51 turnos · 3 sin cubrir…»; «Cuadrante» pasa al final del panel «Mes». En false, como la v0.64.
  var TURNOS_ELEGIR_FILA = true;
  // v0.88 (Carlos, 29 dic: «No veo dónde está el cuadrante… como en Excel»; «pon el botón Cuadrante»): tercer botón de la fila,
  // que abre el cuadrante del mes y la comunidad elegidos. En false, al final del panel «Mes», como en la v0.65.
  var CUADRANTE_EN_FILA = true;
  function verCuadrante() {
    var com = porId(activas(), comSel), m = mesSel; if (!com || !datos) return;
    var cu = CU.construir(datos, m, finMes(m)), suyos = cu.turnos.filter(function (t) { return t.comunidad === 'c' + com.id && t.id; });
    if (suyos.length) cuadranteTradicional(com, cu, suyos); else U.avisar(nombreMes(m) + ' aún no tiene turnos en ' + com.nombre + '.');
  }
  function filaElegir() { return TURNOS_ELEGIR_FILA && !window.TURNOS_MES_VIEJO && filtrosArriba() && mesAbajo() && esPremium(); }
  function filtroBoton(id, texto, etiqueta, alTocar, clase, apagado) {
    if (apagado) return h('span', { id: id, clase: 'filtro ' + (clase || '') + ' fijo', texto: texto });
    return h('button', { type: 'button', id: id, clase: 'filtro ' + (clase || ''), 'aria-label': etiqueta + ': ' + texto, 'aria-haspopup': 'dialog',
      onclick: function (ev) { ev.stopPropagation(); alTocar(); } }, h('span', { clase: 'filtro-t', texto: texto }), h('i', { clase: 'filtro-ch', 'aria-hidden': 'true' }, ic('abajo', 18)));
  }
  // v0.15.2: ¿el mes se elige desde la barra de abajo (Comunidad · Mes), sin la barra gris de la derecha?
  function mesAbajo(enBarra) {
    return MES_ELEGIR_ABAJO && BARRA_SECCION && TRES_PESTANAS && INICIO_ABAJO && !PESTANAS_ABAJO && seccion === 'turnos' && (enBarra || pestana === 'cuadrante');
  }
  // v0.16 (Carlos, 19 dic: «cuando abras mes y comunidades hazlo más profesional y que se despliegue arriba de la barra,
  // que no la tape»): un panel que sube desde la barra de abajo, que sigue a la vista; se cierra con la X, tocando
  // fuera o tocando otra vez el mismo botón. En false, la hoja de la v0.15.2.
  var dpAtras = null;
  function cerrarDesplegable() {
    var v = document.getElementById('desplegable'); if (!v) return false;
    v.parentNode.removeChild(v);
    if (dpAtras != null) { U.atrasQuitar(dpAtras); dpAtras = null; }
    var nav = $('tabs'); nav.classList.remove('con-desplegable');
    Array.prototype.forEach.call(nav.querySelectorAll('.abierto'), function (b) { b.classList.remove('abierto'); });
    return true;
  }
  function desplegable(id, titulo, filas, extra) {
    var abierto = document.getElementById('desplegable');
    var mismo = abierto && abierto.dataset.de === id;
    cerrarDesplegable(); if (mismo) return;
    var nav = $('tabs'), boton = nav.querySelector('[data-p="' + id + '"]');
    var velo = h('div', { id: 'desplegable', clase: 'dp', 'data-de': id, onclick: function (e) { if (e.target === velo) cerrarDesplegable(); } });
    var caja = h('div', { clase: 'dp-caja', role: 'dialog', 'aria-label': titulo },
      h('div', { clase: 'dp-t' }, h('b', { texto: titulo }), extra || null,
        h('button', { type: 'button', clase: 'dp-x', 'aria-label': 'Cerrar', onclick: cerrarDesplegable }, ic('x', 22))),
      h('div', { clase: 'dp-lista', id: 'elegir-lista' }, filas));
    velo.appendChild(caja);
    velo.style.bottom = (nav && !nav.hidden ? window.innerHeight - nav.getBoundingClientRect().top : 0) + 'px';
    document.body.appendChild(velo);
    nav.classList.add('con-desplegable'); if (boton) boton.classList.add('abierto');
    if (U.atrasAbrir) dpAtras = U.atrasAbrir(function () { dpAtras = null; cerrarDesplegable(); });
    var on = caja.querySelector('.dp-f.on'); if (on) setTimeout(function () { on.scrollIntoView({ block: 'nearest' }); }, 0);
  }
  function filaDp(on, icono, titulo, sub, subRojo, pill, alElegir, attr) {
    return h('button', Object.assign({ type: 'button', clase: 'dp-f f' + (on ? ' on' : ''), onclick: alElegir }, attr || {}),
      h('span', { clase: 'dp-ico' }, ic(icono, 21)),
      h('span', { clase: 'dp-txt' }, h('b', { texto: titulo }), sub ? h('small', { clase: subRojo ? 'rojo' : '', texto: sub }) : null),
      pill ? h('span', { clase: 'dp-pill ' + pill[1], texto: pill[0] }) : null,
      h('span', { clase: 'dp-check', 'aria-hidden': 'true' }, on ? ic('check', 20) : null));
  }
  function faltanTexto(n) { return n === 1 ? 'Falta 1 por cubrir' : 'Faltan ' + n + ' por cubrir'; }
  function elegirComunidad() {
    var coms = activas();
    if (!coms.length) { U.avisar('No hay comunidades activas.'); return; }
    if (!comSel || !porId(coms, comSel)) comSel = coms[0].id;
    var m = mesSel || U.hoy().slice(0, 8) + '01', cu = null;
    try { cu = CU.construir(datos, m, finMes(m)); } catch (e) { B.notar(e); cu = null; }
    var filas = coms.map(function (com) {
      var on = String(com.id) === String(comSel), sub = '', rojo = false;
      if (cu) {
        var ts = cu.turnos.filter(function (t) { return t.comunidad === 'c' + com.id && t.id; });
        var sin = ts.filter(function (t) { return !t.trabajador; }).length;
        sub = !ts.length ? 'Sin turnos en ' + nombreMes(m).toLowerCase() : sin ? faltanTexto(sin) : 'Todo cubierto';
        rojo = !!sin;
      }
      return filaDp(on, 'edif', com.nombre, sub, rojo, null, function () { comSel = com.id; cerrarDesplegable(); ir('cuadrante'); }, { 'data-id': String(com.id) });
    });
    if (!DESPLEGABLE_ARRIBA) { U.abrirHoja('Elija la comunidad', h('div', { clase: 'lst menu elegir', id: 'elegir-lista', style: 'padding:0' }, filas)); return; }
    if (tarjetaLimpia() && pestana === 'cuadrante') {
      var elegida = porId(coms, comSel);
      if (elegida) filas = filas.concat(accionesComunidad(elegida, puede('editar_cuadrante')));
    }
    desplegable('elegir-com', 'Comunidad', filas);
  }
  function elegirMes() {
    var hoy = U.hoy(), mesHoy = hoy.slice(0, 8) + '01', ms = {};
    ms[mesHoy] = true; ms[otroMes(mesHoy, 1)] = true; if (mesSel) ms[mesSel] = true;
    (datos.meses || []).forEach(function (x) { if (x.mes) ms[x.mes.slice(0, 8) + '01'] = true; });
    (datos.dia || []).forEach(function (d) { if (d.fecha) ms[d.fecha.slice(0, 8) + '01'] = true; });
    var actual = mesSel || mesHoy;
    var filas = Object.keys(ms).sort().map(function (m) {
      var fin = finMes(m), on = m === actual;
      var porCom = ENVIO_POR_COMUNIDAD && comSel != null;
      var hay = porCom ? filasMes(m, comSel).length > 0 : (datos.dia || []).some(function (d) { return d.fecha >= m && d.fecha <= fin; });
      var enviado = porCom ? hay && !filasMes(m, comSel).some(function (d) { return d.borrador; }) : (datos.meses || []).some(function (x) { return x.mes === m; });
      var pill = enviado ? ['Enviado', 'ok'] : hay ? ['Borrador', 'av'] : [m < mesHoy ? 'Sin turnos' : 'Sin preparar', 'g'];
      var sub = '', rojo = false;
      if (hay && m >= datos.desde && fin <= datos.hasta) {
        try { var sin = CU.construir(datos, m, fin).turnos.filter(function (t) { return t.id && !t.trabajador && (!porCom || t.comunidad === 'c' + comSel); }).length; sub = sin ? faltanTexto(sin) : 'Todo cubierto'; rojo = !!sin; } catch (e) { B.notar(e); sub = ''; }
      } else if (!hay) sub = m < mesHoy ? '' : 'Aún vacío';
      if (m === mesHoy && !sub) sub = 'Este mes';
      return filaDp(on, 'cal', nombreMes(m), sub, rojo, pill, function () { mesSel = m; cerrarDesplegable(); ir('cuadrante'); }, { 'data-mes': m });
    });
    if (!DESPLEGABLE_ARRIBA) { U.abrirHoja('Elija el mes', h('div', { clase: 'lst menu elegir', id: 'elegir-lista', style: 'padding:0' }, filas)); return; }
    if (filaElegir() && !CUADRANTE_EN_FILA && actual >= datos.desde && finMes(actual) <= datos.hasta) {
      var comC = porId(activas(), comSel);
      if (comC) {
        var cuC = CU.construir(datos, actual, finMes(actual)), delC = cuC.turnos.filter(function (t) { return t.comunidad === 'c' + comC.id && t.id; });
        if (delC.length) filas = filas.concat([h('p', { clase: 'dp-sec', texto: 'Cuadrante' }),
          filaDp(false, 'grid', 'Ver en cuadrante', nombreMes(actual) + ' · ' + comC.nombre, false, null,
            function () { cerrarDesplegable(); cuadranteTradicional(comC, cuC, delC); }, { id: 'dp-cuadrante', 'data-acc': 'cuadrante' })]);
      }
    }
    if (FESTIVOS_TARDE && puede('editar_cuadrante') && filasMes(actual).length && actual >= datos.desde && finMes(actual) <= datos.hasta) {
      var fs = (datos.festivos || []).filter(function (f) { return f.fecha >= actual && f.fecha <= finMes(actual); });
      filas = filas.concat([h('p', { clase: 'dp-sec', texto: 'Festivos' }),
        filaDp(false, 'cal', 'Festivos de ' + mesDe(actual), fs.length ? fs.map(function (f) { return U.diaNombre(f.fecha) + ' ' + U.deClave(f.fecha).getDate(); }).join(', ') : 'Ninguno', false, null,
          function () { cerrarDesplegable(); hojaFestivos(actual); }, { id: 'dp-festivos', 'data-acc': 'festivos' })]);
    }
    desplegable('elegir-mes', 'Mes', filas);
  }

  function panelNovedades() {
    if (!datos || !datos.cambios) { ir('novedades'); return; }
    var hoy = U.hoy(), editar = puede('editar_cuadrante'), todas = novedades();
    function fila(x) {
      var n = NOV[novDe(x)];
      return h('button', { type: 'button', clase: 'dp-f f nov-dp', 'data-id': String(x.id), onclick: function () { cerrarDesplegable(); detalleNovedad(x); } },
        h('span', { clase: 'dp-ico' }, ic('user', 21)),
        h('span', { clase: 'dp-txt' }, h('b', { texto: nombreTra(x.trabajador_id) }), h('small', { texto: textoFechas(x) })),
        h('span', { clase: 'dp-pill ' + n[1], texto: n[0] }));
    }
    if (NOVEDADES_DOS_FILAS) {
      var dos = [];
      if (editar) dos.push(filaDp(false, 'mas', 'Nueva novedad', 'Vacaciones, baja, permiso…', false, null, function () { cerrarDesplegable(); formNovedad(null); }, { id: 'dp-nueva-novedad' }));
      dos.push(filaDp(false, 'reloj', 'Historial de novedades', 'Pendientes y pasadas', false, null, function () { cerrarDesplegable(); ir('novedades'); }, { id: 'historial-novedades' }));
      desplegable('novedades', 'Novedades', dos);
      return;
    }
    var orden = function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : nombreTra(a.trabajador_id).localeCompare(nombreTra(b.trabajador_id)); };
    var ahora = todas.filter(function (x) { return x.desde <= hoy && hoy <= x.hasta; }).sort(orden);
    var prox = todas.filter(function (x) { return x.desde > hoy; }).sort(orden);
    var filas = [];
    filas.push(h('p', { clase: 'dp-sec', texto: 'Ahora' }));
    if (ahora.length) ahora.forEach(function (x) { filas.push(fila(x)); });
    else filas.push(h('p', { clase: 'dp-vacio', texto: 'Hoy están todos.' }));
    if (prox.length) { filas.push(h('p', { clase: 'dp-sec', texto: 'Próximas' })); prox.forEach(function (x) { filas.push(fila(x)); }); }
    filas.push(h('button', { type: 'button', clase: 'dp-hist', id: 'historial-novedades', onclick: function () { cerrarDesplegable(); ir('novedades'); } },
      ic('reloj', 20), h('span', { texto: 'Historial de novedades' }), h('i', { clase: 'flecha', 'aria-hidden': 'true', texto: '›' })));
    var nueva = editar ? h('button', { type: 'button', clase: 'dp-nueva', id: 'dp-nueva-novedad', onclick: function () { cerrarDesplegable(); formNovedad(null); } }, ic('mas', 18), 'Nueva novedad') : null;
    desplegable('novedades', 'Novedades', filas, nueva);
  }

  // v0.45 · «Atrás» del móvil (Carlos, 24 dic: «en la mayoría de aplicaciones le das hacia atrás y se va a una pantalla
  // anterior»): cada pantalla que se abre apunta adónde volver. Entre las de la barra de abajo (Turnos, Novedades, Datos,
  // Informes) no se acumulan: «Atrás» vuelve a donde se entró (normalmente Inicio). Volver a una pantalla que ya está
  // detrás (con «‹ Volver» o la barra) quita lo de encima. En Inicio, «Atrás» sale de la app, como en cualquier app.
  // En false, como antes. Las hojas, los paneles de abajo y el menú del perfil se cierran con «Atrás» (js/ui.js).
  var ATRAS_PANTALLAS = true, pilaPant = [], volviendo = false;
  var PANT_BARRA = ['cuadrante', 'novedades', 'personas', 'clientes', 'horas', 'semana', 'cambios', 'horario'];
  function pantallaRaiz() { return INICIO_ABAJO && veCuadrante() ? 'menu' : TRES_PESTANAS ? 'cuadrante' : 'semana'; }
  function fotoPantalla() {
    return { p: pestana, s: seccion, c: comSel, m: mesSel, f: fichaCom, fv: fichaVuelve, it: infTipo, ic: infCom, hm: horasMesSel, ep: eqPersona, hp: horasPer, y: window.scrollY || 0 };
  }
  function volverAFoto(f) {
    seccion = f.s; comSel = f.c; mesSel = f.m; fichaCom = f.f; fichaVuelve = f.fv; infTipo = f.it; infCom = f.ic; horasMesSel = f.hm; if (f.ep) eqPersona = f.ep; if (f.hp) horasPer = f.hp;
    volviendo = true;
    try { ir(f.p); } finally { volviendo = false; }
    if (f.y) setTimeout(function () { window.scrollTo(0, f.y); }, 30);
  }
  function anotarPantalla(p) {
    if (!ATRAS_PANTALLAS || volviendo || !U.atrasAbrir || p === pestana) return;
    var cortar = function (i) { if (i < pilaPant.length) { U.atrasQuitar(pilaPant[i].id); pilaPant.length = i; } };
    if (p === pantallaRaiz()) return cortar(0);
    for (var i = pilaPant.length - 1; i >= 0; i--) if (pilaPant[i].foto.p === p) return cortar(i);
    if (PANT_BARRA.indexOf(p) >= 0) {
      if (PANT_BARRA.indexOf(pestana) >= 0 && pilaPant.length) return;   // de una de la barra a otra: no se acumula
      // Desde algo abierto dentro de una de la barra (p. ej. la página de una comunidad), a la barra: se quita lo de encima.
      for (var j = 0; j < pilaPant.length; j++) if (PANT_BARRA.indexOf(pilaPant[j].foto.p) >= 0) { cortar(j); if (pilaPant.length) return; break; }
    }
    var e = { foto: fotoPantalla() };
    e.id = U.atrasAbrir(function () { var k = pilaPant.indexOf(e); if (k >= 0) pilaPant.length = k; volverAFoto(e.foto); }, vistaAMedias);
    pilaPant.push(e);
  }
  // Al abrir la app en otra pantalla (vuelve donde estaba), «Atrás» lleva primero a Inicio.
  function pilaInicial() {
    pilaPant = [];
    if (!ATRAS_PANTALLAS || !U.atrasAbrir || pestana === pantallaRaiz() || !veCuadrante()) return;
    var f = { p: pantallaRaiz(), s: null, c: comSel, m: mesSel, f: null, fv: 'clientes', it: infTipo, ic: infCom, hm: horasMesSel, y: 0 }, e = { foto: f };
    e.id = U.atrasAbrir(function () { pilaPant = []; volverAFoto(f); }, vistaAMedias);
    pilaPant.push(e);
  }

  // v0.82: con algo escrito y sin guardar en la pantalla (novedad, comunidad nueva, aspecto, icono), pregunta antes de irse.
  // Quien llama ya ha puesto adónde va (sección, comunidad, mes…): mientras se pregunta se deja como estaba lo que se ve.
  var fotoVista = null;
  function vistaAMedias() { return U.aMedias(vista); }
  function ponerFoto(f) { seccion = f.s; comSel = f.c; mesSel = f.m; fichaCom = f.f; fichaVuelve = f.fv; infTipo = f.it; infCom = f.ic; horasMesSel = f.hm; eqPersona = f.ep; horasPer = f.hp; }
  function ir(p) {
    if (!volviendo && fotoVista && vistaAMedias()) {
      var quiere = fotoPantalla(); ponerFoto(fotoVista); cerrarPerfil(); cerrarDesplegable();
      U.preguntarSalir().then(function (si) { if (si) { ponerFoto(quiere); ir(p); } });
      return;
    }
    if (paginaAbierta()) U.cerrarHoja();
    anotarPantalla(p);
    pestana = p; cerrarPerfil(); cerrarDesplegable();
    if (typeof quitarSiguiente === 'function' && !irADia) quitarSiguiente();
    if (p === 'menu') seccion = null;
    if (BARRA_SECCION && INICIO_ABAJO && !PESTANAS_ABAJO) pintarTabs();
    Array.prototype.forEach.call($('tabs').children, function (b) { b.classList.toggle('on', tabOn(b.dataset.p)); });
    $('fab').hidden = true;
    if (p === 'preguntar') { ctx.voz.mostrar('Preguntar'); return; }
    ctx.voz.ocultar();
    window.scrollTo(0, 0);
    // Las novedades miran desde hoy hasta dos meses: si lo leído no llega, se vuelve a leer.
    if (p === 'novedades' && datos && datos.desde && (datos.desde > CU.sumar(U.hoy(), -31) || datos.hasta < CU.sumar(U.hoy(), 60))) { recargar(); return; }
    // v0.99.1: Inicio y lo pendiente miran este mes y el siguiente; si se venía de mirar otro mes, no están leídos enteros.
    if (MES_EMPEZADO && /^(menu|pendiente|eq-persona)$/.test(p) && veCuadrante() && datos && datos.desde) {
      var m1 = U.hoy().slice(0, 8) + '01', f2 = finMes(otroMes(m1, 1));
      if (!leidoEntero(m1, f2)) { pedir = { desde: CU.sumar(m1, -7), hasta: CU.sumar(m1, 86) }; recargar(); return; }
    }
    pintar();
  }

  async function recargar() {
    try {
      if (!veCuadrante() && !puede('preguntar')) datos = { comunidades: [], trabajadores: [], fijos: [], cambios: [] };
      else {
        var hoy = U.hoy();
        var desde = lunes < CU.sumar(hoy, -31) ? lunes : CU.sumar(hoy, -31);
        var hasta = CU.sumar(desde, 93);
        if (CU.sumar(lunes, 6) > hasta) { desde = lunes; hasta = CU.sumar(lunes, 93); }
        if (!pedir && pestana === 'novedades') pedir = { desde: CU.sumar(hoy, -31), hasta: CU.sumar(hoy, 62) };
        if (!pedir && pestana === 'cuadrante' && mesSel) pedir = { desde: CU.sumar(mesSel, -7), hasta: CU.sumar(mesSel, 86) };
        if (pedir) { desde = pedir.desde; hasta = pedir.hasta; pedir = null; }
        // v0.66: sin red vale la copia del móvil que tenga entero lo que se va a mirar (el mes, la semana o los próximos días).
        var cubre = pestana === 'cuadrante' ? { desde: mesSel || hoy.slice(0, 8) + '01', hasta: finMes(mesSel || hoy.slice(0, 8) + '01') }
          : pestana === 'semana' || pestana === 'horario' ? { desde: lunes, hasta: CU.sumar(lunes, 6) } : { desde: hoy, hasta: CU.sumar(hoy, 6) };
        var leidos = await B.llamar('datos_turnos', { p_desde: desde, p_hasta: hasta }, { cubre: cubre });
        if (leidos._copia) { desde = leidos._copia.desde; hasta = leidos._copia.hasta; }
        datos = leidos;
        if (!leidos._copia) datos.firma = JSON.stringify(leidos);
        datos.desde = desde; datos.hasta = hasta; datos.leidoEn = Date.now();
        if (PREGUNTAR_APP && puede('editar_cuadrante')) await leerPreguntas();
        if (ESPERAR_RESPUESTA && puede('editar_cuadrante')) { datos.esperas = await B.llamar('esperas_turnos').catch(function () { return []; }) || []; datos.esperasEn = Date.now(); }
        if (NOVEDAD_GESTORIA && puede('editar_cuadrante')) matices = await B.llamar('matices_turnos').catch(function () { return matices; }) || {};
        if (datos.marca) ctx.ponerMarca(datos.marca);
      }
      if (pestana === 'preguntar') ctx.voz.mostrar('Preguntar'); else pintar();
      ponerScrollGuardado();
    } catch (e) {
      if (/SESION_CADUCADA|CUENTA_DESACTIVADA|SIN_ROL/.test(e.codigo || e.message || '')) { ctx.salir(); return; }
      vista.innerHTML = '';
      var este = U.hoy().slice(0, 8) + '01', otroMes = e.sinRed && pestana === 'cuadrante' && mesSel && mesSel !== este;
      vista.appendChild(h('div', { clase: 'cuerpo' }, h('p', { clase: 'error', texto: otroMes ? 'Sin conexión. ' + U.mayus(MESES_T[U.deClave(mesSel).getMonth()]) + ' no está guardado en este móvil.' : B.mensaje(e) }),
        otroMes ? h('button', { clase: 'btn', id: 'volver-mes', texto: 'Volver a ' + MESES_T[U.deClave(este).getMonth()].toLowerCase(), onclick: function () { mesSel = este; recargar(); } }) : null,
        h('button', { clase: 'btn sec', texto: 'Volver a intentarlo', onclick: recargar })));
    }
  }
  // v0.66: ha vuelto la red: se lee otra vez sin mover la pantalla, y nunca con algo abierto o un formulario a medias
  // (en ese caso se intenta otra vez a los 5 s).
  var CON_FORMULARIO = ['nueva-novedad', 'comunidad', 'aspecto', 'icono', 'equipo', 'preguntar', 'ajustes'], esperaDia = null;
  function alDia() {
    clearTimeout(esperaDia);
    if (!ctx || $('cab').hidden || document.body.contains($('enc-dias')) && !$('enc-dias').hidden) return;
    var velo = $('velo');
    if ((velo && !velo.hidden) || $('desplegable') || document.querySelector('.ct-pantalla') || CON_FORMULARIO.indexOf(pestana) >= 0) { esperaDia = setTimeout(alDia, 5000); return; }
    var lista = document.querySelector('#vista .mesl, #vista .hoyl-turnos');
    scrollGuardado = { y: window.scrollY || 0, l: lista ? lista.scrollTop : 0 };
    horasCache = {}; recargar();
  }

  function pintar() {
    if (!datos) return;
    fotoVista = fotoPantalla();
    vista.innerHTML = ''; vista.className = 'vista'; $('fab').hidden = true;
    ({ semana: pintarSemana, cuadrante: pintarCuadrante, horario: pintarHorario, cambios: pintarCambios, novedades: pintarNovedades, 'nueva-novedad': pintarNovedadNueva, clientes: pintarClientes,
      personas: pintarPersonas, equipo: pintarEquipo, aspecto: pintarAspecto, icono: pintarIcono, menu: pintarMenu, ajustes: pintarAjustes, historial: pintarHistorial, pendiente: pintarPendiente, 'eq-persona': pintarEqPersona, 'horas-persona': pintarHorasPersona, horas: pintarHoras, comunidad: pintarFichaCom })[pestana]();
  }

  function cuerpo() { var c = h('div', { clase: 'cuerpo' }); vista.appendChild(c); return c; }
  function volver(texto) {
    return h('small', {}, h('button', { type: 'button', clase: 'volver', onclick: function () { ir(PERFIL_CORTO && (pestana === 'equipo' || pestana === 'aspecto' || pestana === 'icono') && opcionesAjustes().length > 1 ? 'ajustes' : veCuadrante() ? (INICIO_ABAJO ? 'menu' : TRES_PESTANAS ? 'cuadrante' : 'semana') : 'equipo'); } }, ic('izq', 15), 'Volver'),
      texto ? ' · ' + texto : null);
  }

  function sinDatos(c) {
    if (datos.comunidades.length) return false;
    var caja = h('div', { clase: 'card vacio' }, h('h2', { texto: 'Empiece por aquí' }),
      TRES_PESTANAS ? 'Añada sus comunidades en «Comunidades» y las personas en «Personas». Después, los turnos de cada comunidad.'
        : 'Añada sus clientes en «Clientes» y las personas desde el círculo de arriba. Después, su horario fijo.');
    if (yo.es_dueno) caja.appendChild(h('button', { clase: 'btn suave', style: 'margin-top:14px', texto: 'Cargar el cuadrante de ejemplo', onclick: async function () {
      if (!(await preguntar({ titulo: '¿Cargar el cuadrante de ejemplo?', texto: 'Se añaden 5 comunidades, 10 personas y sus turnos. Podrá cambiarlos o archivarlos después.', si: 'Cargar el ejemplo' }, 'Se cargarán 5 comunidades, 10 personas y sus turnos de ejemplo. Podrá cambiarlos o archivarlos después. ¿Seguir?'))) return;
      try { await B.llamar('cargar_ejemplo_turnos'); U.avisar('Ejemplo cargado.'); await recargar(); } catch (e) { alert(B.mensaje(e)); }
    } }));
    c.appendChild(caja);
    return true;
  }

  // =====================================================================
  // Semana
  // =====================================================================
  // v0.10.2 (Carlos, 14 dic: «quita todo lo que hay arriba de hoy en cada comunidad»): la pestaña Semana abre
  // directamente con hoy en cada comunidad. Lo de antes (título, flechas, días, cifras y «Por cubrir») queda apagado.
  var PUNTO_ROJO_HOY = false; // v0.10.8 (Carlos, 15 dic: «quítale el punto rojo»): apagado, no borrado
  // v0.10.13 (Carlos, 15 dic: «quita… el número de turnos… y el número de turnos sin cubrir»): sin cifras en «Hoy» (apagado, no borrado).
  var HOY_CIFRAS = false;
  // v0.11 (Carlos, 18 dic: «procede con las pestañas… y programa lo del borrador»): Dueño y Administración, igual:
  // abajo Turnos (el mes), Personas y Comunidades; el mes en borrador hasta «Enviar <mes> a los conserjes».
  // TURNOS_PESTANAS_VIEJAS (pruebas) vuelve a Hoy, Cuadrante, Cambios y Clientes.
  var TRES_PESTANAS = !window.TURNOS_PESTANAS_VIEJAS;
  // v0.13.1 (Carlos, 19 dic: «quita las pestañas de abajo»): sin pestañas; se va a cada sitio desde el «Menú» de la silueta.
  var PESTANAS_ABAJO = !!window.TURNOS_PESTANAS_ABAJO;
  // v0.14 (Carlos, 19 dic: «abajo, colócale una casita… que lleve al menú de las tarjetas, así como en Suelos La Giralda…
  // con una barra abajo»; «en la carita de perfil… solamente ajustes y cerrar sesión»): barra de abajo con «Inicio»,
  // la app abre en Inicio (las tarjetas) y el perfil despliega solo Ajustes y Cerrar sesión.
  var INICIO_ABAJO = true, ABRE_EN_INICIO = true, PERFIL_CORTO = true;
  // v0.15 (Carlos, 19 dic: «le damos turnos y abajo en esa barra aparezcan las opciones… novedades, comunidades, mes»;
  // «Sí, hazlo así empezando por Turnos»): una sola barra; en Inicio solo la casita, y al entrar en Turnos
  // «Inicio · Mes · Novedades · Comunidades», con «Inicio» siempre a la izquierda. En false, solo la casita.
  var BARRA_SECCION = true;
  // v0.15.1 (Carlos, 19 dic: «pon la misma barra en las demás tarjetas»): Novedades (Novedades · Personas · Mes),
  // Personas (Personas · Novedades · Comunidades) y Comunidades (Comunidades · Mes · Personas). En false, solo Turnos.
  var BARRA_TODAS = true;
  // v0.32 (Carlos, 21 dic: «cámbialo en turnos, mes, comunidad»): en Turnos, primero «Mes» y después «Comunidad».
  // En false, «Comunidad · Mes» como desde la v0.15.2.
  var MES_ANTES_COMUNIDAD = true;
  // v0.15.2 (Carlos, 19 dic: «en Turnos orden comunidad, mes, novedades; quita la barra de comunidades de la derecha;
  // cuando toques mes se despliegan los meses disponibles… cuando toques comunidades se despliegan las disponibles»):
  // en la sección Turnos, «Inicio · Comunidad · Mes · Novedades»; el mes ocupa todo el ancho, sin flechas.
  // En false, como la v0.15.1 (barra gris a la derecha y «Mes · Novedades · Comunidades»).
  var MES_ELEGIR_ABAJO = true;
  var DESPLEGABLE_ARRIBA = true;
  // v0.20 (Carlos, 19 dic: «Novedades, hazlo también como algo que se despliega hacia arriba, como mes y comunidad»):
  // el botón Novedades de la barra abre un panel con «+ Nueva novedad» en el título, quién falta ahora y las próximas,
  // y abajo «Historial de novedades» (la página de siempre, con pendientes y pasadas). En false, va a la página.
  var NOVEDADES_ARRIBA = true;
  // v0.20.1 (Carlos: «el título en una sola línea y abajo nueva novedad y abajo historial de novedades solamente… como los
  // botones de mes y de comunidad»): el panel solo con esas dos filas. En false, con «Ahora» y «Próximas».
  var NOVEDADES_DOS_FILAS = true;
  var seccion = null;
  var BORRADOR = true;
  // v0.22 (Carlos, 20 dic: «se prepara comunidad por comunidad los horarios»): cada comunidad se envía a sus conserjes
  // por separado. Arriba del mes, «El Refugio» algo más grande, «Enero 2027» algo más pequeño con «Borrador» al lado, y
  // debajo un botón fino «Enviar a los conserjes de El Refugio». Sin la tarjeta amarilla grande. La base dice qué turnos
  // están en borrador (cada turno del día trae 'borrador'). En false, como la v0.21 (se envía el mes entero).
  var ENVIO_POR_COMUNIDAD = true;
  function filasMes(m, comId) {
    var f = finMes(m);
    return (datos.dia || []).filter(function (d) { return d.fecha >= m && d.fecha <= f && (comId == null || String(d.comunidad_id) === String(comId)); });
  }
  // Comunidades activas que tienen ese mes en borrador.
  function borradorEn(m) {
    var con = {}; filasMes(m).forEach(function (d) { if (d.borrador) con[d.comunidad_id] = true; });
    return activas().filter(function (c) { return con[c.id]; });
  }
  function dondeTexto(cs) { return cs.length === 1 ? cs[0].nombre : cs.length + ' comunidades'; }
  // v0.11 (Carlos, 18 dic: «le toques y aparezcan disponibles los conserjes que en ese momento están disponibles
  // para ese horario»): al tocar un turno, primero quién está libre a esa hora; los ocupados, plegados, con el motivo.
  var SOLO_DISPONIBLES = true;
  // v0.11.1 (Carlos, 18 dic: «esas 3 tarjeticas… quítalas… a un lado las comunidades y un panel al lado izquierdo para
  // la información… como estaba la vista de administración»): el mes en el mismo bloque que el «Hoy» de antes:
  // comunidades en la barra gris de la derecha y los días en el panel blanco de la izquierda. Sin las cifras.
  var MES_LATERAL = true;
  // v0.12 (Carlos, 18 dic): pestaña «Novedades»: vacaciones, bajas, permisos… de tal fecha a tal fecha. Quien tiene
  // una novedad deja sus turnos sin cubrir; al usar el horario habitual, la app avisa de los que quedan sin cubrir.
  // En false, como la v0.11.1 (vacaciones y ausencias dentro de Personas).
  var NOVEDADES = true;
  // v0.12.1 (Carlos, 18 dic: «quita hoy, quita enviado, quita turnos de»): el mes sin «Turnos de» encima, sin el botón
  // «Hoy» (el mes de hoy abre ya en el día de hoy) y sin la tarjeta «Enviado» (si faltan turnos, solo ese aviso).
  // En true, como la v0.12.
  var MES_TITULO_LARGO = false, MES_BOTON_HOY = false, MES_TARJETA_ENVIADO = false;
  var CLIENTES_SIN_DIRECCION = true; // v0.10.32 (Carlos, 18 dic: «el resto quítale la dirección… no se desplazan»): la lista de Clientes sin dirección ni «Mapa» (la ficha la conserva para el conserje)
  var PESTANA_PREGUNTAR = !!window.TURNOS_PESTANA_PREGUNTAR; // v0.10.31 (Carlos, 17 dic): «Quita la pestaña de preguntar… a todo el mundo» (las pruebas la encienden)
  var HOY_FECHA_ARRIBA = true;   // v0.10.27 (Carlos, 16 dic): «Hoy · fecha» arriba y la comunidad debajo, como el encargado (en false, «Hoy en X»)
  var HOY_EN_COMUNIDAD = true;   // v0.10.16: «Hoy en <comunidad>» arriba en lugar de «Turnos de hoy»
  var HOY_LATERAL = true, hoySel = null; // v0.10.9: barra de comunidades a la derecha (v0.10.10: gris, cuadrada, abajo)
  var abiertasHoy = {}; // comunidades desplegadas en «Turnos de hoy» (se recuerdan mientras la app está abierta)
  var SEMANA_COMPLETA = !!window.TURNOS_SEMANA_COMPLETA; // apagado; las pruebas lo encienden para probar lo de antes
  function pintarSemana() {
    if (!SEMANA_COMPLETA) { lunes = lunesDe(U.hoy()); diaSel = U.hoy(); }
    var domingo = CU.sumar(lunes, 6), hoy = U.hoy();
    if (lunes < datos.desde || domingo > datos.hasta) { recargar(); return; }
    if (diaSel < lunes || diaSel > domingo) diaSel = (hoy >= lunes && hoy <= domingo) ? hoy : lunes;
    var esta = lunes === lunesDe(hoy);
    var cab = h('div', { clase: 'tit tit-fila' },
      h('div', {}, h('small', { texto: U.mayus(U.rangoLargo(lunes, domingo)) }), h('h1', { texto: esta ? 'Esta semana' : lunes === CU.sumar(lunesDe(hoy), 7) ? 'La semana que viene' : 'Semana' })),
      h('div', { clase: 'flechas' },
        h('button', { type: 'button', 'aria-label': 'Semana anterior', onclick: function () { lunes = CU.sumar(lunes, -7); pintar(); } }, ic('izq', 20)),
        h('button', { type: 'button', 'aria-label': 'Semana siguiente', onclick: function () { lunes = CU.sumar(lunes, 7); pintar(); } }, ic('der', 20))));
    if (SEMANA_COMPLETA) vista.appendChild(cab);
    var c = cuerpo();
    if (sinDatos(c)) return;

    var cu = CU.construir(datos, lunes, domingo);
    var huecos = cu.turnos.filter(function (t) { return !t.trabajador; });
    var ausentes = cu.ausencias.filter(function (a) { return a.desde <= domingo && a.hasta >= lunes; });

    var dias = h('div', { clase: 'dias' });
    for (var k = lunes; k <= domingo; k = CU.sumar(k, 1)) (function (k) {
      var conHueco = huecos.some(function (t) { return t.fecha === k; });
      dias.appendChild(h('button', { type: 'button', clase: [k === diaSel ? 'on' : '', k === hoy ? 'hoy' : '', conHueco ? 'h' : ''].join(' ').trim(),
        'aria-label': U.fechaLarga(k) + (conHueco ? ', con turnos sin cubrir' : ''), onclick: function () { diaSel = k; pintar(); } },
        h('small', { texto: DIAS_L[CU.diaSemana(k) - 1] }), h('b', { texto: String(U.deClave(k).getDate()) })));
    })(k);
    if (SEMANA_COMPLETA) c.appendChild(dias);
    if (SEMANA_COMPLETA && !esta) c.appendChild(h('button', { clase: 'btn sec', texto: 'Volver a esta semana', onclick: function () { lunes = lunesDe(hoy); diaSel = hoy; pintar(); } }));

    if (SEMANA_COMPLETA) c.appendChild(h('div', { clase: 'kpis' },
      h('div', { clase: 'card kpi' }, h('b', { texto: String(cu.turnos.length) }), h('span', { texto: 'turnos' })),
      h('div', { clase: 'card kpi' + (huecos.length ? ' mal' : '') }, h('b', { texto: String(huecos.length) }), h('span', { texto: 'sin cubrir' })),
      h('div', { clase: 'card kpi' }, h('b', { texto: String(ausentes.length) }), h('span', { texto: ausentes.length === 1 ? 'ausencia' : 'ausencias' }))));

    if (SEMANA_COMPLETA) c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Por cubrir' })));
    if (!SEMANA_COMPLETA) { /* «Por cubrir» apagado */ }
    else if (!huecos.length) c.appendChild(h('div', { clase: 'card lst' }, h('div', { clase: 'f' }, h('span', { clase: 'pill ok' }, ic('check', 16), 'Todo cubierto'), h('div', { clase: 't' }, h('span', { texto: 'No hay turnos sin persona esta semana.' })))));
    else c.appendChild(h('div', { clase: 'card lst', id: 'por-cubrir' }, huecos.map(function (t) {
      var com = porId(cu.comunidades, t.comunidad);
      var antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a) : null;
      return h('div', { clase: 'f' },
        h('div', { clase: 't' }, h('b', { texto: com.nombre + ' · ' + (t.desde ? horasT(t) : FR_MIN[t.franja]) }),
          h('span', { texto: U.mayus(U.diaNombre(t.fecha)) + ' ' + U.deClave(t.fecha).getDate() + (t.desde ? '' : ' · ' + horario(t.franja)) + (antes ? ' · le tocaba a ' + antes.nombre : '') })),
        puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'mini', texto: 'Cubrir', onclick: function () {
          if (t.id) elegirPersonaTurno(t, porId(cu.comunidades, t.comunidad));
          else formCambio({ tipo: 'cubre', comunidad_id: com.id.slice(1), franja: t.franja, desde: t.fecha, hasta: t.fecha });
        } }) : null);
    })));

    var delDia = cu.turnos.filter(function (t) { return t.fecha === diaSel; });
    // v0.10.11 (Carlos, 15 dic: «más profesional, sobrio, elegante, líneas estilizadas»): la fecha encima, en pequeño.
    // v0.10.13 (Carlos, 15 dic: «pon turnos de hoy como está y la fecha abajito»).
    // v0.10.16 (Carlos, 15 dic: «quita Turnos de hoy… coloca Hoy en y el nombre de la comunidad que el usuario ha
    // seleccionado»): el título cambia al tocar otra comunidad; el nombre ya no se repite en el panel.
    var tituloHoy = h('h2', { texto: 'Turnos de hoy' });
    // v0.10.27 (Carlos, 16 dic: «coloca también como en la del encargado hoy, fecha y abajo la comunidad»).
    if (!SEMANA_COMPLETA && HOY_LATERAL && HOY_FECHA_ARRIBA) c.appendChild(h('div', { clase: 'hoyl-cab enc-cab' },
      h('div', { clase: 'enc-fecha' }, h('b', { texto: 'Hoy' }), h('span', { texto: U.mayus(U.fechaLarga(hoy)) })), tituloHoy));
    else if (!SEMANA_COMPLETA && HOY_LATERAL) c.appendChild(h('div', { clase: 'hoyl-cab' }, tituloHoy, h('small', { texto: U.mayus(U.fechaLarga(hoy)) })));
    else c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: !SEMANA_COMPLETA ? 'Turnos de hoy' : (diaSel === hoy ? 'Hoy' : U.mayus(U.diaNombre(diaSel))) + ' en cada comunidad' }),
      SEMANA_COMPLETA ? h('div', { clase: 'ley', 'aria-hidden': 'true' }, h('i', { texto: 'M' }), h('i', { texto: 'T' }), h('i', { texto: 'N' })) : null));
    var ORD = { manana: 0, tarde: 1, noche: 2 };
    // v0.10.9 (Carlos, 15 dic: «una barra al lado con las comunidades… que se mueva para arriba y para abajo cuando sean
    // varias y cuando la toques abras los turnos a la izquierda»): a la derecha, la lista de comunidades (se desliza si
    // son muchas); a la izquierda, los turnos de hoy de la elegida. Lo plegable de la v0.10.6 queda con HOY_LATERAL = false.
    if (!SEMANA_COMPLETA && HOY_LATERAL) {
      var coms = cu.comunidades;
      if (!coms.length) { c.appendChild(h('div', { clase: 'card vacio', texto: 'Sin comunidades.' })); return; }
      if (!hoySel || !porId(coms, hoySel)) hoySel = coms[0].id;
      var panel = h('div', { clase: 'hoyl-turnos', 'aria-live': 'polite' });
      var barra = h('div', { clase: 'hoyl-barra', role: 'tablist', 'aria-label': 'Comunidades' });
      function pintarPanel() {
        var com = porId(coms, hoySel), ts = delDia.filter(function (t) { return t.comunidad === com.id; })
          .sort(function (x, y) { return (ORD[x.franja] - ORD[y.franja]) || CU.ordenHora(x.desde) - CU.ordenHora(y.desde); });
        panel.innerHTML = '';
        var sin = ts.filter(function (t) { return !t.trabajador; }).length;
        if (HOY_EN_COMUNIDAD) tituloHoy.textContent = (HOY_FECHA_ARRIBA ? '' : 'Hoy en ') + com.nombre;
        panel.appendChild(h('div', { clase: 'hoyl-p' + (HOY_EN_COMUNIDAD ? ' sin-nombre' : '') }, HOY_EN_COMUNIDAD ? null : h('h3', { texto: com.nombre }),
          HOY_CIFRAS && ts.length ? h('p', {}, ts.length === 1 ? '1 turno' : ts.length + ' turnos', sin ? h('span', { clase: 'x', texto: ' · ' + sin + ' sin cubrir' }) : null) : null));
        if (!ts.length) panel.appendChild(h('p', { clase: 'hoyl-n', texto: 'Hoy no hay turnos en esta comunidad.' }));
        ts.forEach(function (t) {
          var p = t.trabajador ? porId(cu.trabajadores, t.trabajador) : null;
          // v0.10.12 (Carlos, 15 dic: la hora en una línea y el nombre debajo, «más fácil para un señor de 70 años»):
          // «8:00 a 16:00» arriba y el nombre debajo, en grande, con todo el ancho.
          panel.appendChild(h('div', { clase: 'hoyl-t' + (p ? '' : ' x') },
            h('span', { clase: 'hh', texto: horasT(t).replace(' – ', ' a ') }),
            h('strong', { texto: p ? p.nombre : 'Sin cubrir' })));
        });
        Array.prototype.forEach.call(barra.children, function (b) { var on = b.dataset.id === String(hoySel); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      }
      coms.forEach(function (com) {
        var n = delDia.filter(function (t) { return t.comunidad === com.id; }).length;
        barra.appendChild(h('button', { type: 'button', role: 'tab', 'data-id': String(com.id), onclick: function () { hoySel = com.id; pintarPanel(); } },
          h('span', { texto: com.nombre }), HOY_CIFRAS ? h('small', { texto: n === 1 ? '1 turno' : n + ' turnos' }) : null));
      });
      var bloque = h('div', { clase: 'hoyl' }, panel, barra);
      c.appendChild(bloque);
      pintarPanel();
      // v0.10.10: el bloque llena la pantalla hasta las pestañas de abajo, así la barra queda abajo a la derecha (el pulgar).
      llenarHastaBarra(bloque, 300);
      var elegido = barra.querySelector('.on'); if (elegido) barra.scrollTop = Math.max(0, elegido.offsetTop - barra.clientHeight + elegido.offsetHeight);
      return;
    }
    var lst = h('div', { clase: 'card lst' });
    cu.comunidades.forEach(function (com) {
      var ts = delDia.filter(function (t) { return t.comunidad === com.id; });
      // v0.10.4 (Carlos, 14 dic: «quita M T N y los círculos con las iniciales»): una línea por turno, hora y nombre entero.
      if (!SEMANA_COMPLETA) {
        var lineas = ts.slice().sort(function (x, y) { return (ORD[x.franja] - ORD[y.franja]) || CU.ordenHora(x.desde) - CU.ordenHora(y.desde); })
          .map(function (t) {
            var p = t.trabajador ? porId(cu.trabajadores, t.trabajador) : null;
            return h('span', { clase: 'hoyt' + (p ? '' : ' x') }, h('em', { texto: horasT(t) }), h('strong', { texto: p ? p.nombre : 'Sin cubrir' }));
          });
        if (!lineas.length) lineas = [h('span', { clase: 'hoyt n', texto: 'Hoy no hay turnos' })];
        // v0.10.6 (Carlos, 15 dic: «solamente el nombre de la comunidad y que al dar clic se desplieguen los turnos»).
        var abierta = !!abiertasHoy[com.id];
        var det = h('div', { clase: 'hoyd', hidden: abierta ? null : true }, lineas);
        var fila = h('button', { type: 'button', clase: 'f hoyc' + (abierta ? ' abierta' : ''), 'aria-expanded': String(abierta), onclick: function () {
          abierta = !abierta; abiertasHoy[com.id] = abierta;
          det.hidden = !abierta; fila.classList.toggle('abierta', abierta); fila.setAttribute('aria-expanded', String(abierta));
        } }, h('div', { clase: 't' }, h('b', {}, com.nombre, PUNTO_ROJO_HOY && ts.some(function (t) { return !t.trabajador; }) ? h('i', { clase: 'punto-mal', title: 'Hay turnos sin cubrir', 'aria-label': 'Hay turnos sin cubrir' }) : null)), h('span', { clase: 'flecha', 'aria-hidden': 'true' }, ic('der', 20)));
        lst.appendChild(h('div', { clase: 'hoyg' }, fila, det));
        return;
      }
      var circulos = FRANJAS.map(function (fr) {
        var deFr = ts.filter(function (x) { return x.franja === fr[0]; }), t = deFr[0];
        if (!t) return h('i', { clase: 'n', title: fr[1] + ': sin turno', texto: '–' });
        if (deFr.some(function (x) { return !x.trabajador; })) return h('i', { clase: 'x', title: fr[1] + ': sin cubrir', texto: '!' });
        if (deFr.length > 1) return h('i', { title: fr[1] + ': ' + deFr.length + ' turnos', texto: String(deFr.length) });
        var p = porId(cu.trabajadores, t.trabajador);
        return h('i', { title: fr[1] + ': ' + p.nombre, texto: U.iniciales(p.nombre) });
      });
      lst.appendChild(h('button', { type: 'button', clase: 'f', onclick: function () { detalleDia(com, ts, cu); } },
        h('div', { clase: 't' }, h('b', { texto: com.nombre })), h('div', { clase: 'fr' }, circulos)));
    });
    if (!cu.comunidades.length) lst.appendChild(h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Sin comunidades.' })));
    c.appendChild(lst);
  }

  // Quién está cada turno de un día en una comunidad.
  function detalleDia(com, ts, cu) {
    var caja = h('div', { clase: 'lst', style: 'padding:0' });
    // Cuadrante del mes: cada turno con su hora.
    if (ts.some(function (t) { return t.desde; })) ts.forEach(function (t) {
      var quien = t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : null;
      var antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a).nombre : null;
      caja.appendChild(h('div', { clase: 'f' },
        h('div', { clase: 't' }, h('b', { texto: horasT(t) + (t.nombre ? ' · ' + t.nombre : '') }),
          h('span', { texto: quien || 'Sin cubrir' + (antes ? ': le tocaba a ' + antes : '') })),
        !quien ? h('span', { clase: 'pill mal', texto: 'Sin cubrir' }) : null,
        t.id && puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'mini', texto: quien ? 'Cambiar' : 'Cubrir', onclick: function () { elegirPersonaTurno(t, com); } }) : null));
    });
    else FRANJAS.forEach(function (fr) {
      var t = ts.filter(function (x) { return x.franja === fr[0]; })[0];
      var quien = t && t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : null;
      var antes = t && t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a).nombre : null;
      caja.appendChild(h('div', { clase: 'f' },
        h('div', { clase: 't' }, h('b', { texto: fr[1] + ' · ' + horario(fr[0]) }),
          h('span', { texto: !t ? 'Sin turno' : quien ? quien + (antes ? ' (cubre a ' + antes + ')' : '') : 'Sin cubrir' + (antes ? ': le tocaba a ' + antes : '') })),
        t && !quien ? h('span', { clase: 'pill mal', texto: 'Sin cubrir' }) : null,
        t && !quien && puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'mini', texto: 'Cubrir', onclick: function () {
          formCambio({ tipo: 'cubre', comunidad_id: com.id.slice(1), franja: fr[0], desde: diaSel, hasta: diaSel });
        } }) : null));
    });
    U.abrirHoja(com.nombre, h('div', {}, h('p', { clase: 'nota', style: 'padding:4px 0 6px', texto: U.mayus(U.fechaLarga(diaSel)) }), caja,
      h('button', { type: 'button', clase: 'btn sec', style: 'margin-top:14px', texto: 'Cerrar', onclick: U.cerrarHoja })));
  }


  // =====================================================================
  // Cuadrante del mes (v0.10): los turnos de cada comunidad con su hora, mes a mes.
  // «Usar el horario habitual» rellena el mes; luego se cambia quién hace cada turno.
  // =====================================================================
  var MESES_T = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  // Festivos nacionales que se proponen al preparar un mes (se pueden quitar o añadir otros).
  var FESTIVOS_NAC = { '01-01': 'Año Nuevo', '01-06': 'Reyes', '05-01': 'Día del Trabajo', '08-15': 'La Asunción', '10-12': 'Fiesta Nacional',
    '11-01': 'Todos los Santos', '12-06': 'La Constitución', '12-08': 'La Inmaculada', '12-25': 'Navidad' };
  function finMes(m) { var d = U.deClave(m); return CU.clave(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  function otroMes(m, n) { var d = U.deClave(m); return CU.clave(new Date(d.getFullYear(), d.getMonth() + n, 1)); }
  function nombreMes(m) { var d = U.deClave(m); return MESES_T[d.getMonth()] + (d.getFullYear() !== U.deClave(U.hoy()).getFullYear() ? ' ' + d.getFullYear() : ''); }
  function puestosDe(com) { return (datos.puestos || []).filter(function (p) { return String(p.comunidad_id) === String(com); }); }
  function textoDiasP(dias) {
    var s = (dias || []).slice().sort().join(',');
    if (s === '1,2,3,4,5') return 'De lunes a viernes';
    if (s === '6,7') return 'Fin de semana y festivos';
    if (s === '1,2,3,4,5,6,7') return 'Todos los días';
    return (dias || []).map(function (d) { return DIAS_L[d - 1]; }).join(' ');
  }
  function esFestivo(k) { return (datos.festivos || []).some(function (f) { return f.fecha === k; }); }
  function nombreFestivo(k) { var f = (datos.festivos || []).filter(function (x) { return x.fecha === k; })[0]; return f ? (f.nombre || 'Festivo') : null; }

  function pintarCuadrante() {
    var hoy = U.hoy();
    if (!mesSel) mesSel = hoy.slice(0, 8) + '01';
    var fin = finMes(mesSel);
    if (mesSel < datos.desde || fin > datos.hasta) { pedir = { desde: CU.sumar(mesSel, -7), hasta: CU.sumar(mesSel, 86) }; recargar(); return; }
    var editar = puede('editar_cuadrante');
    if (FALTAN_ARRIBA && FALTAN_DESPLEGABLE && panelJunto() && BORRADOR && TRES_PESTANAS && MES_LATERAL && !MES_TARJETA_ENVIADO &&
        (ENVIO_POR_COMUNIDAD ? filasMes(mesSel).length > 0 : (datos.meses || []).some(function (m) { return m.mes === mesSel; }))) {
      var cuF = CU.construir(datos, mesSel, fin), sinF = cuF.turnos.filter(function (t) { return t.id && !t.trabajador; }).length;
      if (sinF && !esPremium()) vista.appendChild(avisoFaltan(sinF, cuF, 'fa-arriba', 'estado-mes'));
    }
    // v0.26 (diseño premium): debajo del mes, una sola línea de datos: «58 turnos   7 sin cubrir · San Nicolás 2»
    // (los turnos, de la comunidad elegida; los sin cubrir, de todas). La línea de «sin cubrir» se despliega como antes.
    var fila = filaElegir();
    var datosMes = esPremium() && mesAbajo() && !fila ? lineaDatosMes(fin) : null;
    vista.appendChild(h('div', { clase: 'tit tit-fila' + (ENVIO_POR_COMUNIDAD && mesAbajo() && !fila ? ' tit-mes' : '') + (datosMes ? ' con-datos' : '') },
      fila ? h('div', {}, h('small', { id: 'mes-comunidad', texto: (function () { var cs = activas(), x = porId(cs, comSel) || cs[0]; return x ? x.nombre : ''; })() }), h('h1', { id: 'mes-titulo', texto: nombreMes(mesSel) }))
      : filtrosArriba() ? h('div', { clase: 'filtros' },
          filtroBoton('mes-comunidad', (function () { var cs = activas(), x = porId(cs, comSel) || cs[0]; return x ? x.nombre : ''; })(), 'Cambiar la comunidad', elegirComunidad, 'filtro-com'),
          h('h1', {}, filtroBoton('mes-elegir', nombreMes(mesSel), 'Cambiar el mes', elegirMes, 'filtro-mes')))
      : h('div', {}, mesAbajo() ? h('small', { id: 'mes-comunidad', texto: (function () { var cs = activas(), x = porId(cs, comSel) || cs[0]; return x ? x.nombre : ''; })() })
        : (!TRES_PESTANAS || MES_TITULO_LARGO) ? h('small', { texto: TRES_PESTANAS ? 'Turnos de' : 'Cuadrante' }) : null, h('h1', { texto: nombreMes(mesSel) })),
      mesAbajo() ? null : h('div', { clase: 'flechas' },
        TRES_PESTANAS && MES_BOTON_HOY ? h('button', { type: 'button', clase: 'ir-hoy', id: 'ir-hoy', texto: 'Hoy', onclick: function () {
          var mesHoy = hoy.slice(0, 8) + '01';
          if (mesSel !== mesHoy) { mesSel = mesHoy; irAHoy = true; pintar(); return; }
          var d = $('dia-' + hoy); if (!d) return; var pn = d.closest('.mesl');
          if (pn) pn.scrollTo({ top: d.offsetTop - 8, behavior: 'smooth' }); else d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }) : null,
        h('button', { type: 'button', 'aria-label': 'Mes anterior', onclick: function () { mesSel = otroMes(mesSel, -1); pintar(); } }, ic('izq', 20)),
        h('button', { type: 'button', 'aria-label': 'Mes siguiente', onclick: function () { mesSel = otroMes(mesSel, 1); pintar(); } }, ic('der', 20)))));
    if (datosMes) vista.lastChild.appendChild(datosMes);
    var c = cuerpo();
    if (sinDatos(c)) return;
    var coms = activas();
    if (!comSel || !porId(coms, comSel)) comSel = coms.length ? coms[0].id : null;
    var chips = h('div', { clase: 'chips', role: 'tablist' });
    coms.forEach(function (com) {
      chips.appendChild(h('button', { type: 'button', clase: String(com.id) === String(comSel) ? 'on' : '', role: 'tab', texto: com.nombre,
        onclick: function () { comSel = com.id; pintar(); } }));
    });
    if (fila) c.appendChild(h('div', { clase: 'mes-fila' + (CUADRANTE_EN_FILA ? ' tres' : ''), id: 'mes-fila' },
      h('button', { type: 'button', clase: 'mf-b', id: 'elegir-comunidad', 'aria-haspopup': 'dialog', onclick: function (ev) { ev.stopPropagation(); elegirComunidad(); } }, ic('edif', 20), h('span', { texto: 'Comunidad' }), h('i', { clase: 'mf-ch', 'aria-hidden': 'true' }, ic('abajo', 16))),
      h('button', { type: 'button', clase: 'mf-b', id: 'elegir-mes', 'aria-haspopup': 'dialog', onclick: function (ev) { ev.stopPropagation(); elegirMes(); } }, ic('cal', 20), h('span', { texto: 'Mes' }), h('i', { clase: 'mf-ch', 'aria-hidden': 'true' }, ic('abajo', 16))),
      CUADRANTE_EN_FILA ? h('button', { type: 'button', clase: 'mf-b', id: 'ver-cuadrante', onclick: verCuadrante }, ic('grid', 18), h('span', { texto: 'Cuadrante' })) : null));
    if (BORRADOR && TRES_PESTANAS) estadoMes(c);
    if (MES_LATERAL && TRES_PESTANAS) { mesLateral(c, coms, editar, hoy, fin); return; }
    c.appendChild(chips);
    if (!comSel) { c.appendChild(h('div', { clase: 'card vacio', texto: 'No hay clientes activos.' })); return; }
    var com = porId(coms, comSel), ps = puestosDe(comSel);
    var hayFijos = datos.fijos.some(function (f) { return String(f.comunidad_id) === String(comSel); });

    if (!ps.length) {
      c.appendChild(h('div', { clase: 'card vacio' }, h('h2', { texto: 'Los turnos de ' + com.nombre }),
        'Apunte una vez los turnos de esta comunidad: a qué hora se entra y se sale, qué días y quién los hace normalmente. Después, cada mes, un botón rellena el cuadrante.',
        editar ? h('button', { type: 'button', clase: 'btn', style: 'margin-top:14px', onclick: function () { formPuesto(null, com); } }, ic('mas', 20), 'Añadir un turno') : null));
      if (hayFijos) c.appendChild(h('button', { type: 'button', clase: 'btn sec', texto: 'Ver el horario semanal de ' + com.nombre, onclick: function () { ir('horario'); } }));
      return;
    }

    var cu = CU.construir(datos, mesSel, fin);
    var cid = 'c' + comSel;
    var delMes = cu.turnos.filter(function (t) { return t.comunidad === cid && t.id; });
    var sin = delMes.filter(function (t) { return !t.trabajador; }).length;
    var gente = {}; delMes.forEach(function (t) { if (t.trabajador) gente[t.trabajador] = true; });
    c.appendChild(h('div', { clase: 'kpis' },
      h('div', { clase: 'card kpi' }, h('b', { texto: String(delMes.length) }), h('span', { texto: 'turnos' })),
      h('div', { clase: 'card kpi' + (sin ? ' mal' : '') }, h('b', { texto: String(sin) }), h('span', { texto: 'sin cubrir' })),
      h('div', { clase: 'card kpi' }, h('b', { texto: String(Object.keys(gente).length) }), h('span', { texto: 'personas' }))));
    if (editar) c.appendChild(h('div', { clase: 'cm-acciones' },
      h('button', { type: 'button', clase: 'btn', id: 'usar-habitual', onclick: function () { formPreparar(com); } }, ic('cal', 20), 'Usar el horario habitual'),
      h('button', { type: 'button', clase: 'btn sec', onclick: function () { hojaPuestos(com); } }, ic('grid', 20), 'Turnos de ' + com.nombre)));
    else c.appendChild(h('button', { type: 'button', clase: 'btn sec', onclick: function () { hojaPuestos(com); } }, ic('grid', 20), 'Turnos de ' + com.nombre));

    if (!delMes.length) {
      c.appendChild(h('div', { clase: 'card vacio' }, h('h2', { texto: nombreMes(mesSel) + ' aún está vacío' }),
        editar ? 'Pulse «Usar el horario habitual» y se rellena el mes con los turnos de siempre. Luego cambie lo que haga falta.' : 'Todavía no se ha preparado este mes.'));
      return;
    }
    // v0.10.5 (Carlos, 14 dic: «un botón que muestre el cuadrante de la forma tradicional»).
    c.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'ver-tradicional', onclick: function () { cuadranteTradicional(com, cu, delMes); } },
      ic('grid', 20), 'Ver el cuadrante completo'));
    var porDia = {}; delMes.forEach(function (t) { (porDia[t.fecha] = porDia[t.fecha] || []).push(t); });
    for (var k = mesSel; k <= fin; k = CU.sumar(k, 1)) (function (k) {
      var ts = porDia[k]; if (!ts) return;
      var w = CU.diaSemana(k), fest = nombreFestivo(k);
      var tarjeta = h('div', { clase: 'card cm-dia' + (k === hoy ? ' hoy' : ''), id: 'dia-' + k },
        h('div', { clase: 'cm-t' }, h('b', {}, h('small', { texto: (k === hoy ? 'Hoy · ' : '') + U.mayus(U.diaCorto(k)) + ' ' }), String(U.deClave(k).getDate())),
          fest ? h('span', { clase: 'pill av', texto: fest }) : w >= 6 ? h('span', { clase: 'pill g', texto: 'Fin de semana' }) : null));
      ts.forEach(function (t) {
        var antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a) : null;
        tarjeta.appendChild(h(editar ? 'button' : 'div', { type: editar ? 'button' : null, clase: 'cm-p' + (t.trabajador ? '' : ' x'),
          onclick: editar ? function () { elegirPersonaTurno(t, com); } : null },
          h('span', { clase: 'h' }, t.desde + RANGO + t.hasta, t.nombre ? h('small', { texto: t.nombre }) : null),
          h('span', { clase: 'n' }, t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : 'Sin cubrir',
            antes ? h('small', { texto: 'Le tocaba a ' + antes.nombre }) : null),
          editar ? h('span', { clase: 'ed', 'aria-hidden': 'true' }, ic('pincel', 16)) : null));
      });
      c.appendChild(tarjeta);
    })(k);
    if (hayFijos) c.appendChild(h('button', { type: 'button', clase: 'btn sec', texto: 'Ver el horario semanal', onclick: function () { ir('horario'); } }));
    if (irAHoy) { irAHoy = false; var dh = $('dia-' + hoy); if (dh) setTimeout(function () { desliza(); dh.scrollIntoView({ block: 'center' }); }, 0); }
  }

  // v0.19 (Carlos, 19 dic: «quita de la tarjeta nombre comunidad y los 3 botones… en la tarjeta pon el nombre del día
  // completo y el número, le pones fondo a esa línea un color super profesional, abajo pones el turno una barra y seguido
  // el conserje… quita esa etiqueta de la derecha que dice el nombre del día»): con la barra Comunidad · Mes, la tarjeta
  // solo tiene los días (banda del color de la empresa con «Sábado 19») y cada turno «7:00 a 19:00 | Nombre».
  // Los botones («Usar el horario habitual», «Turnos de siempre», «Ver el cuadrante completo») pasan al panel «Comunidad».
  // Si el mes está vacío, la tarjeta sigue con su explicación y «Usar el horario habitual». En false, como la v0.18.
  var MES_TARJETA_LIMPIA = true;
  // v0.19.1 (Carlos: «quita del menú usar horario habitual, cuando uno escoja un mes sin programar lo muestras arriba»):
  // «Usar el horario habitual» ya no está en el panel «Comunidad»: sale arriba, en una tarjeta, si el mes de esa comunidad
  // está vacío. En false, en el panel como en la v0.19.
  var PREPARAR_ARRIBA = true;
  // v0.19.2 (Carlos: «quita turnos de siempre y ver el cuadrante completo»): fuera del panel «Comunidad». En false, vuelven.
  var COMUNIDAD_SIN_ACCIONES = true;
  // v0.19.3 (Carlos: «turnos de siempre y abajo usar turnos de siempre en el mes que voy a preparar»; «ya preparado, solamente
  // turnos de siempre, por si quieres modificar alguno»): arriba, en el mes vacío, «Turnos de siempre» y «Usar los turnos de
  // siempre en <mes>»; en el mes preparado, solo «Turnos de siempre». En false, como la v0.19.2.
  var SIEMPRE_ARRIBA = true;
  // v0.19.4 (Carlos: «sin preparar toda esa oración… solamente quedan los dos botones… quitarle el fondo blanco»): mes vacío →
  // arriba solo «Turnos de siempre» y «Usar turnos de siempre», sin tarjeta; la tarjeta de abajo dice «Sin preparar». En false, v0.19.3.
  var SOLO_BOTONES = true;
  function sinAcciones() { return COMUNIDAD_SIN_ACCIONES && !window.TURNOS_ACCIONES_COMUNIDAD; }
  function tarjetaLimpia() { return MES_TARJETA_LIMPIA && mesAbajo(); }
  function accionesComunidad(com, editar) {
    var m = mesSel, fin = finMes(m), cu = CU.construir(datos, m, fin), ps = puestosDe(com.id);
    var delMes = cu.turnos.filter(function (t) { return t.comunidad === 'c' + com.id && t.id; });
    var hayFijos = datos.fijos.some(function (f) { return String(f.comunidad_id) === String(com.id); });
    var acc = [];
    function fila(id, icono, titulo, sub, hacer) {
      return filaDp(false, icono, titulo, sub, false, null, function () { cerrarDesplegable(); hacer(); }, { id: id, 'data-acc': id });
    }
    if (ps.length && editar && !PREPARAR_ARRIBA) acc.push(fila('dp-usar-habitual', 'cal', 'Usar el horario habitual', 'Rellena ' + nombreMes(m).toLowerCase() + ' con los turnos de siempre', function () { formPreparar(com); }));
    if (ps.length) { if (!sinAcciones()) acc.push(fila('dp-puestos', 'grid', 'Turnos de siempre', 'Horas y personas de cada día', function () { hojaPuestos(com); })); }
    else if (editar) acc.push(fila('dp-anadir', 'mas', 'Añadir un turno', 'Los turnos de siempre de esta comunidad', function () { formPuesto(null, com); }));
    if (delMes.length && !sinAcciones()) acc.push(fila('dp-ver-tradicional', 'grid', 'Ver el cuadrante completo', 'Como la hoja de Excel', function () { cuadranteTradicional(com, cu, delMes); }));
    if (hayFijos) acc.push(fila('dp-horario', 'grid', 'Horario semanal', '', function () { ir('horario'); }));
    return acc.length ? [h('p', { clase: 'dp-sec', texto: com.nombre })].concat(acc) : [];
  }
  function mesLateral(c, coms, editar, hoy, fin) {
    if (!coms.length) { c.appendChild(h('div', { clase: 'card vacio', texto: 'No hay comunidades activas.' })); return; }
    var arriba = h('div', { id: 'mes-arriba' });
    var panel = h('div', { clase: 'hoyl-turnos mesl' }), barra = h('div', { clase: 'hoyl-barra', role: 'tablist', 'aria-label': 'Comunidades' });
    var cu = CU.construir(datos, mesSel, fin);
    var pisa = {}; if (editar && fin >= hoy) solapesEntre(mesSel > hoy ? mesSel : hoy, fin).forEach(function (s) { pisa[s.a.id] = s.b; pisa[s.b.id] = s.a; });
    function pintarPanel() {
      panel.innerHTML = ''; panel.scrollTop = 0;
      var com = porId(coms, comSel), ps = puestosDe(comSel), cid = 'c' + comSel;
      var hayFijos = datos.fijos.some(function (f) { return String(f.comunidad_id) === String(comSel); });
      var delMes = cu.turnos.filter(function (t) { return t.comunidad === cid && t.id; });
      var acc = h('div', { clase: 'mesl-acc' });
      if (ps.length && editar) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b prim', id: 'usar-habitual', onclick: function () { formPreparar(com); } }, ic('cal', 17), 'Usar el horario habitual'));
      if (ps.length) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b', onclick: function () { hojaPuestos(com); } }, ic('grid', 17), 'Turnos de siempre'));
      if (delMes.length) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b', id: 'ver-tradicional', onclick: function () { cuadranteTradicional(com, cu, delMes); } }, ic('grid', 17), 'Ver el cuadrante completo'));
      if (hayFijos) acc.appendChild(h('button', { type: 'button', clase: 'mesl-b', onclick: function () { ir('horario'); } }, ic('grid', 17), 'Horario semanal'));
      var limpia = tarjetaLimpia();
      // v0.19.1: mes sin preparar → arriba, fuera de la tarjeta, una tarjeta con «Usar el horario habitual».
      var arribaPreparar = limpia && PREPARAR_ARRIBA && ps.length && !delMes.length;
      arriba.innerHTML = '';
      if (filaElegir()) {
        // v0.65: sin «Turnos de siempre» ni «Cuadrante» arriba (Cuadrante, en el panel «Mes»); en el mes vacío, solo «Usar turnos de siempre».
        if (arribaPreparar && editar) arriba.appendChild(h('div', { clase: 'preparar-botones', id: 'estado-preparar' },
          h('button', { type: 'button', clase: 'btn', id: 'usar-habitual', onclick: function () { formPreparar(com); } }, ic('cal', 19), 'Usar turnos de siempre')));
      } else if (arribaPreparar && SOLO_BOTONES) {
        // v0.19.4: sin tarjeta ni textos: solo los dos botones, sobre el fondo.
        arriba.appendChild(h('div', { clase: 'preparar-botones', id: 'estado-preparar' },
          h('button', { type: 'button', clase: 'btn sec', id: 'turnos-siempre', onclick: function () { hojaPuestos(com); } }, ic('grid', 19), 'Turnos de siempre'),
          editar ? h('button', { type: 'button', clase: 'btn', id: 'usar-habitual', onclick: function () { formPreparar(com); } }, ic('cal', 19), 'Usar turnos de siempre') : null));
      } else if (arribaPreparar) {
        arriba.appendChild(h('div', { clase: 'card estado-mes preparar', id: 'estado-preparar' },
          h('p', { clase: 'em-t' }, h('b', { texto: 'Sin preparar' }), h('span', { clase: 'em-s', texto: editar
            ? nombreMes(mesSel) + ' aún está vacío en ' + com.nombre + (SIEMPRE_ARRIBA ? '. Revise los turnos de siempre y cópielos en el mes.' : '. Rellénelo con los turnos de siempre.')
            : 'Todavía no se ha preparado ' + nombreMes(mesSel).toLowerCase() + ' en ' + com.nombre + '.' })),
          SIEMPRE_ARRIBA ? h('button', { type: 'button', clase: 'btn sec', id: 'turnos-siempre', onclick: function () { hojaPuestos(com); } }, ic('grid', 19), 'Turnos de siempre') : null,
          editar ? h('button', { type: 'button', clase: 'btn', id: 'usar-habitual', onclick: function () { formPreparar(com); } }, ic('cal', 19),
            SIEMPRE_ARRIBA ? 'Usar los turnos de siempre en ' + nombreMes(mesSel).toLowerCase() : 'Usar el horario habitual') : null));
      } else if (panelJunto() && (ps.length || delMes.length)) {
        var enviadoMes = (datos.meses || []).some(function (m) { return m.mes === mesSel; });
        arriba.appendChild(h('div', { clase: 'card mes-panel', id: 'mes-panel' },
          enviadoMes && faltaMes && !FALTAN_ARRIBA ? (FALTAN_DESPLEGABLE ? avisoFaltan(faltaMes, cu, 'mp-falta', 'estado-mes')
            : h('p', { clase: 'mp-falta', id: 'estado-mes' }, ic('alerta', 18), faltaMes === 1 ? 'Falta 1 turno por cubrir.' : 'Faltan ' + faltaMes + ' turnos por cubrir.')) : null,
          h('div', { clase: 'mp-botones' },
            ps.length ? h('button', { type: 'button', clase: 'mp-b', id: 'turnos-siempre', onclick: function () { hojaPuestos(com); } }, ic('reloj', 20), h('span', { texto: 'Turnos de siempre' })) : null,
            delMes.length ? h('button', { type: 'button', clase: 'mp-b', id: 'ver-tradicional', onclick: function () { cuadranteTradicional(com, cu, delMes); } }, ic('grid', 20), h('span', { texto: 'Cuadrante' })) : null)));
      } else if (limpia && SIEMPRE_ARRIBA && ps.length) {
        // v0.19.3: mes ya preparado → arriba solo «Turnos de siempre», por si se quiere cambiar alguno.
        arriba.appendChild(h('button', { type: 'button', clase: 'btn sec siempre-arriba', id: 'turnos-siempre', onclick: function () { hojaPuestos(com); } }, ic('grid', 19), 'Turnos de siempre'));
      }
      if (!arribaPreparar && (!limpia || !delMes.length) && !(filaElegir() && !acc.children.length)) panel.appendChild(h('div', { clase: 'hoyl-p' }, limpia ? null : h('h3', { texto: com.nombre }), limpia ? (delMes.length ? null : acc) : acc));
      panel.classList.toggle('limpia', limpia);
      if (arribaPreparar) {
        panel.appendChild(h('p', { clase: 'hoyl-n mes-vacio', texto: SOLO_BOTONES ? 'Sin preparar' : 'Aún no hay turnos en ' + nombreMes(mesSel).toLowerCase() + '.' }));
      } else if (!ps.length) {
        panel.appendChild(h('p', { clase: 'hoyl-n', texto: 'Apunte una vez los turnos de esta comunidad: a qué hora se entra y se sale, qué días y quién los hace normalmente. Después, cada mes, un botón rellena el cuadrante.' }));
        if (editar) panel.appendChild(h('button', { type: 'button', clase: 'btn', onclick: function () { formPuesto(null, com); } }, ic('mas', 20), 'Añadir un turno'));
      } else if (!delMes.length) {
        panel.appendChild(h('p', { clase: 'hoyl-n', texto: editar ? nombreMes(mesSel) + ' aún está vacío. Pulse «Usar el horario habitual» y se rellena con los turnos de siempre.' : 'Todavía no se ha preparado este mes.' }));
      }
      var porDia = {}; delMes.forEach(function (t) { (porDia[t.fecha] = porDia[t.fecha] || []).push(t); });
      for (var k = mesSel; k <= fin; k = CU.sumar(k, 1)) (function (k) {
        var ts = porDia[k]; if (!ts) return;
        var fest = nombreFestivo(k), w = CU.diaSemana(k);
        var pas = DIAS_PASADOS_GRIS && k < hoy ? ' pasado' : '';
        var dia = limpia
          ? h('div', { clase: 'mesl-dia banda-dia' + (k === hoy ? ' hoy' : '') + pas, id: 'dia-' + k },
              h('div', { clase: 'mesl-f' }, h('b', { texto: (k === hoy ? 'Hoy · ' : '') + U.mayus(U.diaNombre(k)) + ' ' + U.deClave(k).getDate() }),
                fest ? h('span', { clase: 'pill av', texto: fest }) : null))
          : h('div', { clase: 'mesl-dia' + (k === hoy ? ' hoy' : '') + pas, id: 'dia-' + k },
          h('div', { clase: 'mesl-f' }, h('b', { texto: (k === hoy ? 'Hoy · ' : '') + U.mayus(U.diaCorto(k)) + ' ' + U.deClave(k).getDate() }),
            fest ? h('span', { clase: 'pill av', texto: fest }) : w >= 6 ? h('span', { clase: 'pill g', texto: w === 6 ? 'Sábado' : 'Domingo' }) : null));
        ts.forEach(function (t) {
          var p = t.trabajador ? porId(cu.trabajadores, t.trabajador) : null, antes = t.sustituye_a ? porId(cu.trabajadores, t.sustituye_a) : null;
          var esp = textoEsperando(t);
          dia.appendChild(h(editar ? 'button' : 'div', { type: editar ? 'button' : null, clase: 'hoyl-t mesl-t cm-p' + (p ? '' : ' x') + (esp ? ' espera' : ''),
            onclick: editar ? function () { elegirPersonaTurno(t, com); } : null },
            limpia ? h('span', { clase: 'linea' }, h('span', { clase: 'hh', texto: esPremium() ? horasT(t) : horasT(t).replace(' – ', ' a ') }), h('i', { clase: 'sep', 'aria-hidden': 'true' }),
                h('strong', { texto: p ? p.nombre : esp || 'Sin cubrir' })) : null,
            U.noche(t.fecha, t.desde) ? h('small', { clase: 'noche-t', texto: U.noche(t.fecha, t.desde) }) : null,
            limpia && t.nombre ? h('small', { texto: t.nombre }) : null,
            limpia ? null : h('span', { clase: 'hh', texto: horasT(t).replace(' – ', ' a ') + (t.nombre ? ' · ' + t.nombre : '') }),
            limpia ? null : h('strong', { texto: p ? p.nombre : esp || 'Sin cubrir' }),
            p && esp ? h('small', { clase: 'esp-l', texto: esp }) : null,
            pisa[t.id] ? h('small', { clase: 'esp-l pisa', texto: 'También en ' + sitioHora(pisa[t.id]) }) : null,
            antes ? h('small', { texto: 'Le tocaba a ' + antes.nombre + motivoFalta(t) }) : null,
            editar ? h('i', { clase: 'ed', 'aria-hidden': 'true' }, ic(esPremium() ? 'der' : 'pincel', 15)) : null));
        });
        panel.appendChild(dia);
      })(k);
      Array.prototype.forEach.call(barra.children, function (b) { var on = b.dataset.id === String(comSel); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      if (irADia) { var dd = $('dia-' + irADia); irADia = null; if (dd) setTimeout(function () { desliza(); panel.scrollTop = dd.offsetTop - (limpia ? 0 : 8); }, 0); }
      else if (irAHueco) { irAHueco = false; var xs = Array.prototype.map.call(panel.querySelectorAll('.cm-p.x'), function (x) { return x.closest('.mesl-dia'); }).filter(Boolean); var dx = xs.filter(function (d) { return d.id >= 'dia-' + hoy; })[0] || xs[0]; if (dx) setTimeout(function () { desliza(); panel.scrollTop = dx.offsetTop - (limpia ? 0 : 8); }, 0); }
      else if (irAHoy) { irAHoy = false; var dh = $('dia-' + hoy); if (dh) { desliza(); } if (dh) panel.scrollTop = dh.offsetTop - (limpia ? 0 : 8); }
      // Sin el botón «Hoy», el mes de hoy abre ya en el día de hoy.
      else if (!MES_BOTON_HOY && mesSel === hoy.slice(0, 8) + '01') setTimeout(function () { var d = $('dia-' + hoy); if (d && d.closest('.mesl') === panel) { desliza(); } if (d && d.closest('.mesl') === panel) panel.scrollTop = d.offsetTop - (limpia ? 0 : 8); }, 0);
    }
    coms.forEach(function (com) {
      barra.appendChild(h('button', { type: 'button', role: 'tab', 'data-id': String(com.id), onclick: function () { comSel = com.id; pintarPanel(); } }, h('span', { texto: com.nombre })));
    });
    var bloque = h('div', { clase: 'hoyl mesl-bloque' + (mesAbajo() ? ' sin-barra' : '') }, panel, mesAbajo() ? null : barra);
    c.appendChild(arriba);
    c.appendChild(bloque);
    pintarPanel();
    llenarHastaBarra(bloque, FIJOS_SUB ? 200 : 340);
    var elegido = barra.querySelector('.on'); if (elegido) barra.scrollTop = Math.max(0, elegido.offsetTop - barra.clientHeight + elegido.offsetHeight);
  }

  // v0.20.7 · Cada turno se cambia de uno en uno (Carlos: «mejor 1 a 1… no dejar la opción de todos los jueves o
  // selecciona fechas, para evitar errores»): sin «Todos los jueves» ni «Hasta…». En false vuelven las dos opciones.
  var SOLO_UN_DIA = true;
  // v0.31 (Carlos, 21 dic): en el mes, los días anteriores a hoy en gris (también «Sin cubrir»); se pueden tocar igual.
  var DIAS_PASADOS_GRIS = true;
  function soloUnDia() { return SOLO_UN_DIA && !window.TURNOS_VARIOS_DIAS; }

  // v0.20.6 · El bloque (Hoy, el mes) llena la pantalla hasta la barra de abajo, sin meterse debajo.
  // Antes se medía con la página ya deslizada: en Android, al deslizar se esconde la barra de Chrome, salta «resize»
  // y el bloque crecía lo deslizado, con lo último tapado por la barra. Ahora se mide desde arriba de la página,
  // y se vuelve a medir cuando cambia algo de encima (avisos, letra) o el alto de la pantalla.
  var AJUSTE_ALTO_FIJO = true;
  function llenarHastaBarra(bloque, minimo) {
    function medir() {
      if (!bloque.isConnected) { quitar(); return; }
      var tabs = document.querySelector('.tabs:not([hidden])');
      var alto = window.visualViewport && AJUSTE_ALTO_FIJO ? window.visualViewport.height : window.innerHeight;
      var abajo = tabs ? tabs.getBoundingClientRect().top : alto;
      var arriba = bloque.getBoundingClientRect().top + (AJUSTE_ALTO_FIJO ? (window.scrollY || 0) : 0);
      var alto2 = Math.max(minimo, Math.floor(abajo - arriba - 12));
      bloque.style.height = alto2 + 'px';
      // v0.64: que la página no sobre ni un píxel (si sobra, se movía «un pedazo» y la barra de Chrome bailaba).
      if (AJUSTE_ALTO_FIJO && FIJOS_SUB) {
        var sobra = document.documentElement.scrollHeight - window.innerHeight;
        if (sobra > 0) bloque.style.height = Math.max(minimo, alto2 - sobra) + 'px';
      }
    }
    var ro = AJUSTE_ALTO_FIJO && window.ResizeObserver ? new ResizeObserver(function () { medir(); }) : null;
    function quitar() {
      window.removeEventListener('resize', medir);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', medir);
      if (ro) ro.disconnect();
    }
    medir(); window.addEventListener('resize', medir);
    if (AJUSTE_ALTO_FIJO) {
      if (window.visualViewport) window.visualViewport.addEventListener('resize', medir);
      if (ro && bloque.parentNode) Array.prototype.forEach.call(bloque.parentNode.children, function (x) { if (x !== bloque) ro.observe(x); });
      // v0.64: el título que se encoge cambia el sitio de la lista: se vuelve a medir.
      var titV = ro && document.querySelector('#vista > .tit'); if (titV) ro.observe(titV);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(medir);
      setTimeout(medir, 300);
    }
  }

  // v0.11 · El estado del mes (todas las comunidades): borrador o enviado, y cuántos turnos faltan por cubrir.
  // En borrador, el botón «Enviar <mes> a los conserjes»: hasta entonces solo lo ven el dueño y Administración.
  var irAHoy = false;
  // v0.20.8 · Arriba del mes, un solo panel compacto (Carlos: «organiza bien ese panelcito de turnos de siempre, de
  // cuadrante, y el aviso de turnos por cubrir… bien profesional y más juntos»): el aviso en rojo arriba y debajo dos
  // botones lado a lado, «Turnos de siempre» y «Cuadrante» (la hoja tipo Excel). En false, como la v0.20.7.
  var PANEL_MES_JUNTO = true, faltaMes = 0;
  // v0.20.11 (Carlos: «cuando aparezca el aviso de faltan turnos por cubrir… le dé clic y se despliegue en las
  // comunidades en las que falta… y que esas comunidades uno les dé clic y se abra en la comunidad»): el aviso es un
  // botón; al tocarlo, debajo, cada comunidad con turnos sin cubrir y cuántos; al tocar una, se abre su mes en el primer
  // día sin cubrir. En false, el aviso solo informa, como antes.
  var FALTAN_DESPLEGABLE = true, irAHueco = false, faltanAbierto = false;
  // v0.20.12 (Carlos: «el aviso… pareciera que fuera de la comunidad en la que aparece… arriba del nombre de la
  // comunidad»): con el mes enviado, el aviso va solo, encima del nombre de la comunidad y del mes, y dice en cuántas
  // comunidades faltan («Faltan 5 turnos por cubrir en 2 comunidades»). Debajo, el panel solo con «Turnos de siempre» y
  // «Cuadrante». En false, el aviso dentro del panel, como la v0.20.11.
  var FALTAN_ARRIBA = true;
  // v0.24.3 (Carlos: «el aviso… sin la palabra primera… sin cubrir 7… en el refugio, en panorama 3, así»): «Sin cubrir:
  // 7 turnos en El Refugio y Panorama III», con el nombre de cada comunidad. En false, «Faltan 7 turnos por cubrir en 2 comunidades».
  var SIN_CUBRIR_PRIMERO = true;
  function listaNombres(ns) { return ns.length < 2 ? ns.join('') : ns.slice(0, -1).join(', ') + ' y ' + ns[ns.length - 1]; }
  function textoFaltan(sin, con) {
    if (SIN_CUBRIR_PRIMERO) {
      var tx = 'Sin cubrir: ' + sin + (sin === 1 ? ' turno' : ' turnos');
      return con.length ? tx + ' en ' + listaNombres(con.map(function (c) { return c.nombre; })) : tx;
    }
    var base = sin === 1 ? 'Falta 1 turno por cubrir' : 'Faltan ' + sin + ' turnos por cubrir';
    if (!FALTAN_ARRIBA || !con.length) return base + '.';
    return base + ' en ' + (con.length === 1 ? con[0].nombre : con.length + ' comunidades');
  }
  function esPremium() { return document.documentElement.classList.contains('premium'); }
  function lineaDatosMes(fin) {
    var cu = CU.construir(datos, mesSel, fin), cs = activas(), com = porId(cs, comSel) || cs[0];
    if (!com) return null;
    var n = cu.turnos.filter(function (t) { return t.id && t.comunidad === 'c' + com.id; }).length;
    var sin = cu.turnos.filter(function (t) { return t.id && !t.trabajador; }).length;
    if (!n && !sin) return null;
    var enviado = ENVIO_POR_COMUNIDAD ? filasMes(mesSel).length > 0 : (datos.meses || []).some(function (m) { return m.mes === mesSel; });
    return h('div', { clase: 'p-datos', id: 'mes-datos' },
      n ? h('span', { clase: 'pd-n' }, h('b', { texto: String(n) }), n === 1 ? ' turno' : ' turnos') : null,
      sin && enviado ? avisoFaltan(sin, cu, 'fa-arriba pd-sin', 'estado-mes') : null);
  }
  function avisoFaltan(sin, cu, clase, id) {
    var coms = activas(), cuenta = {};
    cu.turnos.forEach(function (t) { if (t.id && !t.trabajador) cuenta[t.comunidad] = (cuenta[t.comunidad] || 0) + 1; });
    var con = coms.filter(function (c) { return cuenta['c' + c.id]; });
    var lista = h('div', { clase: 'faltan-lista', id: 'faltan-lista', hidden: faltanAbierto ? null : true },
      con.map(function (c) {
        var n = cuenta['c' + c.id], on = String(c.id) === String(comSel);
        return h('button', { type: 'button', clase: 'faltan-com' + (on ? ' on' : ''), 'data-id': String(c.id), onclick: function () {
          comSel = c.id; irAHueco = true; faltanAbierto = false; ir('cuadrante');
        } }, h('b', { texto: c.nombre }), h('span', { texto: n === 1 ? '1 sin cubrir' : n + ' sin cubrir' }), ic('der', 16));
      }));
    var boton = h('button', { type: 'button', clase: clase + ' faltan-boton' + (faltanAbierto ? ' abierto' : ''), id: id, 'aria-expanded': String(faltanAbierto), onclick: function () {
      faltanAbierto = !faltanAbierto; lista.hidden = !faltanAbierto; boton.classList.toggle('abierto', faltanAbierto); boton.setAttribute('aria-expanded', String(faltanAbierto));
    } }, esPremium() ? null : ic('alerta', 18), esPremium()
        ? h('span', { clase: 'fb-t', 'aria-label': textoFaltan(sin, con) }, h('b', { texto: String(sin) }), ' sin cubrir' + (con.length ? ' · ' + listaNombres(con.map(function (c) { return c.nombre; })) : ''))
        : h('span', { clase: 'fb-t', texto: textoFaltan(sin, con) }), h('i', { clase: 'fb-v', 'aria-hidden': 'true' }, ic('abajo', 16)));
    return h('div', { clase: 'faltan' + (/^fa-arriba/.test(clase) ? ' faltan-arriba' : '') }, boton, lista);
  }
  function panelJunto() { return PANEL_MES_JUNTO && MES_LATERAL && TRES_PESTANAS && tarjetaLimpia() && SIEMPRE_ARRIBA; }
  function estadoMes(c) {
    faltaMes = 0;
    var fin = finMes(mesSel), mes = nombreMes(mesSel).toLowerCase();
    var hay = (datos.dia || []).some(function (d) { return d.fecha >= mesSel && d.fecha <= fin; });
    if (!hay) return;
    var cu = CU.construir(datos, mesSel, fin);
    var sin = cu.turnos.filter(function (t) { return t.id && !t.trabajador; }).length;
    if (ENVIO_POR_COMUNIDAD && panelJunto()) { estadoComunidad(c, cu, sin, mes); return; }
    var enviado = (datos.meses || []).some(function (m) { return m.mes === mesSel; });
    var faltan = sin ? (FALTAN_DESPLEGABLE ? avisoFaltan(sin, cu, 'em-falta', 'faltan-boton') : h('p', { clase: 'em-falta' }, ic('alerta', 17), sin === 1 ? 'Falta 1 turno por cubrir.' : 'Faltan ' + sin + ' turnos por cubrir.')) : null;
    if (enviado && !MES_TARJETA_ENVIADO) {
      // v0.20.8: con el panel junto, el aviso va dentro del panel de arriba del mes (lo pinta mesLateral).
      faltaMes = sin;
      if (panelJunto()) return;
      if (faltan) c.appendChild(h('div', { clase: 'card estado-mes ok solo-falta', id: 'estado-mes' }, faltan));
      return;
    }
    if (enviado) {
      c.appendChild(h('div', { clase: 'card estado-mes ok', id: 'estado-mes' },
        h('p', { clase: 'em-t' }, ic('check', 18), h('b', { texto: 'Enviado' }), h('span', { clase: 'em-s', texto: 'Los conserjes ya lo ven en su móvil.' })), faltan));
      return;
    }
    var editar = puede('editar_cuadrante');
    c.appendChild(h('div', { clase: 'card estado-mes borr', id: 'estado-mes' },
      h('p', { clase: 'em-t' }, h('b', { texto: 'Borrador' }), h('span', { clase: 'em-s', texto: 'Los conserjes aún no ven ' + mes + '.' })),
      faltan,
      editar ? h('button', { type: 'button', clase: 'btn', id: 'enviar-mes', onclick: async function (ev) {
        var b = ev.currentTarget;
        var txt = (sin ? (sin === 1 ? 'Queda 1 turno sin cubrir. ' : 'Quedan ' + sin + ' turnos sin cubrir. ') : '') +
          '¿Enviar ' + mes + ' a los conserjes? Desde ahora lo verán en su móvil, y lo que cambie después también.';
        if (!(await preguntar({ titulo: '¿Enviar ' + mes + ' a los conserjes?', texto: 'Desde ahora, cada cambio les llegará automáticamente.', aviso: sin ? (sin === 1 ? 'Queda 1 turno sin cubrir.' : 'Quedan ' + sin + ' turnos sin cubrir.') : '', si: 'Enviar' }, txt))) return;
        b.disabled = true;
        try { await B.llamar('enviar_mes_turnos', { p_mes: mesSel }); await hecho(U.mayus(mes) + ' enviado a los conserjes.'); }
        catch (e) { alert(B.mensaje(e)); b.disabled = false; }
      } }, ic('nav', 20), 'Enviar ' + mes + ' a los conserjes') : null));
  }

  // v0.22: el estado del mes de la comunidad elegida. Enviada: nada (el aviso de lo que falta va arriba). En borrador:
  // «Borrador» junto al mes y el botón fino para enviarla.
  var ENVIO_HOJA = true;   // v0.26.2: en false, la pregunta del navegador de antes
  function estadoComunidad(c, cu, sin, mes) {
    faltaMes = sin;
    var com = porId(activas(), comSel); if (!com) return;
    var fs = filasMes(mesSel, com.id);
    if (!fs.length || !fs.some(function (d) { return d.borrador; })) return;
    var h1 = vista.querySelector('.tit-fila h1');
    if (h1 && !h1.querySelector('.mes-pill')) { h1.classList.add('con-pill'); h1.appendChild(h('span', { clase: 'mes-pill', id: 'mes-borrador' }, h('i', { 'aria-hidden': 'true' }), 'Borrador')); }
    if (!puede('editar_cuadrante')) return;
    var sinC = cu.turnos.filter(function (t) { return t.id && !t.trabajador && t.comunidad === 'c' + com.id; }).length;
    c.appendChild(h('button', { type: 'button', clase: 'btn enviar-fino', id: 'enviar-mes', onclick: async function (ev) {
      var b = ev.currentTarget;
      async function enviar() {
        b.disabled = true;
        try { await B.llamar('enviar_mes_comunidad_turnos', { p_mes: mesSel, p_comunidad: com.id }); await hecho(U.mayus(mes) + ' de ' + com.nombre + ' enviado a los conserjes.'); }
        catch (e) { alert(B.mensaje(e)); b.disabled = false; }
      }
      if (!ENVIO_HOJA) {
        var txt = (sinC ? (sinC === 1 ? 'En ' + com.nombre + ' queda 1 turno sin cubrir. ' : 'En ' + com.nombre + ' quedan ' + sinC + ' turnos sin cubrir. ') : '') +
          '¿Enviar ' + mes + ' de ' + com.nombre + ' a sus conserjes? Desde ahora lo verán en su móvil, y lo que cambie después también. Las demás comunidades siguen como están.';
        if (confirmar(txt)) enviar();
        return;
      }
      // v0.26.2 (Carlos, 20 dic: «Enviar actualización de turnos a los conserjes de… quita el título…»): hoja propia de la app. v0.26.3: más corta («más corto y claro… que adelante es automático»).
      var caja = h('div', { clase: 'salir-preg envio-preg', id: 'envio-preg' },
        h('p', { texto: 'Desde ahora, cada cambio les llegará automáticamente.' }),
        sinC ? h('p', { clase: 'envio-sin', texto: sinC === 1 ? 'Queda 1 turno sin cubrir.' : 'Quedan ' + sinC + ' turnos sin cubrir.' }) : null,
        h('button', { type: 'button', clase: 'btn', id: 'envio-si', onclick: function () { U.cerrarHoja(); enviar(); } }, ic('nav', 20), 'Enviar'),
        h('button', { type: 'button', clase: 'btn sec', id: 'envio-no', onclick: function () { U.cerrarHoja(); } }, 'Cancelar'));
      U.abrirHoja('¿Enviar ' + mes + ' a los conserjes de ' + com.nombre + '?', caja);
    } }, ic('nav', 18), h('span', { texto: 'Enviar a los conserjes de ' + com.nombre })));
  }

  // Cuadrante tradicional (v0.10.5): como las hojas de siempre. Una tabla por semana: filas = horas de cada turno,
  // columnas = días de lunes a domingo, en cada casilla quién lo hace. En rojo, lo que no es lo de siempre
  // (otra persona que la habitual) y los turnos sin cubrir. Solo para mirar; se cambia tocando el día en la lista.
  function cuadranteTradicional(com, cu, delMes) {
    var cid = String(com.id).replace(/^c/, ''), ps = puestosDe(cid), hoy = U.hoy();
    var porPuesto = {}; ps.forEach(function (p) { porPuesto[p.id] = p; });
    function claveFila(t) { return t.puesto ? 'p' + t.puesto : 'h' + t.desde + '-' + t.hasta; }
    var filas = {}, orden = [];
    delMes.forEach(function (t) {
      var kf = claveFila(t);
      if (!filas[kf]) { filas[kf] = { desde: t.desde, hasta: t.hasta, nombre: t.nombre, franja: t.franja }; orden.push(kf); }
    });
    var ORD = { manana: 0, tarde: 1, noche: 2 };
    orden.sort(function (x, y) { var a = filas[x], b = filas[y]; return (ORD[a.franja] - ORD[b.franja]) || CU.ordenHora(a.desde) - CU.ordenHora(b.desde) || (a.nombre || '').localeCompare(b.nombre || ''); });
    var celda = {}; delMes.forEach(function (t) { celda[claveFila(t) + '|' + t.fecha] = t; });
    function nombreDe(t) { return t.trabajador ? porId(cu.trabajadores, t.trabajador).nombre : null; }
    function distinto(t) {
      var p = t.puesto && porPuesto[t.puesto]; if (!p || !t.trabajador) return false;
      var w = esFestivo(t.fecha) ? 7 : CU.diaSemana(t.fecha), hab = (p.personas || {})[String(w)];
      return hab != null && String(hab) !== t.trabajador.slice(1);
    }
    var cuerpoT = h('div', { clase: 'ct-cuerpo' });
    var fin = finMes(mesSel), lunes = CU.sumar(mesSel, 1 - CU.diaSemana(mesSel));
    for (var l = lunes; l <= fin; l = CU.sumar(l, 7)) {
      var cab = h('tr', {}, h('th', { clase: 'ct-h', texto: 'Hora' }));
      var dias = [];
      for (var i = 0; i < 7; i++) {
        var k = CU.sumar(l, i), dentro = k >= mesSel && k <= fin; dias.push(dentro ? k : null);
        cab.appendChild(h('th', { clase: (dentro ? '' : 'fuera') + (k === hoy ? ' hoy' : '') + (dentro && esFestivo(k) ? ' fest' : '') },
          dentro ? [U.DIAS[i].toUpperCase() + ' ' + U.deClave(k).getDate(), esFestivo(k) ? h('small', { texto: 'Festivo' }) : null] : ''));
      }
      var tabla = h('table', { clase: 'ct-tabla' }, h('thead', {}, cab));
      var tb = h('tbody');
      orden.forEach(function (kf) {
        var f = filas[kf];
        var tr = h('tr', {}, h('th', { clase: 'ct-h' }, f.desde + RANGO + f.hasta, f.nombre ? h('small', { texto: f.nombre }) : null));
        dias.forEach(function (k) {
          var t = k && celda[kf + '|' + k];
          if (!t) { tr.appendChild(h('td', { clase: k ? '' : 'fuera' })); return; }
          var n = nombreDe(t);
          tr.appendChild(h('td', { clase: (!n ? 'sin' : distinto(t) ? 'rojo' : '') + (k === hoy ? ' hoy' : ''), texto: n || 'Sin cubrir' }));
        });
        tb.appendChild(tr);
      });
      tabla.appendChild(tb);
      cuerpoT.appendChild(h('div', { clase: 'ct-semana' }, tabla));
    }
    var capa = h('div', { clase: 'ct ct-pantalla', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cuadrante de ' + com.nombre },
      h('div', { clase: 'ct-cab' },
        h('div', {}, h('small', { texto: nombreMes(mesSel).toUpperCase() }), h('b', { texto: com.nombre })),
        h('button', { type: 'button', clase: 'ct-cerrar', 'aria-label': 'Cerrar', onclick: cerrar }, '×')),
      h('p', { clase: 'ct-nota' }, h('i', { clase: 'ct-rojo' }), 'En rojo, lo que no es lo de siempre. Gire el móvil para verlo más grande.'),
      cuerpoT);
    var idA = null;
    function cerrar() { capa.remove(); document.body.classList.remove('sin-scroll'); if (idA != null) U.atrasQuitar(idA); idA = null; }
    document.body.appendChild(capa); document.body.classList.add('sin-scroll');
    if (U.atrasAbrir) idA = U.atrasAbrir(function () { idA = null; cerrar(); });
  }

  // Quién hace un turno: ese día, todos los mismos días de la semana del mes o hasta una fecha.
  // v0.11 · Quién NO puede hacer un turno: { idPersona: {desde, hasta, com} si trabaja a esa hora (también la noche
  // de la víspera que pasa de medianoche), o {aus: 'vacaciones'…} si está fuera ese día }. El resto está libre.
  function disponibilidad(t) {
    function min(hhmm) { var p = String(hhmm || '0:0').split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
    function tramo(x, base) { var a = base + min(x.desde), b = base + min(x.hasta); if (b <= a) b += 1440; return [a, b]; }
    var ayer = CU.sumar(t.fecha, -1), man = CU.sumar(t.fecha, 1);
    var cu = CU.construir(datos, ayer, man), yo = tramo(t, 1440), ocup = {};
    cu.turnos.forEach(function (x) {
      if (!x.trabajador || (t.id && x.id === t.id) || !x.desde) return;
      var base = x.fecha === ayer ? 0 : x.fecha === t.fecha ? 1440 : 2880, r = tramo(x, base);
      if (r[0] < yo[1] && yo[0] < r[1]) ocup[x.trabajador.slice(1)] = { desde: x.desde, hasta: x.hasta, com: x.comunidad };
    });
    cu.ausencias.forEach(function (a) {
      if (a.desde <= t.fecha && (!a.hasta || a.hasta >= t.fecha)) ocup[a.trabajador.slice(1)] = { aus: NOVEDADES ? NOV[novDe({ id: a.id, novedad: a.novedad, motivo: a.tipo })][0] : (a.tipo === 'ausencia' ? 'ausente ese día' : a.tipo) };
    });
    return ocup;
  }

  // v0.20.9 (Carlos: «los que suelen trabajar primero, el más descansado, antes y después… después los libres, el más
  // descansado… una línea, descansa antes del turno tantas horas, descansa después… si es más de un día, libre»):
  // cuánto descansa cada persona antes y después del turno que se va a cubrir. { id: {antes, despues} } en minutos;
  // null = más de un día sin turno (libre). En false, la línea de antes («Libre · suele trabajar aquí»).
  var DESCANSO_LINEA = true;
  function descansos(t) {
    function min(hhmm) { var p = String(hhmm || '0:0').split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
    var desde = CU.sumar(t.fecha, -2), hasta = CU.sumar(t.fecha, 2);
    var cu = CU.construir(datos, desde, hasta), dias = {};
    for (var i = -2; i <= 2; i++) dias[CU.sumar(t.fecha, i)] = i * 1440;
    var S = min(t.desde), E = min(t.hasta); if (E <= S) E += 1440;
    var res = {};
    cu.turnos.forEach(function (x) {
      if (!x.trabajador || (t.id && x.id === t.id) || !x.desde || dias[x.fecha] == null) return;
      var a = dias[x.fecha] + min(x.desde), b = dias[x.fecha] + min(x.hasta); if (b <= a) b += 1440;
      var id = x.trabajador.slice(1), r = res[id] || (res[id] = { antes: null, despues: null });
      if (b <= S && S - b < 1440 && (r.antes == null || S - b < r.antes)) r.antes = S - b;
      if (a >= E && a - E < 1440 && (r.despues == null || a - E < r.despues)) r.despues = a - E;
    });
    return res;
  }
  function horasTexto(m) { var hh = Math.floor(m / 60), mm = m % 60; return hh + ' h' + (mm ? ' ' + (mm < 10 ? '0' : '') + mm : ''); }
  // v0.24.1 (Carlos: «antes libre, guion, después libre… si no, antes 8 horas, después 16 horas»): «Antes: libre – Después:
  // 16 h». Libre = 24 h o más sin turno. En false, la frase de la v0.20.9 («Libre antes y después del turno»).
  var DESCANSO_CORTO = true;
  // v0.59 · Carlos (25 dic, tras la opinión y la maqueta: «Sí»): «0 h» de descanso pasaba desapercibido; ahora dice
  // «Sin descanso antes/después del turno» en rojo (se puede elegir igual). En false, «Antes: 0 h – Después: …».
  var SIN_DESCANSO_ROJO = true;
  function lineaDescanso(d) {
    d = d || {};
    if (DESCANSO_CORTO) {
      if (SIN_DESCANSO_ROJO && (d.antes === 0 || d.despues === 0))
        return d.antes === 0 && d.despues === 0 ? 'Sin descanso antes ni después del turno' : d.antes === 0 ? 'Sin descanso antes del turno' : 'Sin descanso después del turno';
      var lado = function (m) { return m == null ? 'libre' : horasTexto(m); };
      return 'Antes: ' + lado(d.antes) + ' – Después: ' + lado(d.despues);
    }
    if (d.antes == null && d.despues == null) return 'Libre antes y después del turno';
    var antes = d.antes == null ? 'Libre antes' : d.antes === 0 ? 'Sin descanso antes' : 'Descansa ' + horasTexto(d.antes) + ' antes';
    var despues = d.despues == null ? 'libre después' : d.despues === 0 ? 'sin descanso después' : horasTexto(d.despues) + ' después';
    return antes + ' · ' + despues;
  }
  function puntosDescanso(d) {
    var a = d && d.antes != null ? d.antes : 100000, b = d && d.despues != null ? d.despues : 100000;
    return [Math.min(a, b), a + b];
  }

  // v0.20.5 (Carlos: «pedir confirmación de cada que lo seleccione… día por día»): antes de guardar quién hace un
  // turno, una pregunta por cada día («¿Poner a Pedro el jueves 3, de 7:00 a 19:00, en El Refugio?»), también si se
  // eligió «Todos los jueves» o «Hasta…». Solo se guardan los días con «Sí». Después: «Hecho. Pedro ya lo ve en su
  // app.» (o, si el mes está en borrador, que lo verá al enviarlo). En false, se guarda sin preguntar, como antes.
  var CONFIRMAR_CADA_DIA = true;
  function preguntaDia(texto, si, n, total) {
    return new Promise(function (resolver) {
      var av = document.getElementById('aviso'); if (av) av.hidden = true;
      var capa = h('div', { clase: 'conf-capa', id: 'conf-dia', role: 'dialog', 'aria-modal': 'true' });
      var idA = null;
      function fin(v) { capa.remove(); if (idA != null) U.atrasQuitar(idA); idA = null; resolver(v); }
      capa.appendChild(h('div', { clase: 'conf-caja' },
        total > 1 ? h('p', { clase: 'conf-n', texto: 'Día ' + n + ' de ' + total }) : null,
        h('p', { clase: 'conf-t' }, texto),
        h('button', { type: 'button', clase: 'btn', id: 'conf-si', texto: si, onclick: function () { fin(true); } }),
        h('button', { type: 'button', clase: 'btn sec', id: 'conf-no', texto: total > 1 ? 'No, este día no' : 'No', onclick: function () { fin(false); } })));
      document.body.appendChild(capa);
      if (U.atrasAbrir) idA = U.atrasAbrir(function () { idA = null; fin(false); });
    });
  }
  async function confirmarDias(lst, elegido, com) {
    var porId = {}; (datos.dia || []).forEach(function (d) { porId[d.id] = d; });
    var nom = elegido ? nombreTra(elegido) : '';
    var dias = lst.map(function (id) { return porId[id]; }).filter(function (d) {
      return d && String(d.trabajador_id || '') !== String(elegido || '');
    });
    if (!dias.length) dias = lst.map(function (id) { return porId[id]; }).filter(Boolean);
    dias.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
    var ok = [];
    for (var i = 0; i < dias.length; i++) {
      var d = dias[i], f = U.deClave(d.fecha);
      var cuando = [h('b', { texto: U.diaNombre(d.fecha).toLowerCase() + ' ' + f.getDate() }), ', de ' + CU.hora(d.desde) + ' a ' + CU.hora(d.hasta) + ', en ' + com.nombre + '?'];
      var texto = elegido ? ['¿Poner a ', h('b', { texto: nom }), ' el '].concat(cuando) : ['¿Dejar sin cubrir el '].concat(cuando);
      if (await preguntaDia(texto, elegido ? 'Sí, poner a ' + nom.split(' ')[0] : 'Sí, dejar sin cubrir', i + 1, dias.length)) ok.push(d.id);
    }
    return ok;
  }
  // v0.95 · La revisión a fondo (Carlos, 30 dic: «Si arreglalos»).
  // SIN_PISAR: al guardar quién hace un turno, si otra persona lo cambió mientras tanto, no se guarda encima: se dice quién lo
  // tiene ahora. REFRESCO_SOLO: la pantalla se pone al día sola (cada 2 min y al volver a la app). AVISO_SOLAPES: enseña lo
  // que ya estuviera en dos sitios a la vez. Ponerlo nuevo no se puede (Carlos: «Eso es ilógico»): lo impide la base. En false, cada uno como en la v0.94.
  var SIN_PISAR = true, REFRESCO_SOLO = true, AVISO_SOLAPES = true;
  async function guardarTurnos(ids, quien, tenian, t, deshacer) {
    noDisponible(ids, quien, deshacer);
    if (!SIN_PISAR || !tenian) { await B.llamar('cambiar_turnos_dia_turnos', { p_ids: ids, p_trabajador: quien }); return; }
    var r = await B.llamar('cambiar_turnos_si_turnos', { p_ids: ids, p_trabajador: quien, p_tenian: ids.map(function (id) { return tenian[id] == null ? null : tenian[id]; }) });
    if (!r || r.resultado !== 'cambiado') return;
    quitarSiguiente(); U.cerrarHoja(); quedarEnSuDia(t); await recargar();
    var com = porId(activas(), t.comunidad.slice(1));
    var quienFue = r.por ? r.por + ' lo ha ' + (r.quitado ? 'quitado' : 'cambiado') + ' hace poco. ' : '';
    preguntar({ titulo: r.quitado ? 'Este turno ya no está' : 'Este turno acaba de cambiar',
      texto: quienFue + (r.quitado ? '' : r.lo_tiene ? 'Ahora lo tiene ' + r.lo_tiene + '. ' : 'Ahora está sin cubrir. ') + 'Lo que usted eligió no se ha guardado.',
      si: r.quitado || !com ? 'Entendido' : 'Ver el turno', no: 'Cerrar' }, 'Este turno acaba de cambiar. Lo que usted eligió no se ha guardado.')
      .then(function (ok) { if (ok && !r.quitado && com) elegirPersonaTurno(turnoAhora(t), com); });
    throw new Error('TURNO_CAMBIADO');
  }
  function yaAvisado(e) { return !!e && e.message === 'TURNO_CAMBIADO'; }
  async function mirarCambios() {
    if (!REFRESCO_SOLO || document.hidden || !ctx || !datos || !datos.firma || $('cab').hidden || B.red().sin || /conserje|enc/.test(vista.className) || !veCuadrante()) return;
    if (Date.now() - datos.leidoEn < 20000) return;
    var d = datos;
    d.leidoEn = Date.now();
    var r = await B.llamar('datos_turnos', { p_desde: d.desde, p_hasta: d.hasta }).catch(function () { return null; });
    if (r && !r._copia && datos === d && JSON.stringify(r) !== d.firma) alDia();
  }
  setInterval(mirarCambios, 120000);
  document.addEventListener('visibilitychange', mirarCambios);

  // Quién está en dos sitios a la vez, de un día a otro: [{ id, a, b }] (a empieza antes que b).
  function solapesEntre(ini, fin) {
    if (!AVISO_SOLAPES || !datos || !datos.desde) return [];
    var de = CU.sumar(ini, -1), al = CU.sumar(fin, 1), por = {}, res = [];
    if (de < datos.desde) de = datos.desde;
    if (al > datos.hasta) al = datos.hasta;
    if (al < de) return [];
    var cu; try { cu = CU.construir(datos, de, al); } catch (e) { B.notar(e); return []; }
    cu.turnos.forEach(function (t) {
      if (!t.id || !t.trabajador || !t.desde) return;
      var x = Math.round(Date.parse(t.fecha + 'T00:00:00Z') / 6e4) + minutosHora(t.desde);
      (por[t.trabajador] = por[t.trabajador] || []).push({ t: t, x: x, y: x + minTurno(t) });
    });
    Object.keys(por).forEach(function (k) {
      var l = por[k].sort(function (a, b) { return a.x - b.x; });
      for (var i = 0; i < l.length; i++) for (var j = i + 1; j < l.length && l[j].x < l[i].y; j++)
        if (l[j].t.fecha >= ini && l[i].t.fecha <= fin) res.push({ id: k.slice(1), a: l[i].t, b: l[j].t, x: l[j].x });
    });
    return res.sort(function (a, b) { return a.x - b.x; });
  }
  function sitioHora(t) { return nombreCom(t.comunidad.slice(1)) + ', de ' + CU.hora(t.desde) + ' a ' + CU.hora(t.hasta); }
  function hojaSolapes(lst) {
    var caja = h('div', { clase: 'card lst', style: 'box-shadow:0 0 0 1px var(--linea)' });
    lst.slice(0, 60).forEach(function (s) {
      caja.appendChild(h('button', { type: 'button', clase: 'f', onclick: function () { U.cerrarHoja(); abrirHueco(s.b); } },
        h('div', { clase: 't' }, h('b', { texto: nombreTra(s.id) + ' · ' + cuandoCorto(s.b.fecha) }), h('span', { texto: sitioHora(s.a) + ' y ' + sitioHora(s.b) })), ic('der', 18)));
    });
    U.abrirHoja('En dos sitios a la vez', h('div', { id: 'hoja-solapes' }, h('p', { clase: 'nota', style: 'padding:2px 0 10px', texto: 'Toque uno para poner a otra persona.' }), caja));
  }
  // Por qué no conviene poner a alguien ese día (d: el turno tal como está guardado).
  function ocupacion(d, quien) {
    if (!quien) return null;
    try { return disponibilidad({ id: d.id, fecha: d.fecha, desde: CU.hora(d.desde), hasta: CU.hora(d.hasta) })[quien] || null; } catch (e) { B.notar(e); return null; }
  }
  // Nadie en dos sitios a la vez ni trabajando un día que no trabaja: se dice por qué y no se guarda.
  function noDisponible(ids, quien, deshacer) {
    if (!quien) return;
    (datos.dia || []).forEach(function (d) {
      if (ids.map(String).indexOf(String(d.id)) < 0 || String(d.trabajador_id) === String(quien)) return;
      var o = ocupacion(d, quien); if (!o || (o.aus && deshacer)) return;
      var pila = nombreTra(quien).split(' ')[0], e = new Error('PERSONA_OCUPADA');
      e.texto = o.aus ? 'Ese día ' + pila + ' no trabaja (' + o.aus.toLowerCase() + '). Elija a otra persona.'
        : pila + ' ya trabaja a esa hora en ' + nombreCom(o.com.slice(1)) + ', de ' + CU.hora(o.desde) + ' a ' + CU.hora(o.hasta) + '. ' + (deshacer ? 'No se puede deshacer.' : 'Elija a otra persona.');
      throw e;
    });
  }
  function textoHecho(lst, elegido) {
    var meses = {}; (datos.dia || []).forEach(function (d) { if (lst.indexOf(d.id) >= 0) meses[d.fecha.slice(0, 8) + '01'] = true; });
    var borr = ENVIO_POR_COMUNIDAD
      ? Object.keys(meses).filter(function (m) { return (datos.dia || []).some(function (d) { return lst.indexOf(d.id) >= 0 && d.borrador && d.fecha.slice(0, 8) + '01' === m; }); })
      : Object.keys(meses).filter(function (m) { return !(datos.meses || []).some(function (x) { return x.mes === m; }); });
    var cuantos = lst.length === 1 ? '' : ' (' + lst.length + ' días)';
    var pila = elegido ? nombreTra(elegido).split(' ')[0] : '', suyo = (datos.dia || []).filter(function (d) { return lst.indexOf(d.id) >= 0; })[0];
    var fuera = suyo && ocupacion(suyo, elegido);
    if (fuera && fuera.aus) return 'Guardado' + cuantos + ', pero ese día ' + pila + ' no trabaja (' + fuera.aus.toLowerCase() + '): el turno sigue sin cubrir.';
    if (borr.length) return 'Guardado' + cuantos + '. Los conserjes lo verán cuando envíe ' + nombreMes(borr[0]).toLowerCase().replace(/ \d{4}$/, '') + '.';
    if (!elegido) return 'Hecho' + cuantos + '. El turno queda sin cubrir.';
    // v0.95: solo dice que lo ve quien de verdad tiene la app (y ve ese día: enseña los próximos 30).
    if (!datos.conAppSabe) return 'Hecho' + cuantos + '. El turno es de ' + pila + '.';
    if (!tieneApp(elegido)) return 'Hecho' + cuantos + '. ' + pila + ' no tiene la app: avísele usted.';
    if (suyo && suyo.fecha > CU.sumar(U.hoy(), 30)) return 'Hecho' + cuantos + '. ' + pila + ' lo verá en su app cuando falten 30 días.';
    return 'Hecho' + cuantos + '. ' + pila + ' ya lo ve en su app.';
  }

  // v0.21 (Carlos, 20 dic: «haz esos 3 los primeros»): tres ayudas para quien pone los turnos.
  //  · INICIO_PENDIENTE: arriba de Inicio, «Pendiente» dice qué hay que hacer (huecos, mes sin preparar o sin enviar);
  //    cada fila lleva directo a lo que toca. Si no hay nada, «Todo al día».
  //  · SIGUIENTE_HUECO: al guardar un turno, si quedan huecos, un aviso con «Siguiente hueco» abre el próximo.
  //  · BOTON_FIJO: en «¿Quién hace este turno?», el botón de guardar va fijo abajo y dice «Poner a Ana en este turno»;
  //    «Quitar este turno» queda al final, más discreto.  En false, cada uno como en la v0.20.13.
  var INICIO_PENDIENTE = true, SIGUIENTE_HUECO = true, BOTON_FIJO = true, irADia = null;
  function huecosEntre(desde, hasta) {
    if (!datos || !datos.dia || !datos.desde) return [];
    if (desde < datos.desde) desde = datos.desde;
    if (hasta > datos.hasta) hasta = datos.hasta;
    if (hasta < desde) return [];
    var cu; try { cu = CU.construir(datos, desde, hasta); } catch (e) { B.notar(e); return []; }
    var act = {}; activas().forEach(function (c) { act['c' + c.id] = true; });
    var r = cu.turnos.filter(function (t) { return t.id && !t.trabajador && act[t.comunidad]; });
    var pos = {}; r.forEach(function (t, i) { pos[t.id] = i; });
    return r.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : pos[a.id] - pos[b.id]; });
  }
  function cuandoCorto(k) {
    var hoy = U.hoy();
    if (k === hoy) return 'Hoy';
    if (k === CU.sumar(hoy, 1)) return 'Mañana';
    return U.mayus(U.diaNombre(k)) + ' ' + U.deClave(k).getDate();
  }
  function textoHueco(t) { return cuandoCorto(t.fecha) + ' · ' + nombreCom(t.comunidad.slice(1)) + ' · ' + CU.hora(t.desde) + ' a ' + CU.hora(t.hasta); }
  function abrirHueco(t) {
    var com = porId(activas(), t.comunidad.slice(1)); if (!com) return;
    quitarSiguiente();
    comSel = com.id; mesSel = t.fecha.slice(0, 8) + '01'; seccion = 'turnos'; irADia = t.fecha;
    if (pestana === 'cuadrante') pintar(); else ir('cuadrante');
    if (puede('editar_cuadrante')) elegirPersonaTurno(t, com);
  }
  function abrirMes(m, comId) {
    quitarSiguiente();
    mesSel = m; seccion = 'turnos'; if (comId) comSel = comId;
    ir('cuadrante');
  }
  // v0.99.1 (Carlos, 2 ene 2027: «no hay turnos programados en unas comunidades y la aplicación no me dice urgencia»): solo se
  // avisaba del mes sin preparar antes de empezar; ya empezado, callaba. Ahora sale lo primero y en rojo, igual que el mes
  // empezado sin enviar, y «Hoy» no dice que todo está cubierto. En false, como la v0.99.
  var MES_EMPEZADO = true;
  function leidoEntero(a, b) { return !!datos && !!datos.desde && datos.desde <= a && datos.hasta >= b; }
  // Comunidades con turnos de siempre que no tienen ningún turno en el mes de hoy (vacío si no está leído entero: no se inventa).
  function sinPrepararYa() {
    var m = U.hoy().slice(0, 8) + '01', f = finMes(m), con = {};
    if (!MES_EMPEZADO || !leidoEntero(m, f)) return [];
    (datos.dia || []).forEach(function (d) { if (d.fecha >= m && d.fecha <= f) con[d.comunidad_id] = true; });
    return activas().filter(function (c) { return !con[c.id] && puestosDe(c.id).length; });
  }
  // Qué queda por hacer, de hoy a fin del mes que viene.
  function pendientes() {
    var hoy = U.hoy(), mes1 = hoy.slice(0, 8) + '01', mes2 = otroMes(mes1, 1), fin1 = finMes(mes1), fin2 = finMes(mes2);
    var enviado = function (m) { return (datos.meses || []).some(function (x) { return x.mes === m; }); };
    var preparadas = function (m, f) {
      var con = {}; (datos.dia || []).forEach(function (d) { if (d.fecha >= m && d.fecha <= f) con[d.comunidad_id] = true; });
      return con;
    };
    var conPuestos = activas().filter(function (c) { return puestosDe(c.id).length; });
    var filas = [];
    // Este mes
    var ya = sinPrepararYa();
    if (ya.length) filas.push({ id: 'pend-preparar-ya', tono: 'mal', ico: 'alerta', t: nombreMes(mes1) + ' sin preparar en ' + dondeTexto(ya),
      s: (ya.length > 1 ? ya.map(function (c) { return c.nombre; }).join(', ').replace(/, ([^,]*)$/, ' y $1') + ' · ' : '') + 'El mes ya ha empezado y no hay ningún turno puesto', ir: function () { abrirMes(mes1, ya[0].id); } });
    var h1 = huecosEntre(hoy, fin1), prep1 = preparadas(mes1, fin1), hay1 = Object.keys(prep1).length > 0;
    if (h1.length) filas.push({ id: 'pend-huecos', tono: 'mal', ico: 'alerta', t: (h1.length === 1 ? 'Falta 1 turno por cubrir' : 'Faltan ' + h1.length + ' turnos por cubrir') + ' en ' + nombreMes(mes1).toLowerCase(),
      s: 'El más cercano: ' + textoHueco(h1[0]), ir: function () { abrirHueco(h1[0]); } });
    var sol = solapesEntre(hoy, fin2);
    if (sol.length) filas.push({ id: 'pend-solapes', tono: 'av', ico: 'users', t: sol.length === 1 ? nombreTra(sol[0].id) + ' está en dos sitios a la vez' : sol.length + ' veces alguien está en dos sitios a la vez',
      s: (sol.length === 1 ? '' : nombreTra(sol[0].id) + ', ') + cuandoCorto(sol[0].b.fecha) + ': ' + sitioHora(sol[0].a) + ' y ' + sitioHora(sol[0].b), ir: function () { if (sol.length === 1) abrirHueco(sol[0].b); else hojaSolapes(sol); } });
    var esp = ESPERAR_RESPUESTA ? esperandoTodo() : [];
    // v0.24.1: cada turno que espera respuesta, en su fila (hasta 5; si hay más, «Ver los N»).
    if (esp.length && PENDIENTE_CADA_ESPERA) {
      esp.slice(0, esp.length > 5 ? 4 : 5).forEach(function (x, i) {
        var masViejo = x.esperas.reduce(function (m, e) { return !m || e.creado_en < m ? e.creado_en : m; }, null);
        filas.push({ id: i ? 'pend-espera-' + i : 'pend-esperas', tono: 'av', ico: 'chat', t: 'Esperando respuesta de ' + nombresEspera(x.esperas) + porLa(x),
          s: textoHueco(x.turno) + loTiene(x.turno) + ' · Le preguntó ' + haceCuanto(masViejo), ir: function () { abrirHueco(x.turno); } });
      });
      if (esp.length > 5) filas.push({ id: 'pend-esperas-todas', tono: 'av', ico: 'chat', t: 'Ver las ' + esp.length + ' respuestas que espera', s: 'Del más cercano al más lejano', ir: function () { hojaEsperando(esp); } });
    } else if (esp.length) filas.push({ id: 'pend-esperas', tono: 'av', ico: 'chat',
      t: 'Esperando respuesta: ' + (esp.length === 1 ? '1 turno' : esp.length + ' turnos'),
      s: esp.length === 1 ? nombresEspera(esp[0].esperas) + ' · ' + textoHueco(esp[0].turno) : 'El primero: ' + textoHueco(esp[0].turno),
      ir: function () { if (esp.length === 1) abrirHueco(esp[0].turno); else hojaEsperando(esp); } });
    var b1 = ENVIO_POR_COMUNIDAD ? borradorEn(mes1) : null;
    if (BORRADOR && ENVIO_POR_COMUNIDAD && b1.length) filas.push({ id: 'pend-enviar-1', tono: MES_EMPEZADO ? 'mal' : 'av', ico: MES_EMPEZADO ? 'alerta' : 'cal', t: nombreMes(mes1) + ' sin enviar en ' + dondeTexto(b1), s: (MES_EMPEZADO ? 'El mes ya ha empezado y sus' : 'Sus') + ' conserjes aún no lo ven', ir: function () { abrirMes(mes1, b1[0].id); } });
    else if (BORRADOR && !ENVIO_POR_COMUNIDAD && hay1 && !enviado(mes1)) filas.push({ id: 'pend-enviar-1', tono: 'av', ico: 'cal', t: nombreMes(mes1) + ' sin enviar', s: 'Los conserjes aún no lo ven', ir: function () { abrirMes(mes1); } });
    // El mes que viene
    var faltanDias = Math.round((U.deClave(mes2) - U.deClave(hoy)) / 864e5);
    var prep2 = preparadas(mes2, fin2), sinPrep = conPuestos.filter(function (c) { return !prep2[c.id]; });
    var mesN = nombreMes(mes2);
    if (sinPrep.length && faltanDias <= 15 && (!MES_EMPEZADO || leidoEntero(mes2, fin2))) filas.push({ id: 'pend-preparar', tono: 'av', ico: 'cal',
      t: mesN + ' sin preparar' + (sinPrep.length < conPuestos.length ? ' en ' + (sinPrep.length === 1 ? sinPrep[0].nombre : sinPrep.length + ' comunidades') : ''),
      s: faltanDias === 1 ? 'Empieza mañana' : 'Empieza en ' + faltanDias + ' días', ir: function () { abrirMes(mes2, sinPrep[0].id); } });
    if (Object.keys(prep2).length) {
      var h2 = huecosEntre(mes2, fin2), b2 = ENVIO_POR_COMUNIDAD ? borradorEn(mes2) : [], env2 = ENVIO_POR_COMUNIDAD ? !b2.length : enviado(mes2);
      var fh = h2.length ? (h2.length === 1 ? 'falta 1 turno por cubrir' : 'faltan ' + h2.length + ' turnos por cubrir') : '';
      if (BORRADOR && !env2) filas.push({ id: 'pend-enviar-2', tono: 'av', ico: 'cal', t: mesN + ' en borrador' + (b2.length ? ' en ' + dondeTexto(b2) : ''),
        s: (fh ? U.mayus(fh) + ' · ' : '') + 'Los conserjes aún no lo ven', ir: function () {
          if (b2.length) { var hb = h2.filter(function (t) { return t.comunidad === 'c' + b2[0].id; })[0]; if (hb) abrirHueco(hb); else abrirMes(mes2, b2[0].id); return; }
          if (h2.length) abrirHueco(h2[0]); else abrirMes(mes2); } });
      else if (h2.length) filas.push({ id: 'pend-huecos-2', tono: 'mal', ico: 'alerta', t: U.mayus(fh) + ' en ' + mesN.toLowerCase(),
        s: 'El primero: ' + textoHueco(h2[0]), ir: function () { abrirHueco(h2[0]); } });
    }
    return filas;
  }
  // v0.26.5 (Carlos, 21 dic: «la pantalla del dueño la va a ver en una tarjeta. Ahí le da clic y ahí le va a mostrar
  // los pendientes»): en el Inicio del dueño, «Pendiente» es la primera tarjeta (a lo ancho, con cuántas cosas hay);
  // al tocarla se abre la pantalla «Pendiente» con la lista. Administración sigue con la lista en Inicio.
  // En «Ver como» Administración, la de Administración. En false, todos como Administración.
  var INICIO_DUENO = true;
  function pintarPendiente() {
    var n = pendientes().length;
    vista.appendChild(pestanaSec('Pendiente', n ? (n === 1 ? '1 cosa por hacer' : n + ' cosas por hacer') : 'Todo al día'));
    var c = cuerpo();
    c.appendChild(tarjetaPendiente());
  }
  function inicioDueno() { return INICIO_DUENO && !!yo.es_dueno; }
  // v0.27 (Carlos, 21 dic: «Sí, haz horas del mes»; idea 1 de «Ideas para el dueño»): en el Inicio del dueño, la
  // tarjeta «Horas del mes» abre su pantalla: las horas de cada comunidad (para facturar) y de cada persona (para la
  // nómina), con flechas para otros meses y «Descargar para la gestoría» (Excel). Cuenta los turnos puestos en el
  // cuadrante de todo el mes, también los días que faltan; la noche que pasa de medianoche cuenta entera.
  // Sin cambios en la base. En false, sin tarjeta.
  var HORAS_DUENO = true;
  // v0.29 (Carlos, 21 dic: «en vez de horas del mes, un nombre más empresarial, como informes del mes»): la tarjeta y su
  // pantalla se llaman «Informes del mes». Para volver al nombre de antes, poner aquí 'Horas del mes'.
  var HORAS_TITULO = 'Informes del mes';
  // v0.29 (Carlos, 21 dic: «dos pestañas, comunidades y personas, para que no se vea una chorrera larga… dejando el mes
  // arriba»): debajo del mes y del total, las pestañas «Comunidades» (abre primero; cada una con su informe en PDF) y
  // «Personas» (con la descarga para la gestoría). Se recuerda la elegida al cambiar de mes. En false, la lista de antes.
  var HORAS_PESTANAS = true;
  // v0.29.1 (Carlos, 21 dic: «quitar cuenta los turnos puestos en el cuadrante… cada que abra a leer eso no tiene sentido…
  // quita también lo que hay abajo de diciembre, el total de horas, el total de turnos y los turnos sin cubrir»): sin la
  // línea del total ni la nota del final. Cada comunidad sigue con sus horas, sus turnos y sus sin cubrir en rojo, y el
  // total del mes sigue en la tarjeta de Inicio. En true, vuelven.
  var HORAS_TOTAL_ARRIBA = false, HORAS_NOTA = false;
  // v0.30 (Carlos, 21 dic: «empieza con más informes del mes»; plan A1): tercera pestaña «Servicio» con el % de turnos
  // cubiertos del mes, cómo ha ido mes a mes (hasta 6 meses) y las sustituciones (turnos que hizo otra persona que la
  // habitual de ese turno, y quién cubrió más). En «Personas», una barra con el reparto de horas. Sin cambios en la base.
  // En false, como la v0.29.1.
  var HORAS_SERVICIO = true, HORAS_BARRAS = true;
  var horasMesSel = null, horasCache = {}, horasPestana = 'com';
  function minTurno(x) {
    var d = x.desde, hh = x.hasta;
    if ((!d || !hh) && x.franja) { var fr = F()[x.franja]; if (fr) { d = fr.desde; hh = fr.hasta; } }
    if (!d || !hh) return 0;
    return (minutosHora(hh) - minutosHora(d) + 1440) % 1440 || 1440;
  }
  // Horas de un mes con unos datos que lo cubren: { com: {id: {min, n}}, per: {id: {min, n}}, sinMin, sinN, total }.
  function resumenHoras(d, m) {
    var fin = finMes(m), r = { com: {}, per: {}, sinMin: 0, sinN: 0, total: 0, n: 0 };
    var cu; try { cu = CU.construir(d, m, fin, { archivadas: true }); } catch (e) { B.notar(e); return r; }
    cu.turnos.forEach(function (x) {
      if (x.fecha < m || x.fecha > fin) return;
      var mi = minTurno(x); if (!mi) return;
      var c = String(x.comunidad).replace(/^c/, '');
      var rc = r.com[c] = r.com[c] || { min: 0, n: 0, sinMin: 0, sinN: 0 };
      if (!x.trabajador) { rc.sinMin += mi; rc.sinN++; r.sinMin += mi; r.sinN++; return; }
      rc.min += mi; rc.n++; r.total += mi; r.n++;
      var p = String(x.trabajador).replace(/^t/, '');
      var rp = r.per[p] = r.per[p] || { min: 0, n: 0 };
      rp.min += mi; rp.n++;
    });
    return r;
  }
  // Sustituciones de un mes: turnos puestos con otra persona que la habitual de ese turno ese día (festivo = domingo).
  function resumenSustituciones(d, m, comId) {
    var fin = finMes(m), r = { n: 0, min: 0, per: {}, com: {} };
    var porP = {}; (d.puestos || []).forEach(function (p) { porP[p.id] = p; });
    var fest = {}; (d.festivos || []).forEach(function (f) { fest[f.fecha] = true; });
    var cu; try { cu = CU.construir(d, m, fin, { archivadas: true }); } catch (e) { B.notar(e); return r; }
    cu.turnos.forEach(function (x) {
      if (x.fecha < m || x.fecha > fin || !x.trabajador) return;
      if (comId != null && String(x.comunidad).replace(/^c/, '') !== String(comId)) return;
      var p = x.puesto && porP[x.puesto]; if (!p) return;
      var hab = (p.personas || {})[String(fest[x.fecha] ? 7 : CU.diaSemana(x.fecha))];
      var quien = String(x.trabajador).replace(/^t/, '');
      if (hab == null || String(hab) === quien) return;
      var mi = minTurno(x); r.n++; r.min += mi;
      var rp = r.per[quien] = r.per[quien] || { n: 0, min: 0 }; rp.n++; rp.min += mi;
      var c = String(x.comunidad).replace(/^c/, ''); r.com[c] = (r.com[c] || 0) + 1;
    });
    return r;
  }
  function pctCubiertos(n, sin) { var t = n + sin; if (!t) return null; var p = Math.round(n * 100 / t); return sin && p === 100 ? 99 : p; }
  function horasCortas(min) { return textoHoras(min).replace(',0 h', ' h'); }
  function datosDelMes(m) {
    if (datos && datos.desde && datos.desde <= m && finMes(m) <= datos.hasta) return Promise.resolve(datos);
    if (horasCache[m]) return Promise.resolve(horasCache[m]);
    return B.llamar('datos_turnos', { p_desde: m, p_hasta: finMes(m) }).then(function (d) { d.desde = m; d.hasta = finMes(m); horasCache[m] = d; return d; });
  }
  function subHorasInicio() {
    var m = U.hoy().slice(0, 8) + '01';
    if (!(datos && datos.desde <= m && finMes(m) <= datos.hasta)) return 'Por comunidad y por persona';
    var r = resumenHoras(datos, m);
    return MESES_T[U.deClave(m).getMonth()] + ': ' + horasCortas(r.total);
  }
  function pintarHoras() {
    if (informesBarra()) return pintarInformes();
    var hoyM = U.hoy().slice(0, 8) + '01';
    var m = horasMesSel || hoyM, minM = otroMes(hoyM, -12), maxM = otroMes(hoyM, 2);
    vista.appendChild(pestanaSec(HORAS_TITULO, nombreMes(m)));
    var c = cuerpo();
    var atras = h('button', { type: 'button', clase: 'hm-fl', id: 'horas-atras', 'aria-label': 'Mes anterior', disabled: m <= minM, onclick: function () { horasMesSel = otroMes(m, -1); pintar(); } }, ic('izq', 22));
    var adel = h('button', { type: 'button', clase: 'hm-fl', id: 'horas-adelante', 'aria-label': 'Mes siguiente', disabled: m >= maxM, onclick: function () { horasMesSel = otroMes(m, 1); pintar(); } }, ic('der', 22));
    c.appendChild(h('div', { clase: 'hm-mes' }, atras, h('b', { id: 'horas-mes', texto: nombreMes(m) + (U.deClave(m).getFullYear() === U.deClave(U.hoy()).getFullYear() ? ' ' + U.deClave(m).getFullYear() : '') }), adel));
    var zona = h('div', { id: 'horas-zona' }, h('p', { clase: 'nota', texto: 'Cargando…' }));
    c.appendChild(zona);
    datosDelMes(m).then(function (d) {
      if (pestana !== 'horas' || (horasMesSel || hoyM) !== m) return;
      zona.innerHTML = '';
      var r = resumenHoras(d, m);
      var coms = (d.comunidades || []).filter(function (x) { return r.com[x.id]; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
      var pers = (d.trabajadores || []).filter(function (x) { return r.per[x.id]; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
      if (!coms.length) { zona.appendChild(h('div', { clase: 'card vacio', id: 'horas-vacio', texto: 'No hay turnos en ' + nombreMes(m).toLowerCase() + '.' })); return; }
      if (HORAS_TOTAL_ARRIBA) zona.appendChild(h('p', { clase: 'hm-total', id: 'horas-total' }, h('b', { texto: horasCortas(r.total) }), ' en total · ' + (r.n === 1 ? '1 turno' : r.n + ' turnos'),
        r.sinN ? h('span', { clase: 'hm-sin', texto: ' · ' + (r.sinN === 1 ? '1 sin cubrir' : r.sinN + ' sin cubrir') }) : null));
      function fila(nombre, min, sub, rojo) {
        return h('div', { clase: 'hm-f' }, h('div', { clase: 'hm-n' }, h('b', { texto: nombre }), sub ? h('small', { clase: rojo ? 'mal' : '', texto: sub }) : null), h('span', { clase: 'hm-h', texto: horasCortas(min) }));
      }
      var tarjCom = h('div', { clase: 'card hm-card', id: 'horas-com' }, coms.map(function (x) {
        var q = r.com[x.id];
        var f = fila(x.nombre, q.min, (q.n === 1 ? '1 turno' : q.n + ' turnos') + (q.sinN ? ' · ' + (q.sinN === 1 ? '1 sin cubrir' : q.sinN + ' sin cubrir') + ' (' + horasCortas(q.sinMin) + ')' : ''), !!q.sinN);
        if (!INFORME_PDF) return f;
        f.appendChild(h('i', { clase: 'hm-v', 'aria-hidden': 'true' }, ic('der', 18)));
        return h('button', { type: 'button', clase: 'hm-b', id: 'horas-inf-' + x.id, 'aria-label': 'Informe de ' + x.nombre, onclick: function () { hojaInforme(d, m, x, r); } }, f);
      }));
      var maxPer = 0; pers.forEach(function (x) { maxPer = Math.max(maxPer, r.per[x.id].min); });
      var tarjPer = h('div', { clase: 'card hm-card', id: 'horas-per' }, pers.map(function (x) {
        var q = r.per[x.id];
        var f = fila(x.nombre, q.min, q.n === 1 ? '1 turno' : q.n + ' turnos');
        if (HORAS_BARRAS && maxPer) f.querySelector('.hm-n').appendChild(h('span', { clase: 'hm-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(3, Math.round(q.min * 100 / maxPer)) + '%' })));
        return f;
      }));
      var descargar = h('button', { type: 'button', clase: 'btn sec', id: 'horas-descargar', onclick: function () { descargarHoras(m, r, coms, pers); } }, ic('abajo', 18), ' Descargar para la gestoría (Excel)');
      var nota = h('p', { clase: 'nota', texto: 'Cuenta los turnos puestos en el cuadrante de todo el mes, también los días que faltan.' });
      if (!HORAS_PESTANAS) {
        zona.appendChild(h('p', { clase: 'etq', texto: INFORME_PDF ? 'Por comunidad · toque una para su informe en PDF' : 'Por comunidad' }));
        zona.appendChild(tarjCom);
        zona.appendChild(h('p', { clase: 'etq', texto: 'Por persona' }));
        zona.appendChild(tarjPer); zona.appendChild(descargar); zona.appendChild(nota);
        return;
      }
      var panCom = h('div', { id: 'horas-pan-com', role: 'tabpanel' },
        INFORME_PDF ? h('p', { clase: 'hm-ayuda', texto: 'Toque una comunidad para su informe en PDF.' }) : null, tarjCom);
      var panPer = h('div', { id: 'horas-pan-per', role: 'tabpanel' }, tarjPer, descargar);
      var bCom = h('button', { type: 'button', role: 'tab', id: 'horas-tab-com', texto: 'Comunidades', onclick: function () { verPestana('com'); } });
      var bPer = h('button', { type: 'button', role: 'tab', id: 'horas-tab-per', texto: 'Personas', onclick: function () { verPestana('per'); } });
      var panSer = HORAS_SERVICIO ? panelServicio(d, m, r, pers) : null;
      var bSer = HORAS_SERVICIO ? h('button', { type: 'button', role: 'tab', id: 'horas-tab-ser', texto: 'Servicio', onclick: function () { verPestana('ser'); } }) : null;
      function verPestana(cual) {
        if (cual === 'ser' && !panSer) cual = 'com';
        horasPestana = cual;
        [['com', bCom, panCom], ['per', bPer, panPer], ['ser', bSer, panSer]].forEach(function (x) {
          if (!x[1]) return;
          x[1].className = cual === x[0] ? 'on' : ''; x[1].setAttribute('aria-selected', String(cual === x[0])); x[2].hidden = cual !== x[0];
        });
      }
      zona.appendChild(h('div', { clase: 'seg hm-seg', role: 'tablist', id: 'horas-pestanas' }, bCom, bPer, bSer));
      zona.appendChild(panCom); zona.appendChild(panPer); if (panSer) zona.appendChild(panSer); if (HORAS_NOTA) zona.appendChild(nota);
      verPestana(horasPestana);
    }).catch(function (e) { zona.innerHTML = ''; zona.appendChild(h('p', { clase: 'error', texto: B.mensaje(e) })); });
  }
  // Pestaña «Servicio»: % cubiertos del mes, mes a mes (hasta 6 meses con turnos) y sustituciones.
  function panelServicio(d, m, r, pers) {
    var pan = h('div', { id: 'horas-pan-ser', role: 'tabpanel' });
    var pct = pctCubiertos(r.n, r.sinN), tot = r.n + r.sinN;
    pan.appendChild(h('div', { clase: 'card hm-card hm-kpi', id: 'ser-cubiertos' },
      h('b', { clase: 'hm-kpi-n' + (r.sinN ? ' mal' : ''), texto: pct + ' %' }),
      h('span', { texto: 'de turnos cubiertos · ' + r.n + ' de ' + (tot === 1 ? '1 turno' : tot + ' turnos') }),
      r.sinN ? h('small', { clase: 'mal', texto: (r.sinN === 1 ? '1 sin cubrir' : r.sinN + ' sin cubrir') + ' (' + horasCortas(r.sinMin) + ')' }) : h('small', { texto: 'Todos los turnos tienen persona.' })));
    // Mes a mes
    pan.appendChild(h('p', { clase: 'etq', texto: 'Mes a mes' }));
    var tMes = h('div', { clase: 'card hm-card', id: 'ser-meses' }, h('p', { clase: 'nota', texto: 'Cargando…' }));
    pan.appendChild(tMes);
    var hoyM = U.hoy().slice(0, 8) + '01', minM = otroMes(hoyM, -12), meses = [];
    for (var i = 5; i >= 0; i--) { var mm = otroMes(m, -i); if (mm >= minM) meses.push(mm); }
    Promise.all(meses.map(function (mm) { return (mm === m ? Promise.resolve(d) : datosDelMes(mm)).then(function (dd) { var x = resumenHoras(dd, mm); return { m: mm, n: x.n, sin: x.sinN }; }, function () { return { m: mm, n: 0, sin: 0 }; }); }))
      .then(function (lista) {
        tMes.innerHTML = '';
        lista.filter(function (x) { return x.n + x.sin > 0; }).forEach(function (x) {
          var p = pctCubiertos(x.n, x.sin);
          tMes.appendChild(h('div', { clase: 'hm-f hm-mesf' + (x.m === m ? ' on' : '') },
            h('div', { clase: 'hm-n' }, h('b', { texto: MESES_T[U.deClave(x.m).getMonth()] + (U.deClave(x.m).getFullYear() !== U.deClave(hoyM).getFullYear() ? ' ' + U.deClave(x.m).getFullYear() : '') }),
              h('small', { clase: x.sin ? 'mal' : '', texto: x.sin ? (x.sin === 1 ? '1 sin cubrir' : x.sin + ' sin cubrir') : 'Todo cubierto' }),
              h('span', { clase: 'hm-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(3, p) + '%' }))),
            h('span', { clase: 'hm-h', texto: p + ' %' })));
        });
        if (!tMes.children.length) tMes.appendChild(h('p', { clase: 'nota', texto: 'Sin datos de otros meses.' }));
      });
    // Sustituciones
    var s = resumenSustituciones(d, m);
    pan.appendChild(h('p', { clase: 'etq', texto: 'Sustituciones' }));
    var tSus = h('div', { clase: 'card hm-card', id: 'ser-sust' });
    if (!s.n) tSus.appendChild(h('p', { clase: 'nota', id: 'ser-sust-ninguna', texto: 'Este mes todos los turnos los hace la persona habitual.' }));
    else {
      tSus.appendChild(h('p', { clase: 'hm-sus-tot', id: 'ser-sust-total' }, h('b', { texto: s.n === 1 ? '1 turno' : s.n + ' turnos' }), ' los hizo una persona distinta de la habitual (' + horasCortas(s.min) + ').'));
      var nom = {}; pers.concat(d.trabajadores || []).forEach(function (t) { nom[t.id] = t.nombre; });
      Object.keys(s.per).sort(function (a, b) { return s.per[b].n - s.per[a].n || String(nom[a] || '').localeCompare(String(nom[b] || ''), 'es'); }).forEach(function (id) {
        var q = s.per[id];
        tSus.appendChild(h('div', { clase: 'hm-f' }, h('div', { clase: 'hm-n' }, h('b', { texto: nom[id] || 'Persona' }), h('small', { texto: 'Cubrió ' + (q.n === 1 ? '1 turno' : q.n + ' turnos') })), h('span', { clase: 'hm-h', texto: horasCortas(q.min) })));
      });
    }
    pan.appendChild(tSus);
    return pan;
  }
  // v0.28 · Informe mensual en PDF para cada comunidad (Carlos, 21 dic: «Sí, haz el informe mensual en PDF»; idea 3 de
  // «Ideas para el dueño»): desde «Horas del mes», al tocar una comunidad sale una hoja con «Poner el nombre de cada
  // conserje», «Compartir» (WhatsApp, correo… donde el móvil lo deja) y «Descargar PDF». El PDF lleva el nombre, el
  // color y el logo de la empresa, el % de turnos cubiertos, las horas de servicio y el detalle por día. Nunca
  // motivos de ausencia ni teléfonos. Se hace en el móvil (js/informe-pdf.js); sin cambios en la base. En false, sin informe.
  var INFORME_PDF = true;
  var informeNombres = true;
  function datosInforme(d, m, com, r) {
    var fin = finMes(m), q = r.com[com.id] || { min: 0, n: 0, sinMin: 0, sinN: 0 };
    var nom = {}; (d.trabajadores || []).forEach(function (t) { nom[t.id] = t.nombre; });
    var cu; try { cu = CU.construir(d, m, fin, { archivadas: true }); } catch (e) { B.notar(e); cu = { turnos: [] }; }
    var orden = function (x) { var mi = x.desde ? minutosHora(x.desde) : 0; return mi < 300 ? mi + 1440 : mi; };
    var ts = cu.turnos.filter(function (x) { return x.fecha >= m && x.fecha <= fin && String(x.comunidad).replace(/^c/, '') === String(com.id) && minTurno(x); })
      .sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : orden(a) - orden(b); });
    var filas = ts.map(function (x) {
      var de = x.desde, a = x.hasta;
      if ((!de || !a) && x.franja && F()[x.franja]) { de = F()[x.franja].desde; a = F()[x.franja].hasta; }
      return { dia: U.mayus(U.diaNombre(x.fecha)).slice(0, 3) + ' ' + U.deClave(x.fecha).getDate(), horario: CU.hora(de) + RANGO + CU.hora(a),
        persona: x.trabajador ? (nom[String(x.trabajador).replace(/^t/, '')] || 'Asignado') : null };
    });
    var hoy = U.hoy(), mesMin = MESES_T[U.deClave(m).getMonth()].toLowerCase(), anio = U.deClave(m).getFullYear();
    var previstos = '';
    if (hoy >= m && hoy < fin) previstos = INF_PREVISTOS_CLARO
      ? U.mayus(mesMin) + ' aún no ha terminado: los turnos del ' + U.deClave(hoy).getDate() + ' al ' + U.deClave(fin).getDate() + ' todavía no se han hecho; son los que hay previstos en el cuadrante.'
      : 'Del ' + U.deClave(hoy).getDate() + ' al ' + U.deClave(fin).getDate() + ' de ' + mesMin + ', turnos previstos en el cuadrante.';
    else if (hoy < m) previstos = INF_PREVISTOS_CLARO
      ? U.mayus(mesMin) + ' aún no ha empezado: todos los turnos son los que hay previstos en el cuadrante.'
      : 'Turnos previstos en el cuadrante: el mes aún no ha empezado.';
    var hd = U.deClave(hoy), dd = function (n) { return (n < 10 ? '0' : '') + n; };
    var marca = yo.marca || {};
    var color = (getComputedStyle(document.documentElement).getPropertyValue('--marca') || '').trim() || marca.color || '#1F4E99';
    return { empresa: marca.nombre || (yo.empresa && yo.empresa.nombre) || 'Turnos', color: color, logo: marca.logo || '',
      comunidad: com.nombre, mes: MESES_T[U.deClave(m).getMonth()] + ' ' + anio, mesMin: mesMin + ' de ' + anio,
      cubiertos: q.n, total: q.n + q.sinN, sinCubrir: q.sinN, horas: horasCortas(q.min), conNombres: informeNombres,
      filas: filas, previstos: previstos,
      hecho: 'Datos del cuadrante a ' + dd(hd.getDate()) + '/' + dd(hd.getMonth() + 1) + '/' + hd.getFullYear() + ' · Turnos de autonomIA Lab' };
  }
  function nombreInforme(m, com) {
    var limpio = String(com.nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return 'informe-' + (limpio || 'comunidad') + '-' + MESES_T[U.deClave(m).getMonth()].toLowerCase() + '-' + U.deClave(m).getFullYear() + '.pdf';
  }
  function hojaInforme(d, m, com, r) {
    var q = r.com[com.id] || { n: 0, sinN: 0, min: 0 };
    var tit = h('div', { clase: 'inf-tit' }, h('small', { texto: 'Informe de ' + nombreMes(m).toLowerCase() }), h('h3', { texto: com.nombre }));
    var ck = h('input', { type: 'checkbox', name: 'nombres', id: 'inf-nombres' }); ck.checked = informeNombres;
    ck.addEventListener('change', function () { informeNombres = ck.checked; });
    var estado = h('p', { clase: 'nota', id: 'inf-estado', hidden: true });
    var pct = (q.n + q.sinN) ? Math.round(q.n * 100 / (q.n + q.sinN)) : 100; if (q.sinN && pct === 100) pct = 99;
    function hacer(compartir) { return hacerInforme(d, m, com, r, compartir, estado); }
    var puedeCompartir = !!(navigator.canShare && typeof File === 'function');
    U.abrirHoja(tit, h('div', { clase: 'inf' },
      h('p', { clase: 'inf-res', id: 'inf-resumen' }, h('b', { texto: pct + ' %' }), ' de turnos cubiertos · ' + horasCortas(q.min) + ' de servicio'),
      h('p', { clase: 'nota', texto: 'Para el presidente de la comunidad, con el nombre, el color y el logo de su empresa. Sin motivos de ausencia ni teléfonos.' }),
      h('label', { clase: 'opcion' }, h('div', {}, h('b', { texto: 'Poner el nombre de cada conserje' }), h('span', { texto: 'Si no, cada turno dice «Cubierto» o «Sin cubrir».' })), ck),
      puedeCompartir ? h('button', { type: 'button', clase: 'btn', id: 'inf-compartir', onclick: function () { hacer(true); } }, 'Compartir (WhatsApp, correo…)') : null,
      h('button', { type: 'button', clase: 'btn' + (puedeCompartir ? ' sec' : ''), id: 'inf-descargar', onclick: function () { hacer(false); } }, ic('abajo', 18), ' Descargar PDF'),
      estado));
  }
  // Hace el PDF de una comunidad y lo comparte (WhatsApp, correo… donde el móvil lo deja) o lo descarga.
  async function hacerInforme(d, m, com, r, compartir, estado) {
      estado.hidden = false; estado.className = 'nota'; estado.textContent = 'Preparando el informe…';
      try {
        var bytes = await window.TurnosPDF.informe(datosInforme(d, m, com, r));
        var nombre = nombreInforme(m, com), blob = new Blob([bytes], { type: 'application/pdf' });
        var b = ''; for (var i = 0; i < bytes.length; i += 8192) b += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        window.TURNOS_ULTIMA_DESCARGA = { nombre: nombre, base64: btoa(b), tamano: bytes.length, conNombres: informeNombres };
        var archivo = typeof File === 'function' ? new File([blob], nombre, { type: 'application/pdf' }) : null;
        if (compartir && archivo && navigator.canShare && navigator.canShare({ files: [archivo] })) {
          try { await navigator.share({ files: [archivo], title: 'Informe de ' + com.nombre }); estado.hidden = true; return; }
          catch (e) { if (e && e.name === 'AbortError') { estado.hidden = true; return; } }
        }
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        estado.textContent = 'Informe descargado: ' + nombre;
      } catch (e) { B.notar(e); estado.className = 'error'; estado.textContent = 'No se pudo hacer el informe. Inténtelo otra vez.'; }
  }
  // v0.32 · «Informes del mes» con la barra de abajo (Carlos, 21 dic: «la primera pestaña, informes… y ahí se escoge el
  // informe… la segunda, el mes… y después comunidad»): «Informes · Mes · Comunidad». Al abrir, el resumen del servicio
  // de toda la empresa en el mes de hoy. Con una comunidad elegida, su informe en la misma pantalla, con «Enviar por
  // WhatsApp» y «Descargar PDF» arriba. Las horas por persona son de toda la empresa (la comunidad se apaga).
  // Sin cambios en la base. En false (o con window.TURNOS_INFORMES_VIEJOS), la pantalla de pestañas de la v0.30.
  var INFORMES_BARRA = true;
  function informesBarra() { return INFORMES_BARRA && !window.TURNOS_INFORMES_VIEJOS && BARRA_SECCION && INICIO_ABAJO && !PESTANAS_ABAJO; }
  // [nombre, línea de debajo, icono, ¿va por comunidad?]
  var INF_TIPOS = { resumen: ['Informe de servicio', 'Turnos cubiertos y horas · en PDF por comunidad', 'inf', true],
    personas: ['Horas por persona', 'Para la nómina · Excel para la gestoría', 'user', false],
    sust: ['Sustituciones', 'Turnos que hizo otra persona que la habitual', 'camb', true] };
  // v0.38 · Carlos (23 dic: «Hazlo ya»): pestaña «Gestoría» con un Excel de verdad (.xlsx, 3 hojas) para el gestor:
  // horas por persona (total, de noche y en domingo o festivo), incidencias del mes (vacaciones, bajas solo con las
  // fechas, permisos…) y horas por comunidad. Horas según el cuadrante (no fichadas). Solo el dueño (como Informes).
  // Sin cambios en la base. En false, sin la pestaña.
  var GESTORIA = true;
  // v0.57 · Carlos (25 dic: «Sí, hazlo y pon un botón pequeño abajo para ir a gestoría»): en «Horas» ya no sale
  // «Descargar para la gestoría» (era un CSV incompleto: sin noches, festivos ni incidencias); el Excel del gestor
  // solo en «Gestoría», y al final de «Horas» un enlace pequeño que lleva allí. En false, el botón de antes.
  var HORAS_SIN_DESCARGA = true;
  // v0.58 · Carlos (25 dic: «sobre cada persona, cuando se le dé clic, abre una tabla con el historial de dónde fueron las
  // horas… fecha, comunidad, horario, número de horas… nombre y total»): en «Horas», cada persona se toca y abre su
  // página: arriba el nombre, el mes y el total; debajo, día a día, la fecha, la comunidad, el horario y las horas; al
  // final, el total y el reparto por comunidad. Horas según el cuadrante. En false, la lista sin tocar.
  var HORAS_DETALLE = true, horasPer = null;
  function horasDetalle() { return HORAS_DETALLE && informesBarra() && INF_PESTANAS; }
  function horasSinDescarga() { return HORAS_SIN_DESCARGA && GESTORIA && informesBarra() && INF_PESTANAS; }
  if (HORAS_SIN_DESCARGA && GESTORIA) INF_TIPOS.personas[1] = 'Reparto de horas del mes';
  if (GESTORIA) INF_TIPOS.gestoria = ['Para la gestoría', 'Horas, noches, festivos e incidencias · Excel', 'abajo', false];
  var infTipo = 'resumen', infCom = null, infPinta = 0;
  // v0.32.2: informe de una comunidad más corto (en false, con la tarjeta del resumen y «Mes a mes», como la v0.32.1).
  // v0.34 · Carlos (22 dic): el tipo de informe en pestañas a la vista (Servicio · Horas · Sustituciones) y arriba solo la comunidad y el mes (en false, la lista «Informe de servicio ⌄» de la v0.33).
  var INF_PESTANAS = true;
  // v0.36 · Carlos (22 dic): «la gente va directo a buscar informes». Arriba, «INFORMES» (dónde está) y el mes;
  // la comunidad pasa a la hoja, debajo de las pestañas, como filtro del informe. En false, la comunidad arriba (v0.34).
  var INF_CAB_INFORMES = true;
  var INF_PEST_NOMBRE = { resumen: 'Servicio', personas: 'Horas', sust: 'Sustituciones', gestoria: 'Gestoría' };
  // v0.33.3 · Carlos (21 dic): en Informes, el mes sin el año (solo sale si es de otro año).
  var INF_MES_SIN_ANIO = true;
  // v0.33.2 · Carlos (21 dic): la línea «Del 21 al 31…, turnos previstos» no se entendía; ahora lo dice claro (en false, la frase de antes).
  var INF_PREVISTOS_CLARO = true;
  var INF_COM_CORTO = true;
  function infMesActual() { return horasMesSel || U.hoy().slice(0, 8) + '01'; }
  function infComActual() { var c = infCom != null && datos && porId(datos.comunidades || [], infCom); return c && (c.activo !== false || enInformes(c)) ? c : null; }
  // v0.95: una comunidad archivada sigue en los informes de los meses en los que tuvo servicio.
  function enInformes(c) { return c.activo === false && !!c.baja_desde && c.baja_desde >= infMesActual(); }
  function elegirInforme() {
    var filas = Object.keys(INF_TIPOS).map(function (k) {
      var x = INF_TIPOS[k];
      return filaDp(k === infTipo, x[2], x[0], x[1], false, null, function () { infTipo = k; cerrarDesplegable(); ir('horas'); }, { 'data-inf': k });
    });
    desplegable('inf-tipo', 'Informes', filas);
  }
  function elegirMesInforme() {
    var hoyM = U.hoy().slice(0, 8) + '01', act = infMesActual(), filas = [];
    for (var i = -12; i <= 2; i++) (function (m) {
      filas.push(filaDp(m === act, 'cal', nombreMes(m), m === hoyM ? 'Este mes' : m > hoyM ? 'Turnos previstos' : '', false, null,
        function () { horasMesSel = m; cerrarDesplegable(); ir('horas'); }, { 'data-mes': m }));
    })(otroMes(hoyM, i));
    desplegable('inf-mes', 'Mes', filas);
  }
  function elegirComInforme() {
    if (!INF_TIPOS[infTipo][3]) { U.avisar('Las horas por persona son de toda la empresa.'); return; }
    var act = infComActual(), coms = activas().concat((datos.comunidades || []).filter(enInformes));
    var filas = [filaDp(!act, 'grid', 'Todas las comunidades', 'Resumen de toda la empresa', false, null, function () { infCom = null; cerrarDesplegable(); ir('horas'); }, { 'data-id': '' })]
      .concat(coms.map(function (c) { return filaDp(act && String(act.id) === String(c.id), 'edif', c.nombre, c.activo === false ? 'Archivada' : '', false, null, function () { infCom = c.id; cerrarDesplegable(); ir('horas'); }, { 'data-id': String(c.id) }); }));
    desplegable('inf-com', 'Comunidad', filas);
  }
  // v0.37 · Carlos (23 dic): en Servicio de todas las comunidades, sin horas ni turnos sumados (mezclan comunidades
  // que valen distinto; las horas ya están en «Horas»). Arriba el % y los sin cubrir; las comunidades, de peor a mejor.
  var SERV_SIN_TOTALES = true;
  function kpiServicioCorto(n, sin) {
    var pct = pctCubiertos(n, sin);
    return h('div', { clase: 'card hm-card hm-kpi inf-kpi inf-kpi-corto', id: 'inf-kpi' },
      h('b', { clase: 'hm-kpi-n' + (sin ? ' mal' : ''), texto: (pct == null ? 0 : pct) + ' %' }),
      h('span', { texto: 'de turnos cubiertos' }),
      h('p', { clase: 'inf-sin' + (sin ? ' mal' : ' bien'), id: 'inf-sin', texto: sin ? (sin === 1 ? '1 turno sin cubrir' : sin + ' turnos sin cubrir') : 'Todo cubierto' }));
  }
  function kpiServicio(n, sin, min, sinMin, id) {
    var pct = pctCubiertos(n, sin), tot = n + sin;
    return h('div', { clase: 'card hm-card hm-kpi inf-kpi', id: id || 'inf-kpi' },
      h('b', { clase: 'hm-kpi-n' + (sin ? ' mal' : ''), texto: (pct == null ? 0 : pct) + ' %' }),
      h('span', { texto: 'de turnos cubiertos' }),
      h('div', { clase: 'inf-cifras' },
        h('div', {}, h('b', { texto: horasCortas(min) }), h('small', { texto: 'de servicio' })),
        h('div', {}, h('b', { texto: String(tot) }), h('small', { texto: tot === 1 ? 'turno' : 'turnos' })),
        h('div', { clase: sin ? 'mal' : '' }, h('b', { texto: String(sin) }), h('small', { texto: 'sin cubrir' }))));
  }
  function tarjetaMesAMes(d, m, comId) {
    var t = h('div', { clase: 'card hm-card', id: 'ser-meses' }, h('p', { clase: 'nota', texto: 'Cargando…' }));
    var hoyM = U.hoy().slice(0, 8) + '01', minM = otroMes(hoyM, -12), meses = [];
    for (var i = 5; i >= 0; i--) { var mm = otroMes(m, -i); if (mm >= minM) meses.push(mm); }
    var cuenta = function (x) { if (comId == null) return { n: x.n, sin: x.sinN }; var q = x.com[comId]; return q ? { n: q.n, sin: q.sinN } : { n: 0, sin: 0 }; };
    Promise.all(meses.map(function (mm) { return (mm === m ? Promise.resolve(d) : datosDelMes(mm)).then(function (dd) { var c = cuenta(resumenHoras(dd, mm)); return { m: mm, n: c.n, sin: c.sin }; }, function () { return { m: mm, n: 0, sin: 0 }; }); }))
      .then(function (lista) {
        t.innerHTML = '';
        lista.filter(function (x) { return x.n + x.sin > 0; }).forEach(function (x) {
          var p = pctCubiertos(x.n, x.sin);
          t.appendChild(h('div', { clase: 'hm-f hm-mesf' + (x.m === m ? ' on' : '') },
            h('div', { clase: 'hm-n' }, h('b', { texto: MESES_T[U.deClave(x.m).getMonth()] + (U.deClave(x.m).getFullYear() !== U.deClave(hoyM).getFullYear() ? ' ' + U.deClave(x.m).getFullYear() : '') }),
              h('small', { clase: x.sin ? 'mal' : '', texto: x.sin ? (x.sin === 1 ? '1 sin cubrir' : x.sin + ' sin cubrir') : 'Todo cubierto' }),
              h('span', { clase: 'hm-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(3, p) + '%' }))),
            h('span', { clase: 'hm-h', texto: p + ' %' })));
        });
        if (!t.children.length) t.appendChild(h('p', { clase: 'nota', texto: 'Sin datos de otros meses.' }));
      });
    return t;
  }
  function detalleHorasPersona(d, m, pid) {
    var fin = finMes(m), filas = [], porCom = {}, total = 0;
    var nomCom = {}; (d.comunidades || []).forEach(function (c) { nomCom[c.id] = c.nombre; });
    var cu; try { cu = CU.construir(d, m, fin, { archivadas: true }); } catch (e) { B.notar(e); return { filas: [], porCom: {}, total: 0, nomCom: nomCom }; }
    cu.turnos.forEach(function (x) {
      if (x.fecha < m || x.fecha > fin || !x.trabajador || String(x.trabajador).replace(/^t/, '') !== String(pid)) return;
      var mi = minTurno(x); if (!mi) return;
      var de = x.desde, a = x.hasta;
      if ((!de || !a) && x.franja) { var fr = F()[x.franja]; if (fr) { de = fr.desde; a = fr.hasta; } }
      var c = String(x.comunidad).replace(/^c/, '');
      filas.push({ fecha: x.fecha, com: c, de: de, a: a, min: mi });
      porCom[c] = (porCom[c] || 0) + mi; total += mi;
    });
    filas.sort(function (p, q) { return p.fecha < q.fecha ? -1 : p.fecha > q.fecha ? 1 : minutosHora(p.de) - minutosHora(q.de); });
    return { filas: filas, porCom: porCom, total: total, nomCom: nomCom };
  }
  function pintarHorasPersona() {
    var m = infMesActual(), nm = nombreMes(m);
    var volver = function () { infTipo = 'personas'; ir('horas'); };
    var titulo = h('h1', { texto: '…' });
    vista.appendChild(h('div', { clase: 'tit eqp-tit' },
      h('small', {}, h('button', { type: 'button', clase: 'volver', id: 'hp-volver', onclick: volver }, ic('izq', 15), 'Horas')),
      h('small', { clase: 'eqp-rol', texto: 'Horas de ' + nm.toLowerCase() + (U.deClave(m).getFullYear() !== U.deClave(U.hoy()).getFullYear() ? ' ' + U.deClave(m).getFullYear() : '') }), titulo));
    var c = cuerpo(); c.classList.add('hp');
    var zona = h('div', { id: 'hp-zona' }, h('p', { clase: 'nota', texto: 'Cargando…' })); c.appendChild(zona);
    datosDelMes(m).then(function (d) {
      if (pestana !== 'horas-persona') return;
      var t = porId(d.trabajadores || [], horasPer); if (!t) { volver(); return; }
      titulo.textContent = t.nombre;
      var r = detalleHorasPersona(d, m, t.id); zona.innerHTML = '';
      var n = r.filas.length;
      zona.appendChild(h('div', { clase: 'hp-res', id: 'hp-res' }, h('b', { texto: horasCortas(r.total) }), h('span', { texto: n === 1 ? '1 turno' : n + ' turnos' })));
      if (!n) { zona.appendChild(h('div', { clase: 'card vacio', texto: 'Sin turnos en ' + nm.toLowerCase() + '.' })); return; }
      var tabla = h('div', { clase: 'card hp-tabla', id: 'hp-tabla', role: 'table', 'aria-label': 'Turnos de ' + t.nombre },
        h('div', { clase: 'hp-f hp-cab', role: 'row' }, h('span', { role: 'columnheader', texto: 'Fecha' }), h('span', { role: 'columnheader', texto: 'Comunidad y horario' }), h('span', { role: 'columnheader', clase: 'hp-h', texto: 'Horas' })));
      r.filas.forEach(function (f) {
        var dd = U.deClave(f.fecha);
        tabla.appendChild(h('div', { clase: 'hp-f', role: 'row' },
          h('span', { clase: 'hp-fe', role: 'cell' }, h('b', { texto: String(dd.getDate()) }), h('small', { texto: U.diaCorto(f.fecha) })),
          h('span', { clase: 'hp-ch', role: 'cell' }, h('b', { texto: r.nomCom[f.com] || 'Comunidad' }), h('small', { texto: f.de && f.a ? f.de + RANGO + f.a : '' })),
          h('span', { clase: 'hp-h', role: 'cell', texto: horasCortas(f.min) })));
      });
      tabla.appendChild(h('div', { clase: 'hp-f hp-tot', role: 'row', id: 'hp-total' }, h('span', { role: 'cell' }), h('span', { role: 'cell', texto: 'Total' }), h('span', { clase: 'hp-h', role: 'cell', texto: horasCortas(r.total) })));
      zona.appendChild(tabla);
      var ids = Object.keys(r.porCom);
      if (ids.length > 1) {
        ids.sort(function (a, b) { return r.porCom[b] - r.porCom[a]; });
        zona.appendChild(h('p', { clase: 'etq', texto: 'Por comunidad' }));
        zona.appendChild(h('div', { clase: 'card hm-card', id: 'hp-com' }, ids.map(function (k) {
          return h('div', { clase: 'hm-f' }, h('div', { clase: 'hm-n' }, h('b', { texto: r.nomCom[k] || 'Comunidad' })), h('span', { clase: 'hm-h', texto: horasCortas(r.porCom[k]) }));
        })));
      }
      zona.appendChild(h('p', { clase: 'nota', texto: 'Horas según el cuadrante de turnos (no son horas fichadas).' }));
    }).catch(function () { zona.innerHTML = ''; zona.appendChild(h('p', { clase: 'nota', texto: 'No se pudo cargar. Compruebe la conexión.' })); });
  }
  function pintarInformes() {
    var m = infMesActual(), com = INF_TIPOS[infTipo][3] ? infComActual() : null, yoPinto = ++infPinta;
    var titulo = infTipo === 'personas' ? 'Horas por persona' : infTipo === 'sust' ? 'Sustituciones' : infTipo === 'gestoria' ? 'Para la gestoría' : com ? com.nombre : 'Resumen';
    var nm = nombreMes(m);
    if (filtrosArriba()) {
      // v0.33: arriba, la comunidad, el mes y el tipo de informe, cada uno se toca para cambiarlo.
      var conCom = INF_TIPOS[infTipo][3];
      vista.appendChild(h('div', { clase: 'tit tit-fila tit-mes tit-inf' }, h('div', { clase: 'filtros' },
        INF_CAB_INFORMES && INF_PESTANAS ? h('span', { id: 'inf-f-titulo', clase: 'filtro filtro-com fijo', texto: 'Informes' })
          : filtroBoton('inf-f-com', conCom ? (com ? com.nombre : 'Todas las comunidades') : 'Toda la empresa', 'Cambiar la comunidad', elegirComInforme, 'filtro-com', !conCom),
        h('h1', {}, filtroBoton('inf-f-mes', INF_MES_SIN_ANIO ? nm : nm + (/\d{4}$/.test(nm) ? '' : ' ' + U.deClave(m).getFullYear()), 'Cambiar el mes', elegirMesInforme, 'filtro-mes')),
        INF_PESTANAS ? null : filtroBoton('inf-f-tipo', INF_TIPOS[infTipo][0], 'Cambiar el informe', elegirInforme, 'filtro-tipo'))));
    } else
    vista.appendChild(pestanaSec(titulo, 'Informes · ' + nm + (/\d{4}$/.test(nm) ? '' : ' ' + U.deClave(m).getFullYear())));
    var c = cuerpo();
    var cSub = c;
    if (FIJOS_SUB && filtrosArriba() && INF_PESTANAS) { cSub = h('div', { clase: 'fijo-sub', id: 'inf-sub' }); c.appendChild(cSub); }
    if (filtrosArriba() && INF_PESTANAS) cSub.appendChild(h('div', { clase: 'inf-pest' + (Object.keys(INF_TIPOS).length > 3 ? ' cuatro' : ''), id: 'inf-pest', role: 'tablist' }, Object.keys(INF_TIPOS).map(function (k) {
      return h('button', { type: 'button', role: 'tab', 'aria-selected': k === infTipo ? 'true' : 'false', clase: k === infTipo ? 'on' : '', 'data-inf-tab': k,
        texto: INF_PEST_NOMBRE[k], onclick: function () { if (k === infTipo) return; infTipo = k; ir('horas'); } });
    })));
    // v0.36: la comunidad, dentro de la hoja, debajo de las pestañas (es un filtro del informe).
    if (filtrosArriba() && INF_PESTANAS && INF_CAB_INFORMES && INF_TIPOS[infTipo][3]) { var conC = true; // en Horas (toda la empresa) no sale
      cSub.appendChild(h('div', { clase: 'inf-com-fila' }, filtroBoton('inf-f-com', conC ? (com ? com.nombre : 'Todas las comunidades') : 'Toda la empresa', 'Cambiar la comunidad', elegirComInforme, 'filtro-com filtro-hoja', !conC))); }
    var zona = h('div', { id: 'horas-zona', clase: 'inf-zona' }, h('p', { clase: 'nota', texto: 'Cargando…' }));
    c.appendChild(zona);
    datosDelMes(m).then(function (d) {
      if (pestana !== 'horas' || yoPinto !== infPinta) return;
      zona.innerHTML = '';
      var r = resumenHoras(d, m);
      var coms = (d.comunidades || []).filter(function (x) { return r.com[x.id]; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
      var pers = (d.trabajadores || []).filter(function (x) { return r.per[x.id]; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
      if (!coms.length) { zona.appendChild(h('div', { clase: 'card vacio', id: 'horas-vacio', texto: 'No hay turnos en ' + nombreMes(m).toLowerCase() + '.' })); return; }
      var fila = function (nombre, sub, der, rojo) { return h('div', { clase: 'hm-f' }, h('div', { clase: 'hm-n' }, h('b', { texto: nombre }), sub ? h('small', { clase: rojo ? 'mal' : '', texto: sub }) : null), h('span', { clase: 'hm-h', texto: der })); };
      if (infTipo === 'gestoria') { pintarGestoria(zona, d, m, r, coms); return; }
      if (infTipo === 'personas') {
        if (!horasSinDescarga()) zona.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'horas-descargar', onclick: function () { descargarHoras(m, r, coms, pers); } }, ic('abajo', 18), ' Descargar para la gestoría (Excel)'));
        var maxPer = 0; pers.forEach(function (x) { maxPer = Math.max(maxPer, r.per[x.id].min); });
        zona.appendChild(h('p', { clase: 'etq', texto: pers.length === 1 ? '1 persona · toda la empresa' : pers.length + ' personas · toda la empresa' }));
        zona.appendChild(h('div', { clase: 'card hm-card', id: 'horas-per' }, pers.map(function (x) {
          var q = r.per[x.id], f = fila(x.nombre, q.n === 1 ? '1 turno' : q.n + ' turnos', horasCortas(q.min));
          if (horasDetalle()) { f.classList.add('hm-toca'); f.setAttribute('role', 'button'); f.setAttribute('tabindex', '0'); f.setAttribute('data-per', x.id);
            f.appendChild(h('span', { clase: 'hm-flecha', 'aria-hidden': 'true' }, ic('der', 16)));
            f.onclick = function () { horasPer = x.id; ir('horas-persona'); }; }
          if (maxPer) f.querySelector('.hm-n').appendChild(h('span', { clase: 'hm-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(3, Math.round(q.min * 100 / maxPer)) + '%' })));
          return f;
        })));
        if (horasSinDescarga()) zona.appendChild(h('button', { type: 'button', clase: 'hm-ir-ges', id: 'horas-ir-gestoria', onclick: function () { infTipo = 'gestoria'; ir('horas'); } }, '¿Para la gestoría? Vaya a Gestoría', h('span', { 'aria-hidden': 'true', texto: ' ›' })));
        return;
      }
      if (infTipo === 'sust') {
        var s = resumenSustituciones(d, m, com ? com.id : null);
        var nom = {}; (d.trabajadores || []).forEach(function (t) { nom[t.id] = t.nombre; });
        zona.appendChild(h('p', { clase: 'etq', texto: com ? com.nombre : 'Todas las comunidades' }));
        var tSus = h('div', { clase: 'card hm-card', id: 'ser-sust' });
        if (!s.n) tSus.appendChild(h('p', { clase: 'nota', id: 'ser-sust-ninguna', texto: 'Este mes todos los turnos los hace la persona habitual.' }));
        else {
          tSus.appendChild(h('p', { clase: 'hm-sus-tot', id: 'ser-sust-total' }, h('b', { texto: s.n === 1 ? '1 turno' : s.n + ' turnos' }), ' los hizo una persona distinta de la habitual (' + horasCortas(s.min) + ').'));
          Object.keys(s.per).sort(function (a, b) { return s.per[b].n - s.per[a].n || String(nom[a] || '').localeCompare(String(nom[b] || ''), 'es'); }).forEach(function (id) {
            var q = s.per[id]; tSus.appendChild(fila(nom[id] || 'Persona', 'Cubrió ' + (q.n === 1 ? '1 turno' : q.n + ' turnos'), horasCortas(q.min)));
          });
        }
        zona.appendChild(tSus);
        return;
      }
      if (!com) {
        zona.appendChild(SERV_SIN_TOTALES ? kpiServicioCorto(r.n, r.sinN) : kpiServicio(r.n, r.sinN, r.total, r.sinMin));
        zona.appendChild(h('p', { clase: 'etq', texto: 'Por comunidad' }));
        var comsOrd = !SERV_SIN_TOTALES ? coms : coms.slice().sort(function (a, b) {
          var qa = r.com[a.id], qb = r.com[b.id], pa = pctCubiertos(qa.n, qa.sinN), pb = pctCubiertos(qb.n, qb.sinN);
          if (pa == null || pb == null) return (pa == null) - (pb == null);
          return pa - pb || qb.sinN - qa.sinN || String(a.nombre).localeCompare(String(b.nombre), 'es');
        });
        zona.appendChild(h('div', { clase: 'card hm-card', id: 'horas-com' }, comsOrd.map(function (x) {
          var q = r.com[x.id], p = pctCubiertos(q.n, q.sinN);
          var f = fila(x.nombre, horasCortas(q.min) + (q.sinN ? ' · ' + (q.sinN === 1 ? '1 sin cubrir' : q.sinN + ' sin cubrir') : ' · Todo cubierto'), p == null ? '—' : p + ' %', !!q.sinN);
          f.querySelector('.hm-n').appendChild(h('span', { clase: 'hm-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(3, p || 0) + '%' })));
          f.appendChild(h('i', { clase: 'hm-v', 'aria-hidden': 'true' }, ic('der', 18)));
          return h('button', { type: 'button', clase: 'hm-b', id: 'horas-inf-' + x.id, 'aria-label': 'Informe de ' + x.nombre, onclick: function () { infCom = x.id; ir('horas'); } }, f);
        })));
        zona.appendChild(h('p', { clase: 'etq', texto: 'Mes a mes' }));
        zona.appendChild(tarjetaMesAMes(d, m, null));
        return;
      }
      // Informe de una comunidad, en la misma pantalla.
      var q = r.com[com.id] || { n: 0, sinN: 0, min: 0, sinMin: 0 };
      var estado = h('p', { clase: 'nota', id: 'inf-estado', hidden: true });
      var puedeCompartir = !!(navigator.canShare && typeof File === 'function');
      var ck = h('input', { type: 'checkbox', name: 'nombres', id: 'inf-nombres' }); ck.checked = informeNombres;
      ck.addEventListener('change', function () { informeNombres = ck.checked; pintarDetalle(); });
      // v0.32.2 (Carlos, 21 dic): primero «Poner el nombre de cada conserje», sin la frase de debajo; sin la tarjeta del
      // resumen ni «Mes a mes»: el nombre del mes y en una línea «94 % | 344 h | 51 turnos | 3 sin cubrir».
      if (INF_COM_CORTO) zona.appendChild(h('label', { clase: 'opcion inf-op inf-op1' }, h('div', {}, h('b', { texto: 'Poner el nombre de cada conserje' })), ck));
      zona.appendChild(h('div', { clase: 'inf-acc' },
        puedeCompartir ? h('button', { type: 'button', clase: 'btn', id: 'inf-compartir', onclick: function () { hacerInforme(d, m, com, r, true, estado); } }, ic('wa', 19), ' Enviar por WhatsApp') : null,
        h('button', { type: 'button', clase: 'btn' + (puedeCompartir ? ' sec' : ''), id: 'inf-descargar', onclick: function () { hacerInforme(d, m, com, r, false, estado); } }, ic('abajo', 18), ' Descargar PDF'),
        estado));
      if (INF_COM_CORTO) {
        var tq = q.n + q.sinN, pq = pctCubiertos(q.n, q.sinN), sep = function () { return h('i', { clase: 'inf-sep', 'aria-hidden': 'true' }); };
        zona.appendChild(h('p', { clase: 'etq', texto: MESES_T[U.deClave(m).getMonth()] }));
        zona.appendChild(h('p', { clase: 'inf-linea', id: 'inf-linea' },
          h('b', { texto: (pq == null ? 0 : pq) + ' %' }), sep(), h('span', { texto: horasCortas(q.min) }), sep(),
          h('span', { texto: tq === 1 ? '1 turno' : tq + ' turnos' }), sep(),
          h('span', { clase: q.sinN ? 'mal' : '', texto: q.sinN === 1 ? '1 sin cubrir' : q.sinN + ' sin cubrir' })));
      } else {
        zona.appendChild(kpiServicio(q.n, q.sinN, q.min, q.sinMin));
        zona.appendChild(h('label', { clase: 'opcion inf-op' }, h('div', {}, h('b', { texto: 'Poner el nombre de cada conserje' }), h('span', { texto: 'Si no, cada turno dice «Cubierto» o «Sin cubrir».' })), ck));
        zona.appendChild(h('p', { clase: 'etq', texto: 'Mes a mes' }));
        zona.appendChild(tarjetaMesAMes(d, m, com.id));
      }
      var info = datosInforme(d, m, com, r);
      zona.appendChild(h('p', { clase: 'etq', texto: 'Detalle del mes' }));
      if (info.previstos) zona.appendChild(h('p', { clase: 'nota inf-prev', texto: info.previstos }));
      var det = h('div', { clase: 'card hm-card inf-det', id: 'inf-detalle' });
      zona.appendChild(det);
      function pintarDetalle() {
        det.innerHTML = '';
        info.filas.forEach(function (f) {
          det.appendChild(h('div', { clase: 'inf-df' + (f.persona ? '' : ' x') }, h('span', { clase: 'inf-dd', texto: f.dia }), h('span', { clase: 'inf-dh', texto: f.horario }),
            h('b', { texto: f.persona ? (informeNombres ? f.persona : 'Cubierto') : 'Sin cubrir' })));
        });
      }
      pintarDetalle();
      zona.appendChild(h('p', { clase: 'nota', texto: 'El PDF lleva el nombre, el color y el logo de su empresa. Sin motivos de ausencia ni teléfonos.' }));
    }).catch(function (e) { zona.innerHTML = ''; zona.appendChild(h('p', { clase: 'error', texto: B.mensaje(e) })); });
  }
  // Excel en español: CSV con «;», coma decimal y BOM para que abra bien con las tildes.
  function descargarHoras(m, r, coms, pers) {
    var nm = MESES_T[U.deClave(m).getMonth()] + ' ' + U.deClave(m).getFullYear();
    var num = function (min) { return (Math.round(min / 6) / 10).toString().replace('.', ','); };
    var q = function (s) { s = String(s == null ? '' : s); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var L = [['Horas de ' + nm], [], ['Comunidad', 'Horas', 'Turnos', 'Sin cubrir']];
    coms.forEach(function (x) { var o = r.com[x.id]; L.push([x.nombre, num(o.min), o.n, o.sinN]); });
    L.push(['Total', num(r.total), r.n, r.sinN], [], ['Persona', 'Horas', 'Turnos']);
    pers.forEach(function (x) { var o = r.per[x.id]; L.push([x.nombre, num(o.min), o.n]); });
    var txt = '\ufeff' + L.map(function (f) { return f.map(q).join(';'); }).join('\r\n') + '\r\n';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = 'horas-' + MESES_T[U.deClave(m).getMonth()].toLowerCase() + '-' + U.deClave(m).getFullYear() + '.csv';
    window.TURNOS_ULTIMA_DESCARGA = { nombre: a.download, texto: txt };
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  // ---- v0.38 · Gestoría
  function solapa(a1, a2, b1, b2) { return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1)); }
  function fechaNum(k) { return k ? k.slice(8, 10) + '/' + k.slice(5, 7) + '/' + k.slice(0, 4) : ''; }
  // Horas por persona del mes (noche = de 22:00 a 6:00; domingo o festivo = las horas que caen en ese día) e incidencias.
  function resumenGestoria(d, m) {
    var fin = finMes(m), r = { per: {}, inc: [], fest: [] };
    var fest = {}; (d.festivos || []).forEach(function (f) { if (f.activo !== false) { fest[f.fecha] = true; if (f.fecha >= m && f.fecha <= fin) r.fest.push(f.fecha); } });
    r.fest.sort();
    var cu; try { cu = CU.construir(d, m, fin, { archivadas: true }); } catch (e) { B.notar(e); cu = { turnos: [] }; }
    cu.turnos.forEach(function (x) {
      if (x.fecha < m || x.fecha > fin || !x.trabajador) return;
      var dur = minTurno(x); if (!dur) return;
      var ini = x.desde, fr = !ini && x.franja ? F()[x.franja] : null; if (fr) ini = fr.desde;
      var s0 = minutosHora(ini), s1 = s0 + dur, id = String(x.trabajador).replace(/^t/, '');
      var q = r.per[id] = r.per[id] || { n: 0, min: 0, noche: 0, fest: 0, dias: {} };
      q.n++; q.min += dur; q.dias[x.fecha] = true;
      for (var k = -1; k <= 1; k++) q.noche += solapa(s0, s1, k * 1440 + 1320, k * 1440 + 1800);
      for (var j = 0; j <= 1; j++) { var dj = CU.sumar(x.fecha, j); if (CU.diaSemana(dj) === 7 || fest[dj]) q.fest += solapa(s0, s1, j * 1440, (j + 1) * 1440); }
    });
    var nom = {}; (d.trabajadores || []).forEach(function (t) { nom[t.id] = t.nombre; });
    (d.cambios || []).filter(function (c) { return c.tipo === 'ausencia' && c.desde <= fin && (c.sin_fin || (c.hasta || c.desde) >= m); }).forEach(function (c) {
      var a = c.desde < m ? m : c.desde, b = c.sin_fin || !c.hasta || c.hasta > fin ? fin : c.hasta;
      var dias = Math.round((U.deClave(b) - U.deClave(a)) / 864e5) + 1;
      r.inc.push({ persona: nom[c.trabajador_id] || 'Persona', tipo: NOV[novDe(c)][0], desde: c.desde, hasta: c.sin_fin ? null : c.hasta, dias: dias });
    });
    r.inc.sort(function (a, b) { return a.persona.localeCompare(b.persona, 'es') || (a.desde < b.desde ? -1 : 1); });
    return r;
  }
  function libroGestoria(d, m, r, coms) {
    var g = resumenGestoria(d, m), hh = function (min) { return Math.round(min / 6) / 10; };
    var dm = U.deClave(m), nm = MESES_T[dm.getMonth()] + ' ' + dm.getFullYear(), mesMin = MESES_T[dm.getMonth()].toLowerCase();
    var empresa = (yo.marca && yo.marca.nombre) || (yo.empresa && yo.empresa.nombre) || '';
    var aviso = 'Horas según el cuadrante de turnos (no son horas fichadas). Noche: de 22:00 a 6:00.';
    var pers = (d.trabajadores || []).filter(function (x) { return g.per[x.id]; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
    var Bo = function (v) { return { v: v, b: true }; }, N = function (v, b) { return { v: v, n: 1, b: b }; };
    var f1 = [[{ v: 'Horas por persona · ' + nm + (empresa ? ' · ' + empresa : ''), t: 1 }], [aviso], [],
      [Bo('Persona'), Bo('Turnos'), Bo('Días trabajados'), Bo('Horas totales'), Bo('Horas de noche'), Bo('Horas en domingo o festivo')]];
    var t = { n: 0, d: 0, min: 0, no: 0, fe: 0 };
    pers.forEach(function (x) { var q = g.per[x.id], nd = Object.keys(q.dias).length; t.n += q.n; t.d += nd; t.min += q.min; t.no += q.noche; t.fe += q.fest;
      f1.push([x.nombre, q.n, nd, N(hh(q.min)), N(hh(q.noche)), N(hh(q.fest))]); });
    f1.push([Bo('Total'), Bo(t.n), Bo(t.d), N(hh(t.min), true), N(hh(t.no), true), N(hh(t.fe), true)]);
    f1.push([], ['Festivos de ' + mesMin + ': ' + (g.fest.length ? g.fest.map(fechaNum).join(', ') : 'ninguno apuntado') + '. Los domingos cuentan también.']);
    var f2 = [[{ v: 'Incidencias · ' + nm + (empresa ? ' · ' + empresa : ''), t: 1 }], ['Vacaciones, bajas, permisos y otras ausencias. Las bajas van sin motivo.'], [],
      [Bo('Persona'), Bo('Tipo'), Bo('Desde'), Bo('Hasta'), Bo('Días en ' + mesMin)]];
    if (!g.inc.length) f2.push(['Sin incidencias este mes.']);
    g.inc.forEach(function (x) { f2.push([x.persona, x.tipo, fechaNum(x.desde), x.hasta ? fechaNum(x.hasta) : 'Sin fecha de vuelta', x.dias]); });
    var f3 = [[{ v: 'Horas por comunidad · ' + nm + (empresa ? ' · ' + empresa : ''), t: 1 }], [aviso], [],
      [Bo('Comunidad'), Bo('Turnos'), Bo('Horas'), Bo('Turnos sin cubrir'), Bo('Horas sin cubrir')]];
    var tc = { n: 0, min: 0, sn: 0, smin: 0 };
    coms.forEach(function (x) { var q = r.com[x.id]; tc.n += q.n; tc.min += q.min; tc.sn += q.sinN; tc.smin += q.sinMin;
      f3.push([x.nombre, q.n, N(hh(q.min)), q.sinN, N(hh(q.sinMin))]); });
    f3.push([Bo('Total'), Bo(tc.n), N(hh(tc.min), true), Bo(tc.sn), N(hh(tc.smin), true)]);
    return { g: g, pers: pers, nombre: 'gestoria-' + mesMin + '-' + dm.getFullYear() + '.xlsx',
      hojas: [{ nombre: 'Horas por persona', filas: f1, anchos: [28, 9, 15, 14, 15, 26] },
        { nombre: 'Incidencias', filas: f2, anchos: [28, 18, 13, 20, 14] },
        { nombre: 'Horas por comunidad', filas: f3, anchos: [28, 9, 12, 17, 16] }] };
  }
  // El día siguiente al final del mes (la noche del último día pasa a él): si es festivo, cuenta. Sus festivos no
  // vienen con el mes, así que se leen aparte (de los datos ya cargados o pidiendo solo ese día).
  var festSigCache = {};
  function festivosDiaSiguiente(m) {
    var sig = CU.sumar(finMes(m), 1);
    if (datos && datos.desde <= sig && sig <= datos.hasta) return Promise.resolve((datos.festivos || []).filter(function (f) { return f.fecha === sig; }));
    if (festSigCache[sig]) return Promise.resolve(festSigCache[sig]);
    return B.llamar('datos_turnos', { p_desde: sig, p_hasta: sig }).then(function (x) {
      return (festSigCache[sig] = (x.festivos || []).filter(function (f) { return f.fecha === sig; }));
    }, function () { return []; });
  }
  function pintarGestoria(zona, d, m, r, coms) {
    zona.innerHTML = ''; zona.appendChild(h('p', { clase: 'nota', texto: 'Cargando…' }));
    var yoPinto = infPinta;
    festivosDiaSiguiente(m).then(function (extra) {
      if (pestana !== 'horas' || yoPinto !== infPinta) return;
      zona.innerHTML = '';
      var dd = extra.length ? Object.assign({}, d, { festivos: (d.festivos || []).concat(extra) }) : d;
      pintarGestoria2(zona, dd, m, r, coms);
    });
  }
  function pintarGestoria2(zona, d, m, r, coms) {
    var lb = libroGestoria(d, m, r, coms), g = lb.g, t = { min: 0, no: 0, fe: 0 };
    lb.pers.forEach(function (x) { var q = g.per[x.id]; t.min += q.min; t.no += q.noche; t.fe += q.fest; });
    var estado = h('p', { clase: 'nota', id: 'ges-estado', hidden: true });
    var puedeCompartir = !!(navigator.canShare && typeof File === 'function');
    zona.appendChild(h('div', { clase: 'inf-acc' },
      h('button', { type: 'button', clase: 'btn', id: 'ges-descargar', onclick: function () { hacerGestoria(lb, false, estado); } }, ic('abajo', 18), ' Descargar Excel'),
      puedeCompartir ? h('button', { type: 'button', clase: 'btn sec', id: 'ges-compartir', onclick: function () { hacerGestoria(lb, true, estado); } }, ic('chat', 18), ' Enviar') : null,
      estado));
    var fila = function (a, b, id) { return h('div', { clase: 'hm-f', id: id }, h('div', { clase: 'hm-n' }, h('b', { texto: a })), h('span', { clase: 'hm-h', texto: b })); };
    zona.appendChild(h('p', { clase: 'etq', texto: 'Qué lleva el Excel' }));
    zona.appendChild(h('div', { clase: 'card hm-card', id: 'ges-res' },
      fila('Personas con turnos', String(lb.pers.length), 'ges-per'),
      fila('Horas del cuadrante', horasCortas(t.min), 'ges-horas'),
      fila('Horas de noche (22:00 a 6:00)', horasCortas(t.no), 'ges-noche'),
      fila('Horas en domingo o festivo', horasCortas(t.fe), 'ges-fest')));
    zona.appendChild(h('p', { clase: 'etq', texto: g.inc.length ? (g.inc.length === 1 ? '1 incidencia' : g.inc.length + ' incidencias') : 'Incidencias' }));
    var ti = h('div', { clase: 'card hm-card', id: 'ges-inc' });
    if (!g.inc.length) ti.appendChild(h('p', { clase: 'nota', texto: 'Sin vacaciones, bajas ni permisos este mes.' }));
    g.inc.forEach(function (x) {
      ti.appendChild(h('div', { clase: 'hm-f' }, h('div', { clase: 'hm-n' }, h('b', { texto: x.persona }),
        h('small', { texto: x.tipo + ' · ' + (x.hasta ? (x.desde === x.hasta ? U.diaMesC(x.desde) : U.diaMesC(x.desde) + ' al ' + U.diaMesC(x.hasta)) : 'desde el ' + U.diaMesC(x.desde) + ', sin fecha de vuelta') })),
        h('span', { clase: 'hm-h', texto: x.dias === 1 ? '1 día' : x.dias + ' días' })));
    });
    zona.appendChild(ti);
    zona.appendChild(h('p', { clase: 'nota', id: 'ges-nota', texto: 'Tres hojas: horas por persona, incidencias y horas por comunidad. Son las horas del cuadrante, no horas fichadas. Las bajas van sin motivo.' }));
  }
  async function hacerGestoria(lb, compartir, estado) {
    estado.hidden = false; estado.className = 'nota'; estado.textContent = 'Preparando el Excel…';
    try {
      var bytes = window.TurnosExcel.libro(lb.hojas), tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      var blob = new Blob([bytes], { type: tipo });
      var b = ''; for (var i = 0; i < bytes.length; i += 8192) b += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      window.TURNOS_ULTIMA_DESCARGA = { nombre: lb.nombre, base64: btoa(b), tamano: bytes.length };
      var archivo = typeof File === 'function' ? new File([blob], lb.nombre, { type: tipo }) : null;
      if (compartir && archivo && navigator.canShare && navigator.canShare({ files: [archivo] })) {
        try { await navigator.share({ files: [archivo], title: 'Para la gestoría' }); estado.hidden = true; return; }
        catch (e) { if (e && e.name === 'AbortError') { estado.hidden = true; return; } }
      }
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = lb.nombre;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      estado.textContent = 'Excel descargado: ' + lb.nombre;
    } catch (e) { B.notar(e); estado.className = 'error'; estado.textContent = 'No se pudo hacer el Excel. Inténtelo otra vez.'; }
  }
  function tarjetaPendiente() {
    var filas = pendientes();
    var caja = h('div', { clase: 'card pend' + (inicioDueno() ? ' pend-caja' : ''), id: 'pendiente' }, h('p', { clase: 'pend-tit', texto: 'Pendiente' }));
    if (!filas.length) {
      caja.appendChild(h('div', { clase: 'pend-f ok', id: 'pend-al-dia' }, h('span', { clase: 'pend-ico' }, ic('check', 20)),
        h('span', { clase: 'pend-txt' }, h('b', { texto: 'Todo al día' }), h('small', { texto: 'No hay turnos por cubrir ni meses por preparar.' }))));
      return caja;
    }
    filas.forEach(function (f) {
      caja.appendChild(h('button', { type: 'button', clase: 'pend-f ' + f.tono, id: f.id, onclick: f.ir },
        h('span', { clase: 'pend-ico' }, ic(f.ico, 20)),
        h('span', { clase: 'pend-txt' }, h('b', { texto: f.t }), f.s ? h('small', { texto: f.s }) : null),
        h('i', { clase: 'pend-v', 'aria-hidden': 'true' }, ic('der', 18))));
    });
    return caja;
  }
  // Después de guardar: «Siguiente hueco» (primero el siguiente de la misma comunidad; si no, el más cercano).
  function quitarSiguiente() { var v = document.getElementById('siguiente'); if (v) v.remove(); clearTimeout(quitarSiguiente.t); }
  // v0.25 (Carlos, 20 dic: «haz la 3»): con «desh», el aviso lleva también «Deshacer» (vuelve a dejar el turno como estaba).
  function ofrecerSiguiente(texto, t, desh) {
    quitarSiguiente();
    var hoy = U.hoy(), m = t.fecha.slice(0, 8) + '01', fin = finMes(m);
    var hs = SIGUIENTE_HUECO ? huecosEntre(hoy > m ? hoy : m, fin) : [];
    if (SIGUIENTE_HUECO && !hs.length) texto += ' Ya no quedan turnos por cubrir en ' + nombreMes(m).toLowerCase().replace(/ \d{4}$/, '') + '.';
    // El que se acaba de dejar sin cubrir no se propone otra vez.
    var otros = hs.filter(function (x) { return String(x.id) !== String(t.id); });
    if (!otros.length && !desh) { if (!hs.length) U.avisar(texto); return; }
    var mismo = otros.filter(function (x) { return x.comunidad === t.comunidad && x.fecha >= t.fecha; })[0];
    var sig = mismo || otros[0];
    var av = $('aviso'); if (av) av.hidden = true;
    var bDes = desh ? h('button', { type: 'button', clase: 'sg-d', id: 'deshacer-turno', texto: 'Deshacer', onclick: async function () {
      bDes.disabled = true;
      try { await desh(); quitarSiguiente(); } catch (e) { bDes.disabled = false; if (!yaAvisado(e)) alert(B.mensaje(e)); }
    } }) : null;
    var caja = h('div', { clase: 'siguiente', id: 'siguiente', role: 'status' },
      h('p', { clase: 'sg-t', texto: texto }),
      h('div', { clase: 'sg-f' },
        sig ? h('span', { clase: 'sg-n', texto: hs.length === 1 ? 'Queda 1 por cubrir' : 'Quedan ' + hs.length + ' por cubrir' }) : null,
        h('span', { clase: 'sg-bs' }, bDes,
          sig ? h('button', { type: 'button', clase: 'sg-b', id: 'siguiente-hueco', onclick: function () { abrirHueco(sig); } }, 'Siguiente hueco', ic('der', 17)) : null)),
      h('button', { type: 'button', clase: 'sg-x', 'aria-label': 'Cerrar', onclick: quitarSiguiente }, ic('x', 18)));
    document.body.appendChild(caja);
    quitarSiguiente.t = setTimeout(quitarSiguiente, 12000);
  }

  var TURNO_CABECERA = true;
  // v0.44 (Carlos, 24 dic: «no es claro cuál es el turno a cambiar… entre el turno a cambiar y cambiar por, todo es
  // igual»; maqueta aprobada: «Sí, hazlo»): en el diseño premium, la hoja tiene arriba una zona oscura del color de la
  // empresa con el turno que se cambia (día y hora en una línea, «Lo hace ahora», Llamar y WhatsApp en pastillas finas
  // y una X) y debajo, en claro, «Cambiar por · ¿Quién lo hace?» con la lista (horas a la derecha, círculo al final).
  // El botón dice el cambio entero: «Poner a Ana Dos» y debajo «en lugar de Pedro Uno». En false, como la v0.43.
  var TURNO_OSCURO = true;
  // v0.46 · «Cambiar turno» como una página más (Carlos, 24 dic: «arriba en la parte de color empresarial me confunde: hay
  // información que no son títulos»): arriba, en el color de la empresa, solo «‹ <comunidad>» y «Cambiar turno»; el turno
  // va en una tarjeta del color suave de la empresa al principio de la parte clara; la barra de abajo sigue a la vista.
  // En false, la hoja de la v0.44.
  var TURNO_PAGINA = true;
  // v0.59 · Carlos (25 dic: «toca desplazar hacia abajo y se pierde lo de arriba»; tras la opinión y la maqueta, «Sí»):
  // en «Cambiar turno», al bajar por la lista, la tarjeta del turno se queda resumida en una franja fija arriba
  // («Vie 25 · 19:00 a 7:00 · <comunidad> · lo hace <nombre>»); al subir, vuelve la tarjeta. En false, sin franja.
  // v0.63 (Carlos, 25 dic: «quítala»): apagada; no se borra.
  var TURNO_MINI = false;
  // v0.64 (Carlos, 25 dic: arriba quieto en todas las pantallas): la cabecera, «Cambiar turno» y la tarjeta del turno
  // fijos arriba; al bajar, el título y la tarjeta se encogen. En false, como la v0.63 (todo se va con la lista).
  var TP_FIJA = true;
  function turnoMini() { return TURNO_MINI && turnoPagina(); }
  function turnoPagina() { return TURNO_PAGINA && turnoOscuro(); }
  function veloHoja() { return document.getElementById('velo'); }
  function paginaAbierta() { var v = veloHoja(); return !!(v && !v.hidden && v.classList.contains('velo-pag')); }
  // Copia de la cabecera de la app (logo, «TURNOS», cuenta) para la página; al tocar la cuenta, cierra y abre la de verdad.
  function cabCopia() {
    var o = $('cab'); if (!o || o.hidden) return null;
    var c = o.cloneNode(true); c.removeAttribute('id'); c.classList.add('tp-cab'); c.removeAttribute('hidden');
    Array.prototype.forEach.call(c.querySelectorAll('[id]'), function (e) { e.setAttribute('data-de', e.id); e.removeAttribute('id'); });
    c.addEventListener('click', function (ev) {
      var x = ev.target.closest('[data-de]'); while (x && x.tagName !== 'BUTTON' && x.parentElement && x.parentElement.closest) x = x.parentElement.closest('[data-de]');
      var orig = x && document.getElementById(x.getAttribute('data-de')); if (!orig || orig.tagName !== 'BUTTON') return;
      U.cerrarHoja(); setTimeout(function () { orig.click(); }, 0);
    });
    return c;
  }
  function turnoOscuro() { return TURNO_OSCURO && TURNO_CABECERA && document.documentElement.classList.contains('premium'); }
  // v0.20.13 (Carlos: «en la tarjetica de cada conserje que va a hacer el turno, colocar llamarlo o mensaje a
  // WhatsApp… hay que avisarle antes de hacer el cambio»): al elegir a alguien en «¿Quién hace este turno?», debajo de
  // su tarjeta salen «Llamar» y «WhatsApp» (con el mensaje ya escrito). Sin teléfono, «Añadir teléfono» ahí mismo.
  // Los teléfonos solo los leen el dueño y Administración (telefonos_turnos). En false, sin botones.
  var AVISAR_CONSERJE = true, telefonos = null;
  function editarTel() { return puede('editar_cuadrante'); }
  function cargarTelefonos() {
    if (!puede('editar_cuadrante')) return Promise.resolve({});
    return B.llamar('telefonos_turnos').then(function (r) { telefonos = r || {}; return telefonos; }).catch(function () { return telefonos || {}; });
  }
  // v0.83 (Carlos, 29 dic: «Agrégale el teléfono a la información de las comunidades»): el teléfono de cada comunidad
  // (portería, presidente…), en su página con «Llamar» y en «Editar datos». Solo el dueño y Administración. En false, sin él.
  var TEL_COMUNIDAD = true, telCom = null;
  function telComOn() { return TEL_COMUNIDAD && puede('editar_cuadrante'); }
  function cargarTelCom() {
    if (!telComOn()) return Promise.resolve({});
    return B.llamar('telefonos_comunidades_turnos').then(function (r) { telCom = r || {}; return telCom; }).catch(function () { return telCom || {}; });
  }
  // Lo mismo que comprueba la base, antes de guardar nada: si no vale, no se queda a medias (y no se repite el alta).
  function exigirTel(v) {
    var t = String(v || '').replace(/[\s().\-]+/g, '').replace(/^00/, '+');
    if (t && !/^\+?[0-9]{6,15}$/.test(t)) throw new Error('TELEFONO_NO_VALIDO');
  }
  // v0.84 (Carlos, 29 dic: «pon también enviar mensaje a WhatsApp… y al frente de cada comunidad WhatsApp y llamar, los dos
  // iconos, pequeños y bien profesionales»): en su página y en la lista de Comunidades. Un fijo español no tiene WhatsApp:
  // solo «Llamar». En false, como la v0.83.
  var WA_COMUNIDAD = true;
  function tieneWhatsApp(tel) { return !/^(34)?[89][0-9]{8}$/.test(String(tel || '').replace(/[^0-9]/g, '')); }
  function iconosCom(com, caja) { iconosTel(telCom && telCom[String(com.id)], com.nombre, caja); }
  function iconosTel(t, nombre, caja) {
    caja.innerHTML = '';
    if (!t) return;
    if (tieneWhatsApp(t)) caja.appendChild(h('a', { clase: 'wa', href: 'https://wa.me/' + numeroWhatsApp(t), target: '_blank', rel: 'noopener', 'aria-label': 'Escribir por WhatsApp a ' + nombre }, ic('wa', 22)));
    caja.appendChild(h('a', { clase: 'll', href: 'tel:' + t, 'aria-label': 'Llamar a ' + nombre }, ic('tel', 20)));
  }
  // v0.85 (Carlos, 29 dic: «en Datos, Personas, al frente de cada nombre, WhatsApp y llamar»): los mismos dos círculos en
  // la lista de Personas. Solo el dueño y Administración, y solo con teléfono. En false, como la v0.84.
  var WA_PERSONA = true;
  function numeroWhatsApp(tel) {
    var d = String(tel || '').replace(/[^0-9+]/g, '');
    if (d.charAt(0) === '+') return d.slice(1);
    if (/^[6789][0-9]{8}$/.test(d)) return '34' + d;
    return d;
  }
  // v0.24 (Carlos, 20 dic: «cuando se va a cubrir un turno y se pregunta por WhatsApp a alguien, todavía no guardamos ese
  // cambio hasta que nos confirme… ¿cómo sabemos qué contestación está pendiente?»): después de «Llamar» o «WhatsApp»,
  // «¿Apunto que espera la respuesta de Ana?». El turno sigue sin cubrir, pero sale en ámbar «Esperando a Ana» en el
  // mes, en «Pendiente» de Inicio, y al abrirlo, «Dijo que sí» / «Dijo que no». Se guarda en la base (esperas_turnos):
  // solo el dueño y Administración. En false, como la v0.23.
  var ESPERAR_RESPUESTA = true, APUNTAR_SOLO = true, PENDIENTE_CADA_ESPERA = true;
  // v0.24.2 (Carlos: «muy escandalosa… algo más profesional que vaya con toda la aplicación»): la caja «Esperando respuesta»
  // sin fondo amarillo, como las demás tarjetas blancas. En false, la caja ámbar de la v0.24.
  var ESPERA_SOBRIA = true;
  // v0.77 (Carlos, 28 dic: «que todo sea automático… que le quede fácil al cliente»): lo mismo cuando el turno todavía lo
  // tiene alguien. Al escribir a Ana desde el turno de Pedro, se apunta sola la espera; el turno sigue siendo de Pedro
  // (él lo sigue viendo) y sale en ámbar con «Esperando a Ana» y en «Pendiente». «Ana dijo que sí»: pasa a Ana. «Dijo que
  // no» y no se espera a nadie más: queda «Sin cubrir», con los libres a la vista y «Al final viene Pedro» para
  // devolvérselo de un toque. No toca la base. En false, solo los turnos sin cubrir (v0.76).
  var ESPERAR_PUESTO = true;
  function admiteEspera(t) { return !!(t && t.id && (!t.trabajador || ESPERAR_PUESTO)); }
  function pilaDe(id) { return nombreTra(id).split(' ')[0]; }
  // Las esperas de un turno, sin contar a quien ya lo tiene.
  function esperasTurno(t) { return !admiteEspera(t) ? [] : esperasDe(t.id).filter(function (e) { return 't' + e.trabajador_id !== t.trabajador; }); }
  function esperasDe(id) { return ((datos && datos.esperas) || []).filter(function (e) { return String(e.turno_id) === String(id); }); }
  function nombresEspera(es) {
    var n = es.map(function (e) { return nombreTra(e.trabajador_id).split(' ')[0]; });
    return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
  }
  function textoEsperando(t) {
    if (!ESPERAR_RESPUESTA || !t || !t.id) return '';
    var es = esperasTurno(t); return es.length ? 'Esperando a ' + nombresEspera(es) : '';
  }
  function haceCuanto(ts) {
    var m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
    if (m < 2) return 'ahora mismo';
    if (m < 60) return 'hace ' + m + ' min';
    var hh = Math.round(m / 60); if (hh < 24) return 'hace ' + hh + ' h';
    var d = Math.round(hh / 24); return d === 1 ? 'hace 1 día' : 'hace ' + d + ' días';
  }
  // v0.89 · «Preguntar por la app» (Carlos, 29 dic: «avisar por la app… el de que sí o que no acepta el turno y
  // automáticamente se configura el turno»; «no se le puede preguntar a alguien que no vale para el turno»): al elegir a
  // alguien libre que tiene la app, un botón para preguntarle. Lo ve al abrir la app; si acepta, la base lo pone sola. Si deja
  // de estar libre, la pregunta se retira sola. En Inicio, «Preguntas por la app» dice quién aceptó, quién no puede, a quién
  // se le quitó y quién no ha contestado. Se apoya en las esperas de la v0.24. En false, como la v0.88.
  var PREGUNTAR_APP = true;
  // v0.90 (Carlos, 30 dic: «que primero sea WhatsApp, luego llamar y abajo preguntar por la app», con su mismo tamaño y color;
  // «en los pendientes queda esperando respuesta de la app de tal conserje»): el botón va debajo de WhatsApp y Llamar, y
  // quien no ha contestado sale en «Pendiente» («Esperando respuesta de Ana por la app») y no en «Preguntas por la app», que
  // queda para lo ya resuelto. En false, como la v0.89.
  var APP_DEBAJO = true, APP_EN_PENDIENTE = true;
  // v0.91 (Carlos, 30 dic: «que solo se pueda preguntar a una persona… y hasta no saber la respuesta, no permitir pregunta a
  // otro»): si un turno espera la respuesta de Ana, al ir a preguntar a Luis (WhatsApp, llamada o app) sale «Este turno está
  // pendiente de Ana»: «Seguir esperando a Ana» o «Cancelar y preguntar a Luis», y después un mensaje ya escrito para avisar a
  // Ana. Es por turno; a la misma persona se le puede insistir. La base manda (preguntar_uno_turnos), también entre dos
  // móviles. En false, como la v0.90.
  var UNA_PREGUNTA = true;
  // v0.92 (Carlos, 30 dic: «no veo en la app pregunte por la aplicación»; el conserje no tenía acceso): si la persona elegida
  // está libre pero no puede contestar por la app, se dice, y quien lleva el equipo le da acceso ahí mismo. En false, nada.
  var AVISO_SIN_APP = true;
  // v0.93 (Carlos: «Permite que el acceso lo dé también el rol de administración»): solo a conserjes y limpiadoras; el resto
  // del equipo sigue siendo del dueño (lo decide la base). En false, solo quien lleva el equipo.
  var ACCESO_ADMIN = true;
  function soloUna() { return UNA_PREGUNTA && !window.TURNOS_VARIAS_PREGUNTAS; }
  async function leerPreguntas() {
    var r = await B.llamar('preguntas_app_turnos').catch(function () { return null; });
    datos.preguntas = (r && r.preguntas) || []; datos.conApp = {}; datos.conAppSabe = !!r;
    ((r && r.con_app) || []).forEach(function (id) { datos.conApp[id] = true; });
  }
  function preguntasApp() { return PREGUNTAR_APP && puede('editar_cuadrante') && datos && datos.preguntas || []; }
  function tieneApp(id) { return !!(PREGUNTAR_APP && datos && datos.conApp && datos.conApp[id]); }
  function porApp(e) { return e.por_app === true || preguntasApp().some(function (p) { return String(p.id) === String(e.id); }); }
  function turnoPregunta(p) {
    var t = null; try { t = CU.construir(datos, p.fecha, p.fecha).turnos.filter(function (x) { return String(x.id) === String(p.turno_id); })[0]; } catch (e) { B.notar(e); }
    return t || { id: p.turno_id, fecha: p.fecha, desde: p.desde, hasta: p.hasta, comunidad: 'c' + p.comunidad_id, trabajador: p.lo_tiene ? 't' + p.lo_tiene : null };
  }
  function tarjetaPreguntas() {
    var ps = preguntasApp().filter(function (p) { return !APP_EN_PENDIENTE || p.estado !== 'esperando'; }); if (!ps.length) return null;
    var caja = h('div', { clase: 'card pend pq-caja', id: 'preguntas-app' }, h('p', { clase: 'pend-tit', texto: 'Preguntas por la app' }));
    function fila(p, tono, ico, tit, sub, extra) {
      var t = turnoPregunta(p);
      caja.appendChild(h('div', { clase: 'pq-f', 'data-estado': p.estado, 'data-turno': String(p.turno_id) },
        h('button', { type: 'button', clase: 'pend-f ' + tono, onclick: function () { abrirHueco(t); } },
          h('span', { clase: 'pend-ico' }, ic(ico, 20)), h('span', { clase: 'pend-txt' }, h('b', { texto: tit }), h('small', { texto: textoHueco(t) }), h('small', { texto: sub }))), extra));
    }
    function sigue(p) { var t = turnoPregunta(p); return t.trabajador ? 'Todavía lo tiene ' + pilaDe(t.trabajador.slice(1)) + '.' : 'Sigue sin cubrir.'; }
    function de(est) { return ps.filter(function (p) { return p.estado === est; }); }
    de('si').forEach(function (p) {
      var b = h('button', { type: 'button', clase: 'pq-ok', texto: 'Entendido', onclick: async function () {
        b.disabled = true;
        try { await B.llamar('ver_preguntas_turnos', { p_ids: [Number(p.id)] }); datos.preguntas = datos.preguntas.filter(function (x) { return x !== p; }); var n = tarjetaPreguntas(); if (n) caja.replaceWith(n); else caja.remove(); }
        catch (e) { U.avisar(B.mensaje(e)); b.disabled = false; }
      } });
      fila(p, 'ok', 'check', pilaDe(p.trabajador_id) + ' aceptó el turno', 'Ya está en el cuadrante.', b);
    });
    var vistos = {};
    de('no').forEach(function (p) {
      if (vistos[p.turno_id]) return; vistos[p.turno_id] = true;
      var js = de('no').filter(function (x) { return x.turno_id === p.turno_id; });
      fila(p, 'mal', 'alerta', nombresEspera(js) + (js.length > 1 ? ' no pueden' : ' no puede'), sigue(p));
    });
    de('retirada').forEach(function (p) {
      var d = p.detalle || {};
      fila(p, 'mal', 'alerta', 'Se quitó la pregunta a ' + pilaDe(p.trabajador_id), (d.ausente ? 'Ese día ya no está disponible. ' : 'Ahora trabaja de ' + d.desde + ' a ' + d.hasta + ' en ' + d.comunidad + '. ') + sigue(p));
    });
    var tels = [];
    if (!APP_EN_PENDIENTE) de('esperando').forEach(function (p) {
      var cj = h('div', { clase: 'cl-tel' }), pon = function () { iconosTel(telefonos && telefonos[String(p.trabajador_id)], nombreTra(p.trabajador_id), cj); };
      pon(); tels.push(pon);
      fila(p, 'av', 'chat', pilaDe(p.trabajador_id) + ' aún no ha contestado', 'Le preguntó ' + haceCuanto(p.creado_en) + '.', cj);
    });
    if (tels.length) cargarTelefonos().then(function () { tels.forEach(function (f) { f(); }); });
    return caja;
  }
  // Mientras haya preguntas sin contestar, se mira cada minuto y al volver a la app; si algo cambia, la pantalla se pone al día.
  async function mirarPreguntas() {
    if (!PREGUNTAR_APP || document.hidden || !ctx || !datos || $('cab').hidden || B.red().sin || /conserje|enc/.test(vista.className) || !puede('editar_cuadrante')) return;
    if (!preguntasApp().some(function (p) { return p.estado === 'esperando'; })) return;
    var d = datos, antes = JSON.stringify(d.preguntas);
    var r = await B.llamar('preguntas_app_turnos').catch(function () { return null; });
    if (r && datos === d && JSON.stringify(d.preguntas) === antes && JSON.stringify(r.preguntas) !== antes) alDia();
  }
  setInterval(mirarPreguntas, 60000);
  document.addEventListener('visibilitychange', mirarPreguntas);
  // Los turnos que esperan respuesta, del más cercano al más lejano.
  function turnosEsperando() {
    var es = (datos && datos.esperas) || []; if (!es.length || !datos.desde) return [];
    var hoy = U.hoy(), ultimo = es.reduce(function (m, e) { return e.fecha > m ? e.fecha : m; }, hoy);
    var desde = hoy < datos.desde ? datos.desde : hoy, hasta = ultimo > datos.hasta ? datos.hasta : ultimo;
    if (hasta < desde) return [];
    var cu; try { cu = CU.construir(datos, desde, hasta); } catch (e) { B.notar(e); return []; }
    var act = {}; activas().forEach(function (c) { act['c' + c.id] = true; });
    var r = cu.turnos.filter(function (t) { return act[t.comunidad] && esperasTurno(t).length; });
    var pos = {}; r.forEach(function (t, i) { pos[t.id] = i; });
    r.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : pos[a.id] - pos[b.id]; });
    return r.map(function (t) { return { turno: t, esperas: esperasTurno(t) }; });
  }
  // Las esperas para «Pendiente», del turno más cercano al más lejano: por teléfono o WhatsApp y, en su propia fila, por la app.
  function esperandoTodo() {
    if (!APP_EN_PENDIENTE) return turnosEsperando().filter(function (x) { return !x.esperas.every(porApp); });
    var r = turnosEsperando().map(function (x) { return { turno: x.turno, esperas: x.esperas.filter(function (e) { return !porApp(e); }) }; }).filter(function (x) { return x.esperas.length; });
    var por = {};
    preguntasApp().forEach(function (p) {
      if (p.estado !== 'esperando') return;
      if (!por[p.turno_id]) { por[p.turno_id] = { turno: turnoPregunta(p), esperas: [], app: true }; r.push(por[p.turno_id]); }
      por[p.turno_id].esperas.push(p);
    });
    function clave(x) { return x.turno.fecha + ' ' + String(x.turno.desde).slice(0, 5).padStart(5, '0'); }
    return r.map(function (x, i) { return [clave(x), i, x]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]; }).map(function (x) { return x[2]; });
  }
  function porLa(x) { return x.app ? ' por la app' : ''; }
  function loTiene(t) { return t.trabajador ? ' · Lo tiene ' + pilaDe(t.trabajador.slice(1)) : ''; }
  function hojaEsperando(lst) {
    var caja = h('div', { clase: 'card lst', style: 'box-shadow:0 0 0 1px var(--linea)' });
    lst.forEach(function (x) {
      var masViejo = x.esperas.reduce(function (m, e) { return !m || e.creado_en < m ? e.creado_en : m; }, null);
      caja.appendChild(h('button', { type: 'button', clase: 'f esp-f', onclick: function () { U.cerrarHoja(); abrirHueco(x.turno); } },
        h('div', { clase: 't' }, h('b', { texto: 'Esperando a ' + nombresEspera(x.esperas) + porLa(x) }),
          h('span', { texto: textoHueco(x.turno) + loTiene(x.turno) + ' · Le preguntó ' + haceCuanto(masViejo) })), ic('der', 18)));
    });
    U.abrirHoja('Esperando respuesta', h('div', {},
      h('p', { clase: 'nota', style: 'padding:2px 0 10px', texto: 'Turnos que no cambian hasta que le contesten. Toque uno para apuntar la respuesta.' }), caja));
  }
  async function apuntarEspera(t, id) {
    var nom = nombreTra(id).split(' ')[0];
    await B.llamar('esperar_respuesta_turnos', { p_turno: Number(t.id), p_trabajador: Number(id) });
    quedarEnSuDia(t); await hecho('Apuntado: espera la respuesta de ' + nom + '.');
  }
  // La caja de arriba de «¿Quién hace este turno?» cuando se espera la respuesta de alguien.
  function cajaEsperas(t, com) {
    if (!ESPERAR_RESPUESTA || !admiteEspera(t) || !puede('editar_cuadrante')) return null;
    var es = esperasTurno(t); if (!es.length) return null;
    var dueno = t.trabajador ? t.trabajador.slice(1) : null;
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    var caja = h('div', { clase: 'esp-caja' + (ESPERA_SOBRIA ? ' sobria' : ''), id: 'esperas' }, h('p', { clase: 'esp-tit' }, ic('chat', 17), 'Esperando respuesta'), err);
    es.forEach(function (e) {
      var id = String(e.trabajador_id), nom = nombreTra(id), pila = nom.split(' ')[0];
      var si = h('button', { type: 'button', clase: 'esp-si', 'data-id': id, texto: pila + ' dijo que sí', onclick: async function () {
        err.hidden = true; si.disabled = true;
        try {
          var lst = [t.id];
          if (CONFIRMAR_CADA_DIA) { lst = await confirmarDias(lst, id, com); if (!lst.length) { si.disabled = false; return; } }
          var previos = previosDe(lst);
          await guardarTurnos(lst, Number(id), previos || previosDe(lst), t);
          await B.llamar('cerrar_espera_turnos', { p_turno: Number(t.id), p_trabajador: Number(id), p_estado: 'si' }).catch(function () {});
          var txt = CONFIRMAR_CADA_DIA ? textoHecho(lst, id) : 'Turno guardado.';
          quedarEnSuDia(t); await hecho(txt);
          if (SIGUIENTE_HUECO || DESHACER) ofrecerSiguiente(txt, t, deshacerCon(previos, t, id));
        } catch (x) { err.textContent = B.mensaje(x); err.hidden = false; si.disabled = false; }
      } });
      var no = h('button', { type: 'button', clase: 'esp-no', 'data-id': id, texto: 'Dijo que no', onclick: async function () {
        err.hidden = true; no.disabled = true;
        try {
          // Era de Pedro y ya no se espera a nadie más: sin cubrir (antes que nada, para que nunca parezca cubierto).
          var suelta = dueno && es.length === 1;
          if (suelta) await guardarTurnos([t.id], null, previosDe([t.id]), t);
          await B.llamar('cerrar_espera_turnos', { p_turno: Number(t.id), p_trabajador: Number(id), p_estado: 'no' });
          U.avisar(pila + ' no puede. ' + (dueno && !suelta ? 'Sigue esperando a los demás.' : 'Elija a otra persona.'));
          quedarEnSuDia(t); await recargar();
          elegirPersonaTurno(turnoAhora(t), com, suelta ? dueno : null);
        } catch (x) { err.textContent = B.mensaje(x); err.hidden = false; no.disabled = false; }
      } });
      var otra = h('button', { type: 'button', clase: 'esp-otra', texto: 'Escribirle otra vez', hidden: true, onclick: function () {
        var tel = telefonos && telefonos[id]; if (!tel) return;
        var msg = 'Hola ' + pila + ', ¿puede hacer el turno del ' + U.fechaLarga(t.fecha) + ', de ' + CU.hora(t.desde) + ' a ' + CU.hora(t.hasta) + U.nocheTxt(t.fecha, t.desde) + ', en ' + com.nombre + '?';
        window.open('https://wa.me/' + numeroWhatsApp(tel) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      } });
      (telefonos ? Promise.resolve(telefonos) : cargarTelefonos()).then(function (r) { if (r && r[id]) otra.hidden = false; });
      caja.appendChild(h('div', { clase: 'esp-p' },
        h('p', { clase: 'esp-n' }, h('b', { texto: nom }), h('small', { texto: 'Le preguntó ' + (porApp(e) ? 'por la app ' : '') + haceCuanto(e.creado_en) })),
        h('div', { clase: 'esp-b' }, si, no), otra));
    });
    if (dueno) {
      caja.insertBefore(h('p', { clase: 'esp-sigue', texto: 'Mientras tanto, el turno sigue siendo de ' + pilaDe(dueno) + '.' }), caja.children[1]);
      caja.appendChild(botonSiViene(t, dueno, err, async function () {
        await B.llamar('cerrar_espera_turnos', { p_turno: Number(t.id), p_trabajador: null, p_estado: 'anulada' });
      }));
    }
    return caja;
  }
  // El turno como está ahora en lo recién leído (o el mismo, si no se encuentra).
  function turnoAhora(t) {
    try { return CU.construir(datos, t.fecha, t.fecha).turnos.filter(function (x) { return String(x.id) === String(t.id); })[0] || t; } catch (e) { B.notar(e); return t; }
  }
  // «Al final viene Pedro»: el turno se queda (o vuelve a ser) suyo.
  function botonSiViene(t, id, err, hacer) {
    var pila = pilaDe(id);
    var b = h('button', { type: 'button', clase: 'esp-viene', id: 'esp-viene', texto: 'Al final viene ' + pila, onclick: async function () {
      err.hidden = true; b.disabled = true;
      try { await hacer(); quedarEnSuDia(t); await hecho('El turno es de ' + pila + '.'); } catch (x) { err.textContent = B.mensaje(x); err.hidden = false; b.disabled = false; }
    } });
    return b;
  }
  // Tras «Dijo que no» en un turno que tenía Pedro: qué ha pasado y cómo devolvérselo.
  function cajaSuelto(t, id) {
    if (!id || t.trabajador) return null;
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    return h('div', { clase: 'esp-caja sobria suelto', id: 'esp-suelto' },
      h('p', { clase: 'esp-tit', texto: 'Este turno está sin cubrir' }),
      h('p', { clase: 'esp-sigue', texto: 'Ya no lo tiene ' + pilaDe(id) + '. Elija abajo a otra persona.' }), err,
      botonSiViene(t, id, err, async function () { await guardarTurnos([t.id], Number(id), previosDe([t.id]), t); }));
  }
  function mostrarAvisar(b, id, t, com) {
    var viejo = document.getElementById('avisar'); if (viejo) viejo.remove();
    if (!id) return;
    var caja = h('div', { clase: 'avisar', id: 'avisar' });
    b.insertAdjacentElement('afterend', caja);
    // v0.24.1 (Carlos: «cuando envío el WhatsApp ya me salgo de la aplicación… la pregunta ya no la estoy viendo»): al
    // tocar «Llamar» o «WhatsApp» se apunta sola la espera, antes de salir, y queda «Esperando respuesta de Ana» con
    // «Deshacer». En false (APUNTAR_SOLO), la pregunta «¿Apunto…?» de la v0.24.
    function yaEspera() { return esperasDe(t.id).some(function (e) { return String(e.trabajador_id) === String(id); }); }
    function sePuedeEsperar() { return ESPERAR_RESPUESTA && admiteEspera(t) && t.fecha >= U.hoy() && caja.isConnected; }
    async function refrescarEsperas() {
      if (PREGUNTAR_APP) await leerPreguntas();
      datos.esperas = await B.llamar('esperas_turnos').catch(function () { return datos.esperas || []; }) || [];
      datos.esperasEn = Date.now(); if (soloUna()) repintarEsperas();
      if (pestana !== 'preguntar') { var y = window.scrollY; quedarEnSuDia(t); pintar(); window.scrollTo(0, y); }
    }
    // La caja de arriba («Esperando respuesta»), al día sin volver a abrir la página del turno.
    function repintarEsperas() {
      var v = document.getElementById('esperas'); if (!v || !caja.isConnected) return;
      var n = cajaEsperas(t, com); if (n) v.replaceWith(n); else v.remove();
    }
    function otras() { return sePuedeEsperar() && !yaEspera() ? esperasTurno(t) : []; }
    // Por si alguien ha preguntado desde otro móvil hace un momento.
    if (soloUna() && sePuedeEsperar() && Date.now() - (datos.esperasEn || 0) > 15000) (function () {
      var d = datos, en = d.esperasEn;
      B.llamar('esperas_turnos').then(function (r) { if (datos === d && d.esperasEn === en) { d.esperas = r || []; d.esperasEn = Date.now(); repintarEsperas(); } }).catch(function () {});
    })();
    function uno(quien, medio, quitar) { return B.llamar('preguntar_uno_turnos', { p_turno: Number(t.id), p_trabajador: quien ? Number(quien) : null, p_medio: medio, p_cancelar: quitar }); }
    // El turno ya espera a otra persona: seguir esperando, o cancelar y preguntar a esta.
    async function yaPendiente(medio) {
      var es = otras(); if (!es.length) return;
      var ellos = nombresEspera(es), pila = pilaDe(id), e0 = es[0];
      var si = await U.preguntar({ titulo: 'Este turno está pendiente de ' + ellos, primeroNo: true, no: 'Seguir esperando a ' + ellos, si: 'Cancelar y preguntar a ' + pila,
        texto: es.length > 1 ? 'Aún no han contestado.' : 'Se le preguntó ' + (porApp(e0) ? 'por la app ' : e0.medio === 'whatsapp' ? 'por WhatsApp ' : e0.medio === 'llamada' ? 'por teléfono ' : '') + haceCuanto(e0.creado_en) + ' y aún no ha contestado.' });
      if (!si) return;
      var app = medio === 'app', r;
      try { r = await uno(app ? id : null, app ? 'app' : null, es.map(function (e) { return Number(e.trabajador_id); })); }
      catch (x) { U.avisar(B.mensaje(x)); return; }
      if (r.resultado === 'aceptado') { quedarEnSuDia(t); await hecho(pilaDe(r.trabajador_id) + ' acaba de aceptar. El turno ya es suyo.'); return; }
      await refrescarEsperas();
      if (r.resultado === 'pendiente') { yaPendiente(medio); return; }
      if (app) yaApp = true;
      if (caja.isConnected) pintarCaja();
      // Quien solo lo tenía en la app ya no lo ve; a quien se escribió o llamó hay que decírselo.
      var ops = [], sinTel = [], fuera = es.filter(function (e) { return !porApp(e) || e.medio; });
      fuera.forEach(function (e) {
        var p = pilaDe(e.trabajador_id), tl = telefonos && telefonos[String(e.trabajador_id)];
        if (!tl) { sinTel.push(p); return; }
        var wa = tieneWhatsApp(tl);
        ops.push({ v: 'avisar-' + e.trabajador_id, ico: wa ? 'wa' : 'tel', t: wa ? 'Avisar a ' + p + ' por WhatsApp' : 'Llamar a ' + p, s: 'Para decirle que ya no hace falta',
          href: wa ? 'https://wa.me/' + numeroWhatsApp(tl) + '?text=' + encodeURIComponent('Hola ' + p + ', ya no hace falta que haga el turno del ' + U.fechaLarga(t.fecha) + ', de ' + CU.hora(t.desde) + ' a ' + CU.hora(t.hasta) + U.nocheTxt(t.fecha, t.desde) + ', en ' + com.nombre + '. Muchas gracias.') : 'tel:' + tl });
      });
      if (!app) { var en = document.getElementById(medio === 'whatsapp' ? 'av-wa' : 'av-llamar');
        if (en) ops.push({ v: 'nuevo', ico: medio === 'whatsapp' ? 'wa' : 'tel', t: medio === 'whatsapp' ? 'Preguntar a ' + pila + ' por WhatsApp' : 'Llamar a ' + pila, s: 'Para saber si puede hacer el turno', href: en.getAttribute('href'), hacer: function () { apuntarAlSalir(medio); } }); }
      if (!ops.length && !sinTel.length) { U.avisar('Preguntado a ' + pila + ' por la app. Ya no espera a ' + ellos + '.'); return; }
      await U.preguntar({ titulo: app ? 'Preguntado a ' + pila + ' por la app' : 'Ya no espera a ' + ellos, opciones: ops, no: 'Cerrar',
        texto: fuera.length ? nombresEspera(fuera) + (fuera.length > 1 ? ' aún podrían contestar que sí.' : ' aún podría contestar que sí.') + (sinTel.length ? ' Dígale a ' + sinTel.join(' y a ') + ' que ya no hace falta.' : '') : 'La pregunta se ha quitado de su app. Ahora, pregunte a ' + pila + '.' });
    }
    function porLaApp() { return yaApp || esperasDe(t.id).some(function (e) { return String(e.trabajador_id) === String(id) && porApp(e); }); }
    function cajaEsperando(estado, medio) {
      var v = document.getElementById('av-esperando'); if (v) v.remove();
      var pila = nombreTra(id).split(' ')[0];
      var er = h('p', { clase: 'err', hidden: true });
      var des = h('button', { type: 'button', clase: 'av-deshacer', id: 'av-deshacer', texto: 'Deshacer', onclick: async function () {
        des.disabled = true; er.hidden = true;
        try {
          await B.llamar('cerrar_espera_turnos', { p_turno: Number(t.id), p_trabajador: Number(id), p_estado: 'anulada' });
          var w = document.getElementById('av-esperando'); if (w) w.remove();
          yaApp = false;
          U.avisar('Quitado: ya no espera la respuesta de ' + pila + '.');
          await refrescarEsperas();
          if (tieneApp(id) && caja.isConnected) pintarCaja();
        } catch (x) { er.textContent = B.mensaje(x); er.hidden = false; des.disabled = false; }
      } });
      var otra = h('button', { type: 'button', clase: 'av-deshacer', id: 'av-reintentar', texto: 'Volver a intentarlo', onclick: function () { apuntarAlSalir(medio || 'whatsapp'); } });
      var box = h('div', { clase: 'av-esperar av-esperando' + (ESPERA_SOBRIA ? ' sobria' : ''), id: 'av-esperando', role: 'status' },
        h('p', {}, ic('chat', 17), estado === 'error' ? 'No se pudo apuntar la espera' : porLaApp() ? 'Preguntado a ' + pila + ' por la app' : 'Esperando respuesta de ' + pila),
        h('small', { texto: estado === 'error' ? 'Revise la conexión.' : porLaApp() ? 'Lo verá cuando abra la app. ' + (t.trabajador ? 'Mientras tanto, el turno sigue siendo de ' + pilaDe(t.trabajador.slice(1)) + '.' : 'El turno sigue sin cubrir hasta que acepte.') : t.trabajador ? 'Mientras tanto, el turno sigue siendo de ' + pilaDe(t.trabajador.slice(1)) + '.' : 'El turno sigue sin cubrir hasta que conteste.' }),
        estado === 'error' ? otra : estado === 'ok' ? des : null, er);
      caja.appendChild(box);
      return box;
    }
    function apuntarAlSalir(medio) {
      if (!sePuedeEsperar()) return;
      if (yaEspera()) { cajaEsperando('ok'); if (soloUna()) uno(id, medio, null).then(refrescarEsperas).catch(function () {}); return; }
      cajaEsperando('guardando');
      if (soloUna()) {
        uno(id, medio, null).then(async function (r) {
          if (r.resultado === 'pendiente') { var w = document.getElementById('av-esperando'); if (w) w.remove(); await refrescarEsperas(); yaPendiente(medio); return; }
          if (caja.isConnected) cajaEsperando('ok', medio); return refrescarEsperas();
        }).catch(function () { if (caja.isConnected) cajaEsperando('error', medio); });
        return;
      }
      B.llamar('esperar_respuesta_turnos', { p_turno: Number(t.id), p_trabajador: Number(id) })
        .then(function () { if (caja.isConnected) cajaEsperando('ok'); return refrescarEsperas(); })
        .catch(function () { if (caja.isConnected) cajaEsperando('error'); });
    }
    function preguntarEspera() {
      if (APUNTAR_SOLO) return;
      if (!sePuedeEsperar() || yaEspera() || document.getElementById('av-esperar')) return;
      var pila = nombreTra(id).split(' ')[0];
      var er = h('p', { clase: 'err', hidden: true });
      var si = h('button', { type: 'button', clase: 'btn', id: 'av-esperar-si', texto: 'Sí, apuntar', onclick: async function () {
        si.disabled = true; er.hidden = true;
        try { await apuntarEspera(t, id); } catch (x) { er.textContent = B.mensaje(x); er.hidden = false; si.disabled = false; }
      } });
      var no = h('button', { type: 'button', clase: 'btn sec', id: 'av-esperar-no', texto: 'No', onclick: function () { pregunta.remove(); } });
      var pregunta = h('div', { clase: 'av-esperar', id: 'av-esperar' },
        h('p', { texto: '¿Apunto que espera la respuesta de ' + pila + '?' }),
        h('small', { texto: 'El turno sigue sin cubrir hasta que conteste.' }),
        h('div', { clase: 'av-esperar-b' }, si, no), er);
      caja.appendChild(pregunta);
      setTimeout(function () { try { pregunta.scrollIntoView({ block: 'end', behavior: 'smooth' }); } catch (x) {} }, 50);
    }
    function alContactar(ev, medio) {
      if (soloUna() && otras().length) { ev.preventDefault(); yaPendiente(medio); return; }
      if (APUNTAR_SOLO) apuntarAlSalir(medio); else setTimeout(preguntarEspera, 400);
    }
    // v0.89 · el botón de la app, solo para quien la tiene y está libre a esa hora.
    var yaApp = false;
    function botonApp() {
      if (!sePuedeEsperar()) return null;
      var pila = pilaDe(id), ocup = disponibilidad(t)[id];
      if (!tieneApp(id)) return !AVISO_SIN_APP || !PREGUNTAR_APP || !datos.conAppSabe || ocup ? null : sinAcceso(pila);
      if (ocup) return h('p', { clase: 'av-app-no', id: 'av-app-no', texto: ocup.aus ? 'Ese día no está disponible: no se le puede preguntar por la app.' : 'Trabaja a esa hora: no se le puede preguntar por la app.' });
      if (yaApp || esperasDe(t.id).some(function (e) { return String(e.trabajador_id) === String(id) && porApp(e); })) return null;
      var er = h('p', { clase: 'err', hidden: true, role: 'alert' });
      var bt = h('button', { type: 'button', clase: 'av-app', id: 'av-app', onclick: async function () {
        er.hidden = true;
        if (soloUna() && otras().length) { yaPendiente('app'); return; }
        bt.disabled = true;
        try {
          if (soloUna()) { var r = await uno(id, 'app', null); if (r.resultado === 'pendiente') { await refrescarEsperas(); bt.disabled = false; yaPendiente('app'); return; } }
          else await B.llamar('preguntar_app_turnos', { p_turno: Number(t.id), p_trabajador: Number(id) });
          yaApp = true; await refrescarEsperas(); if (caja.isConnected) pintarCaja();
        } catch (x) { er.textContent = B.mensaje(x); er.hidden = false; bt.disabled = false; }
      } }, ic('chat', 20), 'Preguntar por la app');
      return h('div', { clase: 'av-app-c' }, bt, h('small', { texto: APP_DEBAJO ? 'Lo verá cuando abra la app. Si acepta, el turno se pone solo.' : 'Si acepta, el turno se le pone solo.' }), er);
    }
    // «Ana aún no tiene acceso…» y, para quien lleva el equipo, darle acceso sin salir del turno.
    function sinAcceso(pila) {
      var lleva = puede('gestionar_equipo'), da = lleva || ACCESO_ADMIN && puede('editar_cuadrante');
      var c = h('div', { clase: 'av-sinapp', id: 'av-sinapp' }, h('p', { texto: pila + ' aún no tiene acceso a la app' + (da ? '. Con acceso, podrá preguntarle por ahí.' : '. Para preguntarle por ahí, pida al dueño que se lo dé.') }));
      if (!da) return c;
      var er = h('p', { clase: 'err', hidden: true, role: 'alert' });
      var bt = h('button', { type: 'button', clase: 'av-dar', id: 'av-dar', onclick: async function () {
        bt.disabled = true; er.hidden = true;
        var ac; try { ac = await B.llamar('acceso_persona_turnos', { p_trabajador: Number(id) }); } catch (e) { er.textContent = B.mensaje(e); er.hidden = false; bt.disabled = false; return; }
        if (!caja.isConnected) return;
        var roles = ac.roles;
        if (ac.cuenta === 'si') { await leerPreguntas(); if (caja.isConnected) pintarCaja(); return; }   // se lo acaban de dar desde otro móvil
        if (ac.cuenta !== 'no' || !roles.length) {   // ya tiene cuenta (apagada o con otro rol): la arregla quien lleva el equipo, no se crea otra
          er.textContent = (ac.cuenta === 'no' ? 'No hay ningún rol de conserje en uso.' : pila + ' ya tiene cuenta, pero ' + (ac.cuenta === 'apagada' ? 'está sin acceso.' : 'su rol no recibe preguntas.')) + (lleva ? ' Cámbielo en Ajustes → Equipo.' : ' Pida al dueño que lo cambie.');
          er.hidden = false; return;
        }
        var rol = selector('av-rol', roles.map(function (r) { return [r.id, r.nombre]; }), roles[0].id);
        var correo = entrada('av-correo', '', 'email', { id: 'av-correo', inputmode: 'email', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', placeholder: 'nombre@correo.es' });
        var ok = h('button', { type: 'submit', clase: 'btn', id: 'av-dar-ok', texto: 'Dar acceso a ' + pila });
        var f = h('form', { novalidate: true, clase: 'av-nuevo', id: 'av-acceso' }, roles.length > 1 ? campo('Su rol', rol) : null, campo('El correo de ' + pila, correo), er, ok, h('small', { texto: INVITAR_WA ? 'Mejor su Gmail: entra sin contraseña. Después podrá enviarle el enlace por WhatsApp.' : 'Le llegará un correo para poner su contraseña.' }));
        f.addEventListener('submit', async function (ev) {
          ev.preventDefault(); er.hidden = true; ok.disabled = true; f.setAttribute('data-guardando', '');
          try {
            var txt = await darAccesoA(correo.value, rol.value, id, null);
            await leerPreguntas(); if (!INVITAR_WA) U.avisar(txt); if (caja.isConnected) pintarCaja();
            if (INVITAR_WA) await invitar(txt, { titulo: pila + ' ya tiene acceso', nombre: pila, persona: id, soloSuyos: true });
          } catch (e) { er.textContent = B.mensaje(e); er.hidden = false; ok.disabled = false; f.removeAttribute('data-guardando'); }
        });
        bt.replaceWith(U.vigilar(f)); correo.focus({ preventScroll: true }); correo.scrollIntoView({ block: 'center' });
      } }, ic('mas', 18), 'Dar acceso a ' + pila);
      c.appendChild(bt); c.appendChild(er); return c;
    }
    function pintarCaja() {
      caja.innerHTML = '';
      setTimeout(function () { var y = caja.isConnected && document.getElementById('av-app'); var fj = document.getElementById('tp-fija'); if (APP_DEBAJO && caja.isConnected) { caja.style.scrollMarginTop = (fj ? fj.offsetHeight : 0) + b.offsetHeight + 8 + 'px'; caja.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        // v0.91: en un móvil lento la bajada suave puede quedarse a medias; se repasa, si la persona no ha tocado nada.
        var tocado = false, m = function () { tocado = true; }; ['touchstart', 'wheel', 'pointerdown'].forEach(function (q) { document.addEventListener(q, m, { once: true, passive: true }); });
        setTimeout(function () { ['touchstart', 'wheel', 'pointerdown'].forEach(function (q) { document.removeEventListener(q, m); }); if (!tocado && caja.isConnected) caja.scrollIntoView({ block: 'nearest' }); }, 700); } else if (y) y.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
      var tel = telefonos && telefonos[String(id)], nom = nombreTra(id), pila = nom.split(' ')[0];
      if (tel) {
        var msg = 'Hola ' + pila + ', ¿puede hacer el turno del ' + U.fechaLarga(t.fecha) + ', de ' + CU.hora(t.desde) + ' a ' + CU.hora(t.hasta) + U.nocheTxt(t.fecha, t.desde) + ', en ' + com.nombre + '?';
        caja.appendChild(h('p', { clase: 'av-t', texto: 'Avísele antes de guardar' }));
        var app1 = botonApp(); if (app1 && !APP_DEBAJO) caja.appendChild(app1);
        var bLlamar = h('a', { clase: 'av-llamar', id: 'av-llamar', href: 'tel:' + tel, onclick: function (ev) { alContactar(ev, 'llamada'); } }, ic('tel', 19), 'Llamar');
        var bWa = h('a', { clase: 'av-wa', id: 'av-wa', href: 'https://wa.me/' + numeroWhatsApp(tel) + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', onclick: function (ev) { alContactar(ev, 'whatsapp'); } }, ic('wa', 20), 'WhatsApp');
        caja.appendChild(h('div', { clase: 'av-b' }, APP_DEBAJO ? bWa : bLlamar, APP_DEBAJO ? bLlamar : bWa));
        if (app1 && APP_DEBAJO) caja.appendChild(app1);
        if (yaEspera() && sePuedeEsperar()) { if (APUNTAR_SOLO) cajaEsperando('ok'); else caja.appendChild(h('p', { clase: 'av-ya', id: 'av-ya' }, ic('chat', 15), 'Ya espera su respuesta')); }
        return;
      }
      var abrir = h('button', { type: 'button', clase: 'av-anadir', id: 'av-anadir', onclick: function () {
        abrir.remove();
        var inp = h('input', { type: 'tel', inputmode: 'tel', id: 'av-tel', placeholder: 'Teléfono de ' + pila, autocomplete: 'off', 'aria-label': 'Teléfono de ' + nom });
        var er = h('p', { clase: 'err', hidden: true });
        var ok = h('button', { type: 'button', clase: 'btn', id: 'av-guardar-tel', texto: 'Guardar teléfono', onclick: async function () {
          ok.disabled = true; er.hidden = true;
          try {
            var r = await B.llamar('guardar_telefono_turnos', { p_trabajador: Number(id), p_telefono: inp.value });
            telefonos = telefonos || {}; if (r && r.telefono) telefonos[String(id)] = r.telefono; else delete telefonos[String(id)];
            pintarCaja();
          } catch (e) { er.textContent = B.mensaje(e); er.hidden = false; ok.disabled = false; }
        } });
        sinTel.appendChild(h('div', { clase: 'av-nuevo' }, inp, ok, er));
        inp.focus();
      } }, ic('tel', 18), 'Añadir el teléfono de ' + pila);
      var app2 = botonApp(); if (app2 && !APP_DEBAJO) caja.appendChild(app2);
      var sinTel = h('div', { clase: 'av-sintel' }, h('p', { clase: 'av-t', texto: 'No tiene teléfono apuntado' }), abrir);
      caja.appendChild(sinTel);
      if (app2 && APP_DEBAJO) caja.appendChild(app2);
      if (yaEspera() && sePuedeEsperar() && APUNTAR_SOLO) cajaEsperando('ok');
    }
    if (telefonos) pintarCaja(); else { caja.appendChild(h('p', { clase: 'av-t', texto: 'Cargando…' })); cargarTelefonos().then(pintarCaja); }
  }
  // v0.35 · Carlos (22 dic): «Llamar» y «WhatsApp» también en un turno que ya tiene a alguien, para confirmarle el turno
  // o avisarle de un cambio. No apunta ninguna espera. Sin teléfono, no sale nada (se pone en Personas). En false, como la v0.34.
  var CONTACTO_PUESTO = true;
  function contactoPuesto(t, com) {
    var idT = t.trabajador.slice(1), caja = h('div', { clase: 'tc-contacto', id: 'tc-contacto' });
    function pintar() {
      caja.innerHTML = '';
      var tel = telefonos && telefonos[String(idT)];
      if (!tel) return;
      var pila = nombreTra(idT).split(' ')[0];
      var msg = 'Hola ' + pila + ', le escribo por su turno del ' + U.fechaLarga(t.fecha) + ', de ' + CU.hora(t.desde) + ' a ' + CU.hora(t.hasta) + U.nocheTxt(t.fecha, t.desde) + ', en ' + com.nombre + '.';
      caja.appendChild(h('a', { clase: 'tc-wa', id: 'tc-wa', href: 'https://wa.me/' + numeroWhatsApp(tel) + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, ic('wa', 19), 'WhatsApp'));
      caja.appendChild(h('a', { clase: 'tc-llamar', id: 'tc-llamar', href: 'tel:' + tel }, ic('tel', 18), 'Llamar'));
    }
    if (!puede('editar_cuadrante')) return caja;
    if (telefonos) pintar(); else cargarTelefonos().then(pintar);
    return caja;
  }
  var ESTA_DE = { 'Ya no está': 'Ya no trabaja aquí', 'Vacaciones': 'Está de vacaciones', 'Baja': 'Está de baja', 'Permiso': 'Está de permiso',
    'Asuntos propios': 'Tiene asuntos propios', 'Formación': 'Está en formación', 'Otra ausencia': 'Está ausente',
    'Permiso sin sueldo': 'Está de permiso sin sueldo', 'Falta sin justificar': 'Falta sin justificar' };
  // v0.23 (Carlos, 20 dic: «al frente del nombre una barra… la cantidad de horas que ha trabajado ese mes, para que
  // también la tenga en cuenta… a veces quiere darle más horas a uno, al otro»): en «¿Quién hace este turno?», junto a
  // cada nombre, « | 152 h»: las horas que tiene puestas en el mes de ese turno (todas las comunidades, todo el mes).
  // En false, solo el nombre.
  var HORAS_MES = true;
  function minutosHora(x) { var p = String(x || '').split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }
  function horasDelMes(fecha) {
    var m = fecha.slice(0, 8) + '01', ini = m < datos.desde ? datos.desde : m, fin = finMes(m), r = {};
    if (fin > datos.hasta) fin = datos.hasta;
    if (fin < ini) return r;
    var cu; try { cu = CU.construir(datos, ini, fin, { archivadas: true }); } catch (e) { B.notar(e); return r; }
    cu.turnos.forEach(function (x) {
      if (!x.trabajador || !x.desde || !x.hasta) return;
      var d = (minutosHora(x.hasta) - minutosHora(x.desde) + 1440) % 1440 || 1440;
      var id = String(x.trabajador).replace(/^t/, '');
      r[id] = (r[id] || 0) + d;
    });
    return r;
  }
  function textoHoras(min) { var hh = (min || 0) / 60, p = (Math.round(hh * 10) / 10).toString().split('.'); return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : '') + ' h'; }  // v0.34: miles con punto («2.479 h»)
  // v0.25 (Carlos, 20 dic: «haz la 1, la 3 y la 4»):
  //  1 · En «¿Quién hace este turno?» no sale quien ya lo tiene (ni «Sin cubrir» si ya está sin cubrir).
  //  3 · Después de guardar, «Deshacer» en el aviso de abajo (12 s): deja el turno como estaba.
  //  4 · Historial de todos los cambios (quién, cuándo y qué había antes): en Inicio y en cada turno.
  // En false, como la v0.24.3.
  var QUITAR_ACTUAL = true, DESHACER = true, HISTORIAL = true;
  // Quién tenía cada turno antes de cambiarlo (tal como está guardado, también si esa persona tiene una novedad).
  function previosDe(lst) {
    if (!DESHACER) return null;
    var r = {}, ok = true;
    lst.forEach(function (id) {
      var d = (datos.dia || []).filter(function (x) { return String(x.id) === String(id); })[0];
      if (!d) ok = false; else r[id] = d.trabajador_id == null ? null : d.trabajador_id;
    });
    return ok && lst.length ? r : null;
  }
  function deshacerCon(previos, t, puesto) {
    if (!DESHACER || !previos) return null;
    return async function () {
      var grupos = {};
      Object.keys(previos).forEach(function (id) { var k = previos[id] == null ? '' : String(previos[id]); (grupos[k] = grupos[k] || []).push(Number(id)); });
      var ahora = {}; Object.keys(previos).forEach(function (id) { ahora[id] = puesto ? Number(puesto) : null; });
      for (var k in grupos) await guardarTurnos(grupos[k], k ? Number(k) : null, ahora, t, true);
      quedarEnSuDia(t); await hecho(Object.keys(previos).length === 1 ? 'Deshecho. El turno queda como estaba.' : 'Deshecho. Los turnos quedan como estaban.');
    };
  }
  // ---- Historial
  var NOV_ART = { vacaciones: 'las vacaciones', baja: 'la baja', permiso: 'el permiso', asuntos_propios: 'los asuntos propios',
    formacion: 'la formación', otra: 'la ausencia', ausencia: 'la ausencia' };
  var CAMBIO_TXT = { cubre: 'una sustitución', extra: 'un turno extra', sin_turno: 'un día sin turno', ausencia: 'una ausencia' };
  function fechaTurno(f) { return f ? U.fechaBanda(f).toLowerCase() : ''; }
  function rangoNov(d) {
    if (!d || !d.desde) return '';
    if (d.sin_fin) return 'desde el ' + U.diaMesC(d.desde) + ', sin fecha de vuelta';
    return d.desde === d.hasta ? 'el ' + U.diaMesC(d.desde) : 'del ' + U.diaMesC(d.desde) + ' al ' + U.diaMesC(d.hasta);
  }
  function mesDe(f) { return f ? nombreMes(f.slice(0, 8) + '01').toLowerCase().replace(/ \d{4}$/, '') : ''; }
  // La frase de cada cambio (sin quién ni cuándo).
  function fraseCambio(e) {
    var d = e.detalle || {}, per = e.persona || 'alguien', horas = d.desde ? d.desde + ' a ' + d.hasta : '';
    switch (e.que) {
      case 'turno_persona':
        if (d.recuperado) return 'Volvió a poner el turno del ' + fechaTurno(e.fecha) + ', ' + horas + (e.persona ? ' · ' + e.persona : ' · Sin cubrir');
        return (d.deshace ? 'Deshizo un cambio: ' + (e.persona ? 'volvió a poner a ' + e.persona + ' en' : 'volvió a dejar sin cubrir') : e.persona ? 'Puso a ' + e.persona + ' en' : 'Dejó sin cubrir')
          + ' el turno del ' + fechaTurno(e.fecha) + ', ' + horas + ' · Antes: ' + (d.antes_nombre || 'sin cubrir');
      case 'turno_quitado': return 'Quitó el turno del ' + fechaTurno(e.fecha) + ', ' + horas + ' (ese día no se hace)';
      case 'mes_rellenado':
        if (d.festivo) return 'Puso ' + (d.turnos === 1 ? '1 turno' : (d.turnos || 0) + ' turnos') + (d.festivo_puesto === false ? ' al dejar de ser festivo el ' : ' por ser festivo el ') + fechaTurno(d.festivo);
        return 'Rellenó ' + mesDe(e.fecha) + ' con los turnos de siempre: ' + (d.turnos === 1 ? '1 turno' : (d.turnos || 0) + ' turnos');
      case 'mes_enviado': return 'Envió ' + mesDe(e.fecha) + ' a los conserjes';
      case 'novedad_nueva': return 'Apuntó ' + (NOV_ART[d.novedad] || 'una novedad') + ' de ' + per + ' ' + rangoNov(d);
      case 'novedad_cambiada':
        var antes = d.previo || {};
        return 'Cambió ' + (NOV_ART[d.novedad] || 'la novedad') + ' de ' + per + ': ahora ' + rangoNov(d)
          + (antes.desde ? ' (antes ' + (antes.novedad && antes.novedad !== d.novedad ? (NOV_ART[antes.novedad] || '') + ' ' : '') + rangoNov(antes) + ')' : '')
          + (d.persona_antes && d.persona_antes !== e.persona ? ' · Antes era de ' + d.persona_antes : '');
      case 'novedad_anulada': return 'Anuló ' + (NOV_ART[d.novedad] || 'la novedad') + ' de ' + per + ' (' + rangoNov(d) + ')';
      case 'cambio_nuevo': return 'Apuntó ' + (CAMBIO_TXT[d.tipo] || 'un cambio') + (e.persona ? ' de ' + per : '') + ' ' + rangoNov(d);
      case 'cambio_anulado': return 'Anuló ' + (CAMBIO_TXT[d.tipo] || 'un cambio') + (e.persona ? ' de ' + per : '') + ' (' + rangoNov(d) + ')';
      case 'puesto_nuevo': return 'Añadió un turno de siempre: ' + horas + (d.nombre ? ' · ' + d.nombre : '');
      case 'puesto_cambiado':
        if (d.activo === false && d.activo_antes !== false) return 'Quitó el turno de siempre de ' + horas;
        var qu = [];
        if (d.horas_antes) qu.push('las horas (antes ' + d.horas_antes + ')');
        if (d.dias) qu.push('los días');
        if (d.personas) qu.push('quién lo hace');
        if (d.activo && d.activo_antes === false) qu.push('lo volvió a poner');
        return 'Cambió el turno de siempre de ' + horas + (qu.length ? ': ' + (qu.length < 2 ? qu[0] : qu.slice(0, -1).join(', ') + ' y ' + qu[qu.length - 1]) : '');
      case 'persona_nueva': return 'Añadió a ' + (d.nombre || per);
      case 'persona_cambiada':
        var p = [];
        if (d.nombre_antes) p.push('Cambió el nombre de ' + d.nombre_antes + ' a ' + d.nombre);
        if (d.activo === false && d.activo_antes) p.push('Dio de baja a ' + d.nombre);
        if (d.activo && d.activo_antes === false) p.push('Volvió a dar de alta a ' + d.nombre);
        if (d.telefono) p.push('Cambió el teléfono de ' + d.nombre);
        return p.join(' · ') || 'Cambió los datos de ' + d.nombre;
      case 'comunidad_nueva': return 'Añadió la comunidad ' + (d.nombre || e.comunidad || '');
      case 'comunidad_cambiada':
        var q = [];
        if (d.nombre_antes) q.push('Cambió el nombre de ' + d.nombre_antes + ' a ' + d.nombre);
        if (d.activo === false && d.activo_antes) q.push('Archivó la comunidad ' + d.nombre);
        if (d.activo && d.activo_antes === false) q.push('Volvió a activar la comunidad ' + d.nombre);
        if (d.direccion) q.push('Cambió la dirección de ' + d.nombre);
        if (d.telefono) q.push('Cambió el teléfono de ' + d.nombre);
        return q.join(' · ') || 'Cambió los datos de ' + d.nombre;
    }
    return 'Cambio';
  }
  function horaDe(ts) { var d = new Date(ts); return d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); }
  function diaDe(ts) {
    var k = CU.clave(new Date(ts)), hoy = U.hoy();
    if (k === hoy) return 'Hoy';
    if (k === CU.sumar(hoy, -1)) return 'Ayer';
    return U.mayus(U.fechaBanda(k)) + (k.slice(0, 4) !== hoy.slice(0, 4) ? ' ' + k.slice(0, 4) : '');
  }
  function quienHizo(e) { return e.yo ? 'Usted' : e.quien || 'Desde la base de datos'; }
  function filaHistorial(e, sinComunidad) {
    var ctxTxt = !sinComunidad && e.comunidad && /^(turno_|mes_|puesto_)/.test(e.que) ? e.comunidad : '';
    return h('div', { clase: 'hi-f', 'data-que': e.que },
      h('p', { clase: 'hi-q' }, h('b', { texto: quienHizo(e) }), h('span', { texto: horaDe(e.cuando) })),
      h('p', { clase: 'hi-t', texto: fraseCambio(e) }),
      ctxTxt ? h('p', { clase: 'hi-c', texto: ctxTxt }) : null);
  }
  // Debajo de «Turno a cambiar»: quién lo cambió por última vez, y al tocarlo, todos sus cambios.
  function historialDelTurno(t) {
    if (!HISTORIAL || !t.id || !puede('editar_cuadrante')) return null;
    var caja = h('div', { clase: 'hi-turno', id: 'turno-historial', hidden: true });
    B.llamar('historial_turnos', { p: { turno: Number(t.id), limite: 50 } }).then(function (r) {
      var es = (r && r.entradas) || []; if (!es.length || !caja.isConnected) return;
      var u = es[0], lista = h('div', { clase: 'hi-lista', hidden: true }, es.map(function (e) {
        return h('div', { clase: 'hi-f' }, h('p', { clase: 'hi-q' }, h('b', { texto: quienHizo(e) }), h('span', { texto: diaDe(e.cuando) + ' · ' + horaDe(e.cuando) })), h('p', { clase: 'hi-t', texto: fraseCambio(e) }));
      }));
      var b = h('button', { type: 'button', clase: 'hi-ult', id: 'turno-historial-ver', onclick: function () { lista.hidden = !lista.hidden; b.classList.toggle('abierto', !lista.hidden); } },
        ic('reloj', 16), h('span', { texto: 'Último cambio: ' + quienHizo(u) + ' · ' + diaDe(u.cuando).toLowerCase() + ', ' + horaDe(u.cuando) }),
        es.length > 1 ? h('small', { texto: 'Ver ' + es.length }) : h('small', { texto: 'Ver' }));
      caja.appendChild(b); caja.appendChild(lista); caja.hidden = false;
    }).catch(function () {});
    return caja;
  }
  function pintarHistorial() {
    vista.appendChild(pestanaSec('Historial de cambios', 'Quién cambió qué y cuándo'));
    var c = cuerpo();
    var lista = h('div', { id: 'historial-lista' }), estado = h('p', { clase: 'nota', id: 'historial-estado', texto: 'Cargando…' });
    var mas = h('button', { type: 'button', clase: 'btn sec', id: 'historial-mas', hidden: true, texto: 'Ver cambios más antiguos' });
    c.appendChild(lista); c.appendChild(estado); c.appendChild(mas);
    var ultimo = null, diaPintado = null, tarjeta = null;
    function cargar() {
      mas.hidden = true; estado.hidden = false; estado.textContent = 'Cargando…';
      B.llamar('historial_turnos', { p: { antes: ultimo, limite: 60 } }).then(function (r) {
        if (pestana !== 'historial') return;
        var es = (r && r.entradas) || [];
        estado.hidden = true;
        if (!es.length && !ultimo) { lista.appendChild(h('div', { clase: 'card vacio', texto: 'Aún no hay cambios apuntados. Desde hoy, cada cambio saldrá aquí.' })); return; }
        es.forEach(function (e) {
          var d = diaDe(e.cuando);
          if (d !== diaPintado) {
            diaPintado = d;
            lista.appendChild(h('p', { clase: 'etq hi-dia', texto: d }));
            tarjeta = h('div', { clase: 'card hi-card' }); lista.appendChild(tarjeta);
          }
          tarjeta.appendChild(filaHistorial(e));
          ultimo = e.id;
        });
        mas.hidden = !r.mas;
      }).catch(function (e) { estado.textContent = B.mensaje(e); mas.hidden = false; mas.textContent = 'Volver a intentarlo'; });
    }
    mas.addEventListener('click', function () { mas.textContent = 'Ver cambios más antiguos'; cargar(); });
    cargar();
  }
  // v0.79 · «Quitar este turno» pregunta qué pasa (Carlos, 28 dic: «empieza por Quitar este turno»): si la persona no puede
  // venir, el turno sigue ahí, sin cubrir, y se elige a otra (con «Al final viene Pedro»); si ese día no hace falta nadie,
  // se quita y se puede «Deshacer». Un turno sin persona solo pregunta lo segundo. En false, como la v0.78.
  var QUITAR_PREGUNTA = true;
  // v0.80 · Después de cambiar un turno, la lista del mes se queda en el día de ese turno (Carlos, 28 dic: «Si»; antes
  // saltaba a hoy). En false, solo al quitar un turno, como la v0.79.
  var LISTA_EN_SU_DIA = true;
  function irASuDia(t) { if (pestana === 'cuadrante' && mesSel === t.fecha.slice(0, 8) + '01') irADia = t.fecha; }
  function quedarEnSuDia(t) { if (LISTA_EN_SU_DIA && t) irASuDia(t); }
  async function quitarTurno(t, com) {
    var id = t.trabajador ? t.trabajador.slice(1) : null, pila = id ? pilaDe(id) : '';
    var cual = U.mayus(U.fechaLarga(t.fecha)) + ', de\u00a0' + CU.hora(t.desde) + '\u00a0a\u00a0' + CU.hora(t.hasta) + '.';
    var r = await preguntar(id ? { titulo: '¿Por qué quita este turno?', texto: cual, opciones: [
      { v: 'persona', t: pila + ' no puede venir', s: 'Queda sin cubrir. Después elija a otra persona.' },
      { v: 'dia', t: 'Ese día no hace falta nadie', s: 'El turno se quita de ese día.', peligro: true }] }
      : { titulo: '¿Quitar este turno?', texto: cual + ' Ese día no se hará.', si: 'Quitar el turno', peligro: true },
      '¿Quitar el turno? ' + cual + ' Ese día no se hará.');
    if (!r) return;
    try {
      if (r === 'persona') {
        await guardarTurnos([t.id], null, previosDe([t.id]), t);
        quedarEnSuDia(t); await recargar();
        elegirPersonaTurno(turnoAhora(t), com, id);
        return;
      }
      await B.llamar('quitar_turnos_dia_turnos', { p_ids: [t.id] });
      var txt = 'Turno quitado. Ese día no se hace.';
      irASuDia(t); await hecho(txt);
      ofrecerSiguiente(txt, t, async function () {
        await B.llamar('recuperar_turnos_dia_turnos', { p_ids: [t.id] });
        irASuDia(t); await hecho('Deshecho. El turno queda como estaba.');
        var ya = id && turnoAhora(t);   // mientras tanto se puso a esa persona en otro sitio a esa hora
        if (ya && !ya.trabajador && !ya.sustituye_a) U.avisar('El turno vuelve a salir, pero sin cubrir: ' + pila + ' ya trabaja a esa hora en otro sitio.');
      });
    } catch (e) { if (!yaAvisado(e)) alert(B.mensaje(e)); }
  }
  // «‹ Volver» del turno: con el correo de un acceso a medio escribir, pregunta antes (como «Atrás»).
  function cerrarTurno() {
    if (U.aMedias(document.getElementById('hoja'))) U.preguntarSalir().then(function (si) { if (si) U.cerrarHoja(); }); else U.cerrarHoja();
  }
  function elegirPersonaTurno(t, com, suelto) {
    quitarSiguiente();
    var horasMes = HORAS_MES ? horasDelMes(t.fecha) : null;
    if (AVISAR_CONSERJE) cargarTelefonos();
    var cid = String(com.id).replace(/^c/, '');
    var deAqui = {};
    puestosDe(cid).forEach(function (p) { Object.keys(p.personas || {}).forEach(function (d) { deAqui[p.personas[d]] = true; }); });
    (datos.dia || []).forEach(function (d) { if (String(d.comunidad_id) === cid && d.trabajador_id) deAqui[d.trabajador_id] = true; });
    var actual = t.trabajador ? t.trabajador.slice(1) : (t.sustituye_a ? null : '');
    var elegido = actual == null ? '' : String(actual);
    var activos = datos.trabajadores.filter(function (x) { return x.activo; });
    if (QUITAR_ACTUAL && actual) activos = activos.filter(function (x) { return String(x.id) !== String(actual); });
    var primeros = activos.filter(function (x) { return deAqui[x.id]; }), otros = activos.filter(function (x) { return !deAqui[x.id]; });
    var lista = h('div', { clase: 'opciones', role: 'radiogroup' });
    var oscuro = turnoOscuro();
    function opcion(id, texto, sub) {
      var conHoras = horasMes && id !== '' && id != null;
      var b = h('button', { type: 'button', clase: 'op' + (String(id) === elegido ? ' on' : ''), role: 'radio', 'aria-checked': String(String(id) === elegido), 'data-id': String(id) },
        h('i'), h('span', {}, texto, conHoras && !oscuro ? h('span', { clase: 'op-horas', texto: ' | ' + textoHoras(horasMes[String(id)]) }) : null,
          sub ? h('small', { clase: SIN_DESCANSO_ROJO && /^Sin descanso/.test(sub) ? 'sin-desc' : '', texto: sub }) : null),
        conHoras && oscuro ? h('span', { clase: 'op-horas op-der', texto: textoHoras(horasMes[String(id)]) }) : null);
      b.addEventListener('click', function () { elegido = String(id); Array.prototype.forEach.call(hoja.querySelectorAll('.op[data-id]'), function (x) { x.classList.toggle('on', x.dataset.id === elegido); x.setAttribute('aria-checked', String(x.dataset.id === elegido)); }); if (AVISAR_CONSERJE) mostrarAvisar(b, id, t, com); rotular(); });
      return b;
    }
    var libres = SOLO_DISPONIBLES ? disponibilidad(t) : null;
    if (libres) {
      var nomCom = {}; datos.comunidades.forEach(function (x) { nomCom['c' + x.id] = x.nombre; });
      var si = activos.filter(function (x) { return !libres[x.id]; }), no = activos.filter(function (x) { return libres[x.id]; });
      si.sort(function (a, b) { return (deAqui[b.id] ? 1 : 0) - (deAqui[a.id] ? 1 : 0); });
      primeros = si; otros = no;
      if (DESCANSO_LINEA) {
        var desc = descansos(t);
        var orden = function (a, b) { var pa = puntosDescanso(desc[a.id]), pb = puntosDescanso(desc[b.id]); return (pb[0] - pa[0]) || (pb[1] - pa[1]); };
        var aqui = si.filter(function (x) { return deAqui[x.id]; }).sort(orden), resto = si.filter(function (x) { return !deAqui[x.id]; }).sort(orden);
        primeros = si = aqui.concat(resto);
        if (aqui.length) lista.appendChild(h('p', { clase: 'etq grupo', texto: 'Suelen trabajar aquí' }));
        aqui.forEach(function (x) { lista.appendChild(opcion(x.id, x.nombre, lineaDescanso(desc[x.id]))); });
        if (resto.length) lista.appendChild(h('p', { clase: 'etq grupo', texto: aqui.length ? 'Otros libres a esa hora' : 'Libres a esa hora' }));
        resto.forEach(function (x) { lista.appendChild(opcion(x.id, x.nombre, lineaDescanso(desc[x.id]))); });
      } else
      si.forEach(function (x) { lista.appendChild(opcion(x.id, x.nombre, deAqui[x.id] ? 'Libre · suele trabajar aquí' : 'Libre ese día a esa hora')); });
      if (!si.length) lista.appendChild(h('p', { clase: 'nota', texto: 'Nadie está libre a esa hora.' }));
    } else primeros.forEach(function (x) { lista.appendChild(opcion(x.id, x.nombre)); });
    var motivo = function (x) { var m = libres && libres[x.id]; return !m ? null : m.aus ? U.mayus(m.aus) : 'Trabaja de ' + m.desde + ' a ' + m.hasta + (nomCom[m.com] ? ' en ' + nomCom[m.com] : ''); };
    if (libres) {
      var mas = otros.length ? h('div', { hidden: true }, h('p', { clase: 'etq', texto: 'Ocupados a esa hora' }), otros.map(function (x) { return h('div', { clase: 'op ocup', 'data-ocup': String(x.id) }, h('span', {}, x.nombre, h('small', { texto: motivo(x) }))); })) : null;
      var verMas = otros.length ? h('button', { type: 'button', clase: 'op', id: 'ver-ocupados', onclick: function () { mas.hidden = false; verMas.remove(); } }, h('i', { clase: 'mas' }), h('span', {}, 'Ver los ocupados (' + otros.length + ')', h('small', { texto: 'Trabajan a esa hora o no están. No se pueden elegir.' }))) : null;
    } else {
    var mas = otros.length ? h('div', { hidden: primeros.length ? true : null }, primeros.length ? h('p', { clase: 'etq', texto: 'De otras comunidades' }) : null,
      otros.map(function (x) { return opcion(x.id, x.nombre); })) : null;
    var verMas = otros.length && primeros.length ? h('button', { type: 'button', clase: 'op', onclick: function () { mas.hidden = false; verMas.remove(); } }, h('i', { clase: 'mas' }), h('span', {}, 'Otra persona…', h('small', { texto: 'De otra comunidad' }))) : null;
    }
    var nadie = QUITAR_ACTUAL && !actual ? null : opcion('', 'Sin cubrir', 'Nadie hace este turno ese día');
    // Qué días
    var w = CU.diaSemana(t.fecha), fin = finMes(t.fecha.slice(0, 8) + '01');
    var modo = 'dia';
    var hasta = h('input', { type: 'date', name: 'hasta', min: t.fecha, value: fin, hidden: true });
    var seg = h('div', { clase: 'seg', role: 'radiogroup' });
    [['dia', 'Solo el ' + U.deClave(t.fecha).getDate()], ['semana', 'Todos los ' + (w === 6 || w === 7 ? U.DIAS[w - 1] + 's' : U.DIAS[w - 1] + (U.DIAS[w - 1].slice(-1) === 's' ? '' : 's'))], ['hasta', 'Hasta…']].forEach(function (o) {
      var b = h('button', { type: 'button', clase: o[0] === modo ? 'on' : '', role: 'radio', 'data-m': o[0], texto: o[1] });
      b.addEventListener('click', function () { modo = o[0]; Array.prototype.forEach.call(seg.children, function (x) { x.classList.toggle('on', x.dataset.m === modo); }); hasta.hidden = modo !== 'hasta'; });
      seg.appendChild(b);
    });
    if (!t.puesto || soloUnDia()) seg.hidden = true;
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    function ids() {
      if (!t.puesto || modo === 'dia') return [t.id];
      var mes = t.fecha.slice(0, 8);
      return (datos.dia || []).filter(function (d) {
        if (String(d.puesto_id) !== String(t.puesto)) return false;
        if (modo === 'semana') return d.fecha.slice(0, 8) === mes && CU.diaSemana(d.fecha) === w;
        return d.fecha >= t.fecha && d.fecha <= (hasta.value || t.fecha);
      }).map(function (d) { return d.id; }).slice(0, 62);
    }
    // v0.21: el botón dice qué va a pasar y no se puede tocar hasta elegir a otra persona.
    function rotular() {
      if (!guardar || !BOTON_FIJO || !TURNO_CABECERA) return;
      var igual = elegido === (actual == null ? '' : String(actual));
      guardar.disabled = igual;
      if (oscuro && !igual) {
        var antes = t.trabajador ? nombreTra(t.trabajador.slice(1)) : t.sustituye_a ? nombreTra(t.sustituye_a.slice(1)) : '';
        guardar.textContent = '';
        guardar.appendChild(h('b', { clase: 'tc-b1', texto: elegido ? 'Poner a ' + nombreTra(elegido) : 'Dejar este turno sin cubrir' }));
        var sub2 = elegido ? (antes ? 'en lugar de ' + antes : 'en este turno') : (t.trabajador ? 'sin ' + antes : '');
        if (sub2) guardar.appendChild(h('small', { clase: 'tc-b2', texto: sub2 }));
        return;
      }
      guardar.textContent = igual ? 'Elija quién hace este turno' : elegido ? 'Poner a ' + nombreTra(elegido).split(' ')[0] + ' en este turno' : 'Dejar este turno sin cubrir';
    }
    var guardar = h('button', { type: 'button', clase: 'btn', id: 'guardar-turno', texto: 'Guardar', onclick: async function () {
      err.hidden = true; guardar.disabled = true;
      try {
        var lst = ids();
        if (CONFIRMAR_CADA_DIA) {
          lst = await confirmarDias(lst, elegido, com);
          if (!lst.length) { guardar.disabled = false; return; }
        }
        var previos = previosDe(lst);
        await guardarTurnos(lst, elegido ? Number(elegido) : null, previos, t);
        if (ESPERAR_RESPUESTA && elegido && esperasDe(t.id).length && lst.indexOf(t.id) >= 0) {
          var esElegido = esperasDe(t.id).some(function (e) { return String(e.trabajador_id) === elegido; });
          await B.llamar('cerrar_espera_turnos', { p_turno: Number(t.id), p_trabajador: esElegido ? Number(elegido) : null, p_estado: esElegido ? 'si' : 'cubierto' }).catch(function () {});
        }
        var txtH = CONFIRMAR_CADA_DIA ? textoHecho(lst, elegido) : lst.length === 1 ? 'Turno guardado.' : lst.length + ' turnos guardados.';
        quedarEnSuDia(t); await hecho(txtH);
        if ((SIGUIENTE_HUECO || DESHACER) && puede('editar_cuadrante')) ofrecerSiguiente(txtH, t, deshacerCon(previos, t, elegido));
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      guardar.disabled = false; rotular();
    } });
    var quitar = h('button', { type: 'button', clase: 'btn peligro' + (BOTON_FIJO && TURNO_CABECERA ? ' tc-quitar' : ''), id: 'quitar-turno', texto: QUITAR_PREGUNTA ? 'Quitar este turno' : 'Quitar este turno (ese día no se hace)', onclick: async function () {
      if (QUITAR_PREGUNTA) { await quitarTurno(t, com); return; }
      if (!(await preguntar({ titulo: '¿Quitar este turno?', texto: U.mayus(U.fechaLarga(t.fecha)) + ', de ' + t.desde + ' a ' + t.hasta + '. Ese día no se hará.', si: 'Quitar el turno', peligro: true }, '¿Quitar el turno de ' + t.desde + ' a ' + t.hasta + ' del ' + U.fechaLarga(t.fecha) + '? Ese día no saldrá.'))) return;
      try { await B.llamar('quitar_turnos_dia_turnos', { p_ids: [t.id] }); quedarEnSuDia(t); await hecho('Turno quitado.'); } catch (e) { alert(B.mensaje(e)); }
    } });
    // v0.20.10 (Carlos: «primero el título de la comunidad, luego turno a cambiar, el horario del turno, luego abajo el
    // nombre del conserje y está de baja, está de permiso, y abajo cambiar por»). En false, la cabecera de antes.
    if (TURNO_CABECERA) {
      var quien, estado = null, rojo = false;
      if (t.sustituye_a) {
        quien = nombreTra(t.sustituye_a.slice(1));
        var mf = motivoFalta(t).replace(' · ', '');
        estado = mf ? ESTA_DE[mf] || mf : 'No trabaja ese día';
      } else if (t.trabajador) quien = nombreTra(t.trabajador.slice(1));
      else { quien = 'Sin cubrir'; rojo = true; }
      if (oscuro) {
        var MC = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], fd = U.deClave(t.fecha);
        var etqQuien = t.sustituye_a ? 'Le tocaba a' : t.trabajador ? 'Lo hace ahora' : 'Ahora';
        if (turnoPagina()) {
          var tarjeta = h('div', { clase: 'tc-caja tp-card' },
            h('p', { clase: 'tp-k', texto: 'Turno a cambiar' }),
            h('p', { clase: 'tp-hora', texto: CU.hora(t.desde) + RANGO + CU.hora(t.hasta) }),
            h('p', { clase: 'tp-dia', texto: U.mayus(U.fechaLarga(t.fecha)) + (t.nombre ? ' · ' + t.nombre : '') }),
            U.noche(t.fecha, t.desde) ? h('p', { clase: 'tp-dia noche-t', texto: U.noche(t.fecha, t.desde) }) : null,
            h('div', { clase: 'tp-sep' }),
            h('p', { clase: 'tp-k', texto: etqQuien }),
            h('div', { clase: 'tp-quien' },
              h('p', { clase: 'tc-quien tp-n' + (rojo ? ' rojo' : '') }, h('b', { texto: quien }), estado ? h('span', { clase: 'tc-estado', texto: estado }) : null),
              CONTACTO_PUESTO && t.trabajador && !t.sustituye_a ? contactoPuesto(t, com) : null),
            historialDelTurno(t));
          var mini = turnoMini() ? h('div', { clase: 'tp-mini-anc', 'aria-hidden': 'true' }, h('div', { clase: 'tp-mini', id: 'tp-mini' },
            h('button', { type: 'button', clase: 'tp-mini-v', tabindex: '-1', 'aria-label': 'Volver a ' + com.nombre, onclick: function () { U.cerrarHoja(); } }, ic('izq', 20)),
            h('div', { clase: 'tp-mini-t' }, h('b', { texto: U.mayus(U.diaCorto(t.fecha)) + ' ' + U.deClave(t.fecha).getDate() + ' · ' + CU.hora(t.desde) + RANGO + CU.hora(t.hasta) }),
              h('span', { texto: com.nombre + ' · ' + (rojo ? 'sin cubrir' : (t.sustituye_a ? 'le tocaba a ' : 'lo hace ') + quien) })))) : null;
          var tpTit = h('div', { clase: 'tp-tit' },
              h('small', {}, h('button', { type: 'button', clase: 'volver', id: 'turno-cerrar', 'aria-label': 'Volver a ' + com.nombre, onclick: cerrarTurno }, ic('izq', 15), com.nombre)),
              h('h1', { texto: 'Cambiar turno' }));
          // v0.64: la cabecera, «Cambiar turno» y la tarjeta del turno se quedan fijos; solo se mueve la lista de personas.
          var tpFija = TP_FIJA ? h('div', { clase: 'tp-fija', id: 'tp-fija' }, cabCopia(), tpTit, h('div', { clase: 'tp-fija-clara' }, tarjeta)) : null;
          hoja = h('div', { clase: 'cm-hoja to-hoja tp-hoja' }, mini, tpFija ? tpFija : cabCopia(), tpFija ? null : tpTit,
            h('div', { clase: 'to-clara tp-clara' },
              tpFija ? null : tarjeta,
              cajaEsperas(t, com), cajaSuelto(t, suelto),
              h('p', { clase: 'etq tc-por', texto: 'Cambiar por' }),
              SIN_QUIEN_LO_HACE ? null : h('p', { clase: 'to-h2', texto: '¿Quién lo hace?' }),
              err, lista, verMas, mas, nadie),
            soloUnDia() ? null : h('p', { clase: 'etq', texto: '¿Qué días?' }), seg, hasta,
            BOTON_FIJO ? h('div', { clase: 'tc-pie', id: 'tc-pie' }, guardar) : guardar, quitar);
          rotular();
          U.abrirHoja(null, hoja, 'velo-pag');
          var tb = $('tabs'), v = veloHoja();
          v.style.setProperty('--tp-bajo', tb && !tb.hidden ? tb.offsetHeight + 'px' : '0px');
          if (tpFija) {
            var hj = v.querySelector('.hoja'), enc = false;
            var mirarTp = function () {
              if (!document.contains(tpFija)) { v.removeEventListener('scroll', mirarTp, true); return; }
              var st = hj.scrollTop, mx = hj.scrollHeight - hj.clientHeight;
              if (!enc && st > 48 && mx > 160) { if (st < medirTp()) return; enc = true; } else if (enc && st <= 4) enc = false; else return;
              tpFija.classList.toggle('encogida', enc); huecoTp();
            };
            // v0.87: como el título de las pantallas (js/app.js), lo que pierde queda debajo como hueco: la lista no se mueve ni tiembla.
            var llenoTp = 0, huecoTp = function () { var a = tpFija.offsetHeight; tpFija.style.marginBottom = llenoTp > a ? (llenoTp - a) + 'px' : ''; };
            var medirTp = function () {
              var mb = tpFija.style.marginBottom; tpFija.classList.add('midiendo'); tpFija.style.marginBottom = '400px'; llenoTp = tpFija.offsetHeight;
              tpFija.classList.add('encogida'); var menos = llenoTp - tpFija.offsetHeight; tpFija.classList.remove('encogida');
              tpFija.style.marginBottom = mb; void tpFija.offsetHeight; tpFija.classList.remove('midiendo'); return menos;
            };
            if (window.ResizeObserver) new ResizeObserver(function () { if (llenoTp) huecoTp(); }).observe(tpFija);
            v.addEventListener('scroll', mirarTp, { capture: true, passive: true });
          }
          if (mini) {
            var mm = mini.firstChild;
            var mirar = function () {
              if (!document.contains(tarjeta)) { v.removeEventListener('scroll', mirar, true); return; }
              var ver = tarjeta.getBoundingClientRect().bottom < v.getBoundingClientRect().top + 72;   // la tarjeta ya casi no se ve (la franja mide unos 66 px)
              mm.classList.toggle('on', ver); mini.setAttribute('aria-hidden', String(!ver)); mm.querySelector('button').tabIndex = ver ? 0 : -1;
            };
            v.addEventListener('scroll', mirar, { capture: true, passive: true }); mirar();
          }
          return;
        }
        var arriba = h('div', { clase: 'tc-caja to-osc' },
          h('div', { clase: 'to-asa' }),
          h('div', { clase: 'to-f1' }, h('p', { clase: 'to-k', texto: com.nombre + ' · Turno a cambiar' }),
            h('button', { type: 'button', clase: 'to-x', id: 'turno-cerrar', 'aria-label': 'Cerrar', onclick: cerrarTurno }, ic('x', 16))),
          h('p', { clase: 'tc-hora to-dia' }, h('b', { texto: U.mayus(U.diaNombre(t.fecha)) + ' ' + fd.getDate() + ' ' + MC[fd.getMonth()] }),
            h('span', { texto: ' · ' + CU.hora(t.desde) + RANGO + CU.hora(t.hasta) + (t.nombre ? ' · ' + t.nombre : '') })),
          h('div', { clase: 'to-lin' }),
          h('p', { clase: 'to-k', texto: etqQuien }),
          h('p', { clase: 'tc-quien to-n' + (rojo ? ' rojo' : '') }, h('b', { texto: quien }), estado ? h('span', { clase: 'tc-estado', texto: estado }) : null),
          CONTACTO_PUESTO && t.trabajador && !t.sustituye_a ? contactoPuesto(t, com) : null,
          historialDelTurno(t));
        hoja = h('div', { clase: 'cm-hoja to-hoja' }, arriba,
          h('div', { clase: 'to-clara' },
            cajaEsperas(t, com), cajaSuelto(t, suelto),
            h('p', { clase: 'etq tc-por', texto: 'Cambiar por' }),
            SIN_QUIEN_LO_HACE ? null : h('p', { clase: 'to-h2', texto: '¿Quién lo hace?' }),
            err, lista, verMas, mas, nadie),
          soloUnDia() ? null : h('p', { clase: 'etq', texto: '¿Qué días?' }), seg, hasta,
          BOTON_FIJO ? h('div', { clase: 'tc-pie', id: 'tc-pie' }, guardar) : guardar, quitar);
        rotular();
        U.abrirHoja(null, hoja);
        return;
      }
      var cab = h('div', { clase: 'tc-caja' },
        h('p', { clase: 'tc-hora' }, h('b', { texto: U.mayus(U.fechaLarga(t.fecha)) }),
          h('span', { texto: CU.hora(t.desde) + ' a ' + CU.hora(t.hasta) + (t.nombre ? ' · ' + t.nombre : '') })),
        h('p', { clase: 'tc-quien' + (rojo ? ' rojo' : '') }, h('b', { texto: quien }), estado ? h('span', { clase: 'tc-estado', texto: estado }) : null),
        CONTACTO_PUESTO && t.trabajador && !t.sustituye_a ? contactoPuesto(t, com) : null);
      hoja = h('div', { clase: 'cm-hoja' },
        h('p', { clase: 'etq', style: 'margin-top:4px', texto: 'Turno a cambiar' }), cab, historialDelTurno(t), cajaEsperas(t, com), cajaSuelto(t, suelto),
        h('p', { clase: 'etq tc-por', texto: 'Cambiar por' }),
        err, lista, verMas, mas, nadie,
        soloUnDia() ? null : h('p', { clase: 'etq', texto: '¿Qué días?' }), seg, hasta,
        BOTON_FIJO ? h('div', { clase: 'tc-pie', id: 'tc-pie' }, guardar) : guardar, quitar);
      rotular();
      U.abrirHoja(com.nombre, hoja);
      return;
    }
    var hoja = h('div', { clase: 'cm-hoja' },
      h('p', { clase: 'nota', style: 'padding:2px 0 0', texto: com.nombre + ' · ' + U.fechaLarga(t.fecha) + ' · ' + t.desde + RANGO + t.hasta + (t.nombre ? ' · ' + t.nombre : '') }),
      t.sustituye_a ? h('p', { clase: 'nota', style: 'padding:6px 0 0', texto: 'Le tocaba a ' + nombreTra(t.sustituye_a.slice(1)) + (motivoFalta(t) ? ', que ese día no está' + motivoFalta(t).replace(' · ', ' (') + ').' : ', que ese día no trabaja (vacaciones o permiso).') }) : null,
      cajaEsperas(t, com), err, libres ? (DESCANSO_LINEA ? null : h('p', { clase: 'etq', texto: 'Libres a esa hora' })) : primeros.length ? h('p', { clase: 'etq', texto: 'De ' + com.nombre }) : null, lista, verMas, mas, nadie,
      soloUnDia() ? null : h('p', { clase: 'etq', texto: '¿Qué días?' }), seg, hasta, guardar, quitar);
    U.abrirHoja('¿Quién hace este turno?', hoja);
  }

  // «Usar el horario habitual»: rellena el mes con los turnos de siempre (lo ya preparado no se toca).
  // v0.19.5 (Carlos: «cambia usar horario habitual por… rellenar enero… lo más profesional»): el botón de la hoja dice
  // «Rellenar enero» y explica que después se cambia lo que haga falta. En false, «Usar el horario habitual».
  var RELLENAR = true;
  // Carlos: «en el título pon la comunidad y el mes y quita… todas las comunidades»: solo la comunidad elegida.
  var RELLENAR_UNA = true;
  // v0.19.6 (Carlos: «quita esa oracioncita explicando»): la hoja sin el texto de debajo del título.
  var RELLENAR_SIN_TEXTO = true;
  // v0.19.7: el título de la hoja como el de la pantalla: la comunidad pequeña arriba y el mes grande debajo.
  var RELLENAR_TITULO_DOS = true;
  function formPreparar(com) {
    var ini = mesSel, fin = finMes(mesSel), anio = ini.slice(0, 4);
    var MESC = nombreMes(ini).toLowerCase().replace(/ \d{4}$/, '');
    var guardados = (datos.festivos || []).filter(function (f) { return f.fecha >= ini && f.fecha <= fin; });
    var marcados = {};
    var lista = guardados.slice();
    var ya = guardados.length > 0;
    Object.keys(FESTIVOS_NAC).forEach(function (md) {
      var k = anio + '-' + md;
      if (k >= ini && k <= fin && !guardados.some(function (f) { return f.fecha === k; })) { lista.push({ fecha: k, nombre: FESTIVOS_NAC[md] }); if (!ya) marcados[k] = true; }
    });
    guardados.forEach(function (f) { marcados[f.fecha] = true; });
    var caja = h('div', { clase: 'cm-fest' });
    function pintarFest() {
      caja.innerHTML = '';
      lista.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }).forEach(function (f) {
        var si = !!marcados[f.fecha];
        caja.appendChild(h('button', { type: 'button', clase: 'fest' + (si ? ' si' : ''), role: 'checkbox', 'aria-checked': String(si), onclick: function () { marcados[f.fecha] = !marcados[f.fecha]; pintarFest(); } },
          h('b', { clase: 'ck' }, si ? ic('check', 15) : null), h('span', { texto: U.mayus(U.diaNombre(f.fecha)) + ' ' + U.deClave(f.fecha).getDate() }), h('em', { texto: f.nombre || '' })));
      });
      if (!lista.length) caja.appendChild(h('p', { clase: 'nota', texto: 'Este mes no tiene festivos nacionales.' }));
    }
    pintarFest();
    var nuevo = h('input', { type: 'date', min: ini, max: fin, 'aria-label': 'Otro festivo' });
    var anadir = h('div', { clase: 'cm-otro' }, nuevo, h('button', { type: 'button', clase: 'mini sec', texto: 'Añadir', onclick: function () {
      var k = nuevo.value; if (!k || k < ini || k > fin) return;
      if (!lista.some(function (f) { return f.fecha === k; })) lista.push({ fecha: k, nombre: 'Festivo local' });
      marcados[k] = true; nuevo.value = ''; pintarFest();
    } }));
    var todas = activas().filter(function (x) { return puestosDe(x.id).length; });
    var cual = 'una';
    var seg = h('div', { clase: 'seg', role: 'radiogroup' });
    [['una', 'Solo ' + com.nombre], ['todas', todas.length === 1 ? 'Toda la empresa' : 'Las ' + todas.length + ' comunidades']].forEach(function (o) {
      var b = h('button', { type: 'button', clase: o[0] === cual ? 'on' : '', role: 'radio', 'data-m': o[0], texto: o[1] });
      b.addEventListener('click', function () { cual = o[0]; Array.prototype.forEach.call(seg.children, function (x) { x.classList.toggle('on', x.dataset.m === cual); }); });
      seg.appendChild(b);
    });
    if (todas.length < 2 || RELLENAR_UNA) seg.hidden = true;
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    var boton = h('button', { type: 'button', clase: 'btn', id: 'preparar-mes', onclick: async function () {
      err.hidden = true; boton.disabled = true;
      try {
        var fest = lista.filter(function (f) { return marcados[f.fecha]; }).map(function (f) { return { fecha: f.fecha, nombre: f.nombre }; });
        var r = await B.llamar('preparar_mes_turnos', { p_mes: ini, p_comunidad: cual === 'una' ? Number(com.id) : null, p_festivos: fest });
        await hecho(r.creados ? (RELLENAR ? MESC.charAt(0).toUpperCase() + MESC.slice(1) + ' rellenado: ' + r.creados + ' turnos. Ya puede hacer los cambios.' : r.creados + ' turnos preparados.') : 'No faltaba ningún turno: el mes ya estaba preparado.');
        if (NOVEDADES) avisoNovedades(ini, fin, cual === 'una' ? 'c' + com.id : null, r.solapes);
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      boton.disabled = false;
    } }, ic('cal', 20), RELLENAR ? 'Rellenar ' + MESC : 'Usar el horario habitual');
    U.abrirHoja(RELLENAR_UNA && RELLENAR_TITULO_DOS ? h('div', { clase: 'hoja-tit-dos' }, h('small', { texto: com.nombre }), h('h3', { texto: nombreMes(ini) })) : RELLENAR_UNA ? com.nombre + ' · ' + nombreMes(ini) : nombreMes(ini), h('div', { clase: 'cm-hoja' },
      RELLENAR_SIN_TEXTO ? null : h('p', { clase: 'nota', style: 'padding:2px 0 0', texto: RELLENAR
        ? 'Se copian los turnos de siempre en cada día de ' + MESC + ', con la persona habitual. Después podrá cambiar lo que necesite. Lo que ya esté preparado no se toca.'
        : 'Se rellenan los días del mes con los turnos de siempre y la persona habitual. Lo que ya esté preparado o cambiado no se toca.' }),
      err, todas.length < 2 || RELLENAR_UNA ? null : h('p', { clase: 'etq', texto: '¿Qué comunidades?' }), seg,
      h('p', { clase: 'etq', texto: 'Festivos (se hacen como domingo)' }), caja, anadir, boton));
  }

  // v0.97 (Carlos, 30 dic: «Arreglamos los 3»): un festivo que se apunta (o se quita) con el mes ya relleno. En el panel «Mes»,
  // «Festivos de enero». Antes de guardar nada enseña qué turnos cambiarían; lo cambiado a mano no se toca. Vale para todas
  // las comunidades con ese mes relleno. En un mes vacío no sale: ahí se marcan al rellenarlo. En false, como antes.
  var FESTIVOS_TARDE = true;
  function hojaFestivos(m) {
    var ini = m, fin = finMes(m), hay = {};
    var lista = (datos.festivos || []).filter(function (f) { return f.fecha >= ini && f.fecha <= fin; }).map(function (f) { hay[f.fecha] = true; return { fecha: f.fecha, nombre: f.nombre || 'Festivo', si: true }; });
    Object.keys(FESTIVOS_NAC).forEach(function (md) { var k = m.slice(0, 5) + md; if (k >= ini && k <= fin && !hay[k]) lista.push({ fecha: k, nombre: FESTIVOS_NAC[md], si: false }); });
    lista.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' });
    async function mirar(k, nombre, poner) {
      err.hidden = true;
      try { hojaFestivo(m, k, nombre, poner, await B.llamar('festivo_turnos', { p_fecha: k, p_nombre: nombre, p_poner: poner, p_modo: 'mirar', p_vista: null })); }
      catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
    }
    var caja = h('div', { clase: 'cm-fest', id: 'lista-festivos' }, lista.map(function (f) {
      return h('button', { type: 'button', clase: 'fest' + (f.si ? ' si' : ''), 'data-f': f.fecha, role: 'checkbox', 'aria-checked': String(f.si), onclick: function () { mirar(f.fecha, f.nombre, !f.si); } },
        h('b', { clase: 'ck' }, f.si ? ic('check', 15) : null), h('span', { texto: U.mayus(U.diaNombre(f.fecha)) + ' ' + U.deClave(f.fecha).getDate() }), h('em', { texto: f.nombre }));
    }));
    if (!lista.length) caja.appendChild(h('p', { clase: 'nota', texto: 'Este mes no tiene festivos.' }));
    var nuevo = h('input', { type: 'date', id: 'otro-festivo', min: ini, max: fin, 'aria-label': 'Otro festivo' });
    U.abrirHoja(h('div', { clase: 'hoja-tit-dos' }, h('small', { texto: 'Todas las comunidades' }), h('h3', { texto: 'Festivos de ' + mesDe(m) })), h('div', { clase: 'cm-hoja' }, err, caja,
      h('p', { clase: 'etq', texto: 'Otro festivo (local o autonómico)' }),
      h('div', { clase: 'cm-otro' }, nuevo, h('button', { type: 'button', clase: 'mini sec', id: 'anadir-festivo', texto: 'Añadir', onclick: function () {
        var k = nuevo.value; err.hidden = true;
        if (!k || k < ini || k > fin) { err.textContent = 'Elija un día de ' + mesDe(m) + '.'; err.hidden = false; return; }
        if (hay[k]) { err.textContent = 'Ese día ya es festivo.'; err.hidden = false; return; }
        mirar(k, FESTIVOS_NAC[k.slice(5)] || 'Festivo local', true);
      } })),
      h('p', { clase: 'nota', texto: 'Antes de cambiar nada, verá qué turnos cambian.' })));
  }
  function hojaFestivo(m, k, nombre, poner, r, aviso) {
    var ts = r.turnos || [], cambian = ts.filter(function (t) { return t.que !== 'a_mano'; }), dia = U.diaNombre(k) + ' ' + U.deClave(k).getDate();
    var nom = function (id) { return id == null ? '' : nombreTra(id); };
    function frase(t) {
      if (t.que === 'a_mano') return ['No se toca: se cambió a mano' + (t.antes == null ? ' (sin cubrir)' : ' (' + nom(t.antes) + ')')];
      if (t.que === 'quita') return ['Ese día no se hace' + (t.antes == null ? '' : ' · Lo tenía ' + nom(t.antes))];
      var pre = t.que === 'pone' ? 'Turno nuevo · ' : '', fin = t.que === 'cambia' && t.antes != null ? ' · Antes, ' + nom(t.antes) : '';
      if (t.motivo === 'ocupado') return [pre + 'Sin cubrir: ' + nom(t.quiere) + ' ya trabaja a esa hora' + fin, true];
      if (t.motivo === 'falta') return [pre + 'Sin cubrir: ' + nom(t.despues) + ' no está ese día' + fin, true];
      if (t.despues == null) return [pre + 'Sin cubrir' + fin, true];
      return [pre + 'Lo hace ' + nom(t.despues) + fin];
    }
    var sin = cambian.filter(function (t) { return frase(t)[1]; }).length, n = cambian.length, nT = n === 1 ? '1 turno' : n + ' turnos';
    var visto = cambian.some(function (t) { return filasMes(m, t.comunidad_id).some(function (d) { return !d.borrador; }); });
    var err = h('p', { clase: 'error', hidden: true, role: 'alert' }), botones = [];
    async function guardar(modo) {
      err.hidden = true; botones.forEach(function (b) { b.disabled = true; });
      try {
        var x = await B.llamar('festivo_turnos', { p_fecha: k, p_nombre: poner ? nombre : null, p_poner: poner, p_modo: modo, p_vista: r.vista || null });
        if (x.resultado === 'cambiado') { await recargar(); hojaFestivo(m, k, nombre, poner, x, 'Otra persona ha cambiado un turno mientras tanto. Esto es lo de ahora: mírelo otra vez.'); return; }
        await hecho(U.mayus(dia) + (poner ? ' ya es festivo.' : ' ya no es festivo.') + (modo === 'turnos' && n ? ' ' + U.mayus(nT) + (n === 1 ? ' cambiado' : ' cambiados') + (sin ? ', ' + sin + ' sin cubrir.' : '.') : ''));
        return;
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      botones.forEach(function (b) { b.disabled = false; });
    }
    botones.push(h('button', { type: 'button', clase: 'btn', id: 'festivo-si', onclick: function () { guardar(n ? 'turnos' : 'solo'); } }, n ? 'Sí, y cambiar ' + nT : poner ? 'Sí, es festivo' : 'Sí, quitarlo'));
    if (n) botones.push(h('button', { type: 'button', clase: 'btn sec', id: 'festivo-solo', onclick: function () { guardar('solo'); } }, poner ? 'Solo marcar el festivo' : 'Solo quitar el festivo'));
    U.abrirHoja('¿El ' + dia + (poner ? ' es festivo?' : ' ya no es festivo?'), h('div', { clase: 'cm-hoja', id: 'hoja-festivo' },
      aviso ? h('p', { clase: 'nov-aviso', role: 'alert' }, ic('alerta', 18), h('span', { texto: aviso })) : null, err,
      h('p', { clase: 'nota', style: 'padding:2px 0 8px', texto: n ? 'Esto es lo que cambia:' : 'No cambia ningún turno.' }),
      ts.length ? h('div', { clase: 'card lst nov-turnos', id: 'festivo-turnos' }, ts.map(function (t) { var f = frase(t);
        return h('div', { clase: 'f' }, h('div', { clase: 't' }, h('b', { texto: nombreCom(t.comunidad_id) + ' · ' + t.desde + ' a ' + t.hasta }), h('span', { clase: f[1] ? 'fest-x' : '', texto: f[0] }))); })) : null,
      visto ? h('p', { clase: 'nota', texto: 'Los conserjes lo verán al momento.' }) : null,
      botones, h('button', { type: 'button', clase: 'btn sec', id: 'festivo-no', onclick: function () { hojaFestivos(m); } }, 'Volver sin cambiar nada')));
  }

  // Los turnos de una comunidad (una vez): horas, días y quién los hace normalmente.
  function hojaPuestos(com) {
    // v0.41.1 (Carlos, 24 dic: «Sí, hazlo así»): «Turnos de siempre» del mes también lleva a la página de la comunidad;
    // «‹ Turnos» vuelve al mes en el que estaba.
    if (fichaOn() && !window.TURNOS_PUESTOS_HOJA) { var vuelve = pestana === 'comunidad' ? fichaVuelve : pestana; fichaVuelve = vuelve; fichaCom = com.id; ir('comunidad'); return; }
    var editar = puede('editar_cuadrante'), ps = puestosDe(com.id);
    var caja = h('div', { clase: 'card lst', style: 'box-shadow:0 0 0 1px var(--linea)' });
    ps.forEach(function (p) {
      var quien = {}; Object.keys(p.personas || {}).forEach(function (d) { var n = nombreTra(p.personas[d]); (quien[n] = quien[n] || []).push(+d); });
      var txt = Object.keys(quien).map(function (n) { return n + (Object.keys(quien).length > 1 ? ' (' + quien[n].map(function (d) { return DIAS_L[d - 1]; }).join(' ') + ')' : ''); }).join(', ');
      caja.appendChild(h(editar ? 'button' : 'div', { type: editar ? 'button' : null, clase: 'f', onclick: editar ? function () { formPuesto(p, com); } : null },
        h('div', { clase: 't' }, h('b', { texto: p.desde + RANGO + p.hasta + (p.nombre ? ' · ' + p.nombre : '') }),
          h('span', { texto: textoDiasP(p.dias) + (txt ? ' · ' + txt : ' · sin persona habitual') })),
        editar ? ic('der', 18) : null));
    });
    if (!ps.length) caja.appendChild(h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Sin turnos todavía.' })));
    U.abrirHoja('Turnos de ' + com.nombre, h('div', {},
      h('p', { clase: 'nota', style: 'padding:2px 0 10px', texto: 'Son los turnos de siempre. Con ellos se rellena cada mes; cambiarlos aquí no toca lo que ya está preparado.' }),
      caja, editar ? h('button', { type: 'button', clase: 'btn', onclick: function () { formPuesto(null, com); } }, ic('mas', 20), 'Añadir un turno') : null));
  }

  // v0.49 (Carlos, 25 dic): «Seleccione los días», un turno nuevo empieza sin ningún día marcado, sin los atajos
  // (Lunes a viernes, Fin de semana y festivos, Todos) ni la línea «Todos» de quién lo hace. En false, como antes.
  var DIAS_SIN_ATAJOS = true;
  // v0.95: tampoco en los turnos de siempre se puede poner a alguien en dos a la vez (la semana, en minutos; la noche del domingo sigue el lunes).
  function siempreOcupada(p, per, desde, hasta) {
    function tramo(d, a, b) { var x = (d - 1) * 1440 + minutosHora(a), y = (d - 1) * 1440 + minutosHora(b); return [x, y <= x ? y + 1440 : y]; }
    var coms = activas();
    Object.keys(per).forEach(function (d) {
      var yo = tramo(+d, desde, hasta);
      (datos.puestos || []).forEach(function (q) {
        if (q.activo === false || (p && String(q.id) === String(p.id)) || !porId(coms, q.comunidad_id)) return;
        q.dias.forEach(function (dq) {
          if (String((q.personas || {})[dq]) !== String(per[d])) return;
          var el = tramo(dq, q.desde, q.hasta);
          if (![-10080, 0, 10080].some(function (k) { return yo[0] < el[1] + k && el[0] + k < yo[1]; })) return;
          var e = new Error('PERSONA_OCUPADA');
          e.texto = nombreTra(per[d]) + ' ya tiene a esa hora otro turno de siempre: ' + nombreCom(q.comunidad_id) + ', el ' + U.DIAS[dq - 1] + ', de ' + CU.hora(q.desde) + ' a ' + CU.hora(q.hasta) + '. Elija a otra persona.';
          throw e;
        });
      });
    });
  }
  function formPuesto(p, com) {
    var dias = p ? p.dias.slice() : (DIAS_SIN_ATAJOS ? [] : [1, 2, 3, 4, 5]);
    var personas = Object.assign({}, p ? p.personas : {});
    var tras = [['', 'Nadie (sin cubrir)']].concat(datos.trabajadores.filter(function (t) { return t.activo; }).map(function (t) { return [t.id, t.nombre]; }));
    var caja = h('div', { clase: 'dias-elegir' }), quien = h('div', { clase: 'cm-quien' });
    function pintarQuien() {
      quien.innerHTML = '';
      var sel = dias.slice().sort();
      var todos = selector('todos', tras, '');
      todos.addEventListener('change', function () { sel.forEach(function (d) { personas[d] = todos.value || null; }); pintarQuien(); });
      if (sel.length > 1 && !DIAS_SIN_ATAJOS) quien.appendChild(h('label', { clase: 'cm-q todos' }, h('span', { texto: 'Todos' }), todos));
      sel.forEach(function (d) {
        var s = selector('p' + d, tras, personas[d] || '');
        s.addEventListener('change', function () { personas[d] = s.value || null; });
        quien.appendChild(h('label', { clase: 'cm-q' }, h('span', { texto: d === 7 ? 'D y fest.' : U.mayus(U.DIAS[d - 1]) }), s));
      });
    }
    function pintarDias() {
      caja.innerHTML = '';
      DIAS_L.forEach(function (d, i) {
        var si = dias.indexOf(i + 1) >= 0;
        caja.appendChild(h('button', { type: 'button', clase: si ? 'si' : '', 'aria-label': U.DIAS[i], 'aria-pressed': String(si), texto: d, onclick: function () {
          var x = dias.indexOf(i + 1); if (x >= 0) dias.splice(x, 1); else dias.push(i + 1); pintarDias(); pintarQuien();
        } }));
      });
    }
    pintarDias(); pintarQuien();
    var atajos = h('div', { clase: 'atajos' },
      h('button', { type: 'button', texto: 'Lunes a viernes', onclick: function () { dias = [1, 2, 3, 4, 5]; pintarDias(); pintarQuien(); } }),
      h('button', { type: 'button', texto: 'Fin de semana y festivos', onclick: function () { dias = [6, 7]; pintarDias(); pintarQuien(); } }),
      h('button', { type: 'button', texto: 'Todos', onclick: function () { dias = [1, 2, 3, 4, 5, 6, 7]; pintarDias(); pintarQuien(); } }));
    var dejar = p ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Dejar de usar este turno', onclick: async function () {
      if (!(await preguntar({ titulo: '¿Dejar de usar el turno de ' + p.desde + ' a ' + p.hasta + '?', texto: 'No se pondrá en los meses nuevos. Lo ya preparado se queda.', si: 'Dejar de usarlo', peligro: true }, '¿Dejar de usar el turno de ' + p.desde + ' a ' + p.hasta + '? Ya no se pondrá en los meses nuevos; lo ya preparado se queda.'))) return;
      try { await B.llamar('guardar_puesto_turnos', { p: Object.assign({}, p, { comunidad_id: com.id, activo: false }) }); await hecho('Turno quitado de los habituales.'); } catch (e) { alert(B.mensaje(e)); }
    } }) : null;
    var form = formulario([
      h('div', { clase: 'cm-horas' }, campo('Entra', entrada('desde', p ? p.desde.padStart(5, '0') : '', 'time')), campo('Sale', entrada('hasta', p ? p.hasta.padStart(5, '0') : '', 'time'))),
      h('div', { clase: 'campo' }, h('span', { texto: DIAS_SIN_ATAJOS ? 'Seleccione los días' : 'Qué días' }), caja, DIAS_SIN_ATAJOS ? null : atajos, h('small', { texto: 'Los festivos se hacen como el domingo.' })),
      h('div', { clase: 'campo' }, h('span', { texto: 'Quién lo hace normalmente' }), quien),
      campo('Nombre (opcional)', entrada('nombre', p ? p.nombre : '', 'text', { maxlength: 40, placeholder: 'Por ejemplo: Garaje' }), 'Solo si hay dos turnos a la misma hora.')
    ], p ? 'Guardar' : 'Añadir', async function (fm) {
      if (!dias.length || !valor(fm, 'desde') || !valor(fm, 'hasta')) throw new Error('FALTAN_DATOS');
      var per = {}; dias.forEach(function (d) { if (personas[d]) per[d] = Number(personas[d]); });
      siempreOcupada(p, per, valor(fm, 'desde'), valor(fm, 'hasta'));
      await B.llamar('guardar_puesto_turnos', { p: { id: p ? p.id : null, comunidad_id: com.id, nombre: valor(fm, 'nombre') || null,
        desde: valor(fm, 'desde'), hasta: valor(fm, 'hasta'), dias: dias.slice().sort(), personas: per } });
      await hecho(p ? 'Turno guardado.' : 'Turno añadido.');
    }, dejar);
    U.abrirHoja(p ? 'Cambiar turno' : 'Añadir un turno', h('div', {}, h('p', { clase: 'nota', style: 'padding:2px 0 0', texto: com.nombre }), form));
  }

  // =====================================================================
  // Horario fijo
  // =====================================================================
  function fijoVigente(f, k) { return f.desde <= k && (!f.hasta || f.hasta >= k); }
  function pintarHorario() {
    vista.appendChild(h('div', { clase: 'tit' }, h('small', {}, h('button', { type: 'button', clase: 'volver', onclick: function () { ir('cuadrante'); } }, ic('izq', 15), 'Cuadrante'),
      ' · Los turnos de cada semana'), h('h1', { texto: 'Horario semanal' })));
    var c = cuerpo();
    if (sinDatos(c)) return;
    var editar = puede('editar_cuadrante'), hoy = U.hoy();
    var coms = activas();
    if (!comSel || !porId(coms, comSel)) comSel = coms.length ? coms[0].id : null;
    var chips = h('div', { clase: 'chips', role: 'tablist' });
    coms.forEach(function (com) {
      chips.appendChild(h('button', { type: 'button', clase: String(com.id) === String(comSel) ? 'on' : '', role: 'tab', texto: com.nombre,
        onclick: function () { comSel = com.id; pintar(); } }));
    });
    c.appendChild(chips);
    if (!comSel) { c.appendChild(h('div', { clase: 'card vacio', texto: 'No hay clientes activos.' })); return; }

    var fs = datos.fijos.filter(function (f) { return String(f.comunidad_id) === String(comSel) && fijoVigente(f, hoy); });
    var tabla = h('table', {}, h('thead', {}, h('tr', {}, h('th'), DIAS_L.map(function (d) { return h('th', { texto: d }); }))));
    var tb = h('tbody');
    FRANJAS.forEach(function (fr) {
      var tr = h('tr', {}, h('th', {}, h('b', { texto: fr[1] }), h('small', { texto: horasCortas(fr[0]) })));
      for (var d = 1; d <= 7; d++) (function (d) {
        var f = fs.filter(function (x) { return x.franja === fr[0] && x.dias.indexOf(d) >= 0; })[0];
        var b;
        if (!f) b = h('button', { type: 'button', clase: 'n', 'aria-label': U.DIAS[d - 1] + ', ' + fr[1] + ': cerrado', texto: '–' });
        else if (!f.trabajador_id) b = h('button', { type: 'button', clase: 'x', 'aria-label': U.DIAS[d - 1] + ', ' + fr[1] + ': sin cubrir', texto: '!' });
        else b = h('button', { type: 'button', 'aria-label': U.DIAS[d - 1] + ', ' + fr[1] + ': ' + nombreTra(f.trabajador_id), texto: U.iniciales(nombreTra(f.trabajador_id)) });
        if (editar) b.addEventListener('click', function () { formFijo(f || null, f ? null : { comunidad_id: comSel, franja: fr[0], dias: [d] }); });
        else if (f) b.addEventListener('click', function () { U.avisar(fr[1] + ' del ' + U.DIAS[d - 1] + ': ' + (f.trabajador_id ? nombreTra(f.trabajador_id) : 'sin cubrir')); });
        tr.appendChild(h('td', {}, b));
      })(d);
      tb.appendChild(tr);
    });
    tabla.appendChild(tb);
    c.appendChild(h('div', { clase: 'card rejilla' }, tabla));
    c.appendChild(h('div', { clase: 'leyenda' },
      h('span', {}, h('i', { style: 'background:var(--marca-s)' }), 'Con persona'),
      h('span', {}, h('i', { style: 'background:var(--mal-s)' }), 'Sin cubrir'),
      h('span', {}, h('i', { style: 'background:#E5E7EB' }), 'Cerrado')));
    // Quién es cada inicial
    var gente = {};
    fs.forEach(function (f) { if (f.trabajador_id) gente[f.trabajador_id] = nombreTra(f.trabajador_id); });
    var nombres = Object.keys(gente).map(function (id) { return U.iniciales(gente[id]) + ' = ' + gente[id]; });
    if (nombres.length) c.appendChild(h('p', { clase: 'nota', texto: nombres.join(' · ') }));
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn sec', onclick: function () { formFijo(null, { comunidad_id: comSel }); } }, ic('mas', 20), 'Añadir un turno fijo'));
    var futuros = datos.fijos.filter(function (f) { return String(f.comunidad_id) === String(comSel) && f.desde > hoy; });
    if (futuros.length) {
      c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Empiezan más adelante' })));
      c.appendChild(h('div', { clase: 'card lst' }, futuros.map(function (f) {
        return h('button', { type: 'button', clase: 'f', onclick: function () { if (editar) formFijo(f); } },
          h('div', { clase: 't' }, h('b', { texto: FRANJAS.filter(function (x) { return x[0] === f.franja; })[0][1] + ' · ' + (f.trabajador_id ? nombreTra(f.trabajador_id) : 'sin cubrir') }),
            h('span', { texto: textoDias(f.dias) + ', desde el ' + U.fechaCorta(f.desde) })));
      })));
    }
    c.appendChild(h('div', { clase: 'card', style: 'padding:14px 16px;font-size:15px;line-height:1.45;color:var(--tinta2)' },
      editar ? 'Toque una casilla para cambiar la persona. ' : '', 'Los cambios de un solo día (vacaciones, sustituciones) van en ', h('b', { texto: 'Cambios' }), '.'));
  }
  function textoDias(dias) {
    var s = (dias || []).slice().sort().join(',');
    if (s === '1,2,3,4,5') return 'de lunes a viernes';
    if (s === '6,7') return 'sábados y domingos';
    if (s === '1,2,3,4,5,6,7') return 'todos los días';
    return (dias || []).map(function (d) { return U.DIAS[d - 1]; }).join(', ');
  }

  function formFijo(f, pre) {
    pre = pre || {};
    var dias = f ? f.dias.slice() : (pre.dias || [1, 2, 3, 4, 5]).slice();
    var caja = h('div', { clase: 'dias-elegir' });
    function pintarDias() {
      caja.innerHTML = '';
      DIAS_L.forEach(function (d, i) {
        var si = dias.indexOf(i + 1) >= 0;
        caja.appendChild(h('button', { type: 'button', clase: si ? 'si' : '', 'aria-label': U.DIAS[i], 'aria-pressed': String(si), texto: d, onclick: function () {
          var p = dias.indexOf(i + 1); if (p >= 0) dias.splice(p, 1); else dias.push(i + 1); pintarDias();
        } }));
      });
    }
    pintarDias();
    var atajos = h('div', { clase: 'atajos' },
      h('button', { type: 'button', texto: 'Lunes a viernes', onclick: function () { dias = [1, 2, 3, 4, 5]; pintarDias(); } }),
      h('button', { type: 'button', texto: 'Fin de semana', onclick: function () { dias = [6, 7]; pintarDias(); } }),
      h('button', { type: 'button', texto: 'Todos', onclick: function () { dias = [1, 2, 3, 4, 5, 6, 7]; pintarDias(); } }));
    var com = f ? f.comunidad_id : pre.comunidad_id;
    var coms = datos.comunidades.filter(function (c) { return c.activo || String(c.id) === String(com); }).map(function (c) { return [c.id, c.nombre]; });
    var tras = [['', 'Nadie: queda sin cubrir']].concat(datos.trabajadores.filter(function (t) { return t.activo || (f && String(t.id) === String(f.trabajador_id)); }).map(function (t) { return [t.id, t.nombre]; }));
    var quitar = f ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Quitar este turno fijo', onclick: async function () {
      if (!(await preguntar({ titulo: '¿Quitar este turno fijo?', texto: 'Deja de salir desde hoy.', si: 'Quitar', peligro: true }, '¿Quitar este turno fijo del cuadrante? Deja de salir desde hoy.'))) return;
      try { await B.llamar('quitar_turno_fijo_turnos', { p_id: f.id }); await hecho('Turno quitado.'); } catch (e) { alert(B.mensaje(e)); }
    } }) : null;
    var form = formulario([
      campo('Persona', selector('persona', tras, f ? f.trabajador_id : '')),
      campo('Cliente', selector('comunidad', coms, com)),
      campo('Turno', selector('franja', FRANJAS.map(function (x) { return [x[0], x[1] + ' (' + horario(x[0]) + ')']; }), f ? f.franja : (pre.franja || 'manana'))),
      h('div', { clase: 'campo' }, h('span', { texto: 'Días' }), caja, atajos),
      campo('Desde', entrada('desde', f ? f.desde : U.hoy(), 'date')),
      campo('Hasta (opcional)', entrada('hasta', f ? f.hasta : '', 'date'), 'Déjelo vacío si es para siempre.')
    ], f ? 'Guardar' : 'Añadir', async function (fm) {
      if (!dias.length) throw new Error('FALTAN_DATOS');
      await B.llamar('guardar_turno_fijo_turnos', { p: { id: f ? f.id : null, comunidad_id: valor(fm, 'comunidad'), franja: valor(fm, 'franja'),
        dias: dias.slice().sort(), trabajador_id: valor(fm, 'persona') || null, desde: valor(fm, 'desde') || null, hasta: valor(fm, 'hasta') || null } });
      await hecho('Horario guardado.');
    }, quitar);
    U.abrirHoja(f ? 'Cambiar turno fijo' : 'Añadir un turno fijo', h('div', {},
      f && f.dias.length > 1 ? h('p', { clase: 'nota', style: 'padding:6px 0 0', texto: 'Este turno es ' + textoDias(f.dias) + '. El cambio vale para todos esos días; para un solo día, use «Cambios».' }) : null, form));
  }

  // =====================================================================
  // Cambios
  // =====================================================================
  function infoCambio(c) {
    var fr = c.franja ? FR_MIN[c.franja] : null;
    var cuando = U.rangoDias(c.desde, c.hasta);
    if (c.tipo === 'ausencia') { var m = MOTIVO[c.motivo || 'ausencia'] || MOTIVO.ausencia; return { b: nombreTra(c.trabajador_id), s: cuando, pill: m[0], cl: m[1], ic: 'cal' }; }
    if (c.tipo === 'cubre') return { b: nombreTra(c.trabajador_id) + ' cubre en ' + nombreCom(c.comunidad_id), s: cuando + (fr ? ' · ' + fr : ''), pill: 'Sustitución', cl: 'm', ic: 'camb' };
    if (c.tipo === 'extra') return { b: nombreTra(c.trabajador_id), s: cuando + ' · ' + nombreCom(c.comunidad_id) + (fr ? ' · ' + fr : ''), pill: 'Turno extra', cl: 'ok', ic: 'mas' };
    return { b: nombreCom(c.comunidad_id), s: cuando + ' · ' + (fr ? 'por la ' + fr : 'todo el día'), pill: 'Día sin turno', cl: 'g', ic: 'sol' };
  }
  function pintarCambios() {
    vista.appendChild(TRES_PESTANAS ? h('div', { clase: 'tit' }, h('small', {}, h('button', { type: 'button', clase: 'volver', onclick: function () { ir('personas'); } }, ic('izq', 15), 'Personas')), h('h1', { texto: 'Vacaciones y ausencias' }))
      : pestanaSec('Cambios', 'Ausencias, sustituciones y extras'));
    var c = cuerpo();
    if (sinDatos(c)) return;
    var editar = puede('editar_cuadrante'), hoy = U.hoy();
    c.appendChild(h('div', { clase: 'seg', role: 'tablist' },
      h('button', { type: 'button', role: 'tab', clase: verPasados ? '' : 'on', texto: 'Próximos', onclick: function () { verPasados = false; pintar(); } }),
      h('button', { type: 'button', role: 'tab', clase: verPasados ? 'on' : '', texto: 'Pasados', onclick: function () { verPasados = true; pintar(); } })));
    var lista = verPasados
      ? datos.cambios.filter(function (x) { return x.hasta < hoy; }).sort(function (a, b) { return a.desde > b.desde ? -1 : 1; })
      : datos.cambios.filter(function (x) { return x.hasta >= hoy; }).sort(function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0; });
    if (!lista.length) c.appendChild(h('div', { clase: 'card vacio', texto: verPasados ? 'No hay cambios en el último mes.' : 'No hay cambios apuntados. Todo sigue el horario fijo.' }));
    lista.forEach(function (x) {
      var i = infoCambio(x);
      c.appendChild(h('button', { type: 'button', clase: 'card cam', onclick: function () { detalleCambio(x, i, editar && x.hasta >= hoy); } },
        h('span', { clase: 'ic pill ' + i.cl }, ic(i.ic, 21)),
        h('div', { clase: 't' }, h('b', { texto: i.b }), h('span', { texto: i.s }), h('span', { clase: 'pill ' + i.cl, texto: i.pill }))));
    });
    if (editar) {
      c.appendChild(h('div', { style: 'height:70px' }));
      var fab = $('fab'); fab.innerHTML = ''; fab.appendChild(ic('mas', 20)); fab.appendChild(document.createTextNode('Nuevo cambio'));
      fab.onclick = function () { formCambio(); };
      fab.hidden = false;
    }
  }
  function detalleCambio(x, i, anulable) {
    U.abrirHoja(i.b, h('div', {},
      h('p', { style: 'margin:8px 0 4px;font-size:17px;color:var(--tinta2)', texto: i.s }),
      h('span', { clase: 'pill ' + i.cl, texto: i.pill }),
      anulable ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Anular este cambio', onclick: async function () {
        if (!(await preguntar({ titulo: '¿Anular este cambio?', texto: 'Vuelve a contar el horario fijo.', si: 'Anular', peligro: true }, '¿Anular este cambio? Vuelve a contar el horario fijo.'))) return;
        try { await B.llamar('anular_cambio_turnos', { p_id: x.id }); await hecho('Cambio anulado.'); } catch (e) { alert(B.mensaje(e)); }
      } }) : null,
      h('button', { type: 'button', clase: 'btn sec', texto: 'Cerrar', onclick: U.cerrarHoja })));
  }

  function formCambio(pre) {
    pre = pre || {};
    var tipo = pre.tipo || 'ausencia';
    var coms = activas().map(function (c) { return [c.id, c.nombre]; });
    var tras = datos.trabajadores.filter(function (t) { return t.activo; }).map(function (t) { return [t.id, t.nombre]; });
    var tipos = [['ausencia', 'Alguien falta', 'Vacaciones, permiso u otra ausencia'], ['cubre', 'Alguien cubre un turno', 'Hace el turno de otro o uno sin cubrir'],
      ['extra', 'Turno extra', 'Un turno que no está en el horario fijo'], ['sin_turno', 'Día sin turno', 'Ese cliente no tiene servicio']];
    var cajaTipos = h('div', { clase: 'opciones' }), zona = h('div');
    function pintarTipos() {
      cajaTipos.innerHTML = '';
      tipos.forEach(function (t) {
        cajaTipos.appendChild(h('button', { type: 'button', clase: 'opcion' + (t[0] === tipo ? ' on' : ''), 'aria-pressed': String(t[0] === tipo),
          onclick: function () { tipo = t[0]; pintarTipos(); pintarZona(); } }, h('div', {}, h('b', { texto: t[1] }), h('span', { texto: t[2] })), h('i', { clase: 'r' })));
      });
    }
    function pintarZona() {
      zona.innerHTML = '';
      if (tipo === 'ausencia') {
        zona.appendChild(campo('Quién falta', selector('persona', tras)));
        zona.appendChild(campo('Motivo', selector('motivo', [['vacaciones', 'Vacaciones'], ['permiso', 'Permiso'], ['ausencia', 'Otra ausencia']]),
          'No apunte motivos de salud: una baja médica es «Otra ausencia».'));
      } else {
        if (tipo !== 'sin_turno') zona.appendChild(campo(tipo === 'cubre' ? 'Quién cubre' : 'Quién', selector('persona', tras)));
        zona.appendChild(campo('Cliente', selector('comunidad', coms, pre.comunidad_id)));
        zona.appendChild(campo('Turno', selector('franja', (tipo === 'sin_turno' ? [['', 'Todo el día']] : []).concat(FRANJAS.map(function (x) { return [x[0], x[1] + ' (' + horario(x[0]) + ')']; })), pre.franja)));
      }
      zona.appendChild(campo('Desde', entrada('desde', pre.desde || U.hoy(), 'date')));
      zona.appendChild(campo('Hasta', entrada('hasta', pre.hasta && pre.hasta !== pre.desde ? pre.hasta : '', 'date'), 'Vacío: solo ese día.'));
    }
    pintarTipos(); pintarZona();
    U.abrirHoja(pre.tipo === 'cubre' ? 'Cubrir un turno' : 'Nuevo cambio', formulario([h('div', { clase: 'campo' }, h('span', { texto: '¿Qué pasa?' }), cajaTipos), zona], 'Apuntar', async function (fm) {
      await B.llamar('guardar_cambio_turnos', { p: { tipo: tipo, trabajador_id: valor(fm, 'persona') || null, comunidad_id: valor(fm, 'comunidad') || null,
        franja: valor(fm, 'franja') || null, motivo: valor(fm, 'motivo') || null, desde: valor(fm, 'desde') || null, hasta: valor(fm, 'hasta') || null } });
      await hecho('Cambio apuntado.');
    }));
  }


  // =====================================================================
  // Novedades (v0.12): vacaciones, bajas, permisos… de tal fecha a tal fecha.
  // =====================================================================
  // «· Vacaciones» detrás de «Le tocaba a…», si se sabe por qué falta.
  function motivoFalta(t) {
    if (!NOVEDADES || !t.sustituye_a) return '';
    var a = (datos.cambios || []).filter(function (c) { return c.tipo === 'ausencia' && 't' + c.trabajador_id === t.sustituye_a && c.desde <= t.fecha && t.fecha <= c.hasta; })[0];
    if (!a) { var tr = porId(datos.trabajadores || [], t.sustituye_a.slice(1)); if (tr && !tr.activo) return ' · Ya no está'; }
    return a ? ' · ' + NOV[novDe(a)][0] : '';
  }
  function novedades() { return (datos.cambios || []).filter(function (c) { return c.tipo === 'ausencia'; }); }
  function textoFechas(x) {
    if (x.sin_fin) return 'Desde el ' + U.diaMesC(x.desde) + ' · sin fecha de vuelta';
    return U.rangoDias(x.desde, x.hasta);
  }
  // Turnos del cuadrante del mes que deja sin cubrir (de lo leído).
  function turnosQueDeja(x) {
    var a = x.desde > datos.desde ? x.desde : datos.desde, b = x.hasta < datos.hasta ? x.hasta : datos.hasta;
    if (a > b) return [];
    return CU.construir(datos, a, b).turnos.filter(function (t) { return t.id && t.sustituye_a === 't' + x.trabajador_id; });
  }
  function pintarNovedades() {
    vista.appendChild(pestanaSec(NOVEDADES_ARRIBA && DESPLEGABLE_ARRIBA ? 'Historial de novedades' : 'Novedades', 'Vacaciones, bajas y permisos'));
    var c = cuerpo();
    if (sinDatos(c)) return;
    var editar = puede('editar_cuadrante'), hoy = U.hoy(), todas = novedades();
    var act = datos.trabajadores.filter(function (x) { return x.activo; });
    var fuera = todas.filter(function (x) { return x.desde <= hoy && hoy <= x.hasta; });
    var fueraIds = {}; fuera.forEach(function (x) { fueraIds[x.trabajador_id] = x; });
    var cuenta = act.filter(function (x) { return !fueraIds[x.id]; }).length;
    // Con quién cuenta hoy.
    var tarjeta = h('div', { clase: 'card nov-hoy', id: 'nov-hoy' },
      h('p', { clase: 'nh-t', texto: 'Hoy cuenta con' }),
      h('p', { clase: 'nh-n' }, h('b', { texto: String(cuenta) }), ' de ' + act.length + ' personas'));
    if (fuera.length) {
      tarjeta.appendChild(h('p', { clase: 'nh-s', texto: fuera.length === 1 ? 'Hoy no está:' : 'Hoy no están:' }));
      fuera.sort(function (a, b) { return nombreTra(a.trabajador_id).localeCompare(nombreTra(b.trabajador_id)); }).forEach(function (x) {
        var n = NOV[novDe(x)];
        tarjeta.appendChild(h('div', { clase: 'nh-f' }, h('b', { texto: nombreTra(x.trabajador_id) }),
          h('span', { clase: 'pill ' + n[1], texto: n[0] }),
          h('small', { texto: x.sin_fin ? 'Sin fecha de vuelta' : x.hasta === hoy ? 'Vuelve mañana' : 'Hasta el ' + U.diaMesC(x.hasta) })));
      });
    } else tarjeta.appendChild(h('p', { clase: 'nh-s', texto: 'Hoy están todos.' }));
    c.appendChild(tarjeta);
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn', id: 'nueva-novedad', onclick: function () { formNovedad(null); } }, ic('mas', 20), 'Apuntar una novedad'));
    c.appendChild(h('div', { clase: 'seg', role: 'tablist' },
      h('button', { type: 'button', role: 'tab', clase: verPasados ? '' : 'on', texto: 'Ahora y próximas', onclick: function () { verPasados = false; pintar(); } }),
      h('button', { type: 'button', role: 'tab', clase: verPasados ? 'on' : '', texto: 'Pasadas', onclick: function () { verPasados = true; pintar(); } })));
    var lista = verPasados
      ? todas.filter(function (x) { return x.hasta < hoy; }).sort(function (a, b) { return a.desde > b.desde ? -1 : 1; })
      : todas.filter(function (x) { return x.hasta >= hoy; }).sort(function (a, b) { return a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0; });
    if (!lista.length) c.appendChild(h('div', { clase: 'card vacio', texto: verPasados ? 'No hay novedades en el último mes.' : 'No hay novedades: cuenta con todo el equipo.' }));
    lista.forEach(function (x) {
      var n = NOV[novDe(x)], deja = x.hasta >= hoy ? turnosQueDeja(x).filter(function (t) { return t.fecha >= hoy; }).length : 0;
      var ahora = x.desde <= hoy && hoy <= x.hasta;
      c.appendChild(h('button', { type: 'button', clase: 'card cam nov', 'data-id': String(x.id), onclick: function () { detalleNovedad(x); } },
        h('span', { clase: 'ic pill ' + n[1] }, ic('cal', 21)),
        h('div', { clase: 't' }, h('b', { texto: nombreTra(x.trabajador_id) }), h('span', { texto: textoFechas(x) }),
          h('span', { clase: 'nov-pills' }, h('span', { clase: 'pill ' + n[1], texto: n[0] }), ahora ? h('span', { clase: 'pill g', texto: 'Ahora' }) : null),
          deja ? h('em', { clase: 'nov-deja', texto: 'Deja ' + deja + (deja === 1 ? ' turno sin cubrir' : ' turnos sin cubrir') }) : null)));
    });
  }
  function detalleNovedad(x, aviso) {
    var n = NOV[novDe(x)], editar = puede('editar_cuadrante'), hoy = U.hoy();
    var deja = turnosQueDeja(x).filter(function (t) { return t.fecha >= hoy; });
    var lst = h('div', { clase: 'card lst nov-turnos' });
    deja.forEach(function (t) {
      var com = porId(datos.comunidades, t.comunidad.slice(1));
      lst.appendChild(h('button', { type: 'button', clase: 'f', onclick: editar ? function () { elegirPersonaTurno(t, com); } : null },
        h('div', { clase: 't' }, h('b', { texto: U.mayus(U.diaNombre(t.fecha)) + ' ' + U.diaMesC(t.fecha) }), h('span', { texto: (com ? com.nombre : '') + ' · ' + t.desde + ' a ' + t.hasta })),
        editar ? h('span', { clase: 'mini', texto: 'Cubrir' }) : null));
    });
    U.abrirHoja(nombreTra(x.trabajador_id), h('div', { clase: 'cm-hoja' },
      aviso ? h('p', { clase: 'nov-aviso', role: 'alert' }, ic('alerta', 18), h('span', { texto: aviso })) : null,
      h('p', { style: 'margin:6px 0 6px;font-size:17px;color:var(--tinta2)', texto: textoFechas(x) }),
      h('span', { clase: 'pill ' + n[1], texto: n[0] }),
      deja.length ? h('p', { clase: 'etq', texto: deja.length === 1 ? 'Deja este turno sin cubrir' : 'Deja estos ' + deja.length + ' turnos sin cubrir' }) : h('p', { clase: 'nota', texto: 'No deja turnos sin cubrir en el cuadrante preparado.' }),
      deja.length ? lst : null,
      deja.length && editar ? h('p', { clase: 'nota', texto: 'Toque un turno para elegir quién lo hace.' }) : null,
      editar ? h('button', { type: 'button', clase: 'btn sec', texto: 'Cambiar las fechas', onclick: function () { formNovedad(x); } }) : null,
      editar ? h('button', { type: 'button', clase: 'btn peligro', texto: 'Anular esta novedad', onclick: async function () {
        if (!(await preguntar({ titulo: '¿Anular la novedad de ' + nombreTra(x.trabajador_id) + '?', texto: 'Vuelve a contar en sus turnos.', si: 'Anular', peligro: true }, '¿Anular la novedad de ' + nombreTra(x.trabajador_id) + '? Vuelve a contar en sus turnos.'))) return;
        try { await B.llamar('anular_cambio_turnos', { p_id: x.id }); await hecho('Novedad anulada.'); } catch (e) { alert(B.mensaje(e)); }
      } }) : null,
      h('button', { type: 'button', clase: 'btn sec', texto: 'Cerrar', onclick: U.cerrarHoja })));
  }
  // v0.20.3 (Carlos: «arriba novedad solamente… abajo motivo, y despliegas… luego quién… y despliegas todos los
  // funcionarios… desde en un cuadro, hasta en la misma línea en otro cuadrito… y abajo el check largo de no se sabe
  // cuándo vuelve»). En false, el formulario de la v0.12.
  var NOVEDAD_FORM_CORTO = true;
  // v0.20.4 (Carlos: «el ingreso de la novedad nueva… que se abra la ventana completa»): en una pantalla propia, con la
  // barra de abajo a la vista y «Volver». En false, en la hoja que sube desde abajo.
  var NOVEDAD_PANTALLA = true, novEdita = null, novVuelve = null;
  function formNovedadCorto(x) {
    if (NOVEDAD_PANTALLA) {
      novEdita = x || null; if (pestana !== 'nueva-novedad') novVuelve = pestana;
      U.cerrarHoja(); ir('nueva-novedad'); return;
    }
    U.abrirHoja(x ? 'Cambiar la novedad' : 'Novedad', formNovedadCampos(x));
  }
  function pintarNovedadNueva() {
    var x = novEdita, atras = novVuelve && novVuelve !== 'nueva-novedad' ? novVuelve : 'novedades';
    vista.appendChild(h('div', { clase: 'tit' }, h('small', {}, h('button', { type: 'button', clase: 'volver', id: 'novedad-volver', onclick: function () { ir(atras); } }, ic('izq', 15), 'Volver')),
      h('h1', { texto: x ? 'Cambiar la novedad' : 'Novedad' })));
    var c = cuerpo(); c.classList.add('nov-pantalla');
    if (sinDatos(c)) return;
    c.appendChild(formNovedadCampos(x, function () { anotarPantalla(atras); pestana = atras; novEdita = null; if (BARRA_SECCION && INICIO_ABAJO && !PESTANAS_ABAJO) pintarTabs(); }));
  }
  function formNovedadCampos(x, alTerminar) {
    var tras = datos.trabajadores.filter(function (t) { return t.activo || (x && String(t.id) === String(x.trabajador_id)); }).map(function (t) { return [t.id, t.nombre]; });
    var motivos = NOV_ORDEN.map(function (k) { return [k, NOV[k][0]]; });
    var selMotivo = selector('motivo', (x ? [] : [['', 'Elija el motivo']]).concat(motivos), x ? novDe(x) : '');
    var notaBaja = h('p', { clase: 'nota', texto: 'No apunte la enfermedad ni el diagnóstico: basta con «Baja».' });
    function verBaja() { notaBaja.hidden = selMotivo.value !== 'baja'; }
    selMotivo.addEventListener('change', verBaja); verBaja();
    var desde = entrada('desde', x ? x.desde : U.hoy(), 'date');
    var hasta = entrada('hasta', x && !x.sin_fin && x.hasta !== x.desde ? x.hasta : '', 'date');
    var ck = h('input', { type: 'checkbox', name: 'sin_fin' }); ck.checked = !!(x && x.sin_fin);
    var sinFinOp = h('label', { clase: 'opcion' }, h('div', {}, h('b', { texto: 'Aún no sabe cuándo vuelve' }), h('span', { texto: 'Cuando vuelva, cambie la fecha.' })), ck);
    var cajaHasta = campo('Hasta', hasta);
    function verHasta() { hasta.disabled = ck.checked; cajaHasta.classList.toggle('apagado', ck.checked); if (ck.checked) hasta.value = ''; }
    ck.addEventListener('change', verHasta); verHasta();
    return formulario([
      campo('Motivo', selMotivo), notaBaja,
      campo('Quién', selector('persona', (x ? [] : [['', 'Elija una persona']]).concat(tras), x ? x.trabajador_id : '')),
      h('div', { clase: 'fila-fechas' }, campo('Desde', desde), cajaHasta),
      sinFinOp
    ], x ? 'Guardar' : 'Apuntar', async function (fm) {
      var quien = valor(fm, 'persona'), tipo = valor(fm, 'motivo');
      if (!quien || !tipo) throw new Error('FALTAN_DATOS');
      var r = await guardarNovedad({ id: x ? x.id : null, trabajador_id: Number(quien), novedad: tipo,
        desde: valor(fm, 'desde') || null, hasta: ck.checked ? null : (valor(fm, 'hasta') || null), sin_fin: ck.checked });
      if (!r) return;   // prefirió no cambiarlo: sigue en el formulario
      if (alTerminar) alTerminar();
      await trasNovedad(r, quien);
    });
  }
  // v0.97 (Carlos, 30 dic: «Arreglamos los 3»): una baja en mitad de unas vacaciones (o cualquier novedad sobre otra de otra
  // clase) ya no da error: pregunta y lo cambia todo de una vez. En false, el aviso de antes.
  var NOVEDAD_PARTE = true;
  var NOV_EL = { vacaciones: 'las vacaciones', baja: 'la baja', permiso: 'el permiso', permiso_sin_sueldo: 'el permiso sin sueldo', asuntos_propios: 'los asuntos propios',
    formacion: 'la formación', falta: 'la falta', otra: 'la ausencia' };
  async function guardarNovedad(p) {
    try { return await B.llamar('guardar_novedad_turnos', { p: p }); }
    catch (e) { if (!NOVEDAD_PARTE || !/NOVEDAD_SOLAPADA/.test((e && e.message) || '')) throw e; }
    var fin = p.sin_fin ? CU.sumar(p.desde, 365) : p.hasta || p.desde;
    var hay = await B.llamar('novedades_en_turnos', { p_trabajador: p.trabajador_id, p_desde: p.desde, p_hasta: fin, p_id: p.id });
    var a = hay[0];
    if (hay.length !== 1 || a.novedad === p.novedad) throw new Error('NOVEDAD_SOLAPADA');
    var el = NOV_EL[a.novedad] || 'la ausencia', El = U.mayus(el), plural = /^l[ao]s /.test(el), nueva = NOV_EL[p.novedad] || 'la ausencia';
    var queda = a.desde < p.desde, vispera = U.diaMesC(CU.sumar(p.desde, -1)), rN = rangoNov({ desde: p.desde, hasta: fin, sin_fin: p.sin_fin }), sigue = false;
    if (a.hasta > fin) {
      var des = CU.sumar(fin, 1), que = await U.preguntar({ titulo: nombreTra(p.trabajador_id) + ' ya tiene ' + NOV[a.novedad][0].toLowerCase() + ' ' + rangoNov(a),
        texto: U.mayus(nueva) + ' es ' + rN + '. ¿Y después?', opciones: [
          { v: 'sigue', t: 'Sigue con ' + el, s: 'Otra vez ' + rangoNov({ desde: des, hasta: a.hasta, sin_fin: a.sin_fin }) + '.' },
          { v: 'corta', t: 'Vuelve al trabajo', s: El + (queda ? (plural ? ' terminan el ' : ' termina el ') + vispera : plural ? ' se quitan' : ' se quita') + ' y el ' + U.diaMesC(des) + ' vuelve.' }] });
      if (!que) return null;
      sigue = que === 'sigue';
    } else if (!(await U.preguntar(queda
      ? { titulo: '¿' + (plural ? 'Terminan ' : 'Termina ') + el + ' el ' + vispera + ' y empieza ' + nueva + ' el ' + U.diaMesC(p.desde) + '?', texto: nombreTra(p.trabajador_id) + ' ya tiene ' + NOV[a.novedad][0].toLowerCase() + ' ' + rangoNov(a) + '.', si: 'Sí, cambiarlo' }
      : { titulo: '¿Cambiar ' + el + ' por ' + nueva + '?', texto: nombreTra(p.trabajador_id) + ' ya tiene ' + NOV[a.novedad][0].toLowerCase() + ' ' + rangoNov(a) + '. Se ' + (plural ? 'quitan' : 'quita') + ' y queda ' + nueva + ' ' + rN + '.', si: 'Sí, cambiarlo' }))) return null;
    return B.llamar('partir_novedad_turnos', { p: p, p_sobre: { id: a.id, desde: a.desde, hasta: a.hasta }, p_sigue: sigue });
  }
  async function trasNovedad(r, quien) {
    var nom = nombreTra(quien), n = r.sin_cubrir || 0;
    await hecho(n ? 'Apuntado.' : 'Apuntado. ' + nom + ' no tenía turnos esos días.');
    if (n) {
      var nx = novedades().filter(function (c) { return String(c.id) === String(r.id); })[0];
      var txt = 'Atención: ' + nom + (n === 1 ? ' tenía 1 turno esos días. Queda sin cubrir.' : ' tenía ' + n + ' turnos esos días. Quedan sin cubrir.');
      if (nx) detalleNovedad(nx, txt); else alert(txt);
    }
  }
  function formNovedad(x) {
    if (NOVEDAD_FORM_CORTO) { formNovedadCorto(x); return; }
    var tipo = x ? novDe(x) : 'vacaciones', sinFin = !!(x && x.sin_fin);
    var tras = datos.trabajadores.filter(function (t) { return t.activo || (x && String(t.id) === String(x.trabajador_id)); }).map(function (t) { return [t.id, t.nombre]; });
    var cajaTipos = h('div', { clase: 'opciones nov-tipos' });
    var notaBaja = h('p', { clase: 'nota', texto: 'No apunte la enfermedad ni el diagnóstico: basta con «Baja».' });
    function pintarTipos() {
      cajaTipos.innerHTML = '';
      NOV_ORDEN.forEach(function (k) {
        var n = NOV[k];
        cajaTipos.appendChild(h('button', { type: 'button', clase: 'opcion' + (k === tipo ? ' on' : ''), 'aria-pressed': String(k === tipo), 'data-t': k,
          onclick: function () { tipo = k; pintarTipos(); } }, h('div', {}, h('b', { texto: n[0] }), h('span', { texto: n[2] })), h('i', { clase: 'r' })));
      });
      notaBaja.hidden = tipo !== 'baja';
    }
    pintarTipos();
    var hasta = entrada('hasta', x && !x.sin_fin && x.hasta !== x.desde ? x.hasta : '', 'date');
    var campoHasta = campo('Hasta (último día que falta)', hasta, 'Vacío: solo ese día.');
    var ck = h('input', { type: 'checkbox', name: 'sin_fin' }); ck.checked = sinFin;
    var sinFinOp = h('label', { clase: 'opcion' }, h('div', {}, h('b', { texto: 'Aún no sabe cuándo vuelve' }), h('span', { texto: 'Cuando vuelva, cambie la fecha.' })), ck);
    function verHasta() { campoHasta.hidden = ck.checked; }
    ck.addEventListener('change', verHasta); verHasta();
    U.abrirHoja(x ? 'Cambiar la novedad' : 'Apuntar una novedad', formulario([
      campo('¿Quién?', selector('persona', (x ? [] : [['', 'Elija una persona']]).concat(tras), x ? x.trabajador_id : '')),
      h('div', { clase: 'campo' }, h('span', { texto: '¿Qué tiene?' }), cajaTipos), notaBaja,
      campo('Desde (primer día que falta)', entrada('desde', x ? x.desde : U.hoy(), 'date')),
      campoHasta, sinFinOp
    ], x ? 'Guardar' : 'Apuntar', async function (fm) {
      var quien = valor(fm, 'persona');
      if (!quien) throw new Error('FALTAN_DATOS');
      var r = await guardarNovedad({ id: x ? x.id : null, trabajador_id: Number(quien), novedad: tipo,
        desde: valor(fm, 'desde') || null, hasta: ck.checked ? null : (valor(fm, 'hasta') || null), sin_fin: ck.checked });
      if (!r) return;   // prefirió no cambiarlo: sigue en el formulario
      var nom = nombreTra(quien), n = r.sin_cubrir || 0;
      await hecho(n ? 'Apuntado.' : 'Apuntado. ' + nom + ' no tenía turnos esos días.');
      if (n) {
        var nx = novedades().filter(function (c) { return String(c.id) === String(r.id); })[0];
        var txt = 'Atención: ' + nom + (n === 1 ? ' tenía 1 turno esos días. Queda sin cubrir.' : ' tenía ' + n + ' turnos esos días. Quedan sin cubrir.');
        if (nx) detalleNovedad(nx, txt); else alert(txt);
      }
    }));
  }
  // Después de «Usar el horario habitual»: quién no puede por una novedad y qué turnos quedan sin cubrir.
  function avisoNovedades(ini, fin, cid, solapes) {
    var ts = CU.construir(datos, ini, fin).turnos.filter(function (t) { return t.id && t.sustituye_a && (!cid || t.comunidad === cid); });
    var sol = (solapes || []).map(function (s) { var d = porId(datos.dia || [], s.turno_id); return d && { id: s.trabajador_id, d: d, o: ocupacion(d, s.trabajador_id) || {} }; }).filter(Boolean)
      .sort(function (a, b) { return a.d.fecha < b.d.fecha ? -1 : 1; });
    if (!ts.length && !sol.length) return;
    var por = {}, orden = [];
    ts.forEach(function (t) { if (!por[t.sustituye_a]) { por[t.sustituye_a] = []; orden.push(t.sustituye_a); } por[t.sustituye_a].push(t); });
    var lst = h('div', { clase: 'card lst nov-turnos' });
    orden.forEach(function (k) {
      var lista = por[k], m = motivoFalta(lista[0]).replace(' · ', '');
      lst.appendChild(h('div', { clase: 'f' }, h('div', { clase: 't' }, h('b', { texto: nombreTra(k.slice(1)) }),
        h('span', { texto: (m ? m + ' · ' : '') + lista.length + (lista.length === 1 ? ' turno' : ' turnos') + ' (' + (lista.length === 1 ? U.diaMesC(lista[0].fecha) : U.rangoDias(lista[0].fecha, lista[lista.length - 1].fecha).replace(/^Del /, 'del ')) + ')' }))));
    });
    var lsol = h('div', { clase: 'card lst nov-turnos', id: 'aviso-solapes' }), pares = {};
    sol.forEach(function (x) { var k = x.id + '|' + x.d.comunidad_id + '|' + (x.o.com || ''); (pares[k] = pares[k] || []).push(x); });
    Object.keys(pares).forEach(function (k) { var l = pares[k], x = l[0];
      lsol.appendChild(h('div', { clase: 'f' }, h('div', { clase: 't' }, h('b', { texto: nombreTra(x.id) }),
        h('span', { texto: l.length + (l.length === 1 ? ' turno' : ' turnos') + ' (' + (l.length === 1 ? U.diaMesC(x.d.fecha) : U.rangoDias(x.d.fecha, l[l.length - 1].d.fecha).replace(/^Del /, 'del ')) + ')' + (x.o.com ? '. Ya trabaja en ' + nombreCom(x.o.com.slice(1)) + ', de ' + CU.hora(x.o.desde) + ' a ' + CU.hora(x.o.hasta) : '') })))); });
    if (sol.length && $('aviso')) $('aviso').hidden = true;   // que no tape la lista
    U.abrirHoja(ts.length ? 'Revise las novedades' : 'Revise los turnos', h('div', { clase: 'cm-hoja', id: 'aviso-novedades' },
      sol.length ? [h('p', { clase: 'nov-aviso', role: 'alert' }, ic('alerta', 18), h('span', { texto: (sol.length === 1 ? '1 turno queda' : sol.length + ' turnos quedan') + ' sin cubrir porque la persona habitual ya trabaja a esa hora en otro sitio.' })), lsol] : null,
      !ts.length ? null : h('p', { clase: 'nov-aviso', role: 'alert' }, ic('alerta', 18), h('span', { texto: ts.length === 1 ? '1 turno queda sin cubrir porque la persona habitual tiene una novedad.' : ts.length + ' turnos quedan sin cubrir porque la persona habitual tiene una novedad.' })),
      ts.length ? lst : null,
      h('p', { clase: 'nota', texto: 'Salen en rojo, «Sin cubrir». Tóquelos para elegir quién los hace: primero salen los que están libres.' }),
      h('button', { type: 'button', clase: 'btn', texto: 'Entendido', onclick: U.cerrarHoja })));
  }

  // =====================================================================
  // Clientes (comunidades) con dirección y ubicación
  // =====================================================================
  // v0.40.1: la línea de cada comunidad cuenta sus «Turnos de siempre» (antes, el horario fijo de la v0.5, que ya no se usa).
  var RESUMEN_PUESTOS = true;
  var FICHA_SIEMPRE = true; // v0.40.2: botón «Turnos de siempre» en la ficha de cada comunidad.
  function resumenCliente(com) {
    var hoy = U.hoy();
    if (RESUMEN_PUESTOS) {
      var ps = puestosDe(com.id).filter(function (p) { return p.activo !== false; });
      if (ps.length) {
        var gp = {};
        ps.forEach(function (p) { Object.keys(p.personas || {}).forEach(function (k) { if (p.personas[k]) gp[p.personas[k]] = 1; }); });
        var np = Object.keys(gp).length;
        return ps.length + (ps.length === 1 ? ' turno de siempre' : ' turnos de siempre') + (np ? ' · ' + np + (np === 1 ? ' persona' : ' personas') : '');
      }
      var hayFijos = datos.fijos.some(function (f) { return String(f.comunidad_id) === String(com.id) && fijoVigente(f, hoy); });
      if (!hayFijos) return 'Sin turnos de siempre';
    }
    var fs = datos.fijos.filter(function (f) { return String(f.comunidad_id) === String(com.id) && fijoVigente(f, hoy); });
    var franjas = {}, gente = {};
    fs.forEach(function (f) { franjas[f.franja] = 1; if (f.trabajador_id) gente[f.trabajador_id] = 1; });
    var nf = Object.keys(franjas).length, ng = Object.keys(gente).length;
    if (!fs.length) return 'Sin horario fijo';
    return (nf === 1 ? 'Solo ' + { manana: 'mañanas', tarde: 'tardes', noche: 'noches' }[Object.keys(franjas)[0]] : nf + ' turnos al día') +
      ' · ' + ng + (ng === 1 ? ' persona' : ' personas');
  }
  function pintarClientes() {
    vista.appendChild(pestanaSec(TRES_PESTANAS ? 'Comunidades' : 'Clientes', datosUno() ? 'Datos' : 'Donde trabaja su gente'));
    var c = cuerpo(), editar = puede('editar_cuadrante');
    pestanasDatos(c, 'clientes');
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn', id: 'anadir-comunidad', onclick: function () { if (fichaOn()) abrirFicha(null); else formCliente(null); } }, ic('mas', 20), TRES_PESTANAS ? 'Añadir una comunidad' : 'Añadir un cliente'));
    var act = datos.comunidades.filter(function (x) { return x.activo; }), arch = datos.comunidades.filter(function (x) { return !x.activo; }), cajasTel = [];
    function fila(com) {
      var conTel = WA_COMUNIDAD && telComOn() && com.activo ? h('div', { clase: 'cl-tel' }) : null;
      if (conTel) { iconosCom(com, conTel); cajasTel.push([com, conTel]); }
      var url = U.mapa(com);
      return h('div', { clase: 'f cl' + (com.activo ? '' : ' apagada') },
        h('button', { type: 'button', clase: 't', style: 'text-align:left', onclick: function () { if (fichaOn()) abrirFicha(com); else if (editar) formCliente(com); else if (url) window.open(url, '_blank', 'noopener'); } },
          h('b', { texto: com.nombre }),
          CLIENTES_SIN_DIRECCION ? null : h('span', {}, ic('pin', 15), com.direccion || 'Sin dirección'),
          com.activo ? h('i', { texto: resumenCliente(com) }) : h('i', { texto: 'Archivado' })),
        url && !CLIENTES_SIN_DIRECCION ? h('a', { clase: 'mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Ver ' + com.nombre + ' en el mapa' }, ic('nav', 20), h('small', { texto: 'Mapa' })) : null, conTel);
    }
    c.appendChild(h('div', { clase: 'card lst' }, act.length ? act.map(fila) : h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Aún no hay clientes.' }))));
    if (arch.length) { c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Archivados' }))); c.appendChild(h('div', { clase: 'card lst' }, arch.map(fila))); }
    if (!datos.comunidades.length) sinDatos(c);
    if (cajasTel.length) cargarTelCom().then(function () { cajasTel.forEach(function (x) { iconosCom(x[0], x[1]); }); });
  }

  // Campos de la ficha de una comunidad (nombre, dirección con su ubicación y otros nombres), para la hoja y la página.
  function camposCliente(x) {
    var lat = x ? x.lat : null, lng = x ? x.lng : null, idHecho = x ? x.id : null;
    var telAntes = x && telCom ? (telCom[String(x.id)] || '') : '';
    var dir = entrada('direccion', x ? x.direccion : '', 'text', { maxlength: 160, placeholder: 'Calle, número, código postal y ciudad' });
    var estadoUb = h('div');
    function pintarUb() {
      estadoUb.innerHTML = ''; estadoUb.setAttribute('data-firma', lat + ',' + lng);
      if (lat != null && lng != null) estadoUb.appendChild(h('p', { clase: 'ub-ok' }, ic('check', 16), 'Ubicación exacta guardada',
        h('button', { type: 'button', texto: 'Quitar', onclick: function () { lat = null; lng = null; pintarUb(); } })));
    }
    pintarUb();
    var ub = h('div', { clase: 'ub' },
      h('button', { type: 'button', onclick: function () {
        var url = U.mapa({ lat: lat, lng: lng, direccion: dir.value.trim() });
        if (url) window.open(url, '_blank', 'noopener'); else U.avisar('Escriba primero la dirección.');
      } }, ic('nav', 18), 'Ver en el mapa'),
      h('button', { type: 'button', onclick: function () {
        if (!navigator.geolocation) { U.avisar('Este móvil no da la ubicación.'); return; }
        U.avisar('Buscando su ubicación…');
        navigator.geolocation.getCurrentPosition(function (p) {
          lat = Math.round(p.coords.latitude * 1e6) / 1e6; lng = Math.round(p.coords.longitude * 1e6) / 1e6;
          pintarUb(); U.avisar('Ubicación tomada. Pulse «Guardar».');
        }, function () { U.avisar('No he podido saber su ubicación. Dé permiso de ubicación al navegador.'); }, { enableHighAccuracy: true, timeout: 15000 });
      } }, ic('pin', 18), 'Usar mi ubicación'));
    return {
      nodos: [
        campo('Nombre', entrada('nombre', x ? x.nombre : '', 'text', { maxlength: 80, placeholder: 'Comunidad Los Remedios' })),
        campo(x || !fichaOn() ? 'Dirección' : 'Dirección (opcional)', dir), ub, estadoUb,
        fichaOn() && !x ? null : h('p', { clase: 'nota', style: 'padding:8px 0 0', texto: 'Los conserjes verán esta dirección en su turno, con el botón «Cómo llegar». Si está en el sitio, «Usar mi ubicación» guarda el punto exacto.' }),
        telComOn() ? campo('Teléfono (opcional)', entrada('telefono', telAntes, 'tel', { maxlength: 25, inputmode: 'tel' }), 'El de la portería, el presidente… Solo lo ven el dueño y Administración.') : null,
        campo('Otros nombres (opcional)', entrada('alias', x ? (x.alias || []).join(', ') : '', 'text', { maxlength: 300 }), 'Cómo lo llaman, separado por comas. Ej.: Asunción 40, la torre.')
      ],
      // Guarda la ficha y, si cambió, el teléfono. Si el teléfono falla tras el alta, al repetir no se crea otra comunidad.
      guardar: async function (fm) {
        var tel = telComOn() ? valor(fm, 'telefono') : telAntes;
        exigirTel(tel);
        var r = await B.llamar('guardar_comunidad_turnos', { p: { id: idHecho, nombre: valor(fm, 'nombre'), direccion: valor(fm, 'direccion') || null, alias: valor(fm, 'alias'), lat: lat, lng: lng } });
        if (r && r.id) idHecho = r.id;
        if (tel !== telAntes && idHecho) {
          var rt = await B.llamar('guardar_telefono_comunidad_turnos', { p_comunidad: idHecho, p_telefono: tel });
          telCom = telCom || {}; if (rt && rt.telefono) telCom[String(idHecho)] = rt.telefono; else delete telCom[String(idHecho)];
        }
        return r;
      }
    };
  }
  // v0.95 · Archivar pregunta el último día: hasta ese día, todo cuenta (también en los informes); después, no.
  function hojaArchivar(x, persona) {
    var hoy = U.hoy(), dia = entrada('ultimo', hoy, 'date', { min: CU.sumar(hoy, -366), max: persona ? CU.sumar(hoy, 366) : hoy });
    var nota = h('p', { clase: 'nov-aviso', role: 'alert', id: 'archivar-aviso' }), txt = h('span');
    nota.appendChild(ic('alerta', 18)); nota.appendChild(txt);
    var siempre = persona ? (datos.puestos || []).filter(function (p) { return Object.keys(p.personas || {}).some(function (k) { return String(p.personas[k]) === String(x.id); }); }) : [];
    var donde = []; siempre.forEach(function (p) { var n = nombreCom(p.comunidad_id); if (donde.indexOf(n) < 0) donde.push(n); });
    function despues() { return (datos.dia || []).filter(function (d) { return String(persona ? d.trabajador_id : d.comunidad_id) === String(x.id) && d.fecha > (dia.value || hoy) && d.fecha >= hoy; }).length; }
    function ver() {
      var n = despues(); nota.hidden = !n;
      txt.textContent = persona ? (n === 1 ? 'Tiene 1 turno después de ese día. Quedará sin cubrir.' : 'Tiene ' + n + ' turnos después de ese día. Quedarán sin cubrir.')
        : (n === 1 ? 'Tiene 1 turno después de ese día. Dejará de salir.' : 'Tiene ' + n + ' turnos después de ese día. Dejarán de salir.');
    }
    dia.addEventListener('input', ver); dia.addEventListener('change', ver); ver();
    U.abrirHoja(persona ? '¿Archivar a ' + x.nombre + '?' : '¿Archivar ' + x.nombre + '?', h('div', { id: 'archivar' }, formulario([
      campo(persona ? 'Su último día de trabajo' : 'Último día de servicio', dia, persona ? 'Sus horas hasta ese día siguen en los informes.' : 'Sus turnos hasta ese día siguen en los informes.'), nota,
      donde.length ? h('p', { clase: 'nota', texto: 'Está en los turnos de siempre de ' + listaNombres(donde) + '. Al rellenar otro mes, esos turnos saldrán sin cubrir hasta que ponga a otra persona.' }) : null,
      h('p', { clase: 'nota', texto: 'No se borra nada: si la recupera, todo vuelve como estaba.' + (persona ? ' Si entra en la app, dejará de poder entrar.' : '') })
    ], 'Archivar', async function () {
      if (!dia.value) throw new Error('FALTAN_DATOS');
      var n = persona ? despues() : 0;
      var p = { id: x.id, nombre: x.nombre, alias: x.alias, activo: false, baja_desde: dia.value };
      if (!persona) p.direccion = x.direccion;
      await B.llamar(persona ? 'guardar_trabajador_turnos' : 'guardar_comunidad_turnos', { p: p });
      horasCache = {};
      await hecho('Archivada.' + (n ? (n === 1 ? ' 1 turno queda sin cubrir.' : ' ' + n + ' turnos quedan sin cubrir.') : ''));
    }, h('button', { type: 'button', clase: 'btn sec', id: 'archivar-no', texto: 'Cancelar', onclick: U.cerrarHoja }))));
  }
  async function archivarComunidad(x) {
    if (x.activo && PREGUNTAS_HOJA) { hojaArchivar(x, false); return; }
    if (x.activo && !(await preguntar({ titulo: '¿Archivar ' + x.nombre + '?', texto: 'Deja de salir en el cuadrante. No se borra nada.', si: 'Archivar', peligro: true }, 'Al archivarlo deja de salir en el cuadrante y en las respuestas. No se borra nada. ¿Archivar?'))) return;
    try { await B.llamar('guardar_comunidad_turnos', { p: { id: x.id, nombre: x.nombre, direccion: x.direccion, alias: x.alias, activo: !x.activo } }); await hecho(x.activo ? 'Archivado.' : 'Recuperado.'); }
    catch (e) { alert(B.mensaje(e)); }
  }

  function formCliente(x) {
    if (x && telComOn() && telCom == null) { cargarTelCom().then(function () { telCom = telCom || {}; formCliente(x); }); return; }
    var cc = camposCliente(x);
    // v0.41: con la página de cada comunidad, archivar y los turnos de siempre están en la página, no en la hoja.
    var archivar = x && !fichaOn() ? h('button', { type: 'button', clase: 'btn ' + (x.activo ? 'peligro' : 'sec'), texto: x.activo ? 'Archivar' : 'Recuperar', onclick: function () { archivarComunidad(x); } }) : null;
    // v0.40.2 (Carlos, 23 dic: «coloca en comunidad horarios de siempre… le dé clic… y vaya a llenar los horarios de siempre»):
    // en la ficha de cada comunidad, el botón «Turnos de siempre»: guarda lo escrito y abre sus turnos de siempre.
    var irSiempre = false;
    var botonSiempre = FICHA_SIEMPRE && !fichaOn() && puede('editar_cuadrante') ? h('button', { type: 'button', clase: 'btn sec', id: 'ficha-siempre', style: 'margin-top:14px', onclick: function (ev) {
      irSiempre = true; var f = ev.currentTarget.form; if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true }));
    } }, ic('grid', 19), 'Turnos de siempre') : null;
    U.abrirHoja(x ? (fichaOn() ? 'Datos de ' + x.nombre : x.nombre) : (TRES_PESTANAS ? 'Añadir una comunidad' : 'Añadir un cliente'), formulario(cc.nodos.concat([botonSiempre]), x ? 'Guardar' : 'Añadir', async function (fm) {
      var ir = irSiempre; irSiempre = false;
      var r = await cc.guardar(fm);
      if (ir) {
        // v0.40.2: guarda la comunidad y abre sus turnos de siempre.
        var id = (r && r.id) || (x && x.id);
        await hecho('Guardado.');
        var com = datos.comunidades.filter(function (c) { return String(c.id) === String(id); })[0];
        if (com) hojaPuestos(com);
        return;
      }
      await hecho('Guardado.');
    }, archivar));
  }

  // v0.41 (Carlos, 24 dic: «los turnos de siempre y los datos de la comunidad en la misma página… lo más intuitivo»; «Hazlo así»):
  // cada comunidad tiene su página: arriba el nombre grande con «Editar» (nombre, dirección y otros nombres, en una hoja),
  // una tarjeta pequeña con la dirección y su «Mapa», y debajo, con más sitio, los turnos de siempre (hora, días en cuadritos y
  // quién lo hace; «Sin persona habitual» en rojo) con «Añadir un turno»; al final, «Archivar esta comunidad» en rojo.
  // Una comunidad nueva se rellena en la misma página: nombre, dirección, «Añadir un turno» (guarda antes la comunidad) y
  // «Guardar la comunidad». En false, la hoja de antes (v0.40.2).
  var FICHA_COMUNIDAD = true, fichaCom = null, fichaVuelve = 'clientes';
  // v0.48 (Carlos, 25 dic): «Editar» debajo de la tarjeta de datos, a la derecha; «Turnos de siempre | 4 turnos» en una línea;
  // la tarjeta de datos en el color suave de la empresa, como la de «Cambiar turno». En false, como la v0.41.
  var FICHA_EDITAR_ABAJO = true;
  function fichaOn() { return FICHA_COMUNIDAD && TRES_PESTANAS; }
  function telBonito(t) { return /^[0-9]{9}$/.test(t) ? t.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : t; }
  function abrirFicha(com) { fichaCom = com ? com.id : 'nueva'; fichaVuelve = 'clientes'; ir('comunidad'); }
  function fichaDesdeTurnos() { return pestana === 'comunidad' && fichaVuelve !== 'clientes'; }
  function personasPuesto(p) {
    var quien = {}, orden = [];
    Object.keys(p.personas || {}).sort().forEach(function (d) { if (!p.personas[d]) return; var n = nombreTra(p.personas[d]); if (!quien[n]) { quien[n] = []; orden.push(n); } quien[n].push(+d); });
    return orden.map(function (n) { return n + (orden.length > 1 ? ' (' + quien[n].map(function (d) { return DIAS_L[d - 1]; }).join(' ') + ')' : ''); }).join(' · ');
  }
  function diasCuadritos(dias) {
    return h('span', { clase: 'fc-dias', 'aria-label': textoDiasP(dias) }, DIAS_L.map(function (d, i) { return h('i', { clase: dias.indexOf(i + 1) >= 0 ? 'si' : '', texto: d }); }));
  }
  function pintarFichaCom() {
    var editar = puede('editar_cuadrante'), nueva = fichaCom === 'nueva';
    var com = nueva ? null : datos.comunidades.filter(function (c) { return String(c.id) === String(fichaCom); })[0];
    if (!nueva && !com) { anotarPantalla('clientes'); pestana = 'clientes'; pintar(); return; }
    if (nueva && !editar) { anotarPantalla('clientes'); pestana = 'clientes'; pintar(); return; }
    vista.appendChild(h('div', { clase: 'tit fc-tit' },
      h('small', {}, h('button', { type: 'button', clase: 'volver', id: 'ficha-volver', onclick: function () { ir(fichaVuelve || 'clientes'); } }, ic('izq', 15), fichaVuelve && fichaVuelve !== 'clientes' ? (fichaVuelve === 'cuadrante' ? 'Turnos' : 'Volver') : 'Comunidades')),
      h('h1', { texto: nueva ? 'Añadir una comunidad' : com.nombre }),
      !nueva && editar && !(FICHA_EDITAR_ABAJO && esPremium()) ? h('button', { type: 'button', clase: 'fc-editar', id: 'ficha-editar', onclick: function () { formCliente(com); } }, 'Editar') : null));
    var c = cuerpo(); c.classList.add('ficha-com');
    function anadirFila(alTocar) {
      return h('button', { type: 'button', clase: 'f fc-add', id: 'ficha-anadir-turno', onclick: alTocar }, h('span', { clase: 'fc-mas' }, ic('mas', 16)), 'Añadir un turno');
    }
    if (nueva) {
      var cc = camposCliente(null), irTurno = false;
      var lista = h('div', { clase: 'card lst fc-turnos' },
        h('div', { clase: 'f fc-vacio' }, h('span', { texto: 'Aún no tiene turnos. Añada los que se hacen cada semana.' })),
        anadirFila(function (ev) { irTurno = true; var f = ev.currentTarget.form; if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true })); }));
      c.appendChild(formulario(cc.nodos.concat([h('div', { clase: 'sec fc-sec' }, h('h2', { texto: 'Turnos de siempre' })), lista]), 'Guardar la comunidad', async function (fm) {
        var turno = irTurno; irTurno = false;
        var r = await cc.guardar(fm);
        if (r && r.id) fichaCom = r.id; else { anotarPantalla('clientes'); pestana = 'clientes'; }
        U.avisar('Comunidad añadida.');
        await recargar();
        if (turno && r && r.id) { var nc = datos.comunidades.filter(function (x) { return String(x.id) === String(r.id); })[0]; if (nc) formPuesto(null, nc); }
      }));
      return;
    }
    var url = U.mapa(com);
    var datosCaja = h('div', { clase: 'card lst fc-datos' },
      h('div', { clase: 'f' }, h('div', { clase: 't' }, h('small', { texto: 'Dirección' }), h('b', { clase: com.direccion ? '' : 'gris', texto: com.direccion || 'Sin dirección' })),
        url && com.direccion ? h('a', { clase: 'mapa', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Ver ' + com.nombre + ' en el mapa' }, ic('nav', 20), h('small', { texto: 'Mapa' })) : null));
    if (telComOn()) {
      var filaTel = h('div', { clase: 'f', id: 'ficha-tel' });
      var pintarTel = function () {
        var t = telCom && telCom[String(com.id)];
        filaTel.innerHTML = '';
        filaTel.appendChild(h('div', { clase: 't' }, h('small', { texto: 'Teléfono' }), h('b', { clase: t ? '' : 'gris', texto: t ? telBonito(t) : telCom ? 'Sin teléfono' : '…' })));
        if (t && WA_COMUNIDAD && tieneWhatsApp(t)) filaTel.appendChild(h('a', { clase: 'mapa wa', id: 'ficha-wa', href: 'https://wa.me/' + numeroWhatsApp(t), target: '_blank', rel: 'noopener', 'aria-label': 'Escribir por WhatsApp a ' + com.nombre }, ic('wa', 21), h('small', { texto: 'WhatsApp' })));
        if (t) filaTel.appendChild(h('a', { clase: 'mapa', id: 'ficha-llamar', href: 'tel:' + t, 'aria-label': 'Llamar a ' + com.nombre }, ic('tel', 20), h('small', { texto: 'Llamar' })));
      };
      pintarTel(); datosCaja.appendChild(filaTel); cargarTelCom().then(pintarTel);
    }
    if ((com.alias || []).length) datosCaja.appendChild(h('div', { clase: 'f' }, h('div', { clase: 't' }, h('small', { texto: 'Otros nombres' }), h('b', { texto: com.alias.join(', ') }))));
    if (!com.activo) datosCaja.appendChild(h('div', { clase: 'f' }, h('div', { clase: 't' }, h('small', { texto: 'Estado' }), h('b', { clase: 'gris', texto: 'Archivada: no sale en el cuadrante' }))));
    c.appendChild(datosCaja);
    var ps = puestosDe(com.id).filter(function (p) { return p.activo !== false; });
    var nTxt = ps.length ? ps.length + (ps.length === 1 ? ' turno' : ' turnos') : '';
    if (FICHA_EDITAR_ABAJO && esPremium()) {
      datosCaja.classList.add('fc-suave');
      if (editar) c.appendChild(h('div', { clase: 'fc-acc' }, h('button', { type: 'button', clase: 'fc-editar2', id: 'ficha-editar', onclick: function () { formCliente(com); } }, ic('lapiz', 17), 'Editar datos')));
      c.appendChild(h('div', { clase: 'sec fc-sec fc-sec2' }, h('h2', {}, 'Turnos de siempre', nTxt ? h('span', { clase: 'fc-n2' }, h('i', { clase: 'fc-barra' }), nTxt) : null)));
    } else c.appendChild(h('div', { clase: 'sec fc-sec' }, h('h2', { texto: 'Turnos de siempre' }), nTxt ? h('span', { clase: 'fc-n', texto: nTxt }) : null));
    var lista = h('div', { clase: 'card lst fc-turnos', id: 'ficha-turnos' });
    ps.forEach(function (p) {
      var txt = personasPuesto(p);
      lista.appendChild(h(editar ? 'button' : 'div', { type: editar ? 'button' : null, clase: 'f fc-turno', onclick: editar ? function () { formPuesto(p, com); } : null },
        h('div', { clase: 't' }, h('b', { texto: p.desde + RANGO + p.hasta + (p.nombre ? ' · ' + p.nombre : '') }), /^0?0:/.test(p.desde) && U.noche('2026-12-28', p.desde) ? h('small', { clase: 'noche-t', texto: 'L es la noche del domingo al lunes; M, la del lunes al martes…' }) : null, diasCuadritos(p.dias),
          h('span', { clase: txt ? '' : 'mal', texto: txt || 'Sin persona habitual' })),
        editar ? ic('der', 18) : null));
    });
    if (!ps.length) lista.appendChild(h('div', { clase: 'f fc-vacio' }, h('span', { texto: editar ? 'Aún no tiene turnos. Añada los que se hacen cada semana.' : 'Aún no tiene turnos de siempre.' })));
    if (editar) lista.appendChild(anadirFila(function () { formPuesto(null, com); }));
    c.appendChild(lista);
    c.appendChild(h('p', { clase: 'nota fc-nota', texto: 'Con estos turnos se rellena cada mes. Cambiarlos aquí no toca los meses ya preparados.' }));
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'fc-archivar' + (com.activo ? '' : ' rec'), id: 'ficha-archivar', texto: com.activo ? 'Archivar esta comunidad' : 'Recuperar esta comunidad', onclick: function () { archivarComunidad(com); } }));
  }

  // =====================================================================
  // Personas (quién hace los turnos)
  // =====================================================================
  function pintarPersonas() {
    vista.appendChild(TRES_PESTANAS ? pestanaSec('Personas', datosUno() ? 'Datos' : 'Quién hace los turnos') : h('div', { clase: 'tit' }, volver(), h('h1', { texto: 'Personas' })));
    var c = cuerpo(), editar = puede('editar_cuadrante');
    pestanasDatos(c, 'personas');
    if (!TRES_PESTANAS) c.appendChild(h('p', { clase: 'nota', texto: 'Quién hace los turnos. Solo el nombre: la app no necesita más datos.' }));
    // v0.11: las vacaciones y ausencias (la pestaña Cambios de antes) se apuntan desde aquí.
    // v0.15.1: con Novedades en la barra de abajo, sin el botón (en la sección Personas).
    if (TRES_PESTANAS && !(BARRA_SECCION && BARRA_TODAS && NOVEDADES && seccion === 'personas' && INICIO_ABAJO && !PESTANAS_ABAJO)) c.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'ir-ausencias', onclick: function () { ir(NOVEDADES ? 'novedades' : 'cambios'); } }, ic('camb', 20), NOVEDADES ? 'Novedades: vacaciones, bajas y permisos' : 'Vacaciones y ausencias'));
    if (editar) c.appendChild(h('button', { type: 'button', clase: 'btn', onclick: function () { formPersona(null); } }, ic('mas', 20), 'Añadir una persona'));
    var act = datos.trabajadores.filter(function (x) { return x.activo; }), arch = datos.trabajadores.filter(function (x) { return !x.activo; }), cajasTel = [];
    function icoTel(t, caja) { iconosTel(telefonos && telefonos[String(t.id)], t.nombre, caja); }
    function fila(t) {
      var b = h('button', { type: 'button', clase: 'f p' + (t.activo ? '' : ' apagada'), onclick: function () { if (editar) formPersona(t); } },
        h('span', { clase: 'ava', texto: U.iniciales(t.nombre) }),
        h('div', { clase: 't' }, h('b', { texto: t.nombre }), (t.alias || []).length ? h('span', { texto: 'También: ' + t.alias.join(', ') }) : null,
          !t.activo && t.baja_desde ? h('span', { texto: (t.baja_desde >= U.hoy() ? 'Trabaja hasta el ' : 'Hasta el ') + U.diaMesC(t.baja_desde) + (t.baja_desde.slice(0, 4) !== U.hoy().slice(0, 4) ? ' ' + t.baja_desde.slice(0, 4) : '') }) : null));
      if (!(WA_PERSONA && AVISAR_CONSERJE && editarTel() && t.activo)) return b;
      var caja = h('div', { clase: 'cl-tel' }); icoTel(t, caja); cajasTel.push([t, caja]);
      return h('div', { clase: 'f pf' }, b, caja);
    }
    c.appendChild(h('div', { clase: 'card lst' }, act.length ? act.map(fila) : h('div', { clase: 'f' }, h('span', { clase: 'nota', texto: 'Aún no hay nadie.' }))));
    if (arch.length) { c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Archivadas' }))); c.appendChild(h('div', { clase: 'card lst' }, arch.map(fila))); }
    if (cajasTel.length) cargarTelefonos().then(function () { cajasTel.forEach(function (x) { icoTel(x[0], x[1]); }); });
  }
  function formPersona(x) {
    if (AVISAR_CONSERJE && editarTel() && telefonos == null) { cargarTelefonos().then(function () { formPersona(x); }); return; }
    var telAntes = x && telefonos ? (telefonos[String(x.id)] || '') : '';
    var archivar = x ? h('button', { type: 'button', clase: 'btn ' + (x.activo ? 'peligro' : 'sec'), texto: x.activo ? 'Archivar' : 'Recuperar', onclick: async function () {
      if (x.activo && PREGUNTAS_HOJA) { hojaArchivar(x, true); return; }
      if (x.activo && !(await preguntar({ titulo: '¿Archivar a ' + x.nombre + '?', texto: 'Deja de salir en el cuadrante. No se borra nada.', si: 'Archivar', peligro: true }, 'Al archivarla deja de salir en el cuadrante. No se borra nada. ¿Archivar?'))) return;
      try { await B.llamar('guardar_trabajador_turnos', { p: { id: x.id, nombre: x.nombre, alias: x.alias, activo: !x.activo } }); await hecho(x.activo ? 'Archivada.' : 'Recuperada.'); }
      catch (e) { alert(B.mensaje(e)); }
    } }) : null;
    U.abrirHoja(x ? x.nombre : 'Añadir una persona', formulario([
      campo('Nombre y apellido', entrada('nombre', x ? x.nombre : '', 'text', { maxlength: 80 })),
      campo('Apodos (opcional)', entrada('alias', x ? (x.alias || []).join(', ') : '', 'text', { maxlength: 300 }), 'Separados por comas. Ej.: Manolo, Lolita.'),
      AVISAR_CONSERJE && editarTel() ? campo('Teléfono (opcional)', entrada('telefono', telAntes, 'tel', { maxlength: 25, inputmode: 'tel' }), 'Para llamarle o escribirle por WhatsApp antes de cambiarle un turno. Solo lo ven el dueño y Administración.') : null
    ], x ? 'Guardar' : 'Añadir', async function (fm) {
      if (AVISAR_CONSERJE && editarTel()) exigirTel(valor(fm, 'telefono'));   // v0.83: antes creaba a la persona y luego fallaba
      var r = await B.llamar('guardar_trabajador_turnos', { p: { id: x ? x.id : null, nombre: valor(fm, 'nombre'), alias: valor(fm, 'alias') } });
      if (AVISAR_CONSERJE && editarTel() && valor(fm, 'telefono') !== telAntes && r && r.id) {
        var rt = await B.llamar('guardar_telefono_turnos', { p_trabajador: r.id, p_telefono: valor(fm, 'telefono') });
        telefonos = telefonos || {}; if (rt && rt.telefono) telefonos[String(r.id)] = rt.telefono; else delete telefonos[String(r.id)];
      }
      await hecho('Guardado.');
    }, archivar));
  }

  // =====================================================================
  // Equipo: quién entra en la app y qué puede hacer
  // =====================================================================
  function descripcionRol(perm, esDueno) {
    if (esDueno) return 'Todo, también el equipo';
    perm = perm || [];
    var tiene = function (p) { return perm.indexOf(p) >= 0; };
    if (tiene('gestionar_equipo') && tiene('editar_cuadrante')) return 'Todo, también el equipo';
    if (tiene('editar_cuadrante')) return 'Todo menos el equipo';
    if (tiene('gestionar_equipo')) return 'Gestiona el equipo';
    if (tiene('preguntar')) return 'Pregunta por todos';
    if (tiene('ver_cuadrante')) return 'Ve el cuadrante';
    if (tiene('mis_turnos')) return 'Solo ve sus turnos';
    if (tiene('tareas')) return 'Solo ve sus tareas';
    return 'Sin permisos';
  }
  // v0.65 (fallo: «Su equipo» enseñaba «ventaswxht+administracion»): al dar acceso sin nombre, la base guardaba el trozo del
  // correo. Si el nombre es ese trozo: el de su persona del cuadrante, o «Sin nombre» (con el correo debajo). En Equipo se le
  // pone nombre (nombre_miembro_turnos). En false, como antes.
  var NOMBRE_MIEMBRO = true;
  function nombresEquipo(eq) {
    if (!NOMBRE_MIEMBRO || !eq || !eq.miembros) return eq;
    eq.miembros.forEach(function (m) {
      var trozo = String(m.email || '').split('@')[0].toLowerCase();
      if (m.nombre && String(m.nombre).trim().toLowerCase() !== trozo) return;
      var t = m.trabajador_id && datos && datos.trabajadores ? porId(datos.trabajadores, m.trabajador_id) : null;
      if (t) { m.nombre = t.nombre; return; }
      m.sinNombre = true; m.nombre = 'Sin nombre';
    });
    return eq;
  }
  async function pintarEquipo() {
    var sub = veCuadrante() ? volver() : h('small');
    vista.appendChild(h('div', { clase: 'tit' }, sub, h('h1', { texto: 'Equipo' })));
    var c = cuerpo();
    c.appendChild(h('p', { clase: 'cargando', texto: 'Cargando…' }));
    var eq;
    try { eq = nombresEquipo(await B.llamar('equipo_turnos')); } catch (e) { c.innerHTML = ''; c.appendChild(h('p', { clase: 'error', texto: B.mensaje(e) })); return; }
    if (pestana !== 'equipo') return;
    c.innerHTML = '';
    var roles = eq.roles, activos = eq.miembros.filter(function (m) { return m.activo; }).length;
    sub.appendChild(document.createTextNode((veCuadrante() ? ' · ' : '') + activos + (activos === 1 ? ' persona con acceso' : ' personas con acceso')));
    function rolDe(id) { return porId(roles, id); }
    c.appendChild(h('button', { type: 'button', clase: 'btn', id: 'dar-acceso', onclick: function () { formDarAcceso(roles); } }, ic('mas', 20), 'Dar acceso a una persona'));
    c.appendChild(h('div', { clase: 'card lst', id: 'miembros' }, eq.miembros.map(function (m) {
      var r = rolDe(m.rol_id);
      var nombreRol = m.es_dueno ? 'Dueño' : r ? r.nombre : 'Sin rol';
      var cl = !m.activo ? 'mal' : m.es_dueno ? 'm' : r && r.permisos.length === 1 && r.permisos[0] === 'mis_turnos' ? 'ok' : 'g';
      var tr = m.trabajador_id && porId(datos.trabajadores, m.trabajador_id), ida = tr && !tr.activo && tr.baja_desde && tr.baja_desde < U.hoy() && r && r.permisos.length === 1 && r.permisos[0] === 'mis_turnos';
      var desc = !m.activo ? 'Sin acceso · ' + m.email : ida ? 'Archivada en Personas: ya no entra' : descripcionRol(r && r.permisos, m.es_dueno) + (m.trabajador_id && datos.trabajadores.length && nombreTra(m.trabajador_id) !== m.nombre ? ' · es ' + nombreTra(m.trabajador_id) : '');
      var fila = h('button', { type: 'button', clase: 'f p' + (m.activo ? '' : ' apagada'), onclick: function () { if (!m.es_dueno && !m.yo) formMiembro(m, roles); else U.avisar(m.yo ? 'Es su cuenta.' : 'El dueño puede todo.'); } },
        h('span', { clase: 'ava', texto: m.sinNombre ? String(m.email || '?').charAt(0).toUpperCase() : U.iniciales(m.nombre) }),
        h('div', { clase: 't' }, h('b', { clase: m.sinNombre ? 'sin-nombre' : '', texto: m.nombre + (m.yo ? ' (usted)' : '') }), h('span', { texto: m.sinNombre && m.activo ? m.email + ' · ' + desc : desc })),
        h('span', { clase: 'pill ' + cl, texto: m.activo ? nombreRol : 'Sin acceso' }));
      // v0.98: a quién le falta entrar. La base dice «entro»; si no lo dice (base de antes), no se enseña nada.
      if (!INVITAR_WA || m.entro !== false || !m.activo || m.es_dueno || m.yo || ida) return fila;
      var bt = h('button', { type: 'button', clase: 'eq-otra', 'data-otra': m.id, onclick: async function () {
        bt.disabled = true;
        try { await invitar(await mandarAcceso(m.email), { titulo: 'Volver a enviar el enlace', nombre: m.sinNombre ? '' : pilaNom(m.nombre), persona: m.trabajador_id, soloSuyos: soloSuyos(r) }); }
        finally { bt.disabled = false; }
      } }, ic('wa', 19), 'Volver a enviar');
      return h('div', { clase: 'eq-falta' }, fila, h('div', { clase: 'eq-pend' }, h('span', { texto: 'Aún no ha entrado' }), bt));
    })));
    if (PERSONAS_EMPRESA && eq.personas && eq.personas.length) {
      c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Personas de su empresa' })));
      c.appendChild(h('p', { clase: 'nota', style: 'padding:0 4px 10px', texto: 'Ya tienen cuenta por otra app de la empresa. Entrarán en Turnos con la misma.' }));
      c.appendChild(h('div', { clase: 'card lst', id: 'de-la-empresa' }, eq.personas.map(function (x) {
        return h('div', { clase: 'f p de-emp' }, h('span', { clase: 'ava', texto: U.iniciales(x.nombre) }),
          h('div', { clase: 't' }, h('b', { texto: x.nombre }), h('span', { texto: 'Sin acceso · ' + x.email })),
          h('button', { type: 'button', clase: 'de-emp-b', 'aria-label': 'Dar acceso a ' + x.nombre, onclick: function () { formDarAcceso(roles, x, eq.miembros); } }, 'Dar acceso'));
      })));
    }
    // Enlace de la app para el equipo
    var slug = yo.empresa && yo.empresa.slug;
    if (slug) {
      var url = location.origin + '/?e=' + slug;
      c.appendChild(h('div', { clase: 'card', style: 'padding:14px 16px' },
        h('b', { style: 'display:block;font-size:16px', texto: 'Enlace de la app' }),
        h('p', { clase: 'nota', style: 'padding:4px 0 10px;word-break:break-all', texto: url }),
        h('button', { type: 'button', clase: 'btn suave', onclick: function () { copiar(url); } }, ic('copiar', 18), 'Copiar el enlace')));
    }
    c.appendChild(h('div', { clase: 'sec' }, h('h2', { texto: 'Roles' })));
    c.appendChild(h('div', { clase: 'card lst' }, roles.map(function (r) {
      return h('button', { type: 'button', clase: 'f' + (r.activo ? '' : ' apagada'), onclick: function () { formRol(r, eq.permisos); } },
        h('div', { clase: 't' }, h('b', { texto: r.nombre }), h('span', { texto: r.permisos.length ? r.permisos.map(function (p) { return PERMISOS[p] || p; }).join(' · ') : 'Sin permisos' })),
        ic('der', 18));
    })));
    c.appendChild(h('button', { type: 'button', clase: 'btn sec', onclick: function () { formRol(null, eq.permisos); } }, ic('mas', 20), 'Crear un rol'));
  }
  function copiar(t) {
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { U.avisar('Enlace copiado.'); }, function () { U.avisar(t); });
    else U.avisar(t);
  }

  // Lista de roles como opciones grandes (radio).
  function eligeRol(roles, actual, alCambiar) {
    var caja = h('div', { clase: 'opciones' });
    var sel = actual;
    function pintarR() {
      caja.innerHTML = '';
      roles.filter(function (r) { return r.activo; }).forEach(function (r) {
        caja.appendChild(h('button', { type: 'button', clase: 'opcion' + (String(r.id) === String(sel) ? ' on' : ''), 'aria-pressed': String(String(r.id) === String(sel)),
          onclick: function () { sel = r.id; pintarR(); alCambiar(r); } }, h('div', {}, h('b', { texto: r.nombre }), h('span', { texto: descripcionRol(r.permisos) })), h('i', { clase: 'r' })));
      });
    }
    pintarR();
    return { caja: caja, valor: function () { return sel; } };
  }
  function opcionesPersonas(libreDe) {
    return datos.trabajadores.filter(function (t) { return t.activo || String(t.id) === String(libreDe); }).map(function (t) { return [t.id, t.nombre]; });
  }
  // Da el acceso y manda el correo para la contraseña; devuelve lo que hay que decir.
  // El correo para poner la contraseña, al enlace de la empresa. Devuelve el motivo si no salió.
  async function correoContrasena(email) {
    var slug = yo.empresa && yo.empresa.slug;
    var envio = await B.cliente.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' + (slug ? '?e=' + slug : '') }).catch(function (e) { return { error: e }; });
    return envio.error ? B.mensaje(envio.error) : '';
  }
  // v0.98 (Carlos, 2 ene: «que sea bien fácil para todo el mundo… enviar un mensaje al WhatsApp: hola, bienvenido a nuestra app… entra
  // con Google»): al dar acceso, el mensaje de bienvenida ya escrito para enviarlo por WhatsApp. Con un Gmail se entra con Google y no
  // se manda el correo de la contraseña (dos mensajes confunden); con otro correo sí, y el mensaje lo explica. En Equipo, «Aún no ha
  // entrado» y «Volver a enviar». El enlace no lleva ninguna clave: solo entra ese correo. En false, como la v0.97.
  var INVITAR_WA = true;
  // v0.99 (bases v30, «apps que se suman»; Carlos, 2 ene: «haz entonces las apps que suman»): en Equipo, «Personas de su empresa»: quien
  // ya tiene cuenta por otra app de la empresa y aún no entra en Turnos. Con darle acceso basta: entra con su cuenta de siempre, sin
  // correo de contraseña. Solo sale si hay alguien. En false, como la v0.98.
  var PERSONAS_EMPRESA = true;
  // Un Gmail de verdad: los que llevan «+» no los conoce Google (entran con contraseña).
  function esGmail(email) { return /^[^@+]+@(gmail|googlemail)\.com$/.test(email); }
  // Devuelve { email, google, fallo }: cómo entrará y, si tocaba el correo de la contraseña, por qué no salió.
  async function mandarAcceso(email, ya) {
    var google = esGmail(email) && await B.hayGoogle();
    if (ya) return { email: email, google: google, fallo: '', ya: true };
    return { email: email, google: google, fallo: google ? '' : await correoContrasena(email) };
  }
  function textoInvitar(a, nombre, soloSuyos) {
    var empresa = (yo.marca && yo.marca.nombre) || (yo.empresa && yo.empresa.nombre) || 'su empresa', slug = yo.empresa && yo.empresa.slug;
    var url = location.origin + '/' + (slug ? '?e=' + slug : '');
    return 'Hola' + (nombre ? ', ' + nombre : '') + '. Le damos la bienvenida a la app de ' + empresa + '. Aquí verá ' + (soloSuyos ? 'sus turnos' : 'los turnos') + '.\n\n' +
      (a.google ? '1. Abra este enlace: ' + url + '\n2. Toque «Acceder con Google».\n3. Elija su cuenta ' + a.email + '.\n\n¡Y listo!'
        : a.ya ? '1. Abra este enlace: ' + url + '\n2. Entre con su correo ' + a.email + ' y la contraseña que ya usa en las otras apps de la empresa.\n\n¡Y listo!'
        : '1. Mire su correo ' + a.email + ' (también en spam): le ha llegado uno que se llama «Cambia tu contraseña».\n2. Toque el botón y ponga la contraseña que quiera.\n\n¡Y listo! Después, entre siempre por aquí: ' + url);
  }
  // a: lo de mandarAcceso. q: { titulo, nombre, persona, soloSuyos }. Sin teléfono, WhatsApp deja elegir el contacto.
  async function invitar(a, q) {
    var tels = telefonos || await cargarTelefonos(), tel = q.persona && tels[String(q.persona)];
    if (tel && !tieneWhatsApp(tel)) tel = null;
    var msj = textoInvitar(a, q.nombre, q.soloSuyos);
    return U.preguntar({ titulo: q.titulo, mensaje: msj, aviso: a.fallo ? 'El correo no salió (' + a.fallo + '). Al entrar, puede usar «He olvidado mi contraseña».' : null, no: 'Ahora no',
      opciones: [{ v: 'invitar', ico: 'wa', t: 'Enviar por WhatsApp', s: tel ? 'Se abre su chat con este mensaje escrito' : 'Elija usted el contacto: no tiene apuntado su WhatsApp',
        href: 'https://wa.me/' + (tel ? numeroWhatsApp(tel) : '') + '?text=' + encodeURIComponent(msj) }] });
  }
  function pilaNom(n) { return String(n || '').trim().split(/\s+/)[0]; }
  function soloSuyos(r) { return !!r && r.permisos.indexOf('mis_turnos') >= 0 && r.permisos.indexOf('preguntar') < 0 && r.permisos.indexOf('ver_cuadrante') < 0; }
  async function darAccesoA(correo, rol, persona, nombre) {
    var email = B.limpiarCorreo(correo);
    var hecho = await B.llamar('dar_acceso_turnos', { p: { email: email, rol_id: rol, trabajador_id: persona || null, nombre: persona ? null : nombre || null } });
    if (INVITAR_WA) return await mandarAcceso(email, !!(hecho && hecho.ya));
    if (hecho && hecho.ya) return 'Acceso creado. Entra con su cuenta de siempre.';
    var fallo = await correoContrasena(email);
    return fallo ? 'Acceso creado, pero el correo no salió (' + fallo + '). Puede usar «He olvidado mi contraseña» al entrar.'
      : 'Acceso creado. Le hemos enviado el correo para poner su contraseña.';
  }
  function igualNombre(a, b) { function n(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); } return !!n(a) && n(a) === n(b); }
  // ya (v0.99): { nombre, email } de alguien con cuenta en la empresa; su correo no se cambia y, si se llama igual que alguien del
  // cuadrante sin cuenta, sale ya elegido.
  function formDarAcceso(roles, ya, miembros) {
    var porDefecto = roles.filter(function (r) { return r.activo && r.permisos.length === 1 && r.permisos[0] === 'mis_turnos'; })[0] || roles.filter(function (r) { return r.activo; })[0];
    var rolActual = porDefecto;
    var persona = selector('persona', [['', '— Elija la persona —']].concat(opcionesPersonas()));
    var cajaPersona = campo('¿Quién es en el cuadrante?', persona);
    var nombre = entrada('nombre', ya ? ya.nombre : '', 'text', { maxlength: 60, placeholder: 'Nombre y apellido' });
    var mismos = ya ? datos.trabajadores.filter(function (t) { return t.activo && igualNombre(t.nombre, ya.nombre) && !(miembros || []).some(function (m) { return String(m.trabajador_id) === String(t.id); }); }) : [];
    if (mismos.length === 1) persona.value = String(mismos[0].id);
    var cajaNombre = campo('Su nombre', nombre);
    // v0.98: si no tiene el teléfono apuntado, se pide aquí para enviarle el enlace.
    var telIn = entrada('telefono', '', 'tel', { maxlength: 25, inputmode: 'tel' }), cajaTel = campo('Su WhatsApp (opcional)', telIn, 'Para enviarle el enlace de la app. Se apunta en su ficha.');
    function pideTel() { return INVITAR_WA && AVISAR_CONSERJE && editarTel() && telefonos && persona.value && !telefonos[String(persona.value)]; }
    function ajustar() {
      cajaTel.hidden = !pideTel();
      var necesita = rolActual && rolActual.permisos.indexOf('mis_turnos') >= 0;
      persona.options[0].textContent = necesita ? '— Elija la persona —' : '— Nadie (no hace turnos) —';
      cajaNombre.hidden = !!persona.value || !!ya;
    }
    persona.addEventListener('change', ajustar);
    var r = eligeRol(roles, rolActual && rolActual.id, function (x) { rolActual = x; ajustar(); });
    var empresa = (yo.marca && yo.marca.nombre) || (yo.empresa && yo.empresa.nombre) || 'su empresa';
    var correo = entrada('correo', '', 'email', { inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', placeholder: 'nombre@correo.es' });
    if (ya) { correo.value = ya.email; correo.readOnly = true; }
    ajustar();
    U.abrirHoja(ya ? 'Dar acceso a ' + (pilaNom(ya.nombre) || 'esta persona') : 'Dar acceso', formulario([
      h('div', { clase: 'campo' }, h('span', { texto: '¿Qué puede hacer?' }), r.caja),
      cajaPersona, cajaNombre,
      campo('Su correo', correo, ya ? 'Entra con su cuenta de siempre, la de las otras apps de la empresa.' : INVITAR_WA ? 'Mejor su Gmail: entra con Google, sin contraseña.' : 'Le llegará un correo de ' + empresa + ' para poner su contraseña.'),
      cajaTel
    ], 'Dar acceso', async function (fm) {
      var quien = persona.value, tel = pideTel() ? telIn.value.trim() : '', nom = quien ? nombreTra(quien) : nombre.value.trim();
      if (tel) exigirTel(tel);
      var txt = await darAccesoA(correo.value, r.valor(), quien, nombre.value.trim());
      if (tel) { try { var rt = await B.llamar('guardar_telefono_turnos', { p_trabajador: Number(quien), p_telefono: tel }); if (rt && rt.telefono) telefonos[String(quien)] = rt.telefono; } catch (e) { /* el acceso ya está dado: elige el contacto en WhatsApp */ } }
      U.cerrarHoja(); if (!INVITAR_WA) U.avisar(txt);
      pintar();
      if (INVITAR_WA) await invitar(txt, { titulo: (pilaNom(nom) || 'Esa persona') + ' ya tiene acceso', nombre: pilaNom(nom), persona: quien, soloSuyos: soloSuyos(porId(roles, r.valor())) });
    }));
    if (INVITAR_WA && !telefonos) cargarTelefonos().then(ajustar);
  }
  function formMiembro(m, roles) {
    var rolActual = porId(roles, m.rol_id);
    var persona = selector('persona', [['', '— Nadie (no hace turnos) —']].concat(opcionesPersonas(m.trabajador_id)), m.trabajador_id || '');
    var r = eligeRol(roles, m.rol_id, function (x) { rolActual = x; });
    var activo = h('input', { type: 'checkbox', name: 'activo' }); activo.checked = m.activo;
    var antesNom = m.sinNombre ? '' : m.nombre;
    var nomIn = NOMBRE_MIEMBRO ? entrada('nombre_miembro', antesNom, 'text', { maxlength: 60, placeholder: 'Nombre y apellido' }) : null;
    // v0.95: el correo se puede corregir (mal escrito, o porque ha cambiado). El acceso pasa entero al correo nuevo.
    var correo = entrada('correo', m.email, 'email', { inputmode: 'email', autocapitalize: 'none', spellcheck: 'false' });
    U.abrirHoja(m.sinNombre ? m.email : m.nombre, formulario([
      nomIn ? campo('Su nombre', nomIn) : null,
      h('div', { clase: 'campo' }, h('span', { texto: '¿Qué puede hacer?' }), r.caja),
      campo('¿Quién es en el cuadrante?', persona),
      campo('Su correo', correo, 'Si lo cambia, entrará con el nuevo y dejará de entrar con el de antes.'),
      h('label', { clase: 'opcion', style: 'margin-top:16px' }, h('div', {}, h('b', { texto: 'Puede entrar' }), h('span', { texto: 'Si lo quita, no podrá entrar. No se borra nada.' })), activo)
    ], 'Guardar', async function () {
      if (nomIn && nomIn.value.trim() && nomIn.value.trim() !== antesNom) await B.llamar('nombre_miembro_turnos', { p_id: m.id, p_nombre: nomIn.value.trim() });
      await B.llamar('guardar_miembro_turnos', { p: { id: m.id, rol_id: r.valor(), trabajador_id: persona.value || null, activo: activo.checked } });
      var nuevo = B.limpiarCorreo(correo.value), txt = 'Guardado.';
      if (nuevo && nuevo !== String(m.email).toLowerCase()) {
        await B.llamar('corregir_correo_turnos', { p_id: m.id, p_email: nuevo });
        if (activo.checked && INVITAR_WA) {
          var ac = await mandarAcceso(nuevo), nom = nomIn && nomIn.value.trim() || antesNom;
          U.cerrarHoja(); pintar();
          await invitar(ac, { titulo: 'Correo cambiado', nombre: pilaNom(nom), persona: persona.value, soloSuyos: soloSuyos(porId(roles, r.valor())) });
          return;
        }
        if (activo.checked) {
          var fallo = await correoContrasena(nuevo);
          txt = fallo ? 'Correo cambiado, pero el mensaje no salió (' + fallo + '). Puede usar «He olvidado mi contraseña» al entrar.' : 'Correo cambiado. Le hemos enviado el mensaje para poner su contraseña.';
        } else txt = 'Correo cambiado.';
      }
      U.cerrarHoja(); U.avisar(txt); pintar();
    }));
    void rolActual;
  }
  function formRol(r, permisos) {
    var marcas = (permisos || Object.keys(PERMISOS)).map(function (p) {
      var c = h('input', { type: 'checkbox', name: 'permiso', value: p }); c.checked = !!r && r.permisos.indexOf(p) >= 0;
      return h('label', { clase: 'opcion' }, h('div', {}, h('b', { texto: PERMISOS[p] || p })), c);
    });
    var activo = h('input', { type: 'checkbox', name: 'rol_activo' }); activo.checked = !r || r.activo;
    U.abrirHoja(r ? 'Rol: ' + r.nombre : 'Crear un rol', formulario([
      campo('Nombre del rol', entrada('nombre', r ? r.nombre : '', 'text', { maxlength: 40 })),
      h('div', { clase: 'campo' }, h('span', { texto: 'Qué puede hacer' }), h('div', { clase: 'opciones' }, marcas)),
      r ? h('label', { clase: 'opcion', style: 'margin-top:16px' }, h('div', {}, h('b', { texto: 'Rol en uso' }), h('span', { texto: 'Si lo apaga, quien lo tenga no podrá hacer nada.' })), activo) : null
    ], r ? 'Guardar' : 'Crear', async function (fm) {
      var ps = Array.prototype.filter.call(fm.querySelectorAll('input[name="permiso"]'), function (c) { return c.checked; }).map(function (c) { return c.value; });
      await B.llamar('guardar_rol_turnos', { p: { id: r ? r.id : null, nombre: valor(fm, 'nombre'), permisos: ps, activo: activo.checked } });
      U.cerrarHoja(); U.avisar('Rol guardado.'); pintar();
    }));
  }

  // =====================================================================
  // Aspecto de la app (solo el dueño)
  // =====================================================================
  function pintarAspecto() {
    vista.appendChild(h('div', { clase: 'tit' }, volver(), h('h1', { texto: 'Aspecto' })));
    var c = cuerpo();
    var m = Object.assign({}, yo.marca || {});
    var empresa = yo.empresa.nombre;
    var color = M.valido(m.color) ? m.color.toUpperCase() : M.AZUL;
    var avatar = h('div', { clase: 'logo', 'aria-hidden': 'true' }), titulo = h('b');
    var aviso = h('p', { clase: 'nota', hidden: true, texto: 'Es un color claro: los botones usarán el azul de Turnos para que se lean bien.' });
    var nombre = entrada('nombre', m.nombre && m.nombre !== empresa ? m.nombre : '', 'text', { maxlength: 40, placeholder: empresa });
    var logoVisto = m.logo || null;   // v0.69: el guardado o el que acaba de elegir
    var libre = h('input', { type: 'color', name: 'color_libre', 'aria-label': 'Otro color', title: 'Otro color' }); libre.value = color;
    var colores = h('div', { clase: 'colores' });
    function vistaPrevia() {
      M.aplicar({ nombre: nombre.value.trim() || empresa, color: color, logo: logoVisto }, { avatar: avatar, titulo: titulo });
      ctx.ponerMarca(yo.marca);   // la cabecera sigue con lo guardado hasta guardar
      aviso.hidden = M.contrasteBlanco(color) >= 4.5;
      Array.prototype.forEach.call(colores.children, function (b) { if (b.dataset.c) { b.classList.toggle('si', b.dataset.c === color); b.setAttribute('aria-pressed', String(b.dataset.c === color)); } });
    }
    COLORES.forEach(function (x) {
      colores.appendChild(h('button', { type: 'button', 'data-c': x[0], 'aria-label': x[1], title: x[1], style: 'background:' + x[0], onclick: function () { color = x[0]; libre.value = x[0]; vistaPrevia(); } }));
    });
    colores.appendChild(libre);
    libre.addEventListener('input', function () { color = libre.value.toUpperCase(); vistaPrevia(); });
    nombre.addEventListener('input', vistaPrevia);
    var err = h('p', { clase: 'error', hidden: true });
    var boton = h('button', { type: 'submit', clase: 'btn', texto: 'Guardar nombre y color' });
    var f = h('form', { novalidate: true }, err,
      campo('Nombre en la app', nombre, 'Sale arriba en la app. Si lo deja vacío: ' + empresa + '.'),
      h('div', { clase: 'campo' }, h('span', { texto: 'Color' }), colores), aviso, h('div', { style: 'height:16px' }), boton);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); err.hidden = true; boton.disabled = true; f.setAttribute('data-guardando', '');
      try {
        yo.marca = await B.llamar('guardar_marca_turnos', { p: { nombre: nombre.value.trim(), color: color } });
        ctx.ponerMarca(yo.marca); U.avisar('Aspecto guardado. Su equipo lo verá al abrir la app.'); U.vigilar(f);
      } catch (e) { err.textContent = B.mensaje(e); err.hidden = false; }
      boton.disabled = false; f.removeAttribute('data-guardando');
    });
    c.appendChild(h('div', { clase: 'card vista-previa' }, avatar, h('div', { clase: 'q' }, titulo, h('span', { texto: 'Así la verá su equipo' }))));
    // v0.69 (bases v24; Carlos, 27 dic: «Sí, hazlo del logo»): el dueño elige su logo entre las fotos del móvil.
    // Se guarda aparte del nombre y el color, que se quedan como estén escritos.
    c.appendChild(h('div', { clase: 'card', style: 'padding:14px 16px 16px' }, h('h2', { clase: 'logo-tit', texto: 'Su logo' }),
      window.TurnosLogo.bloque({ h: h, btn: 'btn', sec: 'btn sec', actual: m.logo || null,
        ver: function (u) { logoVisto = u; vistaPrevia(); },
        poner: async function (u) {
          yo.marca = await B.llamar('guardar_logo_turnos', { p_logo: u });
          M.releerIcono(); ctx.ponerMarca(yo.marca); return yo.marca;
        },
        preguntar: function () { return preguntar({ titulo: '¿Quitar el logo?', texto: 'Volverá a salir la inicial de su empresa.', si: 'Quitar', peligro: true }, '¿Quitar el logo? Volverá a salir la inicial.'); },
        avisar: function (t) { U.avisar(t + ' Su equipo lo verá al abrir la app.'); } })));
    c.appendChild(h('div', { clase: 'card', style: 'padding:4px 16px 18px' }, f));
    vistaPrevia(); U.vigilar(f);
  }

  // =====================================================================
  // v0.18 · Icono de la app (solo el dueño). Carlos, 19 dic: «haz en ajuste la opción de subir el ícono».
  // Elige una foto o su logo; la app la encaja (sin recortar) en un cuadrado blanco de 512 px, la sube a la
  // Edge Function «archivos-turnos» (como en SueloPro) y guarda la dirección (guardar_icono_turnos).
  // El manifiesto de la empresa (v0.17) ya la usa. «Quitar» vuelve al icono de Turnos. En false, no sale.
  // =====================================================================
  var ICONO_SUBIR = true;
  var ICONO_T = 'icons/icono-512.png';

  // Encaja la imagen en un cuadrado de 512 px con fondo blanco y un margen, sin recortarla. Devuelve un PNG.
  function prepararIcono(archivo) {
    return new Promise(function (bien, mal) {
      var url = URL.createObjectURL(archivo), img = new Image();
      img.onload = function () {
        try {
          var L = 512, margen = 44, cv = document.createElement('canvas'); cv.width = L; cv.height = L;
          var g = cv.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, L, L);
          var e = Math.min((L - 2 * margen) / img.naturalWidth, (L - 2 * margen) / img.naturalHeight);
          var w = Math.round(img.naturalWidth * e), hh = Math.round(img.naturalHeight * e);
          g.imageSmoothingQuality = 'high';
          g.drawImage(img, Math.round((L - w) / 2), Math.round((L - hh) / 2), w, hh);
          URL.revokeObjectURL(url);
          cv.toBlob(function (b) { b ? bien(b) : mal(new Error('IMAGEN')); }, 'image/png');
        } catch (x) { URL.revokeObjectURL(url); mal(new Error('IMAGEN')); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('IMAGEN')); };
      img.src = url;
    });
  }
  async function subirIcono(blob) {
    var s = await B.cliente.auth.getSession(), t = s && s.data && s.data.session && s.data.session.access_token;
    if (!t) throw new Error('SESION_CADUCADA');
    var r = await fetch(B.url + '/functions/v1/archivos-turnos', { method: 'POST', body: blob,
      headers: { apikey: B.clave, Authorization: 'Bearer ' + t, 'x-tipo': 'icono', 'Content-Type': 'image/png' } });
    var j = {}; try { j = await r.json(); } catch (x) { /* sin JSON */ }
    if (!r.ok || !j.url) throw new Error(j.codigo || 'ERROR_SERVIDOR');
    return j.url;
  }

  function pintarIcono() {
    vista.appendChild(h('div', { clase: 'tit' }, volver(), h('h1', { texto: 'Icono de la app' })));
    var c = cuerpo();
    var nombreApp = (yo.marca && yo.marca.nombre) || yo.empresa.nombre;
    var actual = null, nuevo = null, nuevoUrl = null;
    var suLogo = window.TurnosLogo.deIcono(yo.marca && yo.marca.logo);   // v0.69: sin icono propio, sale su logo
    var img = h('img', { alt: 'Icono de la app', id: 'icono-img', src: ICONO_T });
    var movil = h('div', { clase: 'ico-movil' }, h('div', { clase: 'ico-app' }, img), h('span', { clase: 'ico-nom', texto: nombreApp }));
    var estado = h('p', { clase: 'ico-estado', id: 'icono-estado' });
    var err = h('p', { clase: 'error', hidden: true, id: 'icono-error' });
    var archivo = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/*', id: 'icono-archivo', hidden: true });
    var elegir = h('button', { type: 'button', clase: 'btn', id: 'icono-elegir', texto: 'Elegir una imagen' });
    var guardar = h('button', { type: 'button', clase: 'btn', id: 'icono-guardar', texto: 'Guardar este icono', hidden: true });
    var cancelar = h('button', { type: 'button', clase: 'btn sec', id: 'icono-cancelar', texto: 'Cancelar', hidden: true });
    var quitar = h('button', { type: 'button', clase: 'btn sec', id: 'icono-quitar', texto: 'Quitar el icono', hidden: true });
    function mostrar() {
      img.src = nuevoUrl || actual || suLogo || ICONO_T;
      estado.textContent = nuevo ? 'Así quedará. Si le gusta, pulse «Guardar este icono».'
        : actual ? 'Este es el icono de su app.' : suLogo ? 'Ahora sale su logo. Si quiere otro dibujo, elija una imagen.' : 'Ahora sale la «T» de Turnos.';
      elegir.hidden = !!nuevo; elegir.textContent = actual ? 'Cambiar la imagen' : 'Elegir una imagen';
      guardar.hidden = cancelar.hidden = !nuevo;
      quitar.hidden = !!nuevo || !actual;
    }
    archivo.addEventListener('cancel', function () { if (!nuevo) img.removeAttribute('data-a-medias'); });
    function soltar() { img.removeAttribute('data-a-medias'); if (nuevoUrl) URL.revokeObjectURL(nuevoUrl); nuevo = null; nuevoUrl = null; }
    elegir.addEventListener('click', function () { err.hidden = true; archivo.value = ''; img.setAttribute('data-a-medias', ''); archivo.click(); });   // v0.69: la app no se recarga sola mientras elige
    archivo.addEventListener('change', async function () {
      var f = archivo.files && archivo.files[0]; if (!f) return;
      err.hidden = true;
      try { soltar(); nuevo = await prepararIcono(f); img.setAttribute('data-a-medias', ''); nuevoUrl = URL.createObjectURL(nuevo); }
      catch (x) { soltar(); err.textContent = 'Esa imagen no se puede abrir. Pruebe con otra (una foto o un PNG).'; err.hidden = false; }
      mostrar();
    });
    cancelar.addEventListener('click', function () { soltar(); err.hidden = true; mostrar(); });
    guardar.addEventListener('click', async function () {
      err.hidden = true; guardar.disabled = cancelar.disabled = true; guardar.textContent = 'Guardando…';
      try {
        var url = await subirIcono(nuevo);
        actual = (await B.llamar('guardar_icono_turnos', { p_icono: url })).icono; window.TurnosMarca.ponerIconoIphone(actual);
        soltar(); U.avisar('Icono guardado. Lo verá quien instale la app; en los móviles que ya la tienen, Chrome lo cambia solo en unos días.');
      } catch (x) { err.textContent = B.mensaje(x); err.hidden = false; }
      guardar.disabled = cancelar.disabled = false; guardar.textContent = 'Guardar este icono';
      mostrar();
    });
    quitar.addEventListener('click', async function () {
      if (!(await preguntar({ titulo: '¿Quitar el icono?', texto: suLogo ? 'Volverá a salir su logo.' : 'Volverá a salir la «T» de Turnos.', si: 'Quitar', peligro: true }, '¿Quitar el icono?'))) return;
      err.hidden = true; quitar.disabled = true;
      try { actual = (await B.llamar('guardar_icono_turnos', { p_icono: null })).icono; window.TurnosMarca.ponerIconoIphone(suLogo); U.avisar('Icono quitado.'); }
      catch (x) { err.textContent = B.mensaje(x); err.hidden = false; }
      quitar.disabled = false; mostrar();
    });
    c.appendChild(h('div', { clase: 'card ico-card' }, movil, estado));
    c.appendChild(h('div', { clase: 'card', style: 'padding:14px 16px 16px' }, err, archivo,
      h('p', { clase: 'nota', texto: 'Es el dibujo que sale en la pantalla del móvil cuando se instala la app. Elija su logo o una foto: la app la encaja en un cuadrado blanco, sin recortarla.' }),
      h('div', { clase: 'ico-botones' }, elegir, guardar, cancelar, quitar)));
    estado.textContent = 'Cargando…';
    B.llamar('icono_turnos').then(function (r) { actual = (r && r.icono) || null; if (!nuevo) mostrar(); },
      function (x) { err.textContent = B.mensaje(x); err.hidden = false; mostrar(); });
    mostrar(); estado.textContent = 'Cargando…';
  }

  // ---------- menú del círculo de arriba ----------
  // v0.13 (Carlos, 19 dic: «como el panel de Suelos La Giralda… le das clic y se va para el menú y que el menú lo muestre
  // en cuadros»): el círculo de arriba abre una pantalla «Menú» con cuadros (dos por fila); tocarlo otra vez vuelve.
  // En false, la hoja con la lista de antes.
  var MENU_CUADROS = true;
  var antesDelMenu = null;
  function menu() {
    if (PERFIL_CORTO) return perfil();
    if (MENU_CUADROS) {
      if (pestana === 'menu') { ir(antesDelMenu || (veCuadrante() ? (TRES_PESTANAS ? 'cuadrante' : 'semana') : 'equipo')); return; }
      antesDelMenu = pestana; ir('menu'); return;
    }
    menuLista();
  }

  // Lo de ajustes (Equipo, Aspecto, Ver como): qué puede abrir esta cuenta.
  function opcionesAjustes() {
    var op = [];
    if (puede('gestionar_equipo')) op.push(['equipo', 'Equipo', 'Quién entra y qué puede hacer', 'users']);
    if (yo.es_dueno) op.push(['aspecto', 'Aspecto', 'Nombre, color y logo de la app', 'pincel']);
    if (yo.es_dueno && ICONO_SUBIR) op.push(['icono', 'Icono de la app', 'El dibujo que sale en el móvil al instalarla', 'imagen']);
    if (ctx.verComo) op.push(['vercomo', 'Ver como…', 'Mirar la app como Dueño, Administración, Encargado o Conserje', 'ojo']);
    return op;
  }

  // El perfil (silueta de arriba): un desplegable pequeño con Ajustes y Cerrar sesión, como en SueloPro.
  function perfil() {
    var viejo = $('perfil-menu');
    if (viejo) { cerrarPerfil(); return; }
    var boton = $('yo'), caja = boton.getBoundingClientRect();
    var pm = h('div', { clase: 'perfil-menu', id: 'perfil-menu', role: 'menu', style: 'top:' + Math.round(caja.bottom + 8) + 'px' },
      h('div', { clase: 'pm-quien' }, h('b', { texto: yo.nombre || '' }), h('span', { texto: (yo.rol || '') + (yo.email ? ' · ' + yo.email : '') })));
    if (opcionesAjustes().length) pm.appendChild(h('button', { type: 'button', clase: 'pm-b', 'data-m': 'ajustes', role: 'menuitem',
      onclick: function () { cerrarPerfil(); ir('ajustes'); } }, ic('ajustes', 20), 'Ajustes'));
    // v0.67: en el móvil y sin instalar, aquí siempre a mano.
    if (window.TurnosInstalar && window.TurnosInstalar.sePuede()) pm.appendChild(h('button', { type: 'button', clase: 'pm-b', 'data-m': 'instalar', role: 'menuitem',
      onclick: function () { cerrarPerfil(); window.TurnosInstalar.abrir(); } }, ic('casa', 20), 'Poner en la pantalla de inicio'));
    pm.appendChild(h('button', { type: 'button', clase: 'pm-b pm-salir', 'data-m': 'salir', role: 'menuitem',
      onclick: function () { cerrarPerfil(); preguntar({ titulo: '¿Cerrar sesión?', texto: 'Para volver a entrar en este móvil tendrá que acceder otra vez.', si: 'Cerrar sesión', peligro: true }, '¿Cerrar sesión en este móvil?').then(function (ok) { if (ok) ctx.salir(); }); } }, ic('salir', 20), 'Cerrar sesión'));
    var fondo = h('div', { clase: 'perfil-fondo', id: 'perfil-fondo', onclick: cerrarPerfil });
    document.body.appendChild(fondo); document.body.appendChild(pm);
    boton.setAttribute('aria-expanded', 'true');
    if (U.atrasAbrir) perfilAtras = U.atrasAbrir(function () { perfilAtras = null; cerrarPerfil(); });
  }
  var perfilAtras = null;
  function cerrarPerfil() {
    ['perfil-menu', 'perfil-fondo'].forEach(function (id) { var x = $(id); if (x) x.remove(); });
    if (perfilAtras != null) { U.atrasQuitar(perfilAtras); perfilAtras = null; }
    if ($('yo')) $('yo').setAttribute('aria-expanded', 'false');
  }

  function pintarAjustes() {
    vista.appendChild(pestanaSec('Ajustes', (yo.marca && yo.marca.nombre) || ''));
    var c = cuerpo();
    var lista = h('div', { clase: 'lst menu card', id: 'ajustes-lista', style: 'padding:2px 16px' }, opcionesAjustes().map(function (o) {
      return h('button', { type: 'button', clase: 'f', 'data-m': o[0], onclick: function () { if (o[0] === 'vercomo') return elegirVista(); ir(o[0]); } },
        h('span', { clase: 'ava' }, ic(o[3], 20)), h('div', { clase: 't' }, h('b', { texto: o[1] }), h('span', { texto: o[2] })), ic('der', 18));
    }));
    c.appendChild(lista);
    c.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));
  }

  // v0.34 · Carlos (22 dic): en Inicio, arriba la fecha de hoy en vez del nombre y el rol (en false, «CARLOS · DUEÑO»).
  var INICIO_FECHA = true;
  function pintarMenu() {
    if (equipoInicio()) return pintarInicioEquipo();
    vista.appendChild(h('div', { clase: 'tit' }, h('small', { id: 'ini-fecha', texto: INICIO_FECHA ? U.fechaLarga(U.hoy()) : (yo.nombre || '') + (yo.rol ? ' · ' + yo.rol : '') }), h('h1', { texto: INICIO_ABAJO ? 'Inicio' : 'Menú' })));
    var c = cuerpo();
    if (veCuadrante() && datos && datos.comunidades) sinDatos(c);
    var hoy = U.hoy(), cuadros = [];
    function cuadro(id, nombre, icono, sub, rojo, ancho) {
      return h('button', { type: 'button', clase: 'mc' + (rojo ? ' rojo' : '') + (ancho ? ' ancho' : ''), 'data-m': id, onclick: function () {
          if (id === 'vercomo') return elegirVista();
          if (id === 'salir') { preguntar({ titulo: '¿Cerrar sesión?', texto: 'Para volver a entrar en este móvil tendrá que acceder otra vez.', si: 'Cerrar sesión', peligro: true }, '¿Salir de su cuenta en este móvil?').then(function (ok) { if (ok) ctx.salir(); }); return; }
          seccion = id === 'cuadrante' ? 'turnos' : id;
          if (id === 'horas' && informesBarra()) { infTipo = 'resumen'; infCom = null; horasMesSel = null; }
          ir(id); } },
        h('span', { clase: 'mc-ico' }, ic(icono, 26)), h('span', { clase: 'mc-txt' }, h('b', { texto: nombre }), h('small', { texto: sub || '' })));
    }
    if (PESTANA_PREGUNTAR && puede('preguntar')) cuadros.push(cuadro('preguntar', 'Preguntar', 'mic', 'Por voz'));
    if (veCuadrante()) {
      var sin = 0;
      try {
        var cu = CU.construir(datos, hoy.slice(0, 8) + '01', finMes(hoy.slice(0, 8) + '01'));
        sin = cu.turnos.filter(function (t) { return t.id && !t.trabajador && (!INICIO_PENDIENTE || t.fecha >= hoy); }).length;
      } catch (e) { sin = 0; }
      var act = (datos.trabajadores || []).filter(function (x) { return x.activo; });
      var fuera = {};
      if (NOVEDADES) novedades().forEach(function (x) { if (x.desde <= hoy && hoy <= x.hasta) fuera[x.trabajador_id] = true; });
      var nFuera = Object.keys(fuera).length;
      var nCom = activas().length;
      if (TRES_PESTANAS) {
        if (inicioDueno() && INICIO_PENDIENTE && datos.comunidades && datos.comunidades.length) {
          var nP = pendientes().length;
          cuadros.push(cuadro('pendiente', 'Pendiente', nP ? 'alerta' : 'check', nP ? (nP === 1 ? '1 cosa por hacer' : nP + ' cosas por hacer') : 'Todo al día', !!nP, true));
        }
        if (inicioDueno() && HORAS_DUENO && datos.comunidades && datos.comunidades.length) cuadros.push(cuadro('horas', HORAS_TITULO, 'inf', subHorasInicio(), false, true));
        var ya = sinPrepararYa().length;
        cuadros.push(cuadro('cuadrante', 'Turnos', 'cal', ya ? (ya === 1 ? '1 comunidad sin preparar' : ya + ' comunidades sin preparar') : sin ? (sin === 1 ? 'Falta 1 por cubrir' : 'Faltan ' + sin + ' por cubrir') : 'Todo cubierto', !!sin || !!ya));
        if (NOVEDADES) cuadros.push(cuadro('novedades', 'Novedades', 'alerta', nFuera ? (nFuera === 1 ? 'Hoy falta 1 persona' : 'Hoy faltan ' + nFuera + ' personas') : 'Hoy están todos'));
        cuadros.push(cuadro('personas', 'Personas', 'user', act.length === 1 ? '1 persona' : act.length + ' personas'));
        cuadros.push(cuadro('clientes', 'Comunidades', 'edif', nCom === 1 ? '1 comunidad' : nCom + ' comunidades'));
        if (HISTORIAL && puede('editar_cuadrante')) cuadros.push(cuadro('historial', 'Historial de cambios', 'reloj', 'Quién cambió qué y cuándo'));
      } else {
        cuadros.push(cuadro('semana', SEMANA_COMPLETA ? 'Semana' : 'Hoy', 'cal', ''), cuadro('cuadrante', 'Cuadrante', 'grid', sin ? 'Faltan ' + sin + ' por cubrir' : '', !!sin),
          cuadro('cambios', 'Cambios', 'camb', ''), cuadro('clientes', 'Clientes', 'edif', nCom + ' comunidades'), cuadro('personas', 'Personas', 'user', act.length + ' personas'));
      }
    }
    if (!PERFIL_CORTO && puede('gestionar_equipo')) cuadros.push(cuadro('equipo', 'Equipo', 'users', 'Quién entra en la app'));
    if (!PERFIL_CORTO && yo.es_dueno) cuadros.push(cuadro('aspecto', 'Aspecto', 'pincel', 'Nombre, color y logo'));
    if (!PERFIL_CORTO && ctx.verComo) cuadros.push(cuadro('vercomo', 'Ver como…', 'ojo', 'La app de cada rol'));
    // v0.43: arriba, las tareas que le apuntó el dueño (si tiene alguna).
    if (TAREAS_EQUIPO && TT() && !yo.es_dueno && !verComoActivo()) TT().bloque(c, { id: 'tr-adm' });
    if (INICIO_PENDIENTE && TRES_PESTANAS && veCuadrante() && datos && datos.comunidades && datos.comunidades.length && !inicioDueno()) { var tpq = tarjetaPreguntas(); if (tpq) c.appendChild(tpq); c.appendChild(tarjetaPendiente()); }
    var rejilla = h('div', { clase: 'menu-cuadros', id: 'menu-cuadros' }, cuadros);
    var medios = cuadros.filter(function (q) { return !q.classList.contains('ancho'); });
    if (medios.length % 2) medios[medios.length - 1].classList.add('ancho');
    if (!PERFIL_CORTO) rejilla.appendChild(cuadro('salir', 'Salir', 'salir', yo.email || '', false, true));
    c.appendChild(rejilla);
    c.appendChild(h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' }));
  }

  // v0.42 (Carlos, 24 dic: «él debiera ver simplemente tareas pendientes… María, pendiente de cubrir tales plazas, pendiente
  // de llamar a tantas personas… ¿Qué opinas de eso?»; tras la maqueta, «Sí, hazlo así»): el Inicio del dueño es «Su equipo»:
  // arriba una línea con los turnos de hoy y debajo cada persona del equipo (no los conserjes) con lo que tiene pendiente.
  // Paso 1: solo las tareas que la app sabe sola (las de «Pendiente»), que van a quien tiene el rol que cambia el
  // cuadrante (Administración); si no hay nadie con ese rol, van al dueño («Para usted»). Paso 2 (falta, toca la base):
  // apuntar tareas a mano. Las tarjetas Turnos, Novedades, Personas y Comunidades ya no salen: están en la barra.
  // En false (o con window.TURNOS_INICIO_VIEJO), las tarjetas de la v0.26.5.
  var INICIO_EQUIPO = true, equipoCache = null;
  // v0.43 (paso 2; Carlos, 24 dic: «Sí, hazlo»): el dueño apunta tareas a una persona de su equipo («+ Apuntar una tarea»),
  // con fecha si quiere; esa persona la ve en su app y la marca hecha. En cada tarjeta salen sus tareas (las hechas, en
  // gris, 3 días). Toca la base (tareas_turnos). En false, como la v0.42.
  var TAREAS_EQUIPO = true, tareasCache = null;
  function TT() { return raiz.TurnosTareas; }
  function equipoInicio() {
    return INICIO_EQUIPO && !window.TURNOS_INICIO_VIEJO && inicioDueno() && TRES_PESTANAS && INICIO_ABAJO && veCuadrante() && !!datos && !!(datos.comunidades && datos.comunidades.length);
  }
  // Las filas de «Pendiente», con las esperas juntas en una sola tarea.
  function tareasAuto() {
    var filas = pendientes(), out = [], esp = null;
    filas.forEach(function (f) {
      if (/^pend-espera/.test(f.id)) {
        if (!esp) {
          var lista = ESPERAR_RESPUESTA ? esperandoTodo() : [], pers = {}, porEsta = {}, unicas = [];
          lista.forEach(function (x) { x.esperas.forEach(function (e) { if (!pers[e.trabajador_id]) { pers[e.trabajador_id] = true; unicas.push(e); if (x.app) porEsta[e.trabajador_id] = true; } }); });
          var n = unicas.length || lista.length, tn = {}, soloApp = lista.length && lista.every(function (x) { return x.app; });
          lista.forEach(function (x) { tn[x.turno.id] = true; }); tn = Object.keys(tn).length;
          esp = { id: 'tarea-esperas', tono: 'av', t: 'Esperar respuesta de ' + (n === 1 ? (soloApp ? nombresEspera(unicas) : '1 persona') : n + ' personas') + (soloApp ? ' por la app' : ''),
            s: (soloApp ? nombresEspera(unicas) : unicas.map(function (e) { return pilaDe(e.trabajador_id) + (porEsta[e.trabajador_id] ? ' (por la app)' : ''); }).join(', ').replace(/, ([^,]*)$/, ' y $1')) + ' · ' + (tn === 1 ? textoHueco(lista[0].turno) : tn + ' turnos'),
            ir: function () { if (tn === 1) abrirHueco(lista[0].turno); else hojaEsperando(lista); } };
          out.push(esp);
        }
        return;
      }
      out.push({ id: 'tarea-' + f.id.replace(/^pend-/, ''), tono: f.tono, t: f.t, s: f.s, ir: f.ir });
    });
    return out;
  }
  // v0.94 (Carlos, 30 dic: «haz la demostración dentro de Turnos»): el tablero en directo (js/tablero.js), solo el dueño. En false, sin botón.
  var TABLERO = true;
  function pintarInicioEquipo() {
    vista.appendChild(h('div', { clase: 'tit' }, h('small', { id: 'ini-fecha', texto: U.fechaLarga(U.hoy()) }), h('h1', { texto: 'Su equipo' })));
    var c = cuerpo(); c.classList.add('ini-equipo');
    // Hoy
    var hoy = U.hoy(), tot = 0, sin = [];
    try {
      CU.construir(datos, hoy, hoy).turnos.forEach(function (t) { if (t.id && t.fecha === hoy) { tot++; if (!t.trabajador) sin.push(t); } });
    } catch (e) { tot = 0; }
    var linea = !tot ? 'Hoy no hay turnos' : sin.length ? (sin.length === 1 ? '1 turno sin cubrir' : sin.length + ' turnos sin cubrir') : (tot === 1 ? 'El turno está cubierto' : 'Los ' + tot + ' turnos, cubiertos');
    var ya = sinPrepararYa();   // v0.99.1: con comunidades sin ningún turno este mes, «cubiertos» no es verdad
    if (ya.length) linea = (ya.length === 1 ? '1 comunidad' : ya.length + ' comunidades') + ' sin turnos puestos' + (sin.length ? ' y ' + linea : '');
    c.appendChild(h('button', { type: 'button', clase: 'eq-hoy' + (sin.length || ya.length ? ' mal' : ' ok'), id: 'eq-hoy', onclick: function () { if (ya.length) abrirMes(hoy.slice(0, 8) + '01', ya[0].id); else if (sin.length) abrirHueco(sin[0]); else { seccion = 'turnos'; ir('cuadrante'); } } },
      h('i', { clase: 'eq-pt', 'aria-hidden': 'true' }), h('span', {}, 'Hoy: ', h('b', { texto: linea }), sin.length && !ya.length ? ' de ' + tot : ''), ic('der', 18)));
    var tpq = tarjetaPreguntas(); if (tpq) c.appendChild(tpq);
    c.appendChild(h('div', { clase: 'sec eq-sec' }, h('h2', { texto: resumenEq() ? 'Pendientes' : 'Pendiente por persona' }),
      TAREAS_EQUIPO && TT() && puede('gestionar_equipo') ? h('button', { type: 'button', clase: 'eq-apuntar', id: 'eq-apuntar', onclick: function () { formTarea(null); } }, ic('mas', 16), resumenEq() ? 'Tarea' : 'Apuntar una tarea') : null));
    var lista = h('div', { id: 'eq-personas' });
    c.appendChild(lista);
    function pintarLista(eq) {
      lista.innerHTML = '';
      var mods = modelosEquipo(eq);
      if (resumenEq()) {
        mods.map(function (m, i) { return { m: m, e: estadoEquipo(m.ts), i: i }; })
          .sort(function (x, y) { return x.e.orden - y.e.orden || x.i - y.i; })
          .forEach(function (x) { lista.appendChild(tarjetaResumen(x.m, x.e)); });
        return;
      }
      mods.forEach(function (m) { lista.appendChild(tarjetaEquipo(m)); });
    }
    pintarLista(equipoCache);
    B.llamar('equipo_turnos').then(function (eq) { equipoCache = nombresEquipo(eq); if (pestana === 'menu' && document.body.contains(lista)) pintarLista(eq); }, function () { if (!equipoCache) pintarLista({ roles: [], miembros: [] }); });
    if (TAREAS_EQUIPO && TT()) TT().leer().then(function (l) { tareasCache = l || []; if (pestana === 'menu' && document.body.contains(lista)) pintarLista(equipoCache); }, function () {});
    if (TABLERO && window.TurnosTablero) c.appendChild(h('button', { type: 'button', clase: 'tb-abrir', id: 'abrir-tablero', onclick: function () {
      window.TurnosTablero.abrir((datos && datos.marca) || yo.marca || (window.TurnosMarca && window.TurnosMarca.guardada()) || {});
    } }, h('i', { 'aria-hidden': 'true' }), h('span', {}, h('b', { texto: 'Tablero en directo' }), h('small', { texto: 'Demostración para enseñar a sus clientes' })), ic('der', 18)));
    if (HISTORIAL) c.appendChild(h('button', { type: 'button', clase: 'eq-hist', id: 'eq-historial', onclick: function () { ir('historial'); } }, ic('reloj', 18), h('span', { texto: 'Historial de cambios' }), ic('der', 16)));
  }

  // Cada persona del equipo con sus pendientes (las automáticas van a Administración; si no hay, «Para usted»).
  function modelosEquipo(eq) {
    var tareas = tareasAuto(), out = [];
    var roles = (eq && eq.roles) || [], rolDe = function (id) { return porId(roles, id); };
    var miembros = ((eq && eq.miembros) || []).filter(function (m) {
      if (!m.activo || m.es_dueno) return false;
      var r = rolDe(m.rol_id); return r && !(r.permisos.length === 1 && r.permisos[0] === 'mis_turnos');
    });
    var adm = miembros.filter(function (m) { var r = rolDe(m.rol_id); return r && r.permisos.indexOf('editar_cuadrante') >= 0; });
    // v0.43: las tareas apuntadas a mano, por persona (las hechas, 3 días, en gris y sin contar).
    var manual = {}, hace3 = Date.now() - 3 * 864e5;
    (TAREAS_EQUIPO && tareasCache || []).forEach(function (t) {
      if (t.estado === 'anulada' || (t.estado === 'hecha' && !(new Date(t.cerrado_en).getTime() > hace3))) return;
      (manual[t.miembro_id] = manual[t.miembro_id] || []).push(t);
    });
    function deMano(m, varios) {
      return (manual[m.id] || []).map(function (t) {
        var hecha = t.estado === 'hecha';
        return { id: 'tm-' + t.id, manual: true, hecha: hecha, tono: hecha ? 'hecha' : TT().vencida(t) ? 'mal' : 'av', t: t.texto,
          s: (varios ? m.nombre + ' · ' : '') + (hecha ? 'Hecha ' + TT().horaHecha(t) : TT().cuando(t) + ' · la apuntó usted'),
          ir: function () { hojaTarea(t); } };
      }).sort(function (a, b) { return a.hecha - b.hecha; });
    }
    var resto = miembros.filter(function (m) { return adm.indexOf(m) < 0; });
    if (adm.length) {
      var nombres = adm.map(function (m) { return m.nombre; });
      var junto = nombres.length === 1 ? nombres[0] : nombres.slice(0, -1).join(', ') + ' y ' + nombres[nombres.length - 1];
      var r0 = rolDe(adm[0].rol_id);
      var aMano = []; adm.forEach(function (m) { aMano = aMano.concat(deMano(m, adm.length > 1)); });
      out.push({ id: 'eq-adm', nombre: junto, rol: (r0 ? r0.nombre : 'Administración') + (resumenEq() ? '' : ' · turnos'),
        ts: aMano.filter(function (t) { return !t.hecha; }).concat(tareas, aMano.filter(function (t) { return t.hecha; })),
        ini: adm.length === 1 && adm[0].sinNombre ? String(adm[0].email || '?').charAt(0).toUpperCase() : U.iniciales(adm[0].nombre), miembro: adm.length === 1 ? adm[0] : null, varios: adm.length > 1,
        correo: adm.length === 1 && adm[0].sinNombre ? adm[0].email : null });
    } else if (tareas.length || !resto.length) {
      out.push({ id: 'eq-adm', nombre: 'Para usted', rol: 'Nadie tiene aún el rol de Administración', ts: tareas, ini: U.iniciales(yo.nombre || 'Usted'), miembro: null, usted: true });
    }
    resto.forEach(function (m) { var r = rolDe(m.rol_id); out.push({ id: 'eq-m' + m.id, nombre: m.nombre, rol: r ? r.nombre : '', ts: deMano(m, false), ini: m.sinNombre ? String(m.email || '?').charAt(0).toUpperCase() : U.iniciales(m.nombre), miembro: m, correo: m.sinNombre ? m.email : null }); });
    return out;
  }
  function tarjetaEquipo(m) {
    var ts = m.ts, abiertas = ts.filter(function (t) { return !t.hecha; });
    var n = abiertas.length, rojo = abiertas.some(function (t) { return t.tono === 'mal'; });
    var card = h('div', { clase: 'eq-per', id: m.id },
      h('div', { clase: 'eq-cab' }, h('span', { clase: 'ava', texto: m.ini }), h('div', { clase: 't' }, h('b', { texto: m.nombre }), h('span', { texto: m.rol })),
        h('span', { clase: 'eq-est ' + (!n ? 'ok' : rojo ? 'mal' : 'av'), texto: !n ? 'Al día' : n === 1 ? '1 pendiente' : n + ' pendientes' })));
    ts.forEach(function (t) { card.appendChild(filaTareaEq(t)); });
    return card;
  }
  function filaTareaEq(t) {
    return h('button', { type: 'button', clase: 'eq-tarea ' + t.tono, id: t.id, onclick: t.ir },
      h('i', { clase: 'eq-pt', 'aria-hidden': 'true' }),
      h('span', { clase: 'eq-txt' }, h('b', { texto: t.t }), t.s ? h('small', { texto: t.s }) : null), ic('der', 16));
  }

  // v0.56 (Carlos, 25 dic: «tarjetas más modernas… un usuario y abajo tantas pendientes… si está en 0… algo bien
  // profesional, que como está es muy confuso»; tras la maqueta, «Sí, aplícalo y fusiona»): en «Su equipo», una tarjeta
  // igual para cada persona: iniciales, nombre, rol, una línea con lo más urgente y, a la derecha, su estado (rojo con el
  // número y «Urgente», ámbar con el número y «Pendientes», o verde con ✓ y «Al día»). Primero lo urgente y al final quien
  // está al día. Al tocarla, su página con la lista y «Apuntar una tarea para <nombre>». En false, como la v0.43.
  var EQUIPO_RESUMEN = true, eqPersona = null;
  function resumenEq() { return EQUIPO_RESUMEN && !window.TURNOS_EQUIPO_VIEJO; }
  function estadoEquipo(ts) {
    var ab = ts.filter(function (t) { return !t.hecha; });
    var urg = ab.filter(function (t) { return t.tono === 'mal'; });
    var top = urg[0] || ab[0] || null;
    return { n: ab.length, tono: !ab.length ? 'ok' : urg.length ? 'mal' : 'av', orden: !ab.length ? 2 : urg.length ? 0 : 1, top: top };
  }
  function tarjetaResumen(m, e) {
    var chk = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    var circ = h('span', { clase: 'eqr-n', 'aria-hidden': 'true' });
    if (e.n) circ.textContent = String(e.n); else circ.innerHTML = chk;
    var etiqueta = !e.n ? 'Al día' : e.tono === 'mal' ? 'Urgente' : 'Pendientes';
    return h('button', { type: 'button', clase: 'eqr ' + e.tono, id: m.id, 'aria-label': m.nombre + ', ' + (!e.n ? 'al día' : e.n + (e.n === 1 ? ' pendiente' : ' pendientes')),
      onclick: function () { eqPersona = m.id; ir('eq-persona'); } },
      h('span', { clase: 'ava', texto: m.ini }),
      h('span', { clase: 'eqr-t' }, h('b', { clase: m.correo ? 'sin-nombre' : '', texto: m.nombre }), m.correo ? h('small', { clase: 'eqr-correo', texto: m.correo }) : null, h('span', { clase: 'rol', texto: m.rol }),
        e.top ? h('em', { texto: e.top.t }) : null),
      h('span', { clase: 'eqr-est' }, circ, h('small', { texto: etiqueta })));
  }
  function pintarEqPersona() {
    var m = modelosEquipo(equipoCache).filter(function (x) { return x.id === eqPersona; })[0];
    if (!m) { ir('menu'); return; }
    var e = estadoEquipo(m.ts);
    vista.appendChild(h('div', { clase: 'tit eqp-tit' },
      h('small', {}, h('button', { type: 'button', clase: 'volver', id: 'eqp-volver', onclick: function () { ir('menu'); } }, ic('izq', 15), 'Su equipo')),
      h('small', { clase: 'eqp-rol', texto: m.rol }), h('h1', { texto: m.nombre }), m.correo ? h('small', { clase: 'eqp-correo', texto: m.correo }) : null));
    var c = cuerpo(); c.classList.add('ini-equipo', 'eqp');
    c.appendChild(h('p', { clase: 'eqp-lbl', texto: !e.n ? 'Al día' : e.n === 1 ? '1 pendiente' : e.n + ' pendientes' }));
    if (m.ts.length) c.appendChild(h('div', { clase: 'eq-per', id: 'eqp-lista' }, m.ts.map(filaTareaEq)));
    else c.appendChild(h('div', { clase: 'eqp-vacio' }, h('span', { clase: 'eqr-n' }), h('b', { texto: 'No tiene nada pendiente.' })));
    if (m.correo && m.miembro && NOMBRE_MIEMBRO) c.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'eqp-nombre', onclick: function () {
      var nomIn = entrada('nombre_miembro', '', 'text', { maxlength: 60, placeholder: 'Nombre y apellido' });
      U.abrirHoja('Ponerle nombre', formulario([h('p', { clase: 'nota', style: 'padding:4px 0 0', texto: m.correo }), campo('Su nombre', nomIn)], 'Guardar', async function () {
        if (!nomIn.value.trim()) throw new Error('Escriba su nombre.');
        await B.llamar('nombre_miembro_turnos', { p_id: m.miembro.id, p_nombre: nomIn.value.trim() });
        U.cerrarHoja(); U.avisar('Guardado.'); equipoCache = null; eqPersona = null; ir('menu');
      }));
    } }, ic('lapiz', 18), 'Ponerle nombre'));
    var nom = m.miembro && !m.miembro.sinNombre ? m.miembro.nombre.split(' ')[0] : '';
    if (TAREAS_EQUIPO && TT() && puede('gestionar_equipo') && !m.usted)
      c.appendChild(h('button', { type: 'button', clase: 'btn', id: 'eqp-apuntar', onclick: function () { formTarea(null, m.miembro ? m.miembro.id : null); } },
        ic('mas', 18), m.miembro ? 'Apuntar una tarea para ' + nom : 'Apuntar una tarea'));
  }

  // v0.43: quién puede recibir tareas: cuentas activas, no el dueño, no los conserjes (no tienen dónde verlas).
  function receptoresTarea(eq) {
    var roles = (eq && eq.roles) || [];
    return ((eq && eq.miembros) || []).filter(function (m) {
      if (!m.activo || m.es_dueno) return false;
      var r = porId(roles, m.rol_id); return r && !(r.permisos.length === 1 && r.permisos[0] === 'mis_turnos');
    });
  }
  function formTarea(t, pre) {
    var gente = receptoresTarea(equipoCache);
    if (!gente.length) {
      U.abrirHoja('Apuntar una tarea', h('div', {}, h('p', { clase: 'nota', texto: 'Aún no hay nadie de su equipo con cuenta en la app. Dé acceso a la persona (Ajustes → Equipo) y después apúntele la tarea.' }),
        puede('gestionar_equipo') ? h('button', { type: 'button', clase: 'btn', onclick: function () { U.cerrarHoja(); ir('equipo'); } }, 'Ir a Equipo') : null));
      return;
    }
    var rolDe = function (m) { var r = porId((equipoCache && equipoCache.roles) || [], m.rol_id); return r ? r.nombre : ''; };
    var quien = selector('miembro', (gente.length > 1 && !t ? [['', '— Elija la persona —']] : []).concat(gente.map(function (m) { return [String(m.id), m.nombre + (rolDe(m) ? ' · ' + rolDe(m) : '')]; })), t ? String(t.miembro_id) : pre ? String(pre) : '');
    var texto = h('textarea', { name: 'texto', rows: '3', maxlength: '200', placeholder: 'Por ejemplo: subir los datos de noviembre a la gestoría' });
    if (t) texto.value = t.texto;
    var para = h('input', { type: 'date', name: 'para', min: t && t.para && t.para < U.hoy() ? t.para : U.hoy(), value: t && t.para ? t.para : '' });
    U.abrirHoja(t ? 'Cambiar la tarea' : 'Apuntar una tarea', formulario([
      campo('¿Para quién?', quien),
      campo('¿Qué tiene que hacer?', texto),
      campo('¿Para cuándo? (opcional)', para, 'Si no pone fecha, queda pendiente hasta que la marque hecha.')
    ], t ? 'Guardar los cambios' : 'Apuntar la tarea', async function (fm) {
      var falta = !quien.value ? 'Elija para quién es la tarea.' : !texto.value.trim() ? 'Escriba qué tiene que hacer.' : '';
      if (falta) { var er = fm.querySelector('.error'); er.textContent = falta; er.hidden = false; return; }
      await B.llamar('guardar_tarea_turnos', { p: { id: t ? t.id : null, miembro_id: +quien.value, texto: texto.value.trim(), para: para.value || null } });
      var m = porId(gente, +quien.value);
      U.cerrarHoja(); U.avisar(t ? 'Tarea cambiada.' : 'Tarea apuntada. ' + (m ? m.nombre.split(' ')[0] : 'Esa persona') + ' la verá en su app.');
      tareasCache = await TT().leer().catch(function () { return tareasCache; });
      pintar();
    }));
  }
  function hojaTarea(t) {
    var hecha = t.estado === 'hecha';
    function hacer(estado, aviso) {
      return TT().cerrar(t, estado).then(async function () {
        U.cerrarHoja(); U.avisar(aviso);
        tareasCache = await TT().leer().catch(function () { return tareasCache; });
        pintar();
      }, function (e) { U.avisar(B.mensaje(e)); });
    }
    var cuerpoH = h('div', { clase: 'tr-hoja' },
      h('p', { clase: 'tr-hoja-txt', texto: t.texto }),
      h('p', { clase: 'nota', texto: t.nombre + ' · ' + (hecha ? 'Hecha ' + TT().horaHecha(t) + (t.cerrado_por && t.cerrado_por !== t.nombre ? ' (la marcó ' + t.cerrado_por + ')' : '') : TT().cuando(t)) }));
    if (hecha) {
      cuerpoH.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'tr-reabrir', onclick: function () { hacer('abierta', 'Tarea abierta otra vez.'); } }, 'Volver a abrir'));
    } else {
      cuerpoH.appendChild(h('button', { type: 'button', clase: 'btn', id: 'tr-hecha', onclick: function () { hacer('hecha', 'Tarea hecha.'); } }, 'Marcar como hecha'));
      cuerpoH.appendChild(h('button', { type: 'button', clase: 'btn sec', id: 'tr-cambiar', onclick: function () { formTarea(t); } }, 'Cambiar la tarea'));
      cuerpoH.appendChild(h('button', { type: 'button', clase: 'tr-anular', id: 'tr-anular', onclick: function () {
        preguntar({ titulo: '¿Anular esta tarea?', texto: t.nombre + ' dejará de verla en su app.', si: 'Anular la tarea', peligro: true }, '¿Anular esta tarea?')
          .then(function (ok) { if (ok) hacer('anulada', 'Tarea anulada.'); });
      } }, 'Anular la tarea'));
    }
    U.abrirHoja('Tarea de ' + t.nombre.split(' ')[0], cuerpoH);
  }

  function menuLista() {
    var op = [];
    if (puede('gestionar_equipo')) op.push(['equipo', 'Equipo', 'Quién entra y qué puede hacer', 'users']);
    if (veCuadrante() && !TRES_PESTANAS) op.push(['personas', 'Personas', 'Quién hace los turnos', 'user']);
    if (yo.es_dueno) op.push(['aspecto', 'Aspecto', 'Nombre, color y logo de la app', 'pincel']);
    if (ctx.verComo) op.push(['vercomo', 'Ver como…', 'Mirar la app como Dueño, Administración, Encargado o Conserje', 'ojo']);
    var lista = h('div', { clase: 'lst menu', style: 'padding:0' }, op.map(function (o) {
      return h('button', { type: 'button', clase: 'f', 'data-m': o[0], onclick: function () {
          if (o[0] === 'vercomo') return elegirVista();
          U.cerrarHoja(); ir(o[0]); } },
        h('span', { clase: 'ava' }, ic(o[3], 20)), h('div', { clase: 't' }, h('b', { texto: o[1] }), h('span', { texto: o[2] })), ic('der', 18));
    }));
    lista.appendChild(h('button', { type: 'button', clase: 'f', 'data-m': 'salir', onclick: function () { preguntar({ titulo: '¿Cerrar sesión?', texto: 'Para volver a entrar en este móvil tendrá que acceder otra vez.', si: 'Cerrar sesión', peligro: true }, '¿Salir de su cuenta en este móvil?').then(function (ok) { if (ok) ctx.salir(); }); } },
      h('span', { clase: 'ava', style: 'background:var(--mal-s);color:var(--mal)' }, ic('salir', 20)), h('div', { clase: 't' }, h('b', { texto: 'Salir' }), h('span', { texto: yo.email || '' }))));
    // v0.10.16: la versión, al final del menú del perfil (antes arriba, en la cabecera).
    U.abrirHoja(yo.nombre, h('div', {}, h('p', { clase: 'nota', style: 'padding:2px 0 8px', texto: (yo.rol || '') + ' · ' + ((yo.marca && yo.marca.nombre) || '') }), lista,
      h('p', { clase: 'version', texto: window.TURNOS_FIRMA || '' })));
  }

  // «Ver como» (solo el dueño): elegir la vista; para Conserje, también la persona.
  function elegirVista() {
    var vistas = [
      ['dueno', 'Dueño', 'Su vista: todo, también el equipo y el aspecto'],
      ['administracion', 'Administración', 'Hace los cuadrantes: todo menos el equipo'],
      ['encargado', 'Encargado', 'Solo la pantalla de preguntar'],
      ['conserje', 'Conserje', 'Solo sus turnos (elija la persona)']];
    var actual = ctx.viendoComo() ? ctx.viendoComo().rol : 'dueno';
    var caja = h('div', { clase: 'opciones' }, vistas.map(function (v) {
      return h('button', { type: 'button', clase: 'opcion' + (v[0] === actual ? ' on' : ''), 'data-vista': v[0],
        onclick: function () { if (v[0] === 'conserje') elegirPersona(); else ctx.verComo({ rol: v[0] }); } },
        h('div', {}, h('b', { texto: v[1] }), h('span', { texto: v[2] })), h('i', { clase: 'r' }));
    }));
    U.abrirHoja('Ver como', h('div', {}, h('p', { clase: 'nota', style: 'padding:2px 0 10px', texto: 'Para ver la app como la ve cada uno. Lo que cambie se guarda de verdad.' }), caja));
  }
  function elegirPersona() {
    var gente = (datos && datos.trabajadores || []).filter(function (t) { return t.activo; });
    var cuerpoH = gente.length
      ? h('div', { clase: 'lst menu', style: 'padding:0' }, gente.map(function (t) {
          return h('button', { type: 'button', clase: 'f', 'data-persona': t.nombre, onclick: function () { ctx.verComo({ rol: 'conserje', persona: { id: t.id, nombre: t.nombre } }); } },
            h('span', { clase: 'ava' }, U.iniciales(t.nombre)), h('div', { clase: 't' }, h('b', { texto: t.nombre })), ic('der', 18));
        }))
      : h('p', { clase: 'nota', texto: 'Aún no hay personas en el cuadrante.' });
    U.abrirHoja('¿Qué conserje?', cuerpoH);
  }

  raiz.TurnosGestion = { iniciar: iniciar, menu: menu, alDia: alDia, donde: function () { return pestana; } };
})(this);
