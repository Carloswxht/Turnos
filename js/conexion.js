/* Turnos · conexión con la base (autonomIA Lab, Supabase).
   Solo la clave publicable, que es pública por diseño: la seguridad está en las funciones
   *_turnos de la base, que comprueban la cuenta, su empresa y su permiso. */
(function (raiz) {
  'use strict';
  var URL_BASE = 'https://dorunbacwnkwdatfscri.supabase.co';
  var CLAVE_PUBLICABLE = 'sb_publishable_PK12CcvGBEZsFT9lsLpSIA_IsP-v8iS';
  var cliente = raiz.supabase.createClient(URL_BASE, CLAVE_PUBLICABLE, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: raiz.TURNOS_SESION || 'turnos-sesion' }
  });

  // Mensajes claros para los errores de la base.
  var MENSAJES = {
    SESION_CADUCADA: 'Su sesión ha caducado. Vuelva a entrar.',
    CUENTA_DESACTIVADA: 'Esta cuenta está desactivada. Hable con el dueño de la empresa.',
    SIN_ROL: 'Esta cuenta aún no tiene un rol. Hable con el dueño de la empresa.',
    SIN_PERMISO: 'Esta cuenta no tiene permiso para hacer esto.',
    FALTAN_DATOS: 'Faltan datos: revise el formulario.',
    DATOS_NO_VALIDOS: 'Algún dato no es válido: revise el formulario.',
    PERSONA_OCUPADA: 'Esa persona ya no está libre a esa hora: elija a otra.',
    PERSONA_SIN_APP: 'Esa persona no tiene acceso a la app: llámela o escríbale por WhatsApp.',
    TURNO_CAMBIADO: 'Otra persona acaba de cambiar ese turno. Su cambio no se ha guardado.',
    TURNO_EMPEZADO: 'Ese turno ya ha empezado.',
    MES_VACIO: 'Este mes aún no tiene turnos: prepárelo antes de enviarlo.',
    NOVEDAD_SOLAPADA: 'Esta persona ya tiene una novedad en esas fechas. Cambie esa en lugar de apuntar otra.',
    EMAIL_NO_VALIDO: 'El correo no es válido.',
    EMAIL_EN_USO: 'Ese correo ya tiene una cuenta en autonomIA Lab. Use otro.',
    PASSWORD_CORTA: 'La contraseña debe tener al menos 8 caracteres.',
    NOMBRE_EN_USO: 'Ya hay un rol con ese nombre.',
    YA_HAY_DATOS: 'La empresa ya tiene datos: el ejemplo solo se carga en una empresa vacía.',
    LOGO_NO_VALIDO: 'Ese logo no vale. Elija la imagen otra vez.',
    ICONO_NO_VALIDO: 'El icono no es válido. Elija otra imagen.',
    TELEFONO_NO_VALIDO: 'El teléfono no es válido. Escríbalo solo con números, por ejemplo 612 345 678.',
    ARCHIVO_NO_VALIDO: 'Esa imagen no vale. Elija otra (una foto o un PNG).',
    ARCHIVO_GRANDE: 'La imagen es demasiado grande. Elija otra más pequeña.',
    MUCHOS_ACCESOS: 'Ha dado 60 accesos en una hora, que es el máximo. Los que ya ha dado están bien. Espere un rato y siga con los demás.',
    DEMASIADOS: 'Se ha llegado al máximo permitido.',
    DEMASIADOS_INTENTOS: 'Demasiados cambios seguidos. Espere un rato y vuelva a intentarlo.',
    SLUG_NO_VALIDO: 'La dirección corta solo admite minúsculas, números y guiones (de 2 a 40).',
    SLUG_EN_USO: 'Esa dirección corta ya la usa otra empresa. Elija otra.',
    NO_EXISTE: 'Esa empresa no existe.',
    FALTA_PERSONA: 'Elija quién es esta persona en el cuadrante: así verá solo sus turnos.',
    PERSONA_OCUPADA: 'Esa persona ya trabaja a esa hora en otro turno. Elija a otra.',
    PERSONA_CON_CUENTA: 'Esa persona ya tiene una cuenta. Si su correo está mal, el dueño lo cambia en Ajustes → Equipo, tocando su nombre.'
  };
  function mensaje(error) {
    if (error && error.texto) return error.texto;   // v0.95: la app ya sabe explicarlo entero
    var m = String((error && (error.message || error.error_description)) || error || '');
    // v0.97: gana el código más largo (DEMASIADOS_INTENTOS contiene DEMASIADOS y decía lo que no era).
    var cual = Object.keys(MENSAJES).filter(function (k) { return m.indexOf(k) >= 0; }).sort(function (a, b) { return b.length - a.length; })[0];
    if (cual) return MENSAJES[cual];
    if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/security purposes|rate limit|after \d+ seconds/i.test(m)) return 'Espere un minuto antes de pedir otro correo.';
    if (/fetch|network|Failed/i.test(m) && !/Failed to execute/.test(m)) return 'No hay conexión. Compruebe internet y vuelva a intentarlo.';
    notar(error);   // v0.81: lo que la app no sabe explicar se apunta
    return 'Algo ha fallado. Vuelva a intentarlo.';
  }
  // ---------- v0.81 · aviso de fallos (bases v22, punto 5; Carlos, 28 dic: «Sí, haz el aviso de fallos») ----------
  // La app apunta sola sus errores en la base: versión, pantalla y mensaje; nunca quién fue ni datos de nadie (la base
  // limpia además correos, teléfonos y claves). Cuentan los que rompen algo, los que acaban en «Algo ha fallado» y los que
  // la app se guardaba para sí. No cuentan los de siempre: sin conexión, sesión caducada, un dato mal escrito… Sin red
  // esperan en el móvil. Se ven en /plataforma/. Un fallo al apuntar nunca molesta a la persona. En false, no apunta nada.
  var AVISO_FALLOS = true;
  var FALLOS = 'turnos-fallos', TOPE = 10, dichos = {}, cuantos = 0, enviando = false;
  var VERSION = (/[?&]v=([0-9.]+)/.exec((typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '') || [])[1] || '—';
  function cola() { try { var c = JSON.parse(localStorage.getItem(FALLOS) || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; } }
  function guardarCola(c) { try { if (c.length) localStorage.setItem(FALLOS, JSON.stringify(c)); else localStorage.removeItem(FALLOS); } catch (e) { /* nada */ } }
  function notar(error, funcion) {
    try {
      if (!AVISO_FALLOS || !error || error.sinRed || error.apuntado) return;
      var m = String(error.message || error.error_description || error), pila = String(error.stack || '');
      if (/^(AbortError|NotAllowedError)$/.test(error.name || '') || /ResizeObserver loop|^Script error|-extension:/.test(m + pila)) return;
      if (/fetch|NetworkError|Load failed|Failed: plazo/i.test(m)) return;
      for (var k in MENSAJES) if (m.indexOf(k) >= 0) return;
      if (typeof error === 'object') error.apuntado = true;
      var sitio = !funcion && /([\w-]+\.js)[^\s:]*:(\d+)/.exec(pila);
      if (sitio) m = m.slice(0, 240) + ' (' + sitio[1] + ':' + sitio[2] + ')';
      if (funcion) m = funcion + ': ' + m;
      if (dichos[m] || cuantos >= TOPE) return;   // cada uno, una vez; y no más de 10 mientras la app siga abierta
      dichos[m] = 1; cuantos++;
      var s = sesion(), pantalla = '—';
      try { pantalla = raiz.TurnosBase.pantalla() || '—'; } catch (e) { /* nada */ }
      var c = cola(); if (c.length < TOPE) { c.push({ u: s ? s.user.id : null, v: VERSION, p: pantalla, m: m.slice(0, 300) }); guardarCola(c); }
      setTimeout(enviarFallos, 0);
    } catch (e) { /* apuntar nunca rompe la app */ }
  }
  async function enviarFallos() {
    var s = sesion(); if (enviando || !s || navigator.onLine === false) return;
    enviando = true;
    try {
      for (var c = cola(); c.length; c = cola()) {
        var x = c[0], suyo = !x.u || x.u === s.user.id;
        if (suyo) {
          var r = await cliente.rpc('apuntar_error_turnos', { p_version: x.v, p_pantalla: x.p, p_mensaje: x.m });
          if (r.error && (!r.status || r.status >= 500 || r.status === 401)) break;   // sin red: se queda para luego
        }
        c = cola(); c.shift(); guardarCola(c);   // enviado, o de otra cuenta que ya no está en este móvil
      }
    } catch (e) { /* se intentará otra vez */ }
    enviando = false;
  }
  if (AVISO_FALLOS && typeof document !== 'undefined') {
    raiz.addEventListener('error', function (e) {
      if (!e.message || (e.filename && e.filename.indexOf(location.origin) !== 0)) return;   // de una extensión del navegador
      notar(e.error || { message: e.message, stack: (e.filename || '') + ':' + e.lineno });
    });
    raiz.addEventListener('unhandledrejection', function (e) { notar(e.reason); });
    raiz.addEventListener('turnos-red', function (e) { if (e.detail && e.detail.volvio) enviarFallos(); });
    setTimeout(enviarFallos, 5000);
  }

  // ---------- v0.66 · la app funciona sin internet (bases v28; Carlos, 26 dic: «Sí») ----------
  // Cada lectura buena se guarda en el móvil, de la cuenta que ha entrado. Si la base no responde (sin red, bloqueo, muy
  // lenta), se contesta con esa copia y se avisa arriba «Sin conexión · datos de hoy a las 8:15». Nunca se inventa: si la
  // copia no llega a las fechas que hacen falta (op.cubre), da error de conexión. Lo que se guarda en la base va siempre
  // directo. Se borra al salir o si la cuenta deja de tener acceso. En false, como la v0.65.
  var SIN_RED = true;
  var CLAVE_SESION = raiz.TURNOS_SESION || 'turnos-sesion', INDICE = 'turnos-copia';
  var LECTURAS = { yo_turnos: 1, esperas_turnos: 1, preguntas_app_turnos: 1, matices_turnos: 1, telefonos_turnos: 1, telefonos_comunidades_turnos: 1, tareas_turnos: 1, equipo_turnos: 1,
    datos_turnos: 'fechas', mis_turnos_turnos: 'fechas' };
  var PLAZO_CON_COPIA = 5000, PLAZO_CADUCADA = 3000, PLAZO_SIN_COPIA = 12000, SONDEO = 15000;
  var red = { sin: false, de: null }, vuelta = 0, reloj = null, sondeando = false;

  // La sesión guardada en el móvil, aunque haya caducado (sin red no se puede renovar, pero no es «no ha entrado»).
  function sesion() { try { var s = JSON.parse(localStorage.getItem(CLAVE_SESION) || 'null'); return s && s.user ? s : null; } catch (e) { return null; } }
  function olvidarSesion() { try { localStorage.removeItem(CLAVE_SESION); } catch (e) { /* nada */ } }
  function olvidarCopias() {
    try { Object.keys(localStorage).forEach(function (k) { if (k === INDICE || k.indexOf(INDICE + ':') === 0) localStorage.removeItem(k); }); } catch (e) { /* nada */ }
  }
  function indice() {
    var s = sesion(); if (!s) return null;
    var i = null; try { i = JSON.parse(localStorage.getItem(INDICE) || 'null'); } catch (e) { /* nada */ }
    if (!i || i.u !== s.user.id) { if (i) olvidarCopias(); i = { u: s.user.id, l: [] }; }   // otra cuenta: lo de antes, fuera
    return i;
  }
  function dia(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function guardarCopia(fn, args, d) {
    try {
      var i = indice(); if (!i || d == null) return;
      var x = { k: INDICE + ':' + fn, fn: fn, t: Date.now() }, fuera = [];
      if (LECTURAS[fn] === 'fechas') { x.desde = args.p_desde; x.hasta = args.p_hasta; x.k += ':' + x.desde + ':' + x.hasta; }
      i.l = i.l.filter(function (y) {
        var sobra = y.fn === fn && (!x.desde || (x.desde <= y.desde && y.hasta <= x.hasta));   // la nueva ya la contiene
        if (sobra && y.k !== x.k) fuera.push(y.k);
        return !sobra;
      });
      i.l.unshift(x);
      // Como mucho 4 trozos de fechas, sin perder nunca el más nuevo que tiene los próximos días.
      if (x.desde) {
        var mias = i.l.filter(function (y) { return y.fn === fn; }), fija = mias.filter(function (y) { return y.desde <= dia(0) && dia(7) <= y.hasta; })[0];
        mias.slice(4).forEach(function (y) { if (y !== fija) { fuera.push(y.k); i.l.splice(i.l.indexOf(y), 1); } });
      }
      fuera.forEach(function (k) { localStorage.removeItem(k); });
      localStorage.setItem(x.k, JSON.stringify(d));
      localStorage.setItem(INDICE, JSON.stringify(i));
    } catch (e) { /* móvil sin sitio: se queda la copia anterior */ }
  }
  function buscarCopia(fn, args, cubre) {
    var i = indice(); if (!i) return null;
    var c = cubre || { desde: args.p_desde, hasta: args.p_hasta };
    var x = i.l.filter(function (y) { return y.fn === fn && (!y.desde || (y.desde <= c.desde && c.hasta <= y.hasta)); }).sort(function (a, b) { return b.t - a.t; })[0];
    if (!x) return null;
    try {
      var d = JSON.parse(localStorage.getItem(x.k) || 'null'); if (d == null) return null;
      if (x.desde) d._copia = { desde: x.desde, hasta: x.hasta };
      return { d: d, t: x.t };
    } catch (e) { return null; }
  }
  function marcar(sin, de) {
    if (!SIN_RED) return;
    if (sin && de == null) { 
      // La hora de sus turnos; si el rol no ve turnos (Contabilidad, solo el equipo…), la de lo que sí ve.
      var i = indice(), hora = function (vale) { return i ? i.l.filter(vale).reduce(function (m, y) { return Math.max(m, y.t); }, 0) : 0; };
      de = hora(function (y) { return y.desde; }) || hora(function (y) { return y.fn !== 'yo_turnos'; }) || null;
    }
    if (!sin) de = null;
    if (red.sin === sin && red.de === de) return;
    var volvio = red.sin && !sin;
    red.sin = sin; red.de = de;
    if (volvio) vuelta = Date.now();
    clearInterval(reloj); if (sin) reloj = setInterval(sondear, SONDEO);
    raiz.dispatchEvent(new CustomEvent('turnos-red', { detail: { sin: sin, de: de, volvio: volvio } }));
  }
  // ¿Ha vuelto la red? Se mira cada 15 s, al volver a la app y cuando el móvil dice que hay internet.
  function sondear() {
    if (!red.sin || sondeando || document.hidden) return;
    sondeando = true;
    var fin = function () { sondeando = false; };
    (sesion() ? real('yo_turnos', {}).then(function (d) { guardarCopia('yo_turnos', {}, d); }) : Promise.resolve(marcar(false))).then(fin, fin);
  }
  if (SIN_RED && typeof document !== 'undefined') {
    raiz.addEventListener('online', sondear);
    document.addEventListener('visibilitychange', sondear);
  }

  async function real(funcion, args) {
    var r = await cliente.rpc(funcion, args || {});
    if (!r.error) { marcar(false); return r.data; }
    var m = r.error.message || '', e = new Error(m), s = sesion();
    e.codigo = m;
    e.sinRed = !r.status || r.status >= 500 || /Failed to fetch|NetworkError|Load failed/i.test(m);
    // Sin poder renovar la sesión, la base responde «sin permiso» como si nadie hubiera entrado: si la sesión sigue en el
    // móvil es que no hubo red para renovarla; si ya no está, ha caducado de verdad.
    if (!e.sinRed && SIN_RED && (r.status === 401 || /JWT|permission denied/i.test(m))) {
      if (!s) { e = new Error('SESION_CADUCADA'); e.codigo = 'SESION_CADUCADA'; }
      else if ((s.expires_at || 0) * 1000 < Date.now() + 5000) e.sinRed = true;
    }
    if (!e.sinRed) { marcar(false); notar(e, funcion); }   // v0.81: un fallo de la base que no es de los conocidos
    throw e;
  }
  function llamar(funcion, args, op) {
    args = args || {};
    var lee = SIN_RED && LECTURAS[funcion];
    if (!lee) { vuelta = 0; return real(funcion, args).catch(function (e) { if (e.sinRed && sesion()) marcar(true); throw e; }); }
    var copia = buscarCopia(funcion, args, op && op.cubre);
    // Recién vuelta la red, lo que acaba de llegar vale (si no, con mala señal se volvería a pedir sin fin).
    if (copia && Date.now() - vuelta < 3000 && copia.t >= vuelta) return Promise.resolve(copia.d);
    var p = real(funcion, args).then(function (d) { guardarCopia(funcion, args, d); return d; });
    if (copia && (red.sin || navigator.onLine === false)) { p.catch(function () { /* sigue sin red */ }); marcar(true); return Promise.resolve(copia.d); }
    return new Promise(function (bien, mal) {
      var plazo = setTimeout(function () { sinRed(Object.assign(new Error('Failed: plazo'), { sinRed: true })); }, !copia ? PLAZO_SIN_COPIA : ((sesion() || {}).expires_at || 0) * 1000 < Date.now() ? PLAZO_CADUCADA : PLAZO_CON_COPIA);
      function sinRed(e) { marcar(true); if (copia) bien(copia.d); else mal(e); }
      p.then(function (d) { clearTimeout(plazo); bien(d); }, function (e) { clearTimeout(plazo); if (e.sinRed) sinRed(e); else mal(e); });
    });
  }
  // El dictado añade a veces espacios o un punto al final del correo.
  function limpiarCorreo(c) { return String(c || '').trim().replace(/[\s.]+$/, '').toLowerCase(); }

  // v0.10.25: ¿está encendida la entrada con Google en Supabase? (Authentication → Providers → Google).
  // Si no lo está, o no hay conexión, la app enseña directamente el correo y la contraseña.
  var googleListo = null;
  function hayGoogle() {
    if (!googleListo) googleListo = fetch(URL_BASE + '/auth/v1/settings', { headers: { apikey: CLAVE_PUBLICABLE } })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { return !!(j && j.external && j.external.google); }, function () { return false; });
    return googleListo;
  }

  raiz.TurnosBase = { url: URL_BASE, clave: CLAVE_PUBLICABLE, cliente: cliente, llamar: llamar, mensaje: mensaje, limpiarCorreo: limpiarCorreo, hayGoogle: hayGoogle,
    red: function () { return red; }, sesion: sesion, olvidarSesion: olvidarSesion, olvidarCopias: olvidarCopias,
    notar: notar, pantalla: null };
})(this);
