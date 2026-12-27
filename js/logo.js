/* Turnos · el logo de la empresa, elegido del móvil (v0.69, bases v24). Lo usan «Aspecto» (el dueño) y la plataforma.
   La imagen se encaja sin recortar en un cuadrado blanco de 512 px y se sube con la Edge Function «subir-logo-turnos»;
   después se guarda su dirección en la base (guardar_logo_turnos o plataforma_logo_turnos). */
(function (raiz) {
  'use strict';
  var LADO = 512, MARGEN = 24;
  // v0.69.1 (Carlos, 27 dic: «si hay un archivo de más de 2 megas, dile máximo 2 megabytes y ya»). En 0, sin máximo:
  // la app reduce cualquier imagen a 512 px antes de subirla.
  var MAX_ARCHIVO = 2 * 1024 * 1024, TEXTO_MAX = 'Máximo 2 MB.';

  // Sin recortar nunca: una imagen ya cuadrada llena el cuadro; una ancha o alta lleva un poco de margen blanco.
  function preparar(archivo) {
    return new Promise(function (bien, mal) {
      var url = URL.createObjectURL(archivo), img = new Image();
      function no() { URL.revokeObjectURL(url); mal(new Error('IMAGEN')); }
      img.onload = function () {
        try {
          var a = img.naturalWidth || LADO, b = img.naturalHeight || LADO;
          var m = Math.abs(a - b) <= Math.max(a, b) * 0.02 ? 0 : MARGEN, e = Math.min((LADO - 2 * m) / a, (LADO - 2 * m) / b);
          var cv = document.createElement('canvas'); cv.width = cv.height = LADO;
          var g = cv.getContext('2d'), w = Math.max(1, Math.round(a * e)), hh = Math.max(1, Math.round(b * e));
          g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, LADO, LADO); g.imageSmoothingQuality = 'high';
          g.drawImage(img, Math.round((LADO - w) / 2), Math.round((LADO - hh) / 2), w, hh);
          cv.toBlob(function (x) { URL.revokeObjectURL(url); x ? bien(x) : mal(new Error('IMAGEN')); }, 'image/png');
        } catch (x) { no(); }
      };
      img.onerror = no;
      img.src = url;
    });
  }

  async function subir(blob, negocio) {
    var B = raiz.TurnosBase, s = await B.cliente.auth.getSession(), t = s && s.data && s.data.session && s.data.session.access_token;
    if (!t) throw new Error('SESION_CADUCADA');
    var cab = { apikey: B.clave, Authorization: 'Bearer ' + t, 'Content-Type': 'image/png' };
    if (negocio) cab['x-negocio'] = String(negocio);
    var r = await fetch(B.url + '/functions/v1/subir-logo-turnos', { method: 'POST', body: blob, headers: cab });
    var j = {}; try { j = await r.json(); } catch (x) { /* sin JSON */ }
    if (!r.ok || !j.url) throw new Error(j.codigo || 'ERROR_SERVIDOR');
    return j.url;
  }

  /* Los botones: elegir, ver cómo queda, guardar o cancelar, y quitar.
     o = { h, btn, sec, actual, negocio (solo la plataforma), ver(url o null), poner(url o null) → promesa con la marca,
           preguntar() → promesa sí/no, avisar(texto) } */
  function bloque(o) {
    var h = o.h, actual = o.actual || null, nuevo = null, nuevoUrl = null;
    var err = h('p', { clase: 'error', id: 'logo-error', role: 'alert' }); err.hidden = true;
    var estado = h('p', { clase: 'nota', id: 'logo-estado' });
    var archivo = h('input', { type: 'file', accept: 'image/*', id: 'logo-archivo', 'aria-label': 'Imagen del logo' }); archivo.hidden = true;
    function boton(id, texto, clase) { return h('button', { type: 'button', id: id, clase: clase, texto: texto }); }
    var elegir = boton('logo-elegir', '', o.sec), guardar = boton('logo-guardar', 'Guardar este logo', o.btn),
      cancelar = boton('logo-cancelar', 'Cancelar', o.sec), quitar = boton('logo-quitar', 'Quitar el logo', o.sec);
    // Mientras elige (el móvil abre otra pantalla) o no ha guardado, la app no se recarga sola por una versión nueva (F1, F4).
    function aMedias(si) { if (si) caja.setAttribute('data-a-medias', ''); else caja.removeAttribute('data-a-medias'); }
    function mostrar() {
      estado.textContent = nuevo ? 'Así quedará. Si le gusta, pulse «Guardar este logo».'
        : actual ? 'Sale en la app, al entrar, en los correos y en los informes.' : 'Ahora sale la inicial. Elija el logo entre las fotos de su móvil.';
      elegir.textContent = actual ? 'Cambiar el logo' : 'Elegir una imagen';
      elegir.hidden = !!nuevo; guardar.hidden = cancelar.hidden = !nuevo; quitar.hidden = !!nuevo || !actual;
      o.ver(nuevoUrl || actual);
    }
    function soltar() { if (nuevoUrl) URL.revokeObjectURL(nuevoUrl); nuevo = null; nuevoUrl = null; }
    function mal(texto) { err.textContent = texto; err.hidden = false; }
    function ocupado(si) { [elegir, guardar, cancelar, quitar].forEach(function (b) { b.disabled = si; }); guardar.textContent = si ? 'Guardando…' : 'Guardar este logo'; }
    elegir.addEventListener('click', function () { err.hidden = true; archivo.value = ''; aMedias(true); archivo.click(); });
    archivo.addEventListener('cancel', function () { aMedias(!!nuevo); });
    archivo.addEventListener('change', async function () {
      var f = archivo.files && archivo.files[0]; if (!f) return;
      err.hidden = true; soltar();
      if (MAX_ARCHIVO && f.size > MAX_ARCHIVO) { mal(TEXTO_MAX); aMedias(false); mostrar(); return; }
      try { nuevo = await preparar(f); nuevoUrl = URL.createObjectURL(nuevo); }
      catch (x) { mal('Esa imagen no se puede abrir. Pruebe con otra (una foto o un PNG).'); }
      aMedias(!!nuevo); mostrar();
    });
    cancelar.addEventListener('click', function () { soltar(); aMedias(false); err.hidden = true; mostrar(); });
    guardar.addEventListener('click', async function () {
      err.hidden = true; ocupado(true);
      try { actual = (await o.poner(await subir(nuevo, o.negocio))).logo || null; soltar(); aMedias(false); o.avisar('Logo guardado.'); }
      catch (x) { mal(/ARCHIVO_GRANDE/.test(x && x.message) ? TEXTO_MAX : raiz.TurnosBase.mensaje(x)); }
      ocupado(false); mostrar();
    });
    quitar.addEventListener('click', async function () {
      if (!(await o.preguntar())) return;
      err.hidden = true; ocupado(true);
      try { actual = (await o.poner(null)).logo || null; o.avisar('Logo quitado.'); }
      catch (x) { mal(raiz.TurnosBase.mensaje(x)); }
      ocupado(false); mostrar();
    });
    var caja = h('div', { clase: 'logo-bloque', id: 'logo-bloque' }, err, estado, archivo, h('div', { clase: 'ico-botones' }, elegir, guardar, cancelar, quitar));
    mostrar();
    return caja;
  }
  // El logo subido sirve también de icono al instalar la app si no se ha puesto otro (lo mismo que hace la base).
  function deIcono(url) { return /\/logos-turnos\/\d+\/[0-9a-f]{24}\.png$/.test(url || '') ? url : null; }
  raiz.TurnosLogo = { preparar: preparar, subir: subir, bloque: bloque, deIcono: deIcono };
})(window);
