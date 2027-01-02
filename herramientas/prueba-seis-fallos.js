// v0.95 · Los seis fallos de la revisión a fondo, de punta a punta a 390 px, con las funciones *_turnos de verdad en un Postgres
// local (Supabase de mentira): archivar comunidad y persona, decir la verdad al guardar, dos sitios a la vez, dos personas
// cambiando el mismo turno y corregir un correo.
// Uso: PGHOST=/tmp PGPORT=5433 PGUSER=postgres NODE_PATH=<playwright y pg> CAP=<capturas> node herramientas/prueba-seis-fallos.js → SEIS_WEB_OK
const { chromium } = require('playwright'), { Client } = require('pg');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..'), CAP = process.env.CAP || '/tmp', SB = 'https://dorunbacwnkwdatfscri.supabase.co';
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  let f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(d); } });
}).listen(8782);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, email) => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }) + '.firma';
const subDe = (h) => { try { return JSON.parse(Buffer.from((h || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch (e) { return null; } };
let bien = 0; const fallos = [];
const ok = (c, t, extra) => { if (c) bien++; else { fallos.push(t); console.log('FALLA', t, extra === undefined ? '' : JSON.stringify(extra)); } };

(async () => {
  execSync('dropdb --if-exists turnos_seisweb && createdb turnos_seisweb');
  const orden = '12-turnos-base 13-turnos-plataforma 13-turnos-enlaces 13-turnos-roles 13-turnos-cuatro-roles 14-turnos-cuadrante-mes 18-turnos-borrador 18-turnos-novedades 19-turnos-manifiesto 19-turnos-icono 19-turnos-telefonos 20-turnos-envio-comunidad 20-turnos-esperas 20-turnos-historial 24-turnos-tareas 24-turnos-limpiadora 25-turnos-novedades-gestoria 25-turnos-vistos 26-turnos-nombre-miembro 27-turnos-logo 28-turnos-recuperar 28-turnos-errores 29-turnos-telefono-comunidad 29-turnos-preguntar-app 30-turnos-una-pregunta 30-turnos-acceso-administracion 30-turnos-seis-fallos'.split(' ');
  execSync('psql -q -X -v ON_ERROR_STOP=1 -d turnos_seisweb -f pruebas/base-simulada.sql ' + orden.map((o) => '-f datos/cambios/2026-12-' + o + '.sql').join(' ') + ' -f datos/cambios/2027-01-02-turnos-apps-que-se-suman.sql -f datos/cambios/2027-01-02-turnos-sin-publicar.sql', { cwd: RAIZ, env: Object.assign({}, process.env, { PGOPTIONS: '-c client_min_messages=warning' }) });
  const db = new Client({ database: 'turnos_seisweb' }); await db.connect();
  const uno = async (q, p) => Object.values((await db.query(q, p)).rows[0] || { x: null })[0];
  await db.query(`select privado.alta_empresa_turnos('Conserjería Prueba', 'prueba', 'dueno@prueba.es', 'Carlos')`);
  const N = await uno(`select id from comun.negocios where slug = 'prueba'`);
  const com = {}, per = {}, tur = {};
  for (const n of ['Edificio Sur', 'Edificio Norte']) com[n] = await uno('insert into turnos.comunidades_turnos (negocio_id, nombre) values ($1, $2) returning id', [N, n]);
  for (const n of ['Ana', 'Luis', 'Juan', 'Pedro']) per[n] = await uno('insert into turnos.trabajadores_turnos (negocio_id, nombre, telefono) values ($1, $2, $3) returning id', [N, n + ' Prueba', n === 'Luis' ? null : '600000000']);
  const HOY = await uno(`select to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD')`), dia = (n) => { const d = new Date(HOY + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const turno = (c, n, a, b, p) => uno('insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id) values ($1,$2,$3,$4,$5,$6) returning id', [N, com[c], dia(n), a, b, p ? per[p] : null]);
  tur.t1 = await turno('Edificio Sur', 3, '20:00', '08:00');          // sin cubrir
  tur.t2 = await turno('Edificio Sur', 5, '00:00', '08:00', 'Juan');  // lo tiene Juan
  tur.t3 = await turno('Edificio Norte', 3, '21:00', '23:00', 'Pedro');
  tur.t4 = await turno('Edificio Norte', 7, '07:00', '15:00');
  await db.query(`insert into turnos.envios_comunidad_turnos (negocio_id, mes, comunidad_id) select $1, m::date, c from unnest($2::bigint[]) c, generate_series(date_trunc('month', $3::date), date_trunc('month', $3::date) + interval '1 month', interval '1 month') m`, [N, [com['Edificio Sur']], HOY]);
  let cola = Promise.resolve();
  const como = (sub, sql, v) => (cola = cola.catch(() => {}).then(async () => {
    await db.query('begin');
    try {
      await db.query(`select set_config('prueba.uid', $1, true)`, [sub || '']); await db.query(`set local role ${sub ? 'authenticated' : 'anon'}`);
      const r = await db.query(sql, v); await db.query('commit'); return Object.values(r.rows[0])[0];
    } catch (e) { await db.query('rollback'); throw e; }
  }));
  const sub = async (email) => uno('select auth_id from comun.usuarios where email = $1', [email]);
  const dueno = await sub('dueno@prueba.es');
  const acceso = async (email, rol, quien) => como(dueno, `select public.dar_acceso_turnos($1::jsonb)`, [JSON.stringify({ email, nombre: quien || 'María', rol_id: await uno('select id from turnos.roles_turnos where negocio_id = $1 and nombre = $2', [N, rol]), trabajador_id: per[quien] || null })]);
  await acceso('ana@prueba.es', 'Conserje', 'Ana'); await acceso('luis@prueba.es', 'Limpiadora', 'Luis'); await acceso('pedro@prueba.es', 'Conserje', 'Pedro'); await acceso('admin@prueba.es', 'Administración');
  await db.query(`update comun.usuarios set password_hash = crypt('clave-prueba-1', gen_salt('bf', 4))`);

  const errores = [], llamadas = [], correos = [];
  let cortada = false;
  async function falso(route) {
    if (cortada) return route.abort('internetdisconnected');
    const req = route.request(), url = new URL(req.url()), c = (() => { try { return req.postDataJSON(); } catch (e) { return null; } })();
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    if (url.pathname === '/auth/v1/token') {
      const id = await uno(`select auth_id from comun.usuarios where email = lower($1)`, [c.email]);
      const u = { id, email: c.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
      return json(200, { access_token: jwt(id, c.email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: u });
    }
    if (url.pathname === '/auth/v1/recover') { correos.push([c.email, url.searchParams.get('redirect_to')]); return json(200, {}); }
    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/); if (!m) return json(200, {});
    const args = c || Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'apikey')), ks = Object.keys(args);
    llamadas.push(m[1]);
    try {
      return json(200, await como(subDe(req.headers().authorization), `select to_jsonb(public.${m[1]}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}))`,
        ks.map((k) => k === 'p_festivos' ? JSON.stringify(args[k]) : args[k] === null || Array.isArray(args[k]) ? args[k] : typeof args[k] === 'object' ? JSON.stringify(args[k]) : String(args[k]))));
    } catch (e) { return json(400, { code: 'P0001', message: e.message }); }
  }
  const b = await chromium.launch();
  async function entrar(correo, letra) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    await ctx.route(SB + '/**', falso); await ctx.route(/api\.met\.no|nominatim|clima-turnos/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errores.push(correo + ': ' + e.message));
    p.on('console', (m) => m.type() === 'error' && !/400|404/.test(m.text()) && errores.push(correo + ': ' + m.text()));
    await p.goto('http://localhost:8782/'); await p.waitForSelector('#entrar-correo, #otro-metodo, .entrar h1');
    if (!(await p.locator('#entrar-correo').isVisible())) await p.getByText('Otro método de ingreso').click();
    await p.fill('#entrar-correo', correo); await p.fill('#entrar-clave', 'clave-prueba-1'); await p.click('#entrar-boton'); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(700);
    if (letra) { await p.addStyleTag({ content: '' }); await p.evaluate((z) => { document.documentElement.style.zoom = z; }, letra); }
    return p;
  }
  const foto = (p, n) => p.screenshot({ path: CAP + '/sf-' + n + '.png' });
  const ancha = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const quien = (t) => uno('select w.nombre from turnos.turnos_dia_turnos t left join turnos.trabajadores_turnos w on w.id = t.trabajador_id where t.id = $1', [t]);
  const volver = async (p) => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
  const recargar = async (p) => { await p.reload(); await p.waitForSelector('.cab:not([hidden])'); await p.waitForTimeout(800); };

  // Administración abre un turno del mes.
  let a = await entrar('admin@prueba.es');
  async function abrir(t, c, n) {
    if (await a.locator('#turno-cerrar').count()) { await a.click('#turno-cerrar'); await a.waitForTimeout(300); }
    await a.evaluate(() => { const b = [...document.querySelectorAll('#tabs button')].find((x) => /Turnos/.test(x.textContent)); b.click(); }); await a.waitForTimeout(500);
    const mes = dia(n).slice(0, 7), cab = async () => a.locator('.mes-fila').innerText();
    if (!(await cab()).includes(c)) { await a.locator('.mes-fila .mf-b').first().click(); await a.waitForTimeout(250); await a.locator('#desplegable button', { hasText: c }).first().click(); await a.waitForTimeout(400); }
    const nom = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][Number(mes.slice(5)) - 1];
    if (!(await cab()).includes(nom)) { await a.locator('.mes-fila .mf-b').nth(1).click(); await a.waitForTimeout(250); await a.locator('#desplegable button', { hasText: nom }).first().click(); await a.waitForTimeout(700); }
    await a.locator(`#dia-${dia(n)} .mesl-t`).first().click(); await a.waitForSelector('.opciones .op[data-id]'); await a.waitForTimeout(300);
  }
  const elegir = async (n) => { if (!(await a.locator(`.op[data-id="${per[n]}"]`).isVisible())) await a.click('#ver-ocupados'); await a.locator(`.op[data-id="${per[n]}"]`).evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.click(); }); await a.waitForTimeout(500); };


  const avisoTxt = async (p) => (await p.locator('#siguiente').count()) ? p.locator('#siguiente .sg-t').innerText() : p.locator('#aviso').innerText();
  const poner = async (n, no) => { await elegir(n); await a.click('#guardar-turno'); await a.waitForSelector('#conf-dia'); const t = await a.locator('#conf-dia').innerText(); if (no) await a.click('#conf-no'); else await a.click('#conf-si'); await a.waitForTimeout(700); return t; };
  const fila = (n) => a.locator(`#dia-${dia(n)}`).innerText();
  const tab = async (p, re) => { await p.evaluate((r) => [...document.querySelectorAll('#tabs button')].find((x) => new RegExp(r).test(x.textContent)).click(), re); await p.waitForTimeout(500); };

  // 3 · Lo que dice al guardar es verdad.
  await abrir(tur.t1, 'Edificio Sur', 3); await poner('Juan');
  ok(/Juan no tiene la app: avísele usted/.test(await avisoTxt(a)), 'sin la app: lo dice', await avisoTxt(a)); await foto(a, '1-sin-app');
  await a.click('#deshacer-turno'); await a.waitForTimeout(800); ok(await quien(tur.t1) === null && /queda como estaba/.test(await a.locator('#aviso').innerText()), 'deshacer');
  await abrir(tur.t1, 'Edificio Sur', 3); await poner('Ana'); ok(/Ana ya lo ve en su app/.test(await avisoTxt(a)), 'con la app', await avisoTxt(a));
  await como(dueno, 'select public.guardar_novedad_turnos($1::jsonb)', [JSON.stringify({ trabajador_id: per.Luis, novedad: 'vacaciones', desde: dia(1), hasta: dia(9) })]); await recargar(a);
  const noDeja = async (n) => { await a.click('#ver-ocupados'); const x = a.locator(`[data-ocup="${per[n]}"]`); await x.scrollIntoViewIfNeeded(); await x.click(); return { t: await x.innerText(), libre: await a.locator(`.op[data-id="${per[n]}"]`).count(), boton: await a.locator('#guardar-turno').isDisabled() }; };
  await abrir(tur.t1, 'Edificio Sur', 3); let x = await noDeja('Luis'); ok(/Vacaciones/.test(x.t) && !x.libre && x.boton, 'de vacaciones: no se puede elegir', x); await a.click('#turno-cerrar'); await a.waitForTimeout(300);

  // 4 · En dos sitios a la vez.
  await abrir(tur.t1, 'Edificio Sur', 3); x = await noDeja('Pedro'); await foto(a, '2-ocupado');
  ok(/Trabaja de 21:00 a 23:00 en Edificio Norte/.test(x.t) && !x.libre && x.boton, 'trabaja en otro sitio: no se puede elegir', x); ok(await ancha(a) <= 0, 'cabe'); await a.click('#turno-cerrar'); await a.waitForTimeout(300);
  // Pedro queda ocupado mientras María ya lo tenía elegido: la base no lo deja.
  const malo = await como(dueno, 'select public.cambiar_turnos_dia_turnos($1,$2)', [[tur.t1], per.Pedro]).then(() => '', (e) => String(e.message)); ok(/PERSONA_OCUPADA/.test(malo), 'la base tampoco deja', malo);
  // Lo que ya estuviera guardado de antes se ve, para arreglarlo.
  await db.query('alter table turnos.turnos_dia_turnos disable trigger sin_solape'); await db.query('update turnos.turnos_dia_turnos set trabajador_id = $1 where id = $2', [per.Pedro, tur.t1]); await db.query('alter table turnos.turnos_dia_turnos enable trigger sin_solape');
  await recargar(a); await tab(a, 'Inicio'); ok(/Pedro Prueba está en dos sitios a la vez/.test(await a.locator('#pend-solapes').innerText()), 'lo de antes, en Pendiente'); let t = '';
  await como(dueno, 'select public.cambiar_turnos_dia_turnos($1,$2)', [[tur.t1], per.Ana]);
  await como(dueno, 'select public.guardar_puesto_turnos($1::jsonb)', [JSON.stringify({ comunidad_id: com['Edificio Sur'], desde: '7:00', hasta: '15:00', dias: [1, 2, 3, 4, 5, 6, 7], personas: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [i, per.Juan])) })]);
  await como(dueno, 'select public.guardar_puesto_turnos($1::jsonb)', [JSON.stringify({ comunidad_id: com['Edificio Norte'], desde: '14:00', hasta: '22:00', dias: [1, 2, 3, 4, 5], personas: Object.fromEntries([1, 2, 3, 4, 5].map((i) => [i, per.Juan])) })]);
  const m2 = await uno(`select to_char(date_trunc('month', $1::date) + interval '2 months', 'YYYY-MM-DD')`, [HOY]), m1 = HOY.slice(0, 8) + '01';
  await como(dueno, 'select public.preparar_mes_turnos($1, $2, null)', [m2, com['Edificio Sur']]);
  await recargar(a); await tab(a, 'Turnos');
  const MES = (m) => ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][Number(m.slice(5, 7)) - 1];
  const irMes = async (p, c, m) => { for (const [i, x] of [[0, c], [1, MES(m)]]) { if ((await p.locator('.mes-fila .mf-b').nth(i).innerText()).includes(x)) continue; await p.locator('.mes-fila .mf-b').nth(i).click(); await p.waitForTimeout(250); await p.locator('#desplegable button', { hasText: x }).first().click(); await p.waitForTimeout(600); } };
  await irMes(a, 'Edificio Norte', m2); await a.click('#usar-habitual'); await a.click('#preparar-mes'); await a.waitForSelector('#aviso-solapes'); await a.waitForTimeout(300); await foto(a, '4-rellenar');
  t = await a.locator('#hoja').innerText(); ok(/(19|2\d) turnos quedan sin cubrir porque la persona habitual ya trabaja a esa hora en otro sitio/.test(t) && /Juan Prueba[\s\S]*Ya trabaja en Edificio Sur, de 7:00 a 15:00/.test(t), 'al rellenar quedan sin cubrir', t);
  await a.getByText('Entendido').click();
  // En los turnos de siempre tampoco.
  await tab(a, 'Datos'); await a.locator('#vista [role=tab]', { hasText: 'Comunidades' }).click(); await a.waitForTimeout(300); await a.locator('.cl .t', { hasText: 'Edificio Norte' }).click(); await a.waitForTimeout(400); await a.getByRole('button', { name: 'Añadir un turno' }).click(); await a.waitForTimeout(300);
  await a.fill('#hoja input[name=desde]', '10:00'); await a.fill('#hoja input[name=hasta]', '12:00'); await a.locator('#hoja .dias-elegir button').first().click(); await a.selectOption('#hoja select[name=p1]', String(per.Juan)); await a.locator('#hoja button[type=submit]').click(); await a.waitForTimeout(400); await foto(a, '4b-siempre');
  t = await a.locator('#hoja .error').innerText(); ok(/Juan Prueba ya tiene a esa hora otro turno de siempre: Edificio (Sur|Norte), el lunes/.test(t), 'turnos de siempre', t); await a.selectOption('#hoja select[name=p1]', ''); await recargar(a);

  await db.query('update turnos.turnos_dia_turnos set anulado = true where trabajador_id = $1 and comunidad_id = $2', [per.Pedro, com['Edificio Norte']]); await recargar(a);   // Pedro, libre
  // 5 · Dos personas a la vez: la dueña lo cambia mientras María lo tiene abierto.
  await tab(a, 'Turnos'); await irMes(a, 'Edificio Sur', dia(3)); await abrir(tur.t1, 'Edificio Sur', 3); await elegir('Pedro');
  await como(dueno, 'select public.cambiar_turnos_dia_turnos($1,$2)', [[tur.t1], per.Juan]);
  await a.click('#guardar-turno'); await a.click('#conf-si'); await a.waitForSelector('#preg'); await a.waitForTimeout(300); await foto(a, '5-cambiado');
  t = await a.locator('#preg').innerText(); ok(/acaba de cambiar/.test(t) && /Carlos lo ha cambiado hace poco\. Ahora lo tiene Juan Prueba/.test(t), 'dice quién y qué', t); ok(await quien(tur.t1) === 'Juan Prueba', 'no se pisa');
  await a.click('#preg-si'); await a.waitForTimeout(400); ok(/Juan Prueba/.test(await a.locator('#hoja').innerText()), 'abre el turno como está'); await a.click('#turno-cerrar'); await a.waitForTimeout(300);
  await como(dueno, 'select public.cambiar_turnos_dia_turnos($1,$2)', [[tur.t1], per.Ana]);
  await a.evaluate(() => { const n = Date.now; Date.now = () => n() + 30000; }); await volver(a); await a.waitForTimeout(700); ok(/Ana Prueba/.test(await fila(3)), 'al volver a la app, al día', await fila(3));

  // 2 · Archivar a una persona.
  await tab(a, 'Datos'); await a.locator('button.f.p', { hasText: 'Ana Prueba' }).click(); await a.waitForTimeout(300); await a.locator('#hoja').getByText('Archivar', { exact: true }).click(); await a.waitForSelector('#archivar'); await a.waitForTimeout(300);
  ok(/Tiene 1 turno después de ese día\. Quedará sin cubrir/.test(await a.locator('#archivar').innerText()), 'dice cuántos'); await foto(a, '6-archivar'); ok(await ancha(a) <= 0, 'cabe archivar');
  await a.fill('#archivar input[name=ultimo]', dia(-1)); await a.locator('#archivar button[type=submit]').click(); await a.waitForTimeout(900);
  ok(/1 turno queda sin cubrir/.test(await a.locator('#aviso').innerText()), 'lo confirma'); ok(/Hasta el/.test(await a.locator('button.f.p.apagada').innerText()), 'su último día');
  await tab(a, 'Turnos'); await irMes(a, 'Edificio Sur', dia(3)); ok(/Sin cubrir[\s\S]*Le tocaba a Ana Prueba · Ya no está/.test(await fila(3)), 'sin cubrir', await fila(3)); await foto(a, '7-ya-no-esta');
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }); await c.route(SB + '/**', falso); const cp = await c.newPage(); await cp.goto('http://localhost:8782/'); if (!(await cp.locator('#entrar-correo').isVisible())) await cp.getByText('Otro método de ingreso').click();
  await cp.fill('#entrar-correo', 'ana@prueba.es'); await cp.fill('#entrar-clave', 'clave-prueba-1'); await cp.click('#entrar-boton'); await cp.waitForTimeout(1200); ok(/desactivada/.test(await cp.locator('body').innerText()), 'Ana ya no entra', (await cp.locator('body').innerText()).slice(0, 200));

  // 1 · Archivar una comunidad: sus horas siguen en los informes. (La dueña.)
  const d = await entrar('dueno@prueba.es');
  await db.query('insert into turnos.turnos_dia_turnos (negocio_id, comunidad_id, fecha, desde, hasta, trabajador_id) select $1, $2, $3::date, x::time, x::time + interval \'8 hours\', $4 from unnest(array[\'7:00\',\'15:00\']) x', [N, com['Edificio Norte'], m1, per.Pedro]);
  const horas = async () => { await tab(d, 'Informes'); await d.waitForTimeout(500); if (await d.locator('.inf-com-fila').count() && !/Norte/.test(await d.locator('.inf-com-fila').innerText())) { await d.locator('.inf-com-fila button').click(); await d.waitForTimeout(300); await d.locator('#desplegable button', { hasText: 'Edificio Norte' }).click(); await d.waitForTimeout(600); } return d.locator('#vista').innerText(); };
  await recargar(d); const antes = await horas(); ok(/16 h/.test(antes), 'horas antes', antes);
  await d.click('[data-inf-tab=gestoria]'); await d.waitForTimeout(500); const gAntes = await d.locator('#horas-zona').innerText(); await d.click('[data-inf-tab=resumen]');
  await tab(d, 'Datos'); await d.locator('#vista [role=tab]', { hasText: 'Comunidades' }).click(); await d.waitForTimeout(300); await d.locator('.cl .t', { hasText: 'Edificio Norte' }).click(); await d.waitForTimeout(300); await d.click('#ficha-archivar'); await d.waitForSelector('#archivar'); await d.waitForTimeout(300); await foto(d, '8-archivar-comunidad');
  await d.locator('#archivar button[type=submit]').click(); await d.waitForTimeout(900);
  const desp = await horas(); ok(/16 h/.test(desp) && /Norte/.test(desp), 'horas después de archivar', desp); await foto(d, '9-informe');
  await d.click('[data-inf-tab=gestoria]'); await d.waitForTimeout(500); ok(HOY.slice(8) > '27' ? /16 h/.test(await d.locator('#horas-zona').innerText()) : true, 'y en la gestoría', [gAntes, await d.locator('#horas-zona').innerText()]);
  await tab(d, 'Turnos'); ok(!/Norte/.test(await d.locator('.mes-fila').innerText()), 'fuera de Turnos');

  // 6 · Corregir un correo.
  await d.click('#yo'); await d.locator('[data-m=ajustes]').click(); await d.waitForTimeout(300); await d.locator('[data-m=equipo]').click(); await d.waitForSelector('#miembros'); await d.waitForTimeout(400);
  ok(/Archivada en Personas: ya no entra/.test(await d.locator('#miembros').innerText()), 'Ana, en Equipo');
  await d.locator('#miembros button', { hasText: 'Pedro Prueba' }).click(); await d.waitForTimeout(300); await d.fill('#hoja input[name=correo]', 'pedro.bien@prueba.es '); await d.locator('#hoja input[name=correo]').scrollIntoViewIfNeeded(); await foto(d, '10-correo'); await d.locator('#hoja button[type=submit]').click(); await d.waitForSelector('#preg-invitar'); await d.click('#preg-no'); await d.waitForTimeout(500);
  ok(correos.some((x) => x[0] === 'pedro.bien@prueba.es') && await uno('select count(*)::int from turnos.miembros_turnos m join comun.usuarios u on u.id = m.usuario_id where m.trabajador_id = $1 and m.activo and u.email = $2', [per.Pedro, 'pedro.bien@prueba.es']) === 1, 'correo corregido y mensaje enviado', correos);
  ok(!errores.length, 'sin errores', errores); ok(await uno('select count(*)::int from turnos.errores_turnos') === 0, 'ningún fallo apuntado', (await db.query('select mensaje from turnos.errores_turnos')).rows);
  console.log(fallos.length ? 'SEIS_FALLOS_MAL ' + fallos.length : 'SEIS_WEB_OK ' + bien);
  await b.close(); await db.end(); srv.close(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(String(e.message || e).slice(0, 900), e.stack.split('\n').filter((l) => /seis-fallos/.test(l)).slice(0, 3)); process.exit(1); });
