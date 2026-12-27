// =====================================================================
// Turnos · Edge Function «subir-logo-turnos» (v0.69, 27 dic 2026; bases v24)
// ---------------------------------------------------------------------
// Única puerta para subir el logo de una empresa al almacén «logos-turnos». La web manda la imagen ya reducida
// (PNG cuadrado de 512 px) y aquí, con la clave secreta que solo existe dentro de Supabase:
//   1. se comprueba que es de verdad PNG (512 × 512), JPG o WebP y que no pasa de 2 MB;
//   2. se comprueba de quién es la sesión y se pregunta a la base para qué empresa puede
//      (public.logo_permiso_turnos: el dueño, la suya; la cuenta de plataforma, la de x-negocio);
//   3. se guarda en <empresa>/<al azar>.<ext> (nunca se pisa ni se borra uno anterior) y se devuelve su dirección.
// La web guarda después esa dirección con guardar_logo_turnos o plataforma_logo_turnos.
//
// Petición: POST con el archivo en crudo, Content-Type de la imagen, Authorization: Bearer <sesión> y, solo la
// plataforma, x-negocio: <número>. Respuesta: { url }  ·  o { codigo } con el error.
// Desplegar con verify_jwt = false: la sesión se comprueba aquí mismo.
// =====================================================================

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info, x-negocio',
  'Access-Control-Max-Age': '86400',
};
const MAX_BYTES = 2 * 1024 * 1024;
const TOPE_LECTURA = 20 * 1024 * 1024;
const BUCKET = 'logos-turnos';
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

function respuesta(status: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
function fallo(codigo: string, status = 400) { return respuesta(status, { codigo }); }

// ¿El contenido es lo que dice ser? El PNG, además, de 512 × 512 (puede salir como icono al instalar la app).
export function vale(b: Uint8Array, mime: string): boolean {
  if (b.length < 24) return false;
  const txt = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (mime === 'image/png') {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return v.getUint32(0) === 0x89504E47 && v.getUint32(4) === 0x0D0A1A0A && v.getUint32(16) === 512 && v.getUint32(20) === 512;
  }
  if (mime === 'image/jpeg') return b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF;
  if (mime === 'image/webp') return txt(0, 4) === 'RIFF' && txt(8, 4) === 'WEBP';
  return false;
}

// Lee el archivo. Si pasa de 2 MB devuelve null, pero lo termina de recibir (sin guardarlo): si se contesta antes de
// recibirlo entero, Supabase no entrega la respuesta y quien lo manda se queda esperando (v0.69.1). Como mucho, 20 MB.
async function leer(req: Request): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array(0);
  const lector = req.body.getReader();
  let trozos: Uint8Array[] = [], total = 0;
  while (true) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total <= MAX_BYTES) trozos.push(value); else trozos = [];
    if (total > TOPE_LECTURA) { lector.cancel().catch(() => {}); break; }
  }
  if (total > MAX_BYTES) return null;
  const b = new Uint8Array(total);
  let i = 0;
  for (const t of trozos) { b.set(t, i); i += t.length; }
  return b;
}

// De quién es la sesión que manda la web (o '' si no hay o no vale).
async function quien(req: Request, url: string, clave: string): Promise<string> {
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(\S+)$/i);
  if (!m || m[1] === clave || m[1].startsWith('sb_')) return '';
  try {
    const r = await fetch(url + '/auth/v1/user', { headers: { apikey: clave, Authorization: 'Bearer ' + m[1] } });
    if (!r.ok) return '';
    const u = await r.json();
    return u && typeof u.id === 'string' && /^[0-9a-f-]{36}$/.test(u.id) ? u.id : '';
  } catch (_) {
    return '';
  }
}

async function permiso(url: string, clave: string, auth: string, negocio: number | null): Promise<number> {
  const r = await fetch(url + '/rest/v1/rpc/logo_permiso_turnos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: clave, Authorization: 'Bearer ' + clave },
    body: JSON.stringify({ p_auth: auth, p_negocio: negocio }),
  });
  const texto = await r.text();
  if (!r.ok) {
    let codigo = 'ERROR_SERVIDOR';
    try { const m = String(JSON.parse(texto).message || ''); if (/^[A-Z_]+$/.test(m)) codigo = m; } catch (_) { /* sin JSON */ }
    if (codigo === 'ERROR_SERVIDOR') console.error('logo_permiso_turnos', r.status, texto);
    throw new Error(codigo);
  }
  const n = Number(JSON.parse(texto));
  if (!Number.isInteger(n) || n <= 0) throw new Error('ERROR_SERVIDOR');
  return n;
}

function azar() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function atender(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return fallo('METODO', 405);

  const url = Deno.env.get('SUPABASE_URL');
  const clave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !clave) { console.error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY'); return fallo('ERROR_SERVIDOR', 500); }

  const mime = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = EXT[mime];
  if (!ext) return fallo('ARCHIVO_NO_VALIDO');
  const pedido = (req.headers.get('x-negocio') || '').trim();
  if (pedido && !/^[1-9][0-9]{0,8}$/.test(pedido)) return fallo('FALTAN_DATOS');

  let bytes: Uint8Array | null;
  try { bytes = await leer(req); } catch (_) { return fallo('FALTAN_DATOS'); }
  if (!bytes) return fallo('ARCHIVO_GRANDE', 413);
  if (!vale(bytes, mime)) return fallo('ARCHIVO_NO_VALIDO');

  const auth = await quien(req, url, clave);
  if (!auth) return fallo('SESION_CADUCADA', 401);

  try {
    const negocio = await permiso(url, clave, auth, pedido ? Number(pedido) : null);
    const ruta = `${negocio}/${azar()}.${ext}`;
    const r = await fetch(`${url}/storage/v1/object/${BUCKET}/${ruta}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + clave, apikey: clave, 'Content-Type': mime, 'Cache-Control': 'max-age=31536000', 'x-upsert': 'false' },
      body: bytes,
    });
    if (!r.ok) { console.error('Storage', r.status, await r.text()); return fallo('ERROR_SERVIDOR', 500); }
    return respuesta(200, { url: `${url}/storage/v1/object/public/${BUCKET}/${ruta}` });
  } catch (e) {
    const codigo = e instanceof Error && /^[A-Z_]+$/.test(e.message) ? e.message : 'ERROR_SERVIDOR';
    return fallo(codigo, codigo === 'ERROR_SERVIDOR' ? 500 : (codigo === 'SESION_CADUCADA' ? 401 : 403));
  }
}

Deno.serve(atender);
