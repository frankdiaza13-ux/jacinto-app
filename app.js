/* Jacinto · app del celular. Lee la pestaña "app" de la hoja pública y lanza el workflow de GitHub.
   El token de GitHub queda solo en este teléfono (localStorage). */
(function () {
'use strict';
const N = window.JacintoNucleo, VERSION = '2.8.1';
// El ID de la hoja NO va en el código (el repo de la app es público y la hoja tiene los picks del VIP):
// se pega una vez en Ajustes (link completo o solo el ID) o se abre la app con #hoja=<ID>; queda solo en el teléfono.
const DEF = { owner: 'frankdiaza13-ux', repo: 'jacinto-bot', workflow: 'jacinto_cron.yml', branch: 'main', sheetId: '',
  api: 'https://jacinto-premium.jacinto-bot.workers.dev', casaDominio: '' };   // v2.8.1: la direccion de tu casa   // v1.1: servidor premium (Cloudflare). Con token, los datos salen de ahí y la hoja puede ser privada.
const idHoja = (t) => { const s = String(t || '').trim(), m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/); return m ? m[1] : s; };
const K = { cfg: 'jacinto.cfg', tok: 'jacinto.token', ultimo: 'jacinto.ultimo', seg: 'jacinto.seguimiento', filtro: 'jacinto.filtro2',
  tab: 'jacinto.tab', tema: 'jacinto.tema' };
const TABS = ['inicio', 'apuestas', 'partidos', 'historial', 'bot'];
const INPUTS_EXTRA = { motor: 'pinnacle', generar_voz: 'no' }, MAX_SEG_MS = 12 * 60 * 1000;
const ACCIONES = {
  analizar: { corto: 'Analizar', titulo: '¿Analizar ahora?', ok: 'Sí, analizar',
    texto: 'Jacinto revisará los partidos de las próximas horas y te avisará por Telegram si encuentra apuestas con valor.' },
  cerrar: { corto: 'Cerrar día', titulo: '¿Cerrar el día ahora?', ok: 'Sí, cerrar el día',
    texto: 'Jacinto buscará los resultados, cerrará las apuestas terminadas, actualizará la banca y te mandará el resumen.' },
  resumen: { corto: 'Resumen', titulo: '¿Enviar el resumen a Telegram?', ok: 'Sí, enviar resumen',
    texto: 'Jacinto te mandará por Telegram cómo va tu día: apuestas, resultados y banca.' }
};
const DEMO = new URLSearchParams(location.search).get('demo') === '1';
const $ = (s) => document.querySelector(s);
const todos = (s) => Array.prototype.slice.call(document.querySelectorAll(s));

// almacenamiento (puede fallar en modo privado)
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* nada */ } }
};
const leerJSON = (k) => { try { return JSON.parse(store.get(k) || 'null'); } catch (e) { return null; } };
const cfg = () => {
  const c = leerJSON(K.cfg) || {}, r = {};
  Object.keys(DEF).forEach((k) => { r[k] = (c[k] && String(c[k]).trim()) || DEF[k]; });
  return r;
};
const token = () => (store.get(K.tok) || '').trim();

// v2.4.0: colores de la app (Ajustes → Colores). '' = el verde original. Valores = color de la barra del sistema
// [modo claro, modo oscuro] (v2.6: antes era siempre el verde oscuro, también en modo claro).
const TEMAS = { '': ['#f2f5f3', '#0b1712'], naranjo: ['#f6f4f2', '#111214'], azul: ['#f2f4f9', '#0b1224'] };
function aplicarTema(t) {
  if (!Object.prototype.hasOwnProperty.call(TEMAS, t || '')) t = '';
  if (t) document.documentElement.setAttribute('data-tema', t); else document.documentElement.removeAttribute('data-tema');
  todos('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', TEMAS[t][/dark/.test(m.getAttribute('media') || '') ? 1 : 0]);
  });
  const logo = document.querySelector('.marca img');
  if (logo) logo.setAttribute('src', t ? 'logo-' + t + '.svg' : 'logo.svg');
  todos('.tema').forEach((b) => b.setAttribute('aria-checked', String((b.getAttribute('data-tema') || '') === t)));
}

let ocultas = null;   // ids ocultos en la app premium (null = sin servidor premium)
let datos = null, ultimaCarga = 0, runs = [], cargando = false, seguimiento = null, accionPendiente = null;
let timerSeg = null, timerToast = null, timerChip = null, filtro = store.get(K.filtro) || 'todas';
let histFiltro = 'todas', histDias = 7, apMercado = null;   // v1.2: historial y apuesta manual
let histDia = '', calMes = '';   // v2.7: día elegido en el calendario y mes que se muestra
const estadoVisto = {}, ultimoValor = {};   // v2.7: para el destello al cerrarse una apuesta y las cifras animadas
let betanoPendiente = null;   // v2.7: partido abierto en tu casa desde "Partidos" (para preguntar "¿la apostaste?")
const reducirMov = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const esCerrada = (e) => e === 'HIT' || e === 'MISS' || e === 'NULO';
const vibrar = (p) => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); } catch (e) { /* nada */ } };
let ccApuesta = null;   // v2.1: apuesta a la que le cambias la cuota
const MSG_APUESTA = { enviando: 'Anotando tu apuesta ✓ Tarda ~1 minuto; te llega la confirmación por Telegram.',
  ok: 'Apuesta anotada en tu hoja ✓', error: 'No se anotó la apuesta: te mandé el motivo por Telegram.' };
const MSG_CUOTA = { enviando: 'Cambiando la cuota ✓ Tarda ~1 minuto; te llega la confirmación por Telegram.',
  ok: 'Cuota cambiada en tu hoja ✓', error: 'No se cambió la cuota: te mandé el motivo por Telegram.' };
const MSG_RECHAZO = { enviando: 'Marcándola como no apostada ✓ Tarda ~1 minuto; te llega la confirmación por Telegram.',
  ok: 'Marcada como no apostada ✓', error: 'No se pudo marcar: te mandé el motivo por Telegram.' };
let tab = TABS.indexOf(store.get(K.tab)) >= 0 ? store.get(K.tab) : 'inicio';   // v2.0: pestañas de abajo
const scrollTab = {};
let ultimoJSON = '', renderizado = false, ultimoRender = 0;   // v2.6: no se vuelve a pintar si la hoja no cambió
const enviadas = {}, ENVIADA_MS = 15 * 60 * 1000;   // v2.6: apuestas que ya mandaste a anotar (clave -> hora), para no repetirlas

