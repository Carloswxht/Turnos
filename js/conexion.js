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
    MES_VACIO: 'Este mes aún no tiene turnos: prepárelo antes de enviarlo.',
    NOVEDAD_SOLAPADA: 'Esta persona ya tiene una novedad en esas fechas. Cambie esa en lugar de apuntar otra.',
    EMAIL_NO_VALIDO: 'El correo no es válido.',
    EMAIL_EN_USO: 'Ese correo ya tiene una cuenta en autonomIA Lab. Use otro.',
    PASSWORD_CORTA: 'La contraseña debe tener al menos 8 caracteres.',
    NOMBRE_EN_USO: 'Ya hay un rol con ese nombre.',
    YA_HAY_DATOS: 'La empresa ya tiene datos: el ejemplo solo se carga en una empresa vacía.',
    LOGO_NO_VALIDO: 'El logo debe ser una dirección que empiece por https://',
    ICONO_NO_VALIDO: 'El icono no es válido. Elija otra imagen.',
    TELEFONO_NO_VALIDO: 'El teléfono no es válido. Escríbalo solo con números, por ejemplo 612 345 678.',
    ARCHIVO_NO_VALIDO: 'Esa imagen no vale. Elija otra (una foto o un PNG).',
    ARCHIVO_GRANDE: 'La imagen es demasiado grande. Elija otra más pequeña.',
    DEMASIADOS: 'Se ha llegado al máximo permitido.',
    DEMASIADOS_INTENTOS: 'Demasiados cambios seguidos. Espere un rato y vuelva a intentarlo.',
    SLUG_NO_VALIDO: 'La dirección corta solo admite minúsculas, números y guiones (de 2 a 40).',
    SLUG_EN_USO: 'Esa dirección corta ya la usa otra empresa. Elija otra.',
    NO_EXISTE: 'Esa empresa no existe.',
    FALTA_PERSONA: 'Elija quién es esta persona en el cuadrante: así verá solo sus turnos.',
    PERSONA_CON_CUENTA: 'Esa persona del cuadrante ya tiene una cuenta. Elija otra.'
  };
  function mensaje(error) {
    var m = String((error && (error.message || error.error_description)) || error || '');
    for (var k in MENSAJES) if (m.indexOf(k) >= 0) return MENSAJES[k];
    if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/security purposes|rate limit|after \d+ seconds/i.test(m)) return 'Espere un minuto antes de pedir otro correo.';
    if (/fetch|network|Failed/i.test(m)) return 'No hay conexión. Compruebe internet y vuelva a intentarlo.';
    return 'Algo ha fallado. Vuelva a intentarlo.';
  }
  // ---------- v0.66 · la app funciona sin internet (bases v28; Carlos, 26 dic: «Sí») ----------
  // Cada lectura buena se guarda en el móvil, de la cuenta que ha entrado. Si la base no responde (sin red, bloqueo, muy
  // lenta), se contesta con esa copia y se avisa arriba «Sin conexión · datos de hoy a las 8:15». Nunca se inventa: si la
  // copia no llega a las fechas que hacen falta (op.cubre), da error de conexión. Lo que se guarda en la base va siempre
  // directo. Se borra al salir o si la cuenta deja de tener acceso. En false, como la v0.65.
  var SIN_RED = true;
  var CLAVE_SESION = raiz.TURNOS_SESION || 'turnos-sesion', INDICE = 'turnos-copia';
  var LECTURAS = { yo_turnos: 1, esperas_turnos: 1, matices_turnos: 1, telefonos_turnos: 1, tareas_turnos: 1, equipo_turnos: 1,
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
    if (!e.sinRed) marcar(false);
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
    red: function () { return red; }, sesion: sesion, olvidarSesion: olvidarSesion, olvidarCopias: olvidarCopias };
})(this);
