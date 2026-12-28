// =====================================================================
// Turnos · Edge Function «clima-turnos» (v0.76, 28 dic 2026)
// ---------------------------------------------------------------------
// La previsión por horas de AEMET para un municipio, con la probabilidad de lluvia. Hace falta porque aemet.es no deja que
// el móvil le pregunte directamente (no da permiso CORS) y publica en XML. AEMET autoriza el uso citándola (aemet.es, nota legal).
// Petición: GET ?m=41091 (código INE del municipio; nada más: ni comunidad, ni dirección, ni quién pregunta).
// Respuesta: { m, l: [[ 'AAAA-MM-DD HH' (hora de España), grados, código del cielo, mm, viento km/h, % de lluvia o null ], …] }
//   o { codigo } con el error. No lee ni escribe en la base ni usa la clave secreta. Solo para quien ha entrado en la app:
//   la sesión se comprueba aquí mismo (como subir-logo-turnos), por eso se despliega con verify_jwt = false.
// =====================================================================
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info' };
const FRESCO = 20 * 60000, MAX = 300;
const guardado = new Map<string, { t: number; cuerpo: string }>();

function responder(estado: number, cuerpo: string, cache = 'no-store') {
  return new Response(cuerpo, { status: estado, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': cache } });
}
const dos = (n: number) => ('0' + n).slice(-2);

export function leerAemet(xml: string) {
  const prob: Record<string, number> = {}, filas: (string | number | null)[][] = [];
  const dias = [...xml.matchAll(/<dia fecha="(\d{4}-\d{2}-\d{2})[^"]*"[^>]*>([\s\S]*?)<\/dia>/g)];
  // La probabilidad viene por tramos de 6 horas («0713» = de 7:00 a 13:00; «1901» acaba al día siguiente).
  for (const [, fecha, dentro] of dias) {
    for (const [, a, b, v] of dentro.matchAll(/<prob_precipitacion periodo="(\d{2})(\d{2})">\s*(\d+)\s*</g)) {
      const fin = +b > +a ? +b : +b + 24, p = fecha.split('-').map(Number);
      for (let x = +a; x < fin; x++) prob[new Date(Date.UTC(p[0], p[1] - 1, p[2], x)).toISOString().slice(0, 13).replace('T', ' ')] = Math.min(100, +v);
    }
  }
  for (const [, fecha, dentro] of dias) {
    const de = (campo: string) => { const o: Record<string, string> = {}; for (const [, h, v] of dentro.matchAll(new RegExp('<' + campo + ' periodo="(\\d{2})"[^>]*>\\s*([^<\\s]+)\\s*<', 'g'))) o[h] = v; return o; };
    const cielo = de('estado_cielo'), temp = de('temperatura'), mm = de('precipitacion'), viento: Record<string, number> = {};
    for (const [, h, v] of dentro.matchAll(/<viento periodo="(\d{2})">[\s\S]*?<velocidad>\s*(\d+)\s*</g)) viento[h] = +v;
    for (let i = 0; i < 24; i++) {
      const h = dos(i), k = fecha + ' ' + h;
      if (!/^\d{2}n?$/.test(cielo[h] || '') || !/^-?\d+$/.test(temp[h] || '')) continue;   // sin dato: no se inventa
      filas.push([k, +temp[h], cielo[h], +mm[h] || 0, viento[h] || 0, prob[k] ?? null]);
    }
  }
  return filas;
}

async function haEntrado(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') || '', apikey = req.headers.get('apikey') || '', url = Deno.env.get('SUPABASE_URL');
  if (!url || !apikey || !/^Bearer \S+$/.test(auth)) return false;
  try {
    const r = await fetch(url + '/auth/v1/user', { headers: { apikey, Authorization: auth }, signal: AbortSignal.timeout(6000) });
    return r.ok && !!(await r.json()).id;
  } catch (_) { return false; }
}

export async function atender(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'GET') return responder(405, '{"codigo":"METODO_NO_VALIDO"}');
  const m = new URL(req.url).searchParams.get('m') || '';
  if (!/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(m)) return responder(400, '{"codigo":"MUNICIPIO_NO_VALIDO"}');
  if (!await haEntrado(req)) return responder(401, '{"codigo":"SESION_CADUCADA"}');
  const g = guardado.get(m);
  if (g && Date.now() - g.t < FRESCO) return responder(200, g.cuerpo, 'private, max-age=600');
  try {
    const r = await fetch('https://www.aemet.es/xml/municipios_h/localidad_h_' + m + '.xml', { signal: AbortSignal.timeout(8000) });
    if (r.status === 404) return responder(404, '{"codigo":"MUNICIPIO_NO_VALIDO"}');
    if (!r.ok) throw new Error('AEMET_' + r.status);
    const l = leerAemet(await r.text());
    if (!l.length) throw new Error('AEMET_VACIO');
    const cuerpo = JSON.stringify({ m, l });
    if (guardado.size >= MAX) guardado.delete(guardado.keys().next().value!);
    guardado.set(m, { t: Date.now(), cuerpo });
    return responder(200, cuerpo, 'private, max-age=600');
  } catch (e) {
    console.error('clima-turnos', m, String(e));
    return responder(502, '{"codigo":"AEMET_NO_RESPONDE"}');
  }
}
Deno.serve(atender);