// interfaz
function toast(msg, ms) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('ver');
  clearTimeout(timerToast);
  timerToast = setTimeout(() => t.classList.remove('ver'), ms || 3500);
}
function aviso(msg, reintentar) {
  $('#aviso').innerHTML = `<span>${N.esc(msg)}</span>` + (reintentar ? ' <button type="button" class="link" data-reintentar>Reintentar</button>' : '');
  $('#aviso').hidden = false;
}
// v2.6: cada hoja (diálogo) deja una entrada en el historial del navegador: el botón "atrás" del teléfono la cierra
// en vez de salir de la app. Al cerrarse por cualquier vía (botón, toque afuera, Escape) se saca esa entrada.
let dlgHist = null;
function mostrarDlg(d) {
  if (!d.showModal) { d.setAttribute('open', ''); return; }
  if (d.open) return;
  d.showModal();
  try { history.pushState({ jd: d.id }, ''); dlgHist = d; } catch (e) { dlgHist = null; }
}
function cerrarDlg(d) { if (d.close) { if (d.open) d.close(); } else d.removeAttribute('open'); }
function alCerrarDlg(d) {
  if (dlgHist !== d) return;
  dlgHist = null;
  if (history.state && history.state.jd === d.id) { try { history.back(); } catch (e) { /* nada */ } }
}
function alVolver() {   // "atrás" del teléfono (o history.back())
  const abierto = todos('dialog').filter((x) => x.open)[0];
  if (abierto) { dlgHist = null; cerrarDlg(abierto); return; }
  const s = history.state;
  if (s && s.jt && TABS.indexOf(s.jt) >= 0) irA(s.jt, false, true);
}
const bloquearBotones = (si) => todos('button[data-accion]').forEach((b) => { b.disabled = si; });
function mostrarChip(e, url) {
  const c = $('#chipCorrida');
  clearTimeout(timerChip);
  c.textContent = e.t;
  c.className = 'chip ' + e.c;
  if (url && /^https:\/\/github\.com\//.test(url)) { c.href = url; c.setAttribute('aria-label', e.t + ': ver la corrida en GitHub'); }
  else { c.removeAttribute('href'); c.removeAttribute('aria-label'); }
  c.hidden = false;
}
function ocultarChipLuego(ms) {
  clearTimeout(timerChip);
  timerChip = setTimeout(() => { if (!seguimiento) $('#chipCorrida').hidden = true; }, ms);
}

// datos de la hoja
const errorHoja = (tipo, msg) => Object.assign(new Error(msg), { tipo });
const MSG_HOJA = {
  privada: 'La hoja no es pública o el ID está mal. En Google Sheets: Compartir → Cualquier persona con el enlace → Lector.',
  gviz: 'Google no pudo entregar la pestaña "app" de la hoja.',
  corrupta: 'Los datos de la hoja están a medio escribir; reintento en 20 s.'
};
const api = () => String(cfg().api || '').trim().replace(/\/+$/, '');
// v2.6: ningún fetch espera para siempre (con señal a medias el botón de actualizar quedaba girando)
function fetchT(url, opts, ms) {
  if (typeof AbortController === 'undefined') return fetch(url, opts);
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 20000);
  return fetch(url, Object.assign({}, opts, { signal: ac.signal })).finally(() => clearTimeout(t));
}
function leerServidor() {
  return fetchT(api() + '/api/estado', { headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store', credentials: 'omit' }, 15000)
    .catch(() => { throw errorHoja('red', 'Sin conexión con el servidor de Jacinto.'); })
    .then((r) => r.json().catch(() => ({})).then((j) => {
      if (r.status === 401) throw errorHoja('token', 'El servidor no aceptó tu token de GitHub: revísalo en Ajustes.');
      if (r.status === 404 && j.error === 'sin_datos') throw errorHoja('vacia', j.mensaje);
      if (!r.ok || !j.estado) throw errorHoja('http', j.mensaje || `El servidor respondió con error ${r.status}.`);
      ocultas = new Set(Array.isArray(j.ocultas) ? j.ocultas : []);
      return j.estado;
    }));
}
function leerHoja() {
  if (DEMO) {
    return fetchT('demo.json', { cache: 'no-store' }, 15000).then((r) => {
      if (!r.ok) throw errorHoja('red', 'No se pudo cargar demo.json.');
      return r.json();
    });
  }
  if (api() && token()) {
    return leerServidor().catch((e) => {   // si el servidor falla, se intenta la hoja (si sigue pública)
      if (!cfg().sheetId || e.tipo === 'token' || e.tipo === 'vacia') throw e;
      return leerSheet().catch(() => { throw e; });
    });
  }
  return leerSheet();
}
function leerSheet() {
  ocultas = null;
  if (!cfg().sheetId) {
    return Promise.reject(errorHoja('sinhoja', api() ? 'Falta tu token de GitHub: ábrelo en Ajustes y pégalo.'
      : 'Falta conectar tu hoja de Google: abre Ajustes y pega el link de la hoja.'));
  }
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg().sheetId)}/gviz/tq?tqx=out:csv&headers=0&sheet=app&_=${Date.now()}`;
  return fetchT(url, { cache: 'no-store', credentials: 'omit' }, 20000)
    .catch(() => { throw errorHoja('red', 'Sin conexión: no se pudo leer la hoja de Jacinto.'); })
    .then((r) => {
      if (!r.ok) throw errorHoja('http', `La hoja respondió con error ${r.status}.`);
      return r.text();
    }).then((txt) => {
      const res = N.leerEstado(txt);
      if (res.ok) return res.data;
      throw errorHoja(res.tipo, MSG_HOJA[res.tipo] || res.msg || 'No se pudo leer la hoja.');
    });
}
function cargar() {
  if (cargando) return Promise.resolve();
  cargando = true;
  $('#btnRefrescar').classList.add('girando');
  return leerHoja().then((d) => {
    const txt = JSON.stringify(d) + '|' + (ocultas ? Array.from(ocultas).sort().join(',') : '');
    const cambio = txt !== ultimoJSON;
    ultimoJSON = txt;
    datos = d;
    N.fijarCasa(d);                 // v2.8: el nombre de tu casa para los botones y los textos
    ultimaCarga = Date.now();
    $('#aviso').hidden = true;
    if (!DEMO && cambio) store.set(K.ultimo, JSON.stringify({ t: ultimaCarga, d }));
    // v2.6: si la hoja no cambió no se vuelve a pintar (no se cierran los "¿Por qué?" ni salta el scroll),
    // salvo que algún partido haya empezado desde la última vez (cambian los botones y los links).
    if (cambio || !renderizado || hayVencidos()) renderSeguro();
  }).catch((e) => {
    if (e.tipo === 'vacia') { datos = null; ultimaCarga = Date.now(); $('#aviso').hidden = true; renderVacio(); return; }
    if (e.tipo === 'sinhoja') {
      datos = null;
      renderVacio(true);
      $('#aviso').innerHTML = `<span>${N.esc(e.message)}</span> <button type="button" class="link" data-abrir-ajustes>Abrir Ajustes</button>`;
      $('#aviso').hidden = false;
      return;
    }
    if (e.tipo === 'corrupta') { aviso(e.message); setTimeout(cargar, 20000); return; }
    if (!datos) renderVacio(true);
    aviso((datos ? 'Mostrando la última copia guardada. ' : '') + (e.message || 'No se pudo leer la hoja.'), true);
  }).then(() => {
    cargando = false;
    $('#btnRefrescar').classList.remove('girando');
    $('#cargando').hidden = true;
    actualizarPie();
  });
}
/** v2.6: un error al pintar se muestra como tal (antes salía como "sin conexión") y no deja la app colgada. */
function renderSeguro() {
  try { render(); } catch (e) {
    if (window.console) console.error(e);
    aviso('La app no pudo mostrar los datos (error interno: ' + ((e && e.message) || e) + '). Prueba cerrar y abrir la app.');
  }
}
/** ¿Algún partido empezó (o pasó su gracia de 10 min) desde que se pintó por última vez? Cambian botones y links. */
function hayVencidos() {
  if (!datos) return false;
  const ahora = Date.now();
  const l = [].concat(Array.isArray(datos.mercados) ? datos.mercados : [], datos.hoy && Array.isArray(datos.hoy.apuestas) ? datos.hoy.apuestas : []);
  return l.some((x) => {
    const k = x ? Date.parse(x.kickoff) : NaN;
    return !isNaN(k) && [k, k + 10 * 60 * 1000].some((t) => t > ultimoRender && t <= ahora);
  });
}
function render() {
  const d = datos;
  if (!d) return;
  const abiertos = {};   // v2.6: qué "¿Por qué?" y qué días del historial estaban abiertos, para dejarlos igual
  todos('#main details[data-k]').forEach((x) => { abiertos[x.getAttribute('data-k')] = x.open; });
  const y = window.scrollY || 0;
  $('#cargando').hidden = $('#vacio').hidden = true;
  document.body.classList.remove('sin-datos');
  $('#hero').innerHTML = N.htmlHero(d);
  animarCifras();
  marcarPremium(d);
  const act = N.apuestasActuales(d), hoyStr = (d.hoy && d.hoy.fecha) || N.fechaChile(new Date());
  $('#abiertas').innerHTML = N.htmlLista(act.abiertas, hoyStr, 'No hay apuestas en juego ahora.' +
    (d.parametros && d.parametros.diaria ? ' Si hoy no aparece valor, en la última revisión del día Jacinto hace la apuesta diaria con monto mínimo.' : ''));
  $('#cerradasHoy').innerHTML = N.htmlLista(act.cerradas, hoyStr, 'Ninguna terminó todavía hoy.');
  prepararFS($('#abiertas'));
  observarFS($('#cerradasHoy'));
  destellos();
  $('#nAbiertas').textContent = act.abiertas.length ? String(act.abiertas.length) : '';
  $('#nCerradasHoy').textContent = act.cerradas.length ? String(act.cerradas.length) : '';
  const badge = $('#badgeApuestas');
  badge.textContent = act.abiertas.length > 9 ? '9+' : String(act.abiertas.length);
  badge.hidden = !act.abiertas.length;
  $('#atAbiertas').textContent = String(act.abiertas.length);
  $('#atPartidos').textContent = String(Array.isArray(d.mercados) ? d.mercados.length : 0);
  $('#atCerradas').textContent = String(Array.isArray(d.historial) ? d.historial.length : 0);
  renderMercados();
  renderHistorial();
  $('#dias').innerHTML = N.htmlDias(d);
  $('#reglas').innerHTML = N.htmlReglas(d);
  $('#proximas').innerHTML = $('#proximasInicio').innerHTML = N.htmlProximas(d);
  if (DEMO) { runs = Array.isArray(d._demo_runs) ? d._demo_runs : []; renderCorridas(); }
  renderCalendario();
  todos('#main details[data-k]').forEach((x) => { const k = x.getAttribute('data-k'); if (k in abiertos) x.open = abiertos[k]; });
  if (renderizado && y && Math.abs((window.scrollY || 0) - y) > 2) window.scrollTo(0, y);
  renderizado = true;
  ultimoRender = Date.now();
  actualizarPie();
}
/** v2.7: los números grandes del resumen suben hasta su valor (desde el valor anterior; la primera vez desde 0). */
function animarCifras() {
  todos('#hero .big[data-v]').forEach((el) => {
    const hasta = N.num(el.getAttribute('data-v')), fmt = el.getAttribute('data-fmt'), final = el.textContent;
    if (hasta === null) return;
    const desde = fmt in ultimoValor ? ultimoValor[fmt] : 0;
    ultimoValor[fmt] = hasta;
    if (reducirMov || desde === hasta || typeof requestAnimationFrame !== 'function') return;
    const t0 = performance.now(), dur = 750;
    const paso = (t) => {
      const u = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - u, 3), v = desde + (hasta - desde) * e;
      el.textContent = u >= 1 ? final : (fmt === 'clps' ? N.clp(v, true) : N.clp(v));
      if (u < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
}
/** v2.7: una apuesta que se cerró desde la última vez destella en verde o rojo (y vibra). */
function destellos() {
  let vib = false;
  todos('#abiertas .apuesta[data-k], #cerradasHoy .apuesta[data-k]').forEach((el) => {
    const k = el.getAttribute('data-k'), e = el.getAttribute('data-estado'), antes = estadoVisto[k];
    if (antes !== undefined && !esCerrada(antes) && (e === 'HIT' || e === 'MISS')) { el.classList.add(e === 'HIT' ? 'recien-hit' : 'recien-miss'); vib = true; }
    estadoVisto[k] = e;
  });
  if (vib) vibrar([20, 60, 20]);
}
/** v2.7: las líneas de tiempo (empieza en…, en juego, terminó) se actualizan solas cada 30 s sin repintar la lista. */
function actualizarLineas() {
  const ahora = Date.now();
  todos('.linea[data-ko]').forEach((el) => {
    const f = N.faseApuesta(el.getAttribute('data-estado'), el.getAttribute('data-ko'), ahora);
    if (!f || f.fase === 'cerrada') return;
    el.className = 'linea fase-' + f.fase;
    el.querySelector('.linea-txt').textContent = f.texto;
    el.querySelector('.barra b').style.width = Math.round(f.pct * 100) + '%';
    const pasos = el.querySelectorAll('.pasos i');
    if (pasos[1]) pasos[1].className = f.fase !== 'antes' ? 'on' : '';
    if (pasos[2]) pasos[2].className = f.fase === 'fin' ? 'on' : '';
  });
}
/** v2.7: calendario del historial. */
function renderCalendario() {
  if (!datos) return;
  const r = N.htmlCalendario(datos, calMes, histDia);
  calMes = r.ym;
  $('#calendario').innerHTML = r.html;
  $('#calendario').hidden = !r.html;
}
// v2.0: pestañas (abajo, como la app de la casa de apuestas)
// v2.6: "atrás" del teléfono vuelve a Resumen desde cualquier pestaña (y desde Resumen sale de la app, como en Android);
// tocar de nuevo la pestaña activa sube al inicio.
// v2.7: dir = 'izq' | 'der' cuando se llega deslizando (la pestaña entra con una animación corta).
function irA(nuevo, sinScroll, desdeHistorial, dir) {
  if (TABS.indexOf(nuevo) < 0) nuevo = 'inicio';
  if (nuevo === tab && renderizado) {
    if (!sinScroll && !desdeHistorial) window.scrollTo(0, 0);
    return;
  }
  const anterior = tab;
  if (nuevo !== tab) scrollTab[tab] = window.scrollY || 0;
  tab = nuevo;
  store.set(K.tab, tab);
  if (!desdeHistorial) {
    try {
      if (anterior === 'inicio' && tab !== 'inicio') history.pushState({ jt: tab }, '');
      else history.replaceState({ jt: tab }, '');
    } catch (e) { /* nada */ }
  }
  todos('.tabbar [data-tab]').forEach((b) => {
    const si = b.getAttribute('data-tab') === tab;
    b.classList.toggle('activo', si);
    b.setAttribute('aria-selected', si ? 'true' : 'false');
  });
  todos('[data-panel]').forEach((p) => {
    p.hidden = p.getAttribute('data-panel') !== tab;
    p.classList.remove('entra-izq', 'entra-der');
    if (!p.hidden && dir && !reducirMov) { void p.offsetWidth; p.classList.add(dir === 'izq' ? 'entra-izq' : 'entra-der'); }
  });
  if (!sinScroll) window.scrollTo(0, scrollTab[tab] || 0);
}
function marcarPremium(d) {
  const l = d && d.hoy && Array.isArray(d.hoy.apuestas) ? d.hoy.apuestas : [];
  l.forEach((a) => {
    const t = a ? String(a.tipo || '').toUpperCase() : '';
    if (a && ocultas && !DEMO && t !== 'DIARIA' && t !== 'MANUAL') a.premium = !ocultas.has(a.id);
    else if (a) delete a.premium;
  });
}
function cambiarPremium(id, oculto, boton) {
  boton.disabled = true;
  fetchT(api() + '/api/ocultar', { method: 'POST', credentials: 'omit',
    headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id, oculto }) }, 15000)
    .catch(() => { throw new Error('Sin respuesta del servidor de Jacinto.'); })
    .then((r) => r.json().catch(() => ({})).then((j) => { if (!r.ok) throw new Error(j.mensaje || `Error ${r.status}`); return j; }))
    .then((j) => {
      ocultas = new Set(Array.isArray(j.ocultas) ? j.ocultas : []);
      render();
      toast(oculto ? 'Oculta para tus clientes premium ✓' : 'Visible para tus clientes premium ✓');
    })
    .catch((e) => { boton.disabled = false; toast(e.message || 'No se pudo cambiar.', 6000); });
}
// v2.2: el partido en Flashscore. Se busca cada equipo en Flashscore (su buscador) y se guarda en el teléfono:
// la segunda vez el link es directo. Si no se encuentra, se abre una búsqueda en Google.
const FS_CACHE = 'jacinto.fs.v1', fsListo = {};
let fsCache = null;
function cacheFS() {
  if (!fsCache) { try { fsCache = JSON.parse(store.get(FS_CACHE) || '{}') || {}; } catch (e) { fsCache = {}; } }
  return fsCache;
}
async function equipoFS(nombre) {
  const c = cacheFS(), k = String(nombre).toLowerCase();
  if (c[k]) return c[k];
  for (const q of N.variantesEquipo(nombre)) {
    let js;
    try {
      const r = await fetchT(N.FS_BUSCAR + encodeURIComponent(q), { credentials: 'omit' }, 10000);
      if (!r.ok) return null;
      js = await r.json();
    } catch (e) { return null; }   // sin señal o Flashscore caído: se intenta la próxima vez
    const eq = N.equiposFS(js, nombre).slice(0, 3);
    if (eq.length) { c[k] = eq; store.set(FS_CACHE, JSON.stringify(c)); return eq; }
  }
  return null;
}
function urlFSDe(a, b) {
  const par = N.elegirPar(a, b);
  return par ? N.urlFlashscore(par[0], par[1]) : (a || b) ? N.urlFlashscore((a || [])[0], (b || [])[0]) : null;
}
// v2.2.1: con el código del partido (mid) el link abre la app de Flashscore. Se guarda 12 h por partido.
// v2.2.2: el link es el que comparte la app (flashscore.cl/r/?t=1&id=<mid>): probado en el Android de Frank, abre la app.
const FS_MID = 'jacinto.fsmid.v2', MID_TTL = 12 * 3600e3;
let midCache = null;
function cacheMid() {
  if (!midCache) { try { midCache = JSON.parse(store.get(FS_MID) || '{}') || {}; } catch (e) { midCache = {}; } }
  return midCache;
}
function midGuardado(partido) {
  const x = cacheMid()[partido];
  return x && Date.now() - x[1] < MID_TTL ? x[0] : null;
}
function guardarMid(partido, url) {
  const c = cacheMid(), ahora = Date.now();
  Object.keys(c).forEach((k) => { if (!(ahora - c[k][1] < MID_TTL)) delete c[k]; });
  c[partido] = [url, ahora];
  store.set(FS_MID, JSON.stringify(c));
}
/** Lee la página del partido solo hasta encontrar su código (~20 KB, no la página entera). */
async function conMid(url) {
  try {
    const r = await fetchT(url, { credentials: 'omit' }, 12000);
    const base = (r.url || url).split('?')[0];
    if (!r.ok || !r.body || !r.body.getReader) return base;
    const lector = r.body.getReader(), dec = new TextDecoder();
    let txt = '', mid = null;
    while (!mid && txt.length < 400000) {
      const { done, value } = await lector.read();
      if (done) break;
      txt += dec.decode(value, { stream: true });
      mid = N.midDeHtml(txt);
    }
    try { lector.cancel(); } catch (e) { /* nada */ }
    return mid ? N.urlCompartidoFS(mid) : base;
  } catch (e) { return url; }
}
/** Sin esperar: el link ya resuelto (en esta sesión o guardado en el teléfono). */
function urlFSGuardada(partido) {
  return fsListo[partido] || midGuardado(partido) || null;
}
const fsEnCurso = {};
function urlFS(partido) {
  const g = urlFSGuardada(partido);
  if (g) return Promise.resolve(g);
  if (!fsEnCurso[partido]) fsEnCurso[partido] = resolverFS(partido).finally(() => { delete fsEnCurso[partido]; });
  return fsEnCurso[partido];
}
async function resolverFS(partido) {
  const eq = N.equiposDe(partido);
  if (!eq) return null;
  const [a, b] = await Promise.all(eq.map(equipoFS));
  const base = urlFSDe(a, b);
  if (!base || !(a && b)) return base;   // solo un equipo: su página
  const url = await conMid(base);
  fsListo[partido] = url;
  if (url.indexOf('/r/?') > 0) guardarMid(partido, url);
  return url;
}
/** Deja listos los links de Flashscore de una sección (las apuestas: son pocas). */
function prepararFS(cont) {
  if (DEMO || !cont) return;
  cont.querySelectorAll('a[data-fs]').forEach((el) => {
    const p = el.getAttribute('data-fs'), g = urlFSGuardada(p);
    if (g) { el.href = g; return; }
    urlFS(p).then((u) => { if (u) el.href = u; });
  });
}
// v2.2.2: en listas largas (Partidos, terminadas) el link se prepara cuando el partido aparece en pantalla, de a 2
const obsFS = {}, colaFS = [];
let activosFS = 0;
function siguienteFS() {
  while (activosFS < 2 && colaFS.length) {
    const el = colaFS.shift(), p = el.getAttribute('data-fs'), g = urlFSGuardada(p);
    if (g) { el.href = g; continue; }
    activosFS++;
    urlFS(p).then((u) => { if (u) el.href = u; }).catch(() => {}).finally(() => { activosFS--; siguienteFS(); });
  }
}
function observarFS(cont) {
  if (DEMO || !cont || !cont.id) return;
  if (obsFS[cont.id]) obsFS[cont.id].disconnect();
  const pendientes = [];
  cont.querySelectorAll('a[data-fs]').forEach((el) => {
    const g = urlFSGuardada(el.getAttribute('data-fs'));
    if (g) el.href = g; else pendientes.push(el);
  });
  if (!pendientes.length || !('IntersectionObserver' in window)) return;
  const obs = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (en.isIntersecting) { obs.unobserve(en.target); colaFS.push(en.target); siguienteFS(); }
  }), { rootMargin: '150px' });
  pendientes.forEach((el) => obs.observe(el));
  obsFS[cont.id] = obs;
}
function abrirFlashscore(e, el) {
  const partido = el.getAttribute('data-fs'), g = DEMO ? null : urlFSGuardada(partido);
  if (DEMO) return;                       // demo: la búsqueda en Google del href
  if (g) { el.href = g; return; }         // el link sigue solo
  e.preventDefault();
  const w = window.open('about:blank', '_blank');   // se abre ya (si no, el teléfono lo bloquea por "ventana emergente")
  urlFS(partido).then((u) => {
    const destino = u || N.urlBusquedaFlashscore(partido);
    if (u) el.href = u;
    if (w) { try { w.opener = null; } catch (er) { /* nada */ } w.location.href = destino; } else location.href = destino;
  });
}
/** v2.6: claves de las apuestas que mandaste a anotar hace menos de 15 min (hasta que la hoja las muestre). */
function pendientesSet() {
  const ahora = Date.now(), s = new Set();
  Object.keys(enviadas).forEach((k) => { if (ahora - enviadas[k] < ENVIADA_MS) s.add(k); else delete enviadas[k]; });
  return s;
}
function renderMercados() {
  if (!datos) return;
  const r = N.htmlMercados(datos, filtro, Date.now(), pendientesSet());
  $('#chipsMerc').innerHTML = r.chips;
  $('#mercados').innerHTML = r.html;
  observarFS($('#mercados'));
}
function renderHistorial() {
  if (!datos) return;
  const r = N.htmlHistorial(datos, histFiltro, histDias, histDia);
  histFiltro = r.filtro;
  $('#chipsHist').innerHTML = r.chips;
  $('#historial').innerHTML = r.html + (r.mas ? '<button type="button" class="mas" data-hmas>Ver días anteriores</button>' : '');
}

// v1.2: apostar igual (mercado sin valor -> apuesta manual en tu hoja)
const numero = (s) => { const n = parseFloat(String(s || '').replace(',', '.')); return isNaN(n) ? null : n; };
const pesos = (s) => { const n = parseInt(String(s || '').replace(/[^\d]/g, ''), 10); return isNaN(n) ? null : n; };
let apRiesgo = false;   // v2.0: Jacinto vetó la opción o la marcó como sospechosa -> hay que confirmar
function abrirApostar(id) {
  const m = datos && Array.isArray(datos.mercados) ? datos.mercados.filter((x) => x && x.id === id)[0] : null;
  if (!m || !N.apostable(m)) { toast('Ese partido ya empezó o ya no está en la lista.'); renderMercados(); return; }
  if (pendientesSet().has(N.claveApuesta(m.id, m.pronostico))) {   // v2.6: no se manda dos veces la misma apuesta
    toast('Esa apuesta ya la mandaste a anotar: espera la confirmación por Telegram.', 5000);
    return;
  }
  if (!DEMO && !token()) {
    abrirAjustes('Para anotar apuestas desde aquí necesitas pegar tu token de GitHub (una sola vez en este teléfono).');
    return;
  }
  apMercado = m;
  const p = (datos && datos.parametros) || {}, ex = N.explicarMotivo(m.motivo, m);
  apRiesgo = ex.nivel === 'veto' || ex.nivel === 'alerta';
  $('#apInfo').innerHTML = `<div class="ap-part">${N.esc(m.partido || '')}</div>` +
    `<div class="ap-meta">${N.esc([m.competicion, N.etiquetaHora(m.kickoff, (datos.hoy && datos.hoy.fecha) || N.fechaChile(new Date()), true)].filter(Boolean).join(' · '))}</div>` +
    `<div class="ap-pick"><b>${N.esc(m.pronostico)}</b>${N.num(m.prob) !== null ? ` <span class="ap-meta">· prob. real ${N.pct(m.prob, false, 0)}</span>` : ''}</div>`;
  const titulo = apRiesgo ? 'Jacinto NO recomienda esta apuesta' : 'Por qué Jacinto no la apostó';
  $('#apPorque').innerHTML = `<div class="ap-alerta nivel-${ex.nivel}"><b>${N.ICONO_NIVEL[ex.nivel] || ''} ${N.esc(titulo)}: ${N.esc(ex.corto)}</b>` +
    (ex.largo ? `<p>${N.esc(ex.largo)}</p>` : '') + '</div>' +
    `<details class="porque"><summary><span>Ver todo el detalle</span><span class="flecha" aria-hidden="true">›</span></summary>` +
    `<div class="pq">${N.htmlPorQue(m, datos)}</div></details>`;
  $('#apEntiendoFila').hidden = !apRiesgo;
  $('#apEntiendo').checked = false;
  $('#btnApOk').textContent = apRiesgo ? 'Anotar igual' : 'Anotar apuesta';
  $('#btnApOk').classList.toggle('riesgo', apRiesgo);
  $('#inCuota').value = N.num(m.cuota) ? String(m.cuota) : '';
  $('#inMonto').value = String(N.num(p.monto_manual) || N.num(p.min_clp) || 1000);
  prepararStakes();
  actualizarEv();
  actualizarMonto();
  mostrarDlg($('#dlgApostar'));
}
// v2.7: monto con deslizador de stakes (1 stake = unidad_pct de la banca con la que el bot calcula montos; redondeo $500)
function stakeClp() {
  const p = (datos && datos.parametros) || {}, b = (datos && datos.banca) || {};
  const base = N.num(p.banca_montos) || N.num(b.inicial), u = N.num(p.unidad_pct);
  if (!base || u === 0) return null;
  return Math.max(1000, Math.round(base * (u === null ? 1 : u) / 100 / 500) * 500);
}
function prepararStakes() {
  const st = stakeClp(), fila = $('#stakesFila');
  fila.hidden = !st;
  if (!st) return;
  $('#stakesUnidad').textContent = `(1 stake = ${N.clp(st)})`;
  sincronizarStakes();
}
const txtStakes = (n) => (Math.round(n * 10) / 10 === 1 ? '1 stake' : String(Math.round(n * 10) / 10).replace('.', ',') + ' stakes');
function sincronizarStakes() {   // del monto escrito al deslizador (el texto dice lo que hay escrito, aunque no sea un número redondo de stakes)
  const st = stakeClp();
  if (!st) return;
  const monto = pesos($('#inMonto').value) || 0, n = monto / st;
  $('#inStakes').value = String(Math.max(1, Math.min(10, Math.round(n))));
  $('#stakesTxt').textContent = monto > 0 ? `${txtStakes(n)} · ${N.clp(monto)}` : 'escribe un monto';
}
function moverStakes() {   // del deslizador al monto
  const st = stakeClp(), n = parseInt($('#inStakes').value, 10) || 1;
  if (!st) return;
  $('#inMonto').value = String(n * st);
  $('#stakesTxt').textContent = `${txtStakes(n)} · ${N.clp(n * st)}`;
  actualizarMonto();
  vibrar(8);
}
function actualizarEv() {
  const m = apMercado, el = $('#apEv');
  if (!m) return;
  const c = numero($('#inCuota').value), prob = N.num(m.prob), p = (datos && datos.parametros) || {};
  if (prob === null || !c || c <= 1) { el.textContent = ''; el.className = 'nota'; return; }
  const ev = (prob / 100) * c - 1;
  const min = N.evMinimoPara(m.pronostico, p);
  const conValor = min !== null && ev * 100 >= min;
  el.innerHTML = `EV con esta cuota: <b class="${N.signoClase(ev)}">${N.pct(ev * 100)}</b>` +
    (min === null ? '' : conValor ? (apRiesgo ? ' · los números dan valor, pero ojo con el aviso de arriba' : ' · con esta cuota sí tendría valor ✓')
      : ` · sin valor (Jacinto pide ${N.pctTxt(min)} o más)`);
  el.className = 'nota';
}
/** v2.0: avisa si el monto pasa el tope por apuesta que usa Jacinto (% de la banca). */
function actualizarMonto() {
  const el = $('#apMontoAviso'), p = (datos && datos.parametros) || {}, b = (datos && datos.banca) || {};
  const monto = pesos($('#inMonto').value), tope = N.num(p.max_pct), banca = N.num(b.actual);
  if (!monto || tope === null || !banca) { el.hidden = true; return; }
  const max = banca * tope / 100;
  el.hidden = monto <= max;
  if (!el.hidden) {
    el.textContent = `Ojo: ${N.clp(monto)} es más de lo que Jacinto apuesta por partido (${N.pct(tope, false)} de tu banca = ${N.clp(max)}).`;
  }
}
function confirmarApostar() {
  const m = apMercado, p = (datos && datos.parametros) || {};
  if (!m) return;
  const c = numero($('#inCuota').value), monto = pesos($('#inMonto').value), min = N.num(p.min_clp) || 1000;
  if (!c || c < 1.01 || c > 50) { toast('Escribe la cuota que te da la casa (ej. 1.85).'); $('#inCuota').focus(); return; }
  if (!monto || monto < min) { toast(`El monto mínimo es ${N.clp(min)}.`); $('#inMonto').focus(); return; }
  if (apRiesgo && !$('#apEntiendo').checked) {
    toast('Jacinto no recomienda esta apuesta: marca la casilla si igual la quieres anotar.', 5000);
    $('#apEntiendo').focus();
    return;
  }
  cerrarDlg($('#dlgApostar'));
  apMercado = null;
  vibrar(15);
  if (DEMO) { toast('Modo demo: no se envió nada a GitHub.'); return; }
  despachar('apostar', { apuesta: JSON.stringify({ id: m.id, pronostico: m.pronostico, cuota: Math.round(c * 100) / 100, monto }) },
    MSG_APUESTA, N.claveApuesta(m.id, m.pronostico));
}
// v2.1: cambiar cuota (la que te dio la casa; solo informa si sigue con valor, tú decides)
function buscarApuesta(id, pron) {
  const l = datos && datos.hoy && Array.isArray(datos.hoy.apuestas) ? datos.hoy.apuestas : [];
  return l.filter((a) => a && a.id === id && a.pronostico === pron)[0] || null;
}
function abrirCuota(id, pron) {
  const a = buscarApuesta(id, pron);
  if (!a || !N.cuotaEditable(a)) { toast('Esa apuesta ya empezó o ya se cerró: la cuota no se puede cambiar.'); render(); return; }
  if (!DEMO && !token()) {
    abrirAjustes('Para cambiar cuotas desde aquí necesitas pegar tu token de GitHub (una sola vez en este teléfono).');
    return;
  }
  ccApuesta = a;
  const noAp = !!a.no_apostada;   // v2.1: estaba marcada "no la aposté" -> aquí la vuelves a tu banca
  $('#tCuota').textContent = noAp ? 'La aposté igual' : 'Cambiar cuota o no apostar';
  $('#ccRechazoFila').hidden = noAp;
  $('#btnCcOk').textContent = noAp ? 'Volver a mi banca' : 'Guardar cuota';
  const hoyStr = (datos.hoy && datos.hoy.fecha) || N.fechaChile(new Date());
  $('#ccInfo').innerHTML = `<div class="ap-part">${N.esc(a.partido || '')}</div>` +
    `<div class="ap-meta">${N.esc([a.competicion, N.etiquetaHora(a.kickoff, hoyStr, true)].filter(Boolean).join(' · '))}</div>` +
    `<div class="ap-pick"><b>${N.esc(a.pronostico)}</b> <span class="ap-meta">· Jacinto: @${N.cuota(a.cuota)}` +
    `${a.casa ? ' ' + N.esc(a.casa) : ''}${N.num(a.apuesta) !== null && !noAp ? ' · ' + N.clp(a.apuesta) : ''}</span></div>`;
  const cv = N.num(a.cuota);   // v2.6: si la cuota guardada no sirve, el campo no queda con "—"
  $('#inCuotaReal').value = noAp && cv > 1 ? cv.toFixed(2) : '';
  $('#inCuotaReal').placeholder = 'ej. ' + (cv > 1 ? cv.toFixed(2) : '1.90');
  actualizarCuota();
  mostrarDlg($('#dlgCuota'));
}
function rechazarCuota() {
  const a = ccApuesta;
  if (!a) return;
  cerrarDlg($('#dlgCuota'));
  ccApuesta = null;
  vibrar(15);
  if (DEMO) { toast('Modo demo: no se envió nada a GitHub.'); return; }
  despachar('apostar', { apuesta: JSON.stringify({ id: a.id, pronostico: a.pronostico, cambiar_cuota: true, rechazar: true }) },
    MSG_RECHAZO);
}
function actualizarCuota() {
  const el = $('#ccRes');
  if (!ccApuesta) return;
  const c = numero($('#inCuotaReal').value), r = N.infoCambioCuota(ccApuesta, c, (datos && datos.parametros) || {});
  el.innerHTML = r.ok ? r.html + '<div class="cc-dec">Solo es informativo: si la apostaste a esta cuota, guárdala igual.</div>' : '';
}
function confirmarCuota() {
  const a = ccApuesta;
  if (!a) return;
  const c = numero($('#inCuotaReal').value);
  if (!c || c < 1.01 || c > 50) { toast('Escribe la cuota a la que apostaste (ej. 1.98).'); $('#inCuotaReal').focus(); return; }
  const nueva = Math.round(c * 100) / 100;
  if (!a.no_apostada && Math.abs(nueva - (N.num(a.cuota) || 0)) < 0.005) { toast('Es la misma cuota que ya tiene.'); return; }
  cerrarDlg($('#dlgCuota'));
  ccApuesta = null;
  vibrar(15);
  if (DEMO) { toast('Modo demo: no se envió nada a GitHub.'); return; }
  despachar('apostar', { apuesta: JSON.stringify({ id: a.id, pronostico: a.pronostico, cuota: nueva, cambiar_cuota: true }) },
    MSG_CUOTA);
}
function renderVacio(porError) {
  $('#cargando').hidden = true;
  document.body.classList.add('sin-datos');
  $('#vacio').hidden = !!porError;
  $('#proximas').innerHTML = $('#proximasInicio').innerHTML = '';
  $('#badgeApuestas').hidden = true;
}
const VIEJO_MS = 6 * 3600 * 1000;
function actualizarPie() {
  const partes = [], hay = !!(datos && datos.generado);
  const viejo = hay && Date.now() - new Date(datos.generado).getTime() > VIEJO_MS;
  if (hay) {
    partes.push(`Datos del bot ${N.esc(N.hace(datos.generado))} (${N.esc(N.horaChile(datos.generado))} hora Chile` +
      `${datos.accion ? ', ' + N.esc(datos.accion) : ''})`);
  }
  const revisado = ultimaCarga ? 'revisado ' + N.esc(N.hace(new Date(ultimaCarga).toISOString())) : '';
  if (revisado) partes.push(revisado);
  partes.push('v' + VERSION + (DEMO ? ' · DEMO' : ''));
  $('#pie').innerHTML = partes.join(' · ');
  // v2.6: la edad de los datos se ve en todas las pestañas; si el bot lleva más de 6 h sin escribir, avisa y ofrece analizar
  const ed = $('#edad');
  ed.hidden = !hay;
  if (!hay) return;
  $('#edadTxt').innerHTML = viejo ? `${N.ico('alerta')} Sin datos nuevos del bot ${N.esc(N.hace(datos.generado))}.`
    : `Datos del bot ${N.esc(N.hace(datos.generado))}${revisado ? ' · ' + revisado : ''}`;
  ed.classList.toggle('vieja', viejo);
  $('#edadBtn').hidden = !viejo;
}

// GitHub
const ErrorGH = (status, msg) => Object.assign(new Error(msg), { status });
function msgGH(s, cuerpo) {
  const extra = cuerpo ? ` (GitHub: ${cuerpo})` : '';
  const m = {
    401: 'Token inválido o vencido: crea uno nuevo en GitHub y pégalo en Ajustes.',
    403: 'GitHub negó el permiso: el token necesita "Actions: Read and write" sobre jacinto-bot.',
    404: 'No se encontró el repo o el workflow (revisa Ajustes), o el token no tiene acceso a ese repo privado.',
    422: 'GitHub rechazó la orden: revisa la rama y que el workflow acepte esa acción.'
  };
  return (m[s] || `GitHub respondió ${s}.`) + extra;
}
const errorDeRespuesta = (r) => r.json().catch(() => null).then((j) => ErrorGH(r.status, msgGH(r.status, j && j.message ? String(j.message) : '')));
const lanzarError = (r) => errorDeRespuesta(r).then((e) => { throw e; });
function gh(path, opts, tok) {
  const t = tok || token();
  if (!t) return Promise.reject(ErrorGH(0, 'Falta el token de GitHub (Ajustes).'));
  opts = opts || {};
  const headers = { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (opts.body) headers['Content-Type'] = 'application/json';
  return fetchT('https://api.github.com' + path, { method: opts.method || 'GET', headers, body: opts.body, cache: 'no-store' }, 20000)
    .catch(() => { throw ErrorGH(-1, 'Sin conexión con GitHub.'); });
}
const rutaRepo = (c) => `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/actions`;
const rutaWorkflow = (c) => `${rutaRepo(c)}/workflows/${encodeURIComponent(c.workflow)}`;
const traerRuns = (tok, c) => gh(rutaWorkflow(c || cfg()) + '/runs?per_page=6', null, tok).then((r) =>
  r.status !== 200 ? lanzarError(r) : r.json().then((j) => (Array.isArray(j.workflow_runs) ? j.workflow_runs : [])));
const traerRun = (id) => gh(`${rutaRepo(cfg())}/runs/${encodeURIComponent(id)}`)
  .then((r) => (r.status === 200 ? r.json() : null)).catch(() => null);
function renderCorridas(msg) {
  const el = $('#corridas');
  if (!DEMO && !token()) {
    el.innerHTML = '<p class="vacio">Agrega tu token de GitHub en <button type="button" class="link" data-abrir-ajustes>Ajustes</button> para ver y lanzar corridas desde aquí.</p>';
  } else el.innerHTML = msg ? `<p class="vacio">${N.esc(msg)}</p>` : N.htmlCorridas(runs, Date.now());
}
function cargarRuns() {
  if (DEMO || !token()) { renderCorridas(); return Promise.resolve(); }
  return traerRuns().then((l) => { runs = l; renderCorridas(); }).catch((e) => renderCorridas(e.message));
}

function despachar(accion, extra, msgs, clave) {
  const c = cfg(), ruta = rutaWorkflow(c) + '/dispatches', t0 = Date.now(), manual = accion === 'apostar';
  if (manual && !msgs) msgs = MSG_APUESTA;
  if (!manual && seguimiento && seguimiento.accion === accion && Date.now() - seguimiento.inicio < MAX_SEG_MS) {   // v2.6
    toast(`«${ACCIONES[accion].corto}» ya está en marcha: espera a que termine (el aviso de arriba).`, 5000);
    return Promise.resolve();
  }
  const enviar = (inputs) => gh(ruta, { method: 'POST', body: JSON.stringify({ ref: c.branch, inputs }) });
  bloquearBotones(true);
  mostrarChip({ t: 'Enviando…', c: 'st-cola' });
  return enviar(Object.assign({ accion }, INPUTS_EXTRA, extra || {})).then((r) => r.status !== 422 ? r
    // Si el workflow ya no tiene las entradas "motor"/"generar_voz", se reintenta solo con "accion".
    : errorDeRespuesta(r).then((e) => {
      if (manual) throw ErrorGH(422, 'GitHub todavía no acepta apuestas manuales: falta actualizar el workflow del bot (v6.4).');
      if (/unexpected inputs?/i.test(e.message)) return enviar({ accion });
      throw e;
    })
  ).then((r) => {
    if (r.status !== 204) return lanzarError(r);
    if (clave) { enviadas[clave] = Date.now(); renderMercados(); }   // v2.6: el botón pasa a "Anotando…"
    toast(msgs ? msgs.enviando : `Orden enviada: ${ACCIONES[accion].corto} ✓ Te aviso cuando termine.`, msgs ? 6000 : 3500);
    seguir(accion, t0, msgs);
  }).catch((e) => {
    mostrarChip({ t: 'Error ✗', c: 'st-mal' });
    ocultarChipLuego(15000);
    toast(e.message || 'No se pudo enviar la orden.', 8000);
  }).then(() => bloquearBotones(false));
}
function seguir(accion, t0, msgs) {
  seguimiento = { accion, t0, inicio: Date.now(), runId: null, url: '', msgs: msgs || null };
  store.set(K.seg, JSON.stringify(seguimiento));
  mostrarChip({ t: 'En cola', c: 'st-cola' });
  clearTimeout(timerSeg);
  timerSeg = setTimeout(pollSeguimiento, 4000);
}
function finSeguimiento() { seguimiento = null; store.del(K.seg); clearTimeout(timerSeg); }
function elegirRun(lista, s) {
  const desde = s.t0 - 2 * 60 * 1000;   // tolera relojes desfasados
  const cand = lista.filter((r) => r.event === 'workflow_dispatch' && new Date(r.created_at).getTime() >= desde);
  return cand.filter((r) => String(r.display_title || r.name || '').toLowerCase().indexOf(s.accion) !== -1)[0] || cand[0] || null;
}
function pollSeguimiento() {
  clearTimeout(timerSeg);
  const s = seguimiento;
  if (!s) return;
  if (Date.now() - s.inicio > MAX_SEG_MS) {
    mostrarChip({ t: 'Sin noticias', c: 'st-neutral' }, s.url);
    ocultarChipLuego(60000);
    toast('La corrida está tardando más de lo normal; revísala en GitHub.', 6000);
    finSeguimiento();
    return;
  }
  traerRuns().then((lista) => {
    runs = lista;
    renderCorridas();
    const run = s.runId ? lista.filter((r) => r.id === s.runId)[0] : elegirRun(lista, s);
    return run || (s.runId ? traerRun(s.runId) : null);
  }).then((run) => {
    if (!run || seguimiento !== s) return false;
    s.runId = run.id;
    s.url = run.html_url;
    store.set(K.seg, JSON.stringify(s));
    mostrarChip(N.estadoRun(run), run.html_url);
    if (run.status !== 'completed') return false;
    finSeguimiento();
    ocultarChipLuego(90000);
    const msgs = s.msgs || (s.accion === 'apostar' ? MSG_APUESTA : null);
    if (run.conclusion === 'success') {
      toast(msgs ? msgs.ok : 'Listo ✓ Actualizando los datos…');
      cargar();
      setTimeout(cargar, 15000);   // la hoja puede tardar unos segundos en mostrar lo nuevo
    } else toast(msgs ? msgs.error : 'La corrida terminó con error. Toca el aviso de arriba para verla en GitHub.', 8000);
    return true;
  }).catch((e) => {   // v2.6: con token inválido o sin permiso no tiene sentido seguir preguntando 12 minutos
    if (e && (e.status === 401 || e.status === 403) && seguimiento === s) {
      finSeguimiento();
      mostrarChip({ t: 'Sin acceso', c: 'st-mal' }, s.url);
      ocultarChipLuego(30000);
      toast(e.message || 'GitHub no aceptó el token.', 8000);
      return true;
    }
    return false;
  }).then((termino) => {
    if (!termino && seguimiento === s) timerSeg = setTimeout(pollSeguimiento, 8000);
  });
}
function reanudarSeguimiento() {
  const s = leerJSON(K.seg);
  if (!s || DEMO || !token() || !s.inicio || Date.now() - s.inicio > MAX_SEG_MS) { store.del(K.seg); return; }
  seguimiento = s;
  mostrarChip({ t: 'Revisando…', c: 'st-cola' }, s.url);
  pollSeguimiento();
}

// acciones (botones y enlaces de Telegram)
function pedirAccion(accion) {
  const a = ACCIONES[accion];
  if (!a) return;
  if (!DEMO && !token()) {
    accionPendiente = accion;
    abrirAjustes(`Para «${a.corto}» necesitas pegar tu token de GitHub (una sola vez en este teléfono). Cómo crearlo: README de la app.`);
    return;
  }
  const d = $('#dlgConfirmar');
  $('#tConf').textContent = a.titulo;
  $('#txtConf').textContent = a.texto;
  $('#btnConfOk').textContent = a.ok;
  d.setAttribute('data-accion', accion);
  mostrarDlg(d);
}
function confirmar() {
  const d = $('#dlgConfirmar'), accion = d.getAttribute('data-accion');
  cerrarDlg(d);
  if (!ACCIONES[accion]) return;
  vibrar(15);
  if (DEMO) toast('Modo demo: no se envió nada a GitHub.');
  else despachar(accion);
}
function leerHash() {
  const h = location.hash.replace(/^#/, '');
  if (!h) return;
  const p = new URLSearchParams(h), accion = p.get('accion'), hoja = idHoja(p.get('hoja'));
  if (TABS.indexOf(p.get('tab')) >= 0) irA(p.get('tab'));   // v2.0: link directo a una pestaña (#tab=partidos)
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* nada */ }
  if (hoja && !DEMO) {   // link de configuración: guarda el ID de la hoja en este teléfono
    const c = cfg();
    if (c.sheetId !== hoja) {
      c.sheetId = hoja;
      if (store.set(K.cfg, JSON.stringify(c))) { toast('Hoja conectada ✓'); cargar(); }
      else toast('Este navegador no deja guardar datos: pega el link de la hoja en Ajustes.', 8000);
    }
  }
  if (accion && ACCIONES[accion]) { irA('bot'); pedirAccion(accion); }
}

// ajustes
const CAMPOS = { owner: '#inOwner', repo: '#inRepo', workflow: '#inWorkflow', branch: '#inBranch', sheetId: '#inSheet', api: '#inApi',
  casaDominio: '#inCasaDominio' };
const enmascarar = (t) => (t.length > 16 ? t.slice(0, 11) + '…' + t.slice(-4) : '••••••');
function cfgFormulario() {
  const c = {};
  Object.keys(CAMPOS).forEach((k) => { c[k] = ($(CAMPOS[k]).value || '').trim() || DEF[k]; });
  c.sheetId = idHoja(c.sheetId);
  return c;
}
const estadoToken = () => { $('#tokenEstado').textContent = token() ? 'Token guardado: ' + enmascarar(token()) : 'Sin token guardado.'; };
function abrirAjustes(nota) {
  const c = cfg(), inp = $('#inToken'), demo = $('#linkDemo');
  $('#ajNota').textContent = nota || '';
  $('#ajNota').hidden = !nota;
  inp.value = '';
  inp.type = 'password';
  $('#btnVerToken').textContent = 'Ver';
  estadoToken();
  Object.keys(CAMPOS).forEach((k) => { $(CAMPOS[k]).value = c[k]; });
  $('#probarRes').textContent = '';
  $('#probarRes').className = 'nota';
  demo.href = DEMO ? location.pathname : location.pathname + '?demo=1';
  demo.textContent = DEMO ? 'Salir de la demo' : 'Ver la demo (datos de ejemplo)';
  mostrarDlg($('#dlgAjustes'));
}
function guardarAjustes() {
  const nuevo = $('#inToken').value.trim(), c = cfgFormulario(), antes = cfg();
  store.set(K.cfg, JSON.stringify(c));
  N.fijarCasaDominio(c.casaDominio);        // v2.8.1: el boton directo usa tu direccion
  if (nuevo && !store.set(K.tok, nuevo)) toast('No se pudo guardar el token: este navegador bloquea el almacenamiento.', 8000);
  else if (nuevo && !/^(github_pat_|ghp_)/.test(nuevo)) toast('Guardado, pero ojo: ese texto no parece un token de GitHub (suelen empezar con github_pat_).', 7000);
  else toast('Ajustes guardados ✓');
  cerrarDlg($('#dlgAjustes'));
  cargarRuns();
  if (c.sheetId !== antes.sheetId || c.api !== antes.api || (nuevo && api())) cargar();
  if (accionPendiente && token()) {
    const a = accionPendiente;
    accionPendiente = null;
    setTimeout(() => pedirAccion(a), 250);
  }
}
function probarConexion() {
  const el = $('#probarRes'), tok = $('#inToken').value.trim() || token();
  if (!tok) { el.textContent = 'Primero pega un token.'; el.className = 'nota mal'; return; }
  el.textContent = 'Probando…';
  el.className = 'nota';
  traerRuns(tok, cfgFormulario()).then((l) => {
    el.textContent = 'Conexión OK ✓ ' + (l.length ? `Última corrida: ${l[0].display_title || 'sin nombre'} (${N.hace(l[0].created_at)}).`
      : 'Todavía no hay corridas de ese workflow.');
    el.className = 'nota ok';
  }).catch((e) => { el.textContent = e.message; el.className = 'nota mal'; });
}

function refrescar() { const p = cargar(); cargarRuns(); return p; }

// v2.7: tarjeta del pick como imagen (1080×1350) para compartir al canal o a WhatsApp
function colorCss(n, def) { const v = getComputedStyle(document.documentElement).getPropertyValue(n); return (v || def || '').trim() || def; }
function cargarImagen(src) {
  return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}
function partirTexto(ctx, txt, ancho, maxLineas) {
  const pal = String(txt || '').split(/\s+/), lineas = [];
  let cur = '';
  pal.forEach((w) => {
    const prueba = cur ? cur + ' ' + w : w;
    if (ctx.measureText(prueba).width <= ancho || !cur) cur = prueba; else { lineas.push(cur); cur = w; }
  });
  if (cur) lineas.push(cur);
  if (lineas.length > maxLineas) { lineas.length = maxLineas; lineas[maxLineas - 1] = lineas[maxLineas - 1].replace(/.{3}$/, '…'); }
  return lineas;
}
function rectRedondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
async function dibujarTarjeta(a) {
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d'), F = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const col = { bg: colorCss('--bg', '#0b1310'), sup: colorCss('--surface', '#131f19'), txt: colorCss('--text', '#e7efea'), mut: colorCss('--muted', '#9bb0a5'),
    brand: colorCss('--brand', '#1aa57e'), ink: colorCss('--brand-ink', '#03130d'), pos: colorCss('--pos', '#45d394'), neg: colorCss('--neg', '#ff7d71'),
    borde: colorCss('--border', '#25372e'), s2: colorCss('--surface-2', '#1a2922') };
  ctx.fillStyle = col.bg; ctx.fillRect(0, 0, W, H);
  rectRedondo(ctx, 60, 60, W - 120, H - 120, 48); ctx.fillStyle = col.sup; ctx.fill(); ctx.strokeStyle = col.borde; ctx.lineWidth = 3; ctx.stroke();
  // cabecera
  const tema = document.documentElement.getAttribute('data-tema'), logo = await cargarImagen(tema ? 'logo-' + tema + '.svg' : 'logo.svg');
  if (logo) { try { ctx.drawImage(logo, 110, 112, 96, 96); } catch (e) { /* sin logo */ } }
  ctx.fillStyle = col.txt; ctx.font = '800 58px ' + F; ctx.textBaseline = 'alphabetic'; ctx.fillText('Jacinto', 230, 180);
  ctx.fillStyle = col.mut; ctx.font = '600 32px ' + F; ctx.textAlign = 'right';
  const tipo = String(a.tipo || '').toUpperCase(), cerrada = esCerrada(a.estado);
  ctx.fillText(tipo === 'MANUAL' ? 'Apuesta manual' : 'Apuesta de valor', W - 110, 150);
  ctx.fillText(N.fechaCorta(String(a.fecha || N.fechaChile(a.kickoff || new Date()))) + (a.kickoff ? ' · ' + N.horaChile(a.kickoff) : ''), W - 110, 196);
  ctx.textAlign = 'left';
  ctx.strokeStyle = col.borde; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(110, 260); ctx.lineTo(W - 110, 260); ctx.stroke();
  // partido
  let y = 350;
  ctx.fillStyle = col.mut; ctx.font = '600 36px ' + F; ctx.fillText(String(a.competicion || ''), 110, y);
  y += 90;
  ctx.fillStyle = col.txt; ctx.font = '800 66px ' + F;
  partirTexto(ctx, a.partido, W - 220, 2).forEach((l) => { ctx.fillText(l, 110, y); y += 82; });
  // pronóstico en una píldora
  y += 30;
  ctx.font = '800 56px ' + F;
  const lineasP = partirTexto(ctx, a.pronostico, W - 300, 2), altoP = 60 + lineasP.length * 70;
  rectRedondo(ctx, 110, y - 10, W - 220, altoP, 36); ctx.fillStyle = col.brand; ctx.fill();
  ctx.fillStyle = col.ink;
  lineasP.forEach((l, i) => ctx.fillText(l, 150, y + 62 + i * 70));
  y += altoP + 90;
  // cifras
  const cifras = [['Cuota', N.cuota(a.cuota), col.txt]];
  if (N.num(a.prob) !== null) cifras.push(['Prob. real', N.pct(a.prob, false, 0), col.txt]);
  if (N.num(a.ev) !== null) cifras.push(['EV', N.pct(a.ev), N.num(a.ev) >= 0 ? col.pos : col.neg]);
  const st = stakeClp(), stakes = st && N.num(a.apuesta) ? Math.round(N.num(a.apuesta) / st * 2) / 2 : null;
  if (stakes) cifras.push(['Stake', String(stakes).replace('.', ','), col.txt]);
  const ancho = (W - 220) / cifras.length;
  cifras.forEach(([k, v, cc], i) => {
    const x = 110 + ancho * i;
    ctx.fillStyle = col.mut; ctx.font = '600 32px ' + F; ctx.fillText(k, x, y);
    ctx.fillStyle = cc; ctx.font = '800 68px ' + F; ctx.fillText(v, x, y + 80);
  });
  y += 180;
  // resultado o estado
  let banda = '', colorBanda = col.s2, colorTxt = col.txt;
  if (cerrada) {
    const g = N.num(a.ganancia), enStakes = st && g !== null ? Math.round(g / st * 10) / 10 : null;
    banda = a.estado === 'HIT' ? 'GANADA' : a.estado === 'MISS' ? 'PERDIDA' : 'NULA';
    if (enStakes !== null && a.estado !== 'NULO') banda += `  ${enStakes > 0 ? '+' : ''}${String(enStakes).replace('.', ',')} stakes`;
    if (a.marcador) banda += `  ·  ${a.marcador}`;
    colorBanda = a.estado === 'HIT' ? col.pos : a.estado === 'MISS' ? col.neg : col.s2;
    colorTxt = a.estado === 'NULO' ? col.txt : col.bg;
  } else {
    const f = N.faseApuesta(a.estado, a.kickoff, Date.now());
    banda = f ? (f.fase === 'antes' ? f.texto : f.fase === 'juego' ? 'En juego' : 'Terminó, esperando el cierre') : 'Pendiente';
  }
  rectRedondo(ctx, 110, Math.max(y, 1010), W - 220, 110, 30); ctx.fillStyle = colorBanda; ctx.fill();
  ctx.fillStyle = colorTxt; ctx.font = '800 44px ' + F; ctx.textAlign = 'center';
  ctx.fillText(banda, W / 2, Math.max(y, 1010) + 72);
  ctx.fillStyle = col.mut; ctx.font = '500 28px ' + F;
  ctx.fillText('Probabilidad real de Pinnacle vs. cuota de la casa  ·  Juega responsable, +18', W / 2, H - 100);
  ctx.textAlign = 'left';
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo crear la imagen.'))), 'image/png'));
}
async function compartirApuesta(a) {
  if (!a) return;
  toast('Armando la imagen…', 2000);
  let blob;
  try { blob = await dibujarTarjeta(a); } catch (e) { toast('No se pudo crear la imagen: ' + (e.message || e), 6000); return; }
  const texto = `${a.partido}\n${a.pronostico} @ ${N.cuota(a.cuota)}`;
  try {
    const archivo = new File([blob], 'jacinto-pick.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) { await navigator.share({ files: [archivo], title: 'Jacinto', text: texto }); vibrar(10); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob), el = document.createElement('a');
  el.href = url; el.download = 'jacinto-pick.png'; document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Imagen guardada: compártela desde tu galería o descargas.', 5000);
}
function apuestaDeClave(k) {
  const l = N.apuestasActuales(datos);   // las mismas tarjetas que están en pantalla (incluye las por cerrar de días anteriores)
  return l.abiertas.concat(l.cerradas).filter((a) => a && N.claveApuesta(a.id, a.pronostico) === k)[0] || null;
}
// v2.8.1: copiar la apuesta al portapapeles (para buscarla a mano en la casa). Con respaldo si el navegador
// no deja usar navigator.clipboard (pasa sin https o en vistas embebidas).
function copiar(texto) {
  const t = String(texto || '');
  if (!t) return;
  const avisar = (ok) => toast(ok ? 'Apuesta copiada ✓' : 'No se pudo copiar. Mantén apretado el texto para copiarlo.', ok ? 2500 : 6000);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(() => avisar(true), () => avisar(respaldoCopiar(t)));
    return;
  }
  avisar(respaldoCopiar(t));
}
function respaldoCopiar(t) {
  try {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand && document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) { return false; }
}

// v2.7: al volver de tu casa (abierta desde "Partidos" en un partido que se puede anotar), se pregunta si la apostaste
function marcarBetano(el) {
  const li = el.closest('.merc'), b = li && li.querySelector('.btn-apostar[data-apostar]');
  if (!b) { betanoPendiente = null; return; }
  betanoPendiente = { id: b.getAttribute('data-apostar'), t: Date.now() };
}
function preguntarBetano() {
  const b = betanoPendiente;
  if (!b || Date.now() - b.t > 10 * 60 * 1000 || Date.now() - b.t < 3000) return;
  betanoPendiente = null;
  const m = datos && Array.isArray(datos.mercados) ? datos.mercados.filter((x) => x && x.id === b.id)[0] : null;
  if (!m || !N.apostable(m) || N.yaAnotada(datos, m) || pendientesSet().has(N.claveApuesta(m.id, m.pronostico))) return;
  $('#volverTxt').textContent = `¿Apostaste ${m.pronostico} en ${N.nombreCasa(m)}?`;
  $('#volverBetano').setAttribute('data-id', m.id);
  $('#volverBetano').hidden = false;
  vibrar(10);
}
// v2.7: deslizar hacia abajo para actualizar y deslizar a los lados para cambiar de pestaña
function gestos() {
  const ptr = $('#ptr'), UMBRAL = 72;
  let t0 = null, ptrDist = 0, ptrActivo = false;
  const dialogoAbierto = () => !!document.querySelector('dialog[open]');
  const ocultarPtr = () => { ptr.classList.remove('listo', 'girando'); ptr.style.transform = ''; ptr.style.opacity = ''; };
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || dialogoAbierto()) { t0 = null; return; }
    const t = e.touches[0];
    t0 = { x: t.clientX, y: t.clientY, ms: Date.now(), el: e.target, arriba: (window.scrollY || 0) <= 0 };
    ptrDist = 0; ptrActivo = false;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!t0 || e.touches.length !== 1) return;
    const t = e.touches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y;
    if (!t0.arriba || Math.abs(dx) > Math.abs(dy) || (window.scrollY || 0) > 0 || (t0.el.closest && t0.el.closest('input[type="range"]'))) return;
    ptrDist = Math.max(0, Math.min(dy, 140));
    ptrActivo = ptrDist > 8;
    if (!ptrActivo) return;
    ptr.style.opacity = String(Math.min(1, ptrDist / UMBRAL));
    ptr.style.transform = `translate(-50%, ${ptrDist * 0.6}px) rotate(${ptrDist * 2.5}deg)`;
    ptr.classList.toggle('listo', ptrDist >= UMBRAL);
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!t0) return;
    const t = e.changedTouches && e.changedTouches[0], dx = t ? t.clientX - t0.x : 0, dy = t ? t.clientY - t0.y : 0, dur = Date.now() - t0.ms;
    const inicio = t0;
    t0 = null;
    if (ptrActivo) {
      if (ptrDist >= UMBRAL && !cargando) {
        ptr.classList.add('girando'); ptr.style.opacity = '1'; ptr.style.transform = 'translate(-50%, 44px)';
        vibrar(12);
        Promise.resolve(refrescar()).then(ocultarPtr, ocultarPtr);
      } else ocultarPtr();
      return;
    }
    // deslizar a los lados: no desde el borde (gesto de atrás del sistema) ni sobre filtros, gráficos o el calendario
    if (dur > 700 || Math.abs(dx) < 70 || Math.abs(dy) > 50 || inicio.x < 24 || inicio.x > window.innerWidth - 24) return;
    if (inicio.el.closest && inicio.el.closest('.chips, input, .grafico, .cal-grilla, .chispa-caja, dialog')) return;
    const i = TABS.indexOf(tab), j = dx < 0 ? i + 1 : i - 1;
    if (j < 0 || j >= TABS.length) return;
    irA(TABS[j], false, false, dx < 0 ? 'izq' : 'der');
  }, { passive: true });
}

// inicio
const clic = (sel, fn) => $(sel).addEventListener('click', (e) => { e.preventDefault(); fn(e); });
function init() {
  if (DEMO) { $('#demoTag').hidden = false; document.title = 'Jacinto (demo)'; }
  aplicarTema(store.get(K.tema) || '');
  todos('.tema').forEach((b) => b.addEventListener('click', () => {
    const t = b.getAttribute('data-tema') || '';
    store.set(K.tema, t);
    aplicarTema(t);
  }));
  todos('button[data-accion]').forEach((b) => b.addEventListener('click', () => pedirAccion(b.getAttribute('data-accion'))));
  todos('.tabbar [data-tab]').forEach((b) => b.addEventListener('click', () => irA(b.getAttribute('data-tab'))));
  irA(tab, true, true);
  try { history.replaceState({ jt: tab }, ''); } catch (e) { /* nada */ }
  addEventListener('popstate', alVolver);
  clic('#btnRefrescar', refrescar);
  clic('#btnAjustes', () => abrirAjustes());
  clic('#btnConfOk', confirmar);
  clic('#btnConfNo', () => cerrarDlg($('#dlgConfirmar')));
  clic('#btnGuardar', guardarAjustes);
  clic('#btnCerrarAj', () => { accionPendiente = null; cerrarDlg($('#dlgAjustes')); });
  clic('#btnProbar', probarConexion);
  clic('#btnBorrarToken', () => { store.del(K.tok); estadoToken(); renderCorridas(); toast('Token borrado de este teléfono.'); });
  clic('#btnVerToken', () => {
    const i = $('#inToken'), ver = i.type === 'password';
    i.type = ver ? 'text' : 'password';
    $('#btnVerToken').textContent = ver ? 'Ocultar' : 'Ver';
  });
  todos('dialog').forEach((d) => {
    d.addEventListener('click', (e) => { if (e.target === d) cerrarDlg(d); });   // toque fuera de la hoja
    d.addEventListener('close', () => alCerrarDlg(d));
  });
  clic('#btnApOk', confirmarApostar);
  clic('#btnApNo', () => { apMercado = null; cerrarDlg($('#dlgApostar')); });
  $('#inCuota').addEventListener('input', actualizarEv);
  clic('#btnCcOk', confirmarCuota);
  clic('#btnCcNo', () => { ccApuesta = null; cerrarDlg($('#dlgCuota')); });
  clic('#btnCcRechazar', rechazarCuota);
  $('#inCuotaReal').addEventListener('input', actualizarCuota);
  $('#inMonto').addEventListener('input', () => { actualizarMonto(); sincronizarStakes(); });
  $('#inStakes').addEventListener('input', moverStakes);
  gestos();
  $('#chipsHist').addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-hfiltro]');
    if (!b) return;
    histFiltro = b.getAttribute('data-hfiltro');
    histDias = 7;
    renderHistorial();
  });
  $('#chipsMerc').addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-filtro]');
    if (!b) return;
    filtro = b.getAttribute('data-filtro');
    store.set(K.filtro, filtro);
    renderMercados();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    const fs = e.target.closest('a[data-fs]');
    if (fs) { abrirFlashscore(e, fs); return; }
    if (e.target.closest('[data-abrir-ajustes]')) abrirAjustes();
    if (e.target.closest('[data-reintentar]')) refrescar();
    if (e.target.closest('[data-recargar]')) location.reload();
    const cm = e.target.closest('[data-cal-mes]');
    if (cm && !cm.disabled) { calMes = cm.getAttribute('data-cal-mes'); renderCalendario(); }
    const cd = e.target.closest('[data-cal-dia]');
    if (cd) {
      const f = cd.getAttribute('data-cal-dia');
      if (datos && datos.hoy && f === datos.hoy.fecha) { irA('apuestas'); return; }
      histDia = histDia === f ? '' : f;
      renderCalendario();
      renderHistorial();
      if (histDia) { const g = $('#historial details[open]'); if (g && g.scrollIntoView) g.scrollIntoView({ block: 'start', behavior: reducirMov ? 'auto' : 'smooth' }); }
    }
    if (e.target.closest('[data-hdia-quitar]')) { histDia = ''; renderCalendario(); renderHistorial(); }
    const sh = e.target.closest('[data-compartir]');
    if (sh) compartirApuesta(apuestaDeClave(sh.getAttribute('data-compartir')));
    const shh = e.target.closest('[data-compartir-h]');
    if (shh && datos && Array.isArray(datos.historial)) compartirApuesta(datos.historial[parseInt(shh.getAttribute('data-compartir-h'), 10)]);
    const bt = e.target.closest('a.lnk.bt');
    if (bt) marcarBetano(bt);
    if (e.target.closest('[data-volver-si]')) { const id = $('#volverBetano').getAttribute('data-id'); $('#volverBetano').hidden = true; if (id) abrirApostar(id); }
    if (e.target.closest('[data-volver-no]')) $('#volverBetano').hidden = true;
    if (e.target.closest('[data-hmas]')) { histDias += 7; renderHistorial(); }
    const bi = e.target.closest('[data-ir]');
    if (bi) irA(bi.getAttribute('data-ir'));
    const cop = e.target.closest('[data-copiar]');
    if (cop) copiar(cop.getAttribute('data-copiar'));
    const ba = e.target.closest('[data-apostar]');
    if (ba) abrirApostar(ba.getAttribute('data-apostar'));
    const bc = e.target.closest('[data-cc-id]');
    if (bc) abrirCuota(bc.getAttribute('data-cc-id'), bc.getAttribute('data-cc-pron'));
    const bp = e.target.closest('[data-premium]');
    if (bp && !DEMO) cambiarPremium(bp.getAttribute('data-premium'), bp.getAttribute('data-oculto') === '1', bp);
  });

  N.fijarCasaDominio(cfg().casaDominio);     // v2.8.1
  if (!DEMO) {   // copia guardada: se ve al instante mientras llega lo nuevo
    const g = leerJSON(K.ultimo);
    if (g && g.d && g.d.v != null) { datos = g.d; N.fijarCasa(g.d); ultimaCarga = g.t || 0; ultimoJSON = JSON.stringify(g.d) + '|'; renderSeguro(); }
  }
  renderCorridas();
  leerHash();   // antes de cargar(): un link #hoja=… deja la hoja conectada para esta primera carga
  cargar().then(cargarRuns);
  addEventListener('hashchange', leerHash);
  reanudarSeguimiento();
  setInterval(() => { if (document.visibilityState === 'visible') refrescar(); }, 120000);
  setInterval(actualizarPie, 30000);
  setInterval(actualizarLineas, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    actualizarLineas();
    preguntarBetano();
    if (Date.now() - ultimaCarga > 60000) refrescar();
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    // v2.6: cuando entra una versión nueva, el service worker avisa cuál es; si no es la que está corriendo, se ofrece
    // recargar (así no quedan mezclados el HTML nuevo con el código viejo).
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.tipo === 'version' && e.data.v && e.data.v !== VERSION) $('#nuevaVersion').hidden = false;
    });
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo offline */ });
  }
}
init();
})();
