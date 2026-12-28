/* Jacinto · núcleo sin DOM (formatos, CSV de la hoja, HTML). Navegador: window.JacintoNucleo · node: module.exports */
(function (raiz) {
'use strict';
const TZ = 'America/Santiago';

// formatos
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v) => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return isFinite(n) ? n : null;
};
const miles = (n) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const clp = (v, signo) => {
  const n = num(v);
  if (n === null) return '—';
  const r = Math.round(n);
  return (r < 0 ? '−' : (signo && r > 0 ? '+' : '')) + '$' + miles(r);
};
const clpCorto = (v) => {
  const n = num(v);
  if (n === null) return '';
  const r = Math.round(n), s = r < 0 ? '−' : r > 0 ? '+' : '', a = Math.abs(r);
  if (a >= 1e6) return s + (a / 1e6).toFixed(1).replace('.', ',') + 'M';
  return s + (a >= 1000 ? Math.round(a / 1000) + 'k' : a);
};
const pct = (v, signo, dec) => {
  const n = num(v);
  if (n === null) return '—';
  const d = dec == null ? 1 : dec, f = Math.pow(10, d), r = Math.round(n * f) / f;
  return (r < 0 ? '−' : (signo !== false && r > 0 ? '+' : '')) + Math.abs(r).toFixed(d).replace('.', ',') + '%';
};
const cuota = (v) => { const n = num(v); return n === null || n <= 1 ? '—' : n.toFixed(2); };
const signoClase = (v) => { const n = num(v); return n === null ? '' : n > 0 ? 'pos' : n < 0 ? 'neg' : ''; };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// fechas (hora de Chile)
let fmtHM = null, fmtYMD = null;
try {
  fmtHM = new Intl.DateTimeFormat('es-CL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  fmtYMD = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
} catch (e) { fmtHM = fmtYMD = null; }
const dos = (n) => (n < 10 ? '0' : '') + n;
const horaChile = (iso) => {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return '';
  return fmtHM ? fmtHM.format(d).replace(/\s/g, '') : dos(d.getHours()) + ':' + dos(d.getMinutes());
};
const fechaChile = (fecha) => {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  if (isNaN(d)) return '';
  if (fmtYMD && fmtYMD.formatToParts) {
    const p = {};
    fmtYMD.formatToParts(d).forEach((x) => { p[x.type] = x.value; });
    return `${p.year}-${p.month}-${p.day}`;
  }
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};
const fechaCorta = (ymd) => { const s = String(ymd || ''); return s.length >= 10 ? s.slice(8, 10) + '-' + s.slice(5, 7) : s; };
const sumarDias = (ymd, k) => {
  const p = String(ymd).split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + k)).toISOString().slice(0, 10);
};
/** "16:45" si es el día de referencia; "mañana 16:45", "ayer 16:45" o "17-11 16:45" si no. */
const etiquetaHora = (iso, hoyStr, siempreDia) => {
  const h = horaChile(iso);
  if (!h || !hoyStr) return h;
  const f = fechaChile(iso);
  if (f === hoyStr) return siempreDia ? 'hoy ' + h : h;
  if (f === sumarDias(hoyStr, 1)) return 'mañana ' + h;
  if (f === sumarDias(hoyStr, -1)) return 'ayer ' + h;
  return fechaCorta(f) + ' ' + h;
};
const hace = (iso, ahoraMs) => {
  const t = new Date(iso).getTime();
  if (!iso || isNaN(t)) return '';
  const s = Math.max(0, ((ahoraMs || Date.now()) - t) / 1000);
  if (s < 60) return 'hace instantes';
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h` + (m % 60 ? ` ${m % 60} min` : '');
  return 'hace ' + plural(Math.floor(h / 24), 'día', 'días');
};

// pestaña "app": CSV de gviz -> JSON
/** CSV: comillas, "" , comas y saltos de línea entre comillas, CRLF. */
function parseCSV(txt) {
  const filas = [], n = txt.length;
  let fila = [], campo = '', i = 0, enComillas = false;
  while (i < n) {
    const c = txt.charAt(i);
    if (enComillas) {
      if (c === '"') {
        if (txt.charAt(i + 1) === '"') { campo += '"'; i += 2; } else { enComillas = false; i++; }
        continue;
      }
      const fin = txt.indexOf('"', i);
      campo += fin === -1 ? txt.slice(i) : txt.slice(i, fin);
      i = fin === -1 ? n : fin;
      continue;
    }
    i++;
    if (c === '"') enComillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}
const trozos = (txt) => parseCSV(txt).map((f) => (f[0] == null ? '' : f[0]));
const esEstado = (d) => !!d && typeof d === 'object' && !Array.isArray(d) && d.v != null;
/** {ok, data} o {ok:false, tipo: privada|gviz|vacia|corrupta} */
function leerEstado(txt) {
  txt = String(txt || '');
  if (/google\.visualization\.Query\.setResponse/.test(txt)) return { ok: false, tipo: 'gviz' };
  if (/^\s*</.test(txt)) return { ok: false, tipo: 'privada' };
  const partes = trozos(txt), todo = partes.join('').trim();
  if (!todo || todo.charAt(0) !== '{') return { ok: false, tipo: 'vacia' };
  try {
    const d = JSON.parse(todo);
    return esEstado(d) ? { ok: true, data: d } : { ok: false, tipo: 'vacia' };
  } catch (e) {
    // Si quedaron trozos viejos al final (el bot escribió menos filas que antes), el JSON válido es un prefijo.
    for (let k = partes.length - 1; k >= 1; k--) {
      try {
        const d = JSON.parse(partes.slice(0, k).join('').trim());
        if (esEstado(d)) return { ok: true, data: d, sobrantes: partes.length - k };
      } catch (e2) { /* sigue probando */ }
    }
    return { ok: false, tipo: 'corrupta' };
  }
}

// v2.6: íconos de línea (sin emojis: se ven igual en todos los teléfonos y toman el color del texto)
const TRAZOS = {
  ok: '<circle cx="12" cy="12" r="9"/><path d="m8.3 12.4 2.4 2.4 5-5.2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.8h.01"/>',
  alerta: '<path d="M12 3.6 21.6 20H2.4z"/><path d="M12 10v4.2"/><path d="M12 17.3h.01"/>',
  veto: '<circle cx="12" cy="12" r="9"/><path d="m5.8 5.8 12.4 12.4"/>',
  nuevo: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.2 6.2l2.6 2.6M15.2 15.2l2.6 2.6M6.2 17.8l2.6-2.6M15.2 8.8l2.6-2.6"/>',
  corona: '<path d="M3.5 8.5 8 12l4-6.5 4 6.5 4.5-3.5-1.6 10.5H5.1z"/>',
  lapiz: '<path d="M4 20h4L18.5 9.5a2 2 0 0 0 0-2.8l-1.2-1.2a2 2 0 0 0-2.8 0L4 16z"/><path d="m13.3 6.7 4 4"/>',
  volver: '<path d="M4 10h11a5 5 0 0 1 0 10h-4"/><path d="m8 6-4 4 4 4"/>',
  compartir: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 10.7 7.4-4.4M8.3 13.3l7.4 4.4"/>',
  fuego: '<path d="M12 3.5c.6 3.2 4.5 4.6 4.5 8.6a4.5 4.5 0 0 1-9 0c0-1.6.6-2.8 1.5-3.7.3 1.2 1 2 1.9 2.4-.1-2.8.2-5.3 1.1-7.3z"/>',
  idea: '<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.9 10.6c.6.5.9 1.2.9 2V16h6v-.4c0-.8.3-1.5.9-2A6 6 0 0 0 12 3z"/>'
};
const ico = (n, clase) => `<svg class="ni${clase ? ' ' + clase : ''}" viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[n] || ''}</svg>`;

// HTML
const kpi = (nombre, valor, clase, nota) =>
  `<div class="kpi"><span>${esc(nombre)}</span><b class="${clase}">${valor}</b>${nota ? `<small>${esc(nota)}</small>` : ''}</div>`;
function htmlHero(d) {
  const b = (d && d.banca) || {}, h = (d && d.hoy) || {};
  const nu = num(h.nulas) || 0, neta = num(b.neta), ini = num(b.inicial);
  const conteo = [plural(num(h.ganadas) || 0, 'ganada', 'ganadas'), plural(num(h.perdidas) || 0, 'perdida', 'perdidas'),
    plural(num(h.pendientes) || 0, 'pendiente', 'pendientes')].concat(nu ? [plural(nu, 'nula', 'nulas')] : []);
  // v2.7: anillo "cerradas hoy", racha y mini gráfico de la banca; los números grandes llevan data-v para animarlos
  const cerrHoy = (num(h.ganadas) || 0) + (num(h.perdidas) || 0) + nu, totHoy = cerrHoy + (num(h.pendientes) || 0);
  const rc = racha(d), pts = serieBanca(d, 30), chispa = htmlSparkline(pts);
  const rachaHtml = rc && rc.n >= 2 ? `<span class="racha ${rc.estado === 'HIT' ? 'hit' : 'miss'}">${ico('fuego')} ` +
    `${plural(rc.n, rc.estado === 'HIT' ? 'ganada seguida' : 'perdida seguida', rc.estado === 'HIT' ? 'ganadas seguidas' : 'perdidas seguidas')}</span>` : '';
  return `<div class="hero-top"><div class="hero-col"><div class="label">Banca actual</div>` +
    `<div class="big" data-v="${num(b.actual) === null ? '' : num(b.actual)}" data-fmt="clp">${clp(b.actual)}</div>` +
    `<div class="sub ${signoClase(neta)}">${neta === null ? '&nbsp;' : `<span class="nw">${clp(neta, true)}</span> desde el inicio`}` +
    `${ini !== null ? ` <span class="muted">(${clp(ini)})</span>` : ''}</div></div>` +
    `<div class="hero-col der"><div class="label">Hoy${h.fecha ? ' · ' + esc(fechaCorta(h.fecha)) : ''}</div>` +
    `<div class="big ${signoClase(h.ganancia)}" data-v="${num(h.ganancia) === null ? '' : num(h.ganancia)}" data-fmt="clps">${clp(h.ganancia, true)}</div>` +
    `<div class="sub">apostado ${clp(h.apostado)}</div></div></div>` +
    `<div class="pulso"><div class="hoy-anillo">${htmlAnillo(cerrHoy, totHoy)}<div><b>${totHoy ? `${cerrHoy} de ${totHoy} cerradas hoy` : 'Sin apuestas hoy todavía'}</b>` +
    `<span class="conteo">${conteo.join(' · ')}</span></div></div>${rachaHtml}</div>` +
    (chispa ? `<div class="chispa-caja">${chispa}<span class="chispa-txt">Banca · últimos ${plural(pts.length, 'día', 'días')}</span></div>` : '') +
    `<div class="kpis">` +
    kpi('ROI', pct(b.roi_pct), signoClase(b.roi_pct), num(b.cerradas) !== null ? miles(b.cerradas) + ' cerradas' : '') +
    kpi('CLV', pct(b.clv_pct), signoClase(b.clv_pct), num(b.clv_n) !== null ? miles(b.clv_n) + ' medidas' : '') +
    kpi('Acierto', pct(b.acierto_pct, false), '', '') +
    kpi('Caída máx.', clp(b.caida_max), num(b.caida_max) ? 'neg' : '', '') + '</div>' +
    (b.recomendacion ? `<p class="reco">${ico('idea')}<span>${esc(b.recomendacion)}</span></p>` : '');
}

// v2.7: racha actual (ganadas o perdidas seguidas, sin nulas ni "no apostadas"), de la apuesta más reciente hacia atrás
function racha(d) {
  const hoyF = (d && d.hoy && d.hoy.fecha) || '';
  const l = [].concat((d && d.hoy && Array.isArray(d.hoy.apuestas) ? d.hoy.apuestas : []).map((a) => a && Object.assign({ fecha: hoyF }, a)),
    d && Array.isArray(d.historial) ? d.historial : [])
    .filter((a) => a && (a.estado === 'HIT' || a.estado === 'MISS') && !a.no_apostada)
    .sort((a, b) => String(b.fecha || '').slice(0, 10).localeCompare(String(a.fecha || '').slice(0, 10)) ||
      String(b.kickoff || '').localeCompare(String(a.kickoff || '')));
  if (!l.length) return null;
  let n = 0;
  for (const a of l) { if (a.estado !== l[0].estado) break; n++; }
  return { estado: l[0].estado, n };
}
/** v2.7: resultado por día (fecha -> {ganancia, n, hit, miss}): el historial, encima lo que manda el bot en "dias" y hoy. */
function diasResultados(d) {
  const m = {}, dia = (f) => m[f] || (m[f] = { fecha: f, ganancia: 0, n: 0, hit: 0, miss: 0 });
  (d && Array.isArray(d.historial) ? d.historial : []).forEach((a) => {
    if (!a || !a.fecha) return;
    const x = dia(String(a.fecha).slice(0, 10));
    x.n++;
    if (CERRADAS[a.estado] && !a.no_apostada) {
      x.ganancia += num(a.ganancia) || 0;
      if (a.estado === 'HIT') x.hit++; else if (a.estado === 'MISS') x.miss++;
    }
  });
  (d && Array.isArray(d.dias) ? d.dias : []).forEach((x) => {
    if (!x || !x.fecha) return;
    const y = dia(String(x.fecha).slice(0, 10));
    y.ganancia = num(x.ganancia) || 0;
    y.n = num(x.n) || y.n;
  });
  const h = d && d.hoy;
  if (h && h.fecha) {
    const y = dia(String(h.fecha).slice(0, 10));
    y.ganancia = num(h.ganancia) || 0;
    y.hit = num(h.ganadas) || 0;
    y.miss = num(h.perdidas) || 0;
    y.n = y.hit + y.miss + (num(h.nulas) || 0) + (num(h.pendientes) || 0);
    y.hoy = true;
  }
  return m;
}
/** v2.7: banca al cierre de cada uno de los últimos nDias días con apuestas, reconstruida hacia atrás desde la actual. */
function serieBanca(d, nDias) {
  const actual = num(d && d.banca && d.banca.actual);
  if (actual === null) return [];
  const dias = Object.keys(diasResultados(d)).sort().slice(-(nDias || 30)), res = diasResultados(d), pts = [];
  let corre = actual;
  for (let i = dias.length - 1; i >= 0; i--) {
    pts.unshift({ fecha: dias[i], banca: corre });
    corre -= res[dias[i]].ganancia;
  }
  return pts;
}
function htmlSparkline(pts) {
  if (!pts || pts.length < 2) return '';
  const W = 300, H = 56, pad = 4, vals = pts.map((p) => p.banca), lo = Math.min(...vals), hi = Math.max(...vals), rango = (hi - lo) || 1;
  const x = (i) => (pad + (W - 2 * pad) * i / (pts.length - 1)).toFixed(1);
  const y = (v) => (pad + (H - 2 * pad) * (1 - (v - lo) / rango)).toFixed(1);
  const linea = pts.map((p, i) => `${x(i)},${y(p.banca)}`).join(' '), fin = vals[vals.length - 1];
  return `<svg class="chispa ${fin >= vals[0] ? 'pos' : 'neg'}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" ` +
    `aria-label="Banca de los últimos ${plural(pts.length, 'día', 'días')}: de ${esc(clp(vals[0]))} a ${esc(clp(fin))}">` +
    `<polygon class="area" points="${x(0)},${H} ${linea} ${x(pts.length - 1)},${H}"></polygon>` +
    `<polyline class="traza" points="${linea}"></polyline><circle class="punto" cx="${x(pts.length - 1)}" cy="${y(fin)}" r="3"></circle></svg>`;
}
/** v2.7: anillo "cerradas de hoy" (cerr de tot). */
function htmlAnillo(cerr, tot) {
  const r = 15.5, c = 2 * Math.PI * r, p = tot ? Math.min(1, cerr / tot) : 0;
  return `<svg class="anillo${tot && cerr >= tot ? ' listo' : ''}" viewBox="0 0 40 40" aria-hidden="true"><circle class="fondo" cx="20" cy="20" r="${r}"></circle>` +
    `<circle class="valor" cx="20" cy="20" r="${r}" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 20 20)"></circle>` +
    `<text x="20" y="24.5" text-anchor="middle">${tot ? `${cerr}/${tot}` : '–'}</text></svg>`;
}
// v2.7: calendario del historial (un mes, un cuadrito por día con el resultado)
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const mesSumar = (ym, k) => { const [y, m] = String(ym).split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + k, 1)); return `${t.getUTCFullYear()}-${dos(t.getUTCMonth() + 1)}`; };
function htmlCalendario(d, ym, diaSel) {
  const res = diasResultados(d), fechas = Object.keys(res).sort();
  if (!fechas.length) return { html: '', ym: '' };
  const hoyStr = (d && d.hoy && d.hoy.fecha) || fechaChile(new Date()), primero = fechas[0].slice(0, 7), ultimo = hoyStr.slice(0, 7);
  ym = String(ym || '');
  if (!/^\d{4}-\d{2}$/.test(ym) || ym > ultimo) ym = ultimo;
  if (ym < primero) ym = primero;
  const Y = Number(ym.slice(0, 4)), M = Number(ym.slice(5, 7));
  const nDias = new Date(Date.UTC(Y, M, 0)).getUTCDate(), dow1 = (new Date(Date.UTC(Y, M - 1, 1)).getUTCDay() + 6) % 7;
  const delMes = fechas.filter((f) => f.slice(0, 7) === ym).map((f) => res[f]);
  const maxAbs = Math.max(1, ...delMes.map((x) => Math.abs(x.ganancia)));
  let celdas = '';
  for (let i = 0; i < dow1; i++) celdas += '<span class="cal-vacio"></span>';
  for (let dd = 1; dd <= nDias; dd++) {
    const f = `${ym}-${dos(dd)}`, x = res[f], hoy = f === hoyStr ? ' hoy' : '';
    if (!x || (!x.n && !x.ganancia)) { celdas += `<span class="cal-dia${f > hoyStr ? ' fut' : ''}${hoy}"><span class="n">${dd}</span></span>`; continue; }
    const g = x.ganancia, fuerza = Math.abs(g) / maxAbs, nivel = g === 0 ? 0 : fuerza > 0.66 ? 3 : fuerza > 0.33 ? 2 : 1;
    const cl = g > 0 ? 'pos' + nivel : g < 0 ? 'neg' + nivel : 'cero';
    celdas += `<button type="button" class="cal-dia ${cl}${f === diaSel ? ' sel' : ''}${hoy}" data-cal-dia="${f}" ` +
      `aria-label="${esc(fechaCorta(f))}: ${esc(clp(g, true))} en ${esc(plural(x.n, 'apuesta', 'apuestas'))}">` +
      `<span class="n">${dd}</span><span class="v">${esc(clpCorto(g) || '0')}</span></button>`;
  }
  const tot = delMes.reduce((s, x) => s + x.ganancia, 0), nAp = delMes.reduce((s, x) => s + x.n, 0);
  const w = delMes.reduce((s, x) => s + x.hit, 0), p = delMes.reduce((s, x) => s + x.miss, 0);
  const html = `<div class="cal-cab"><button type="button" class="cal-nav" data-cal-mes="${mesSumar(ym, -1)}" aria-label="Mes anterior"${ym <= primero ? ' disabled' : ''}>‹</button>` +
    `<b>${MESES[M - 1]} ${Y}</b><button type="button" class="cal-nav" data-cal-mes="${mesSumar(ym, 1)}" aria-label="Mes siguiente"${ym >= ultimo ? ' disabled' : ''}>›</button></div>` +
    `<div class="cal-sem" aria-hidden="true">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((s) => `<span>${s}</span>`).join('')}</div><div class="cal-grilla">${celdas}</div>` +
    `<p class="cal-pie">${MESES[M - 1]}: <b class="${signoClase(tot)}">${clp(tot, true)}</b> en ${plural(nAp, 'apuesta', 'apuestas')}` +
    `${w || p ? ` · <span class="pos">${w} ✓</span> <span class="neg">${p} ✗</span>` : ''}</p>`;
  return { html, ym };
}
// v2.7: fase de una apuesta para su línea de tiempo (antes / en juego / terminó / cerrada)
const DURACION_MIN = 112;   // minutos de un partido con descanso y descuento, aproximado
function faseApuesta(estado, kickoff, ahoraMs) {
  if (CERRADAS[estado]) return { fase: 'cerrada', texto: '', pct: 1 };
  const ko = Date.parse(kickoff);
  if (isNaN(ko)) return null;
  const ahora = ahoraMs || Date.now(), dif = ko - ahora;
  if (dif > 0) {
    const m = Math.round(dif / 60000), h = Math.floor(m / 60);
    const txt = m < 1 ? 'Empieza ahora' : m < 60 ? `Empieza en ${m} min` : h < 24 ? `Empieza en ${h} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`
      : 'Empieza ' + etiquetaHora(kickoff, fechaChile(new Date(ahora)));
    return { fase: 'antes', texto: txt, pct: 0 };
  }
  const min = Math.floor(-dif / 60000);
  if (min < DURACION_MIN) return { fase: 'juego', texto: `En juego · ${min}' aprox.`, pct: Math.min(1, min / DURACION_MIN) };
  return { fase: 'fin', texto: estado === 'REVISAR_MANUAL' ? 'Terminó · por revisar a mano' : 'Terminó · esperando el cierre', pct: 1 };
}
function htmlLinea(a, ahoraMs) {
  const f = faseApuesta(a.estado, a.kickoff, ahoraMs);
  if (!f || f.fase === 'cerrada') return '';
  return `<div class="linea fase-${f.fase}" data-ko="${esc(a.kickoff)}" data-estado="${esc(a.estado || '')}"><span class="pasos">` +
    `<i class="on"></i><i class="${f.fase !== 'antes' ? 'on' : ''}"></i><i class="${f.fase === 'fin' ? 'on' : ''}"></i></span>` +
    `<span class="linea-txt">${esc(f.texto)}</span><span class="barra"><b style="width:${Math.round(f.pct * 100)}%"></b></span></div>`;
}

const ESTADOS = { HIT: ['Ganada', 'hit'], MISS: ['Perdida', 'miss'], NULO: ['Nula', 'nulo'],
  Pendiente: ['Pendiente', 'pend'], REVISAR_MANUAL: ['Por revisar', 'rev'] };
/** Fila "👑 premium" (solo si la app está conectada al servidor premium): visible u oculta para tus clientes. */
function htmlPremium(a) {
  if (typeof a.premium !== 'boolean' || !a.id) return '';
  return `<div class="prem${a.premium ? '' : ' oculta'}"><span>${ico('corona')} ${a.premium ? 'Visible para tus clientes premium' : 'Oculta en premium'}</span>` +
    `<button type="button" class="link" data-premium="${esc(a.id)}" data-oculto="${a.premium ? '1' : '0'}">${a.premium ? 'Ocultar' : 'Mostrar'}</button></div>`;
}
function htmlApuesta(a, hoyStr, ahoraMs) {
  const tipo = String(a.tipo || '').toUpperCase(), e = ESTADOS[a.estado] || [a.estado ? String(a.estado) : 'Pendiente', 'pend'];
  const cerrada = a.estado === 'HIT' || a.estado === 'MISS' || a.estado === 'NULO';
  // v2.6: cuota, monto, resultado, prob y EV como cifras grandes (antes iban en una línea de texto chico)
  const cifra = (k, v, cl) => `<span class="cf"><small>${esc(k)}</small><b class="${cl || ''}">${v}</b></span>`;
  const cifras = [cifra('Cuota', cuota(a.cuota))];
  if (a.no_apostada) cifras.push(cifra('Monto', '$0', 'muted'));
  else if (num(a.apuesta) !== null) cifras.push(cifra('Monto', clp(a.apuesta)));
  if (cerrada && !a.no_apostada && num(a.ganancia) !== null) cifras.push(cifra('Resultado', clp(a.ganancia, true), signoClase(a.ganancia)));
  if (num(a.prob) !== null) cifras.push(cifra('Prob.', pct(a.prob, false, 0)));
  if (num(a.ev) !== null) cifras.push(cifra('EV', pct(a.ev), signoClase(a.ev)));
  const meta = [], res = [];
  if (a.no_apostada) meta.push('<b>No la apostaste</b>: no cuenta en tu banca');
  if (num(a.cuota_min) !== null && !cerrada) meta.push('tiene valor desde @' + cuota(a.cuota_min));
  if (a.marcador) res.push('Marcador ' + esc(a.marcador));
  if (!cerrada && num(a.ganancia) !== null && !a.no_apostada && num(a.ganancia) !== 0) res.push(`<b class="${signoClase(a.ganancia)}">${clp(a.ganancia, true)}</b>`);
  if (num(a.clv) !== null) res.push(`CLV <span class="${signoClase(a.clv)}">${pct(a.clv)}</span>`);
  const etiqueta = tipo === 'DIARIA' ? ' <span class="tipo diaria">Diaria · sin valor, stake mínimo</span>'
    : tipo === 'MANUAL' ? ' <span class="tipo manual">Manual · elegida por ti</span>'
    : tipo === 'VALOR' ? ' <span class="tipo valor">Valor</span>' : '';
  const aviso = a.estimada && !cerrada && !a.no_apostada ? `<div class="alerta">${ico('alerta')}<span>Cuota de un feed atrasado: verifica en ${esc(a.casa || 'la casa')}` +
    `${num(a.cuota_min) !== null ? ' que pague ≥ ' + cuota(a.cuota_min) : ' la cuota'} antes de apostar.</span></div>` : '';
  const hora = a.kickoff ? (a.competicion ? ' · ' : '') + esc(etiquetaHora(a.kickoff, hoyStr)) : '';
  const real = (a.no_apostada ? ' <span class="tipo noap">No apostada</span>' : '') +
    (a.cuota_real ? ' <span class="tipo real">tu cuota</span>' : '');
  const k = claveApuesta(a.id, a.pronostico);
  const cc = `<div class="cc">` + (cuotaEditable(a, ahoraMs) ? `<button type="button" class="link" data-cc-id="${esc(a.id)}" ` +
    `data-cc-pron="${esc(a.pronostico)}">${a.no_apostada ? ico('volver') + ' La aposté igual' : ico('lapiz') + ' Cambiar cuota o no apostar'}</button>` : '') +
    (a.pronostico ? `<button type="button" class="link" data-compartir="${esc(k)}">${ico('compartir')} Compartir</button>` : '') + '</div>';   // v2.7
  return `<article class="apuesta e-${e[1]}${a.no_apostada ? ' noap' : ''}" data-k="${esc(k)}" data-estado="${esc(a.estado || '')}">` +
    `<div class="fila1"><span class="comp">${esc(a.competicion || '')}${hora}</span>` +
    `<span class="estado ${e[1]}">${esc(e[0])}</span></div><div class="partido">${esc(a.partido || '')}</div>` +
    `<div class="pick"><b>${esc(a.pronostico || '')}</b>${a.casa ? ` <span class="casa">${esc(a.casa)}</span>` : ''}${real}${etiqueta}</div>` +
    (a.no_apostada ? '' : htmlLinea(a, ahoraMs)) +
    `<div class="cifras">${cifras.join('')}</div>` +
    (meta.length ? `<div class="meta">${meta.join(' · ')}</div>` : '') +
    (res.length ? `<div class="resultado">${res.join(' · ')}</div>` : '') + aviso +
    htmlLinks(a, !cerrada && !a.no_apostada && jugandoseAun(a.kickoff, ahoraMs)) + cc + htmlPremium(a) + '</article>';
}

// v2.1: cambiar la cuota de una apuesta a la que de verdad te dio la casa (solo para que la hoja cuadre con lo real)
/** ¿Se puede corregir la cuota? Pendiente, con id y hasta 10 min después del inicio (igual que el bot). */
function cuotaEditable(a, ahoraMs) {
  if (!a || !a.id || !a.pronostico || CERRADAS[a.estado] || a.estado === 'REVISAR_MANUAL') return false;
  const ko = Date.parse(a.kickoff);
  return !isNaN(ko) && ko + GRACIA_MANUAL_MS > (ahoraMs || Date.now());
}
/** Cómo cambia la apuesta con la cuota c (solo informativo; tú decides). p = parametros del bot. */
function infoCambioCuota(a, c, p) {
  const antes = num(a && a.cuota), ev0 = num(a && a.ev), prob0 = num(a && a.prob), cmin = num(a && a.cuota_min);
  if (!a || !c || c <= 1) return { ok: false, html: '' };
  const prob = ev0 !== null && antes > 1 ? (1 + ev0 / 100) / antes : prob0 !== null ? prob0 / 100 : null;
  const filas = [];
  if (antes > 1) {
    const v = (c / antes - 1) * 100;
    filas.push(`Variación: @${cuota(antes)} → <b>@${cuota(c)}</b> <b class="${signoClase(v)}">(${pct(v)})</b>`);
  }
  const ev = prob ? (prob * c - 1) * 100 : null;
  if (ev !== null) filas.push(`EV con esta cuota: <b class="${signoClase(ev)}">${pct(ev)}</b>`);
  let valor = null, txt = '';
  const diaria = String(a.tipo || '').toUpperCase() === 'DIARIA';
  if (cmin !== null && cmin > 1) {
    valor = c >= cmin - 1e-9;
    txt = diaria ? (valor ? 'Sigue dentro de lo que acepta la apuesta diaria' : `Ya no la habría jugado como diaria (pedía ≥ ${cuota(cmin)})`)
      : (valor ? `Sigue con valor (Jacinto pedía ≥ ${cuota(cmin)})` : `Con esta cuota ya no tiene valor (Jacinto pedía ≥ ${cuota(cmin)})`);
  } else if (ev !== null && p) {
    const min = evMinimoPara(a.pronostico, p);
    if (min !== null) {
      valor = ev >= min;
      txt = valor ? `Sigue con valor (Jacinto pide EV ${pctTxt(min)} o más)` : `Sin valor con esta cuota (Jacinto pide EV ${pctTxt(min)} o más)`;
    }
  }
  if (txt) filas.push(`<span class="${valor ? 'pos' : 'neg'}">${valor ? '✓' : '✗'} ${esc(txt)}</span>`);
  return { ok: true, valor, html: filas.map((f) => `<div>${f}</div>`).join('') };
}
const MERC = { APUESTA: ['Apostado', 'apuesta'], SIN_VALOR: ['Descartado', 'sinvalor'], SIN_CUOTAS: ['Sin cuotas', 'sincuotas'] };

// v2.0: el "¿por qué?" de cada partido, en palabras simples
const VETOS = { arbitro_tarjetero: 'el árbitro saca muchas tarjetas', bajas: 'hay bajas importantes', rotacion: 'un equipo va a rotar titulares',
  sin_arquero: 'un equipo juega sin su arquero titular', clima: 'hay clima extremo' };
const numDe = (s) => num(String(s == null ? '' : s).replace(/[−–]/g, '-').replace('+', '').replace(',', '.'));
const pctTxt = (s) => { const n = numDe(s); return pct(n, true, n !== null && Math.round(n) === n ? 0 : 1); };
/** v2.3.1 (bot v7.12): ¿se le exige el EV de props (el más alto)? Tarjetas y córners POR EQUIPO ("Córners de X: ...");
 *  los córners totales piden el mismo EV que los mercados principales. */
function exigeEvProps(pron) {
  return /tarjeta/i.test(pron || '') || /^\s*c[oó]rners de /i.test(pron || '');
}
/** ¿Es una línea "Más de"? (v2.5, bot v7.15: piden su propio EV mínimo porque vienen rindiendo peor que las "Menos de") */
const esLadoMas = (pron) => /\bM[aá]s de\b/i.test(pron || '');
/** v2.3.2 (bot v7.13): EV mínimo (%) que pide Jacinto para este pronóstico. Tarjetas y córners por equipo: el de props;
 *  córners totales: el principal; el resto: la prueba EV1 si está activa y es más baja que el principal.
 *  v2.5 (bot v7.15): cualquier "Más de" pide al menos ev_min_mas. */
function evMinimoPara(pron, p) {
  p = p || {};
  let min;
  if (exigeEvProps(pron)) min = num(p.ev_min_props);
  else {
    const pri = num(p.ev_min_principal), pr = num(p.ev_min_prueba);
    min = (/c[oó]rner/i.test(pron || '') || pr === null) ? pri : (pri === null ? pr : Math.min(pr, pri));
  }
  const mas = num(p.ev_min_mas);
  if (mas !== null && esLadoMas(pron)) min = min === null ? mas : Math.max(min, mas);
  return min;
}
/** motivo del bot -> {nivel: ok|info|alerta|veto, corto, largo}. m = mercado (pronostico, ev, contexto). */
function explicarMotivo(motivo, m) {
  const t = String(motivo || '').trim(), c = (m && m.contexto) || {}, pron = (m && m.pronostico) || '';
  const props = exigeEvProps(pron), tarj = /tarjeta/i.test(pron);
  let x;
  if ((x = t.match(/^tarjetas en pausa\s*\(EV\s*([+\-−]?[\d.,]+)%/i))) {     // v7.12 (07-12)
    return { nivel: 'info', corto: `Tarjetas en pausa (EV ${pctTxt(x[1])})`,
      largo: `El modelo de tarjetas le daba valor (EV ${pctTxt(x[1])}), pero las tarjetas están en pausa porque ` +
        'venían perdiendo. Jacinto las sigue anotando para medir si el modelo mejora, sin apostarlas.' };
  }
  if ((x = t.match(/^EV\s*([+\-−]?[\d.,]+)%\s*(?:>=|≥)\s*([+\-−]?[\d.,]+)%/))) {
    return { nivel: 'ok', corto: `Tiene valor (EV ${pctTxt(x[1])})`,
      largo: tarj
        ? `Tu casa paga más de lo justo según el modelo de tarjetas v7 (Pinnacle corregido por el árbitro del partido): EV ${pctTxt(x[1])}, y en tarjetas Jacinto pide ${pctTxt(x[2])} o más.`
        : `Tu casa paga más de lo justo según la probabilidad real de Pinnacle: EV ${pctTxt(x[1])}, y Jacinto pide ${pctTxt(x[2])} o más${props ? ' en córners por equipo' : ''}.` };
  }
  if ((x = t.match(/^v7:\s*(.+)$/i))) {     // v7 (30-11): tarjetas que no se pueden calcular con el modelo del árbitro
    const r = x[1];
    if (/[aá]rbitro/i.test(r)) return { nivel: 'info', corto: 'Tarjetas: falta el dato del árbitro',
      largo: 'En tarjetas Jacinto solo apuesta si conoce cuántas tarjetas saca el árbitro por partido. La ficha de este partido no lo trajo, así que no se arriesga.' };
    if (/liga/i.test(r)) return { nivel: 'info', corto: 'Tarjetas: liga sin datos',
      largo: 'Para esta liga Jacinto todavía no tiene un promedio de tarjetas confiable para comparar al árbitro, así que no apuesta tarjetas aquí.' };
    return { nivel: 'info', corto: 'Tarjetas: sin línea de Pinnacle',
      largo: 'Pinnacle no ofrece líneas de tarjetas en este partido, así que el modelo no puede calcular la probabilidad.' };
  }
  if ((x = t.match(/^VETO\s+(\w+)/))) {
    const v = (Array.isArray(c.vetos) ? c.vetos : []).filter((z) => Array.isArray(z) && normTxt(z[0]) === normTxt(pron))[0];
    const causa = VETOS[x[1]] || x[1].replace(/_/g, ' ');
    return { nivel: 'veto', corto: `Vetada: ${causa}`,
      largo: `Los números le daban valor, pero la ficha del partido mostró algo que la hace riesgosa${v && v[2] ? ': ' + v[2] : ' (' + causa + ')'}. ` +
        'Jacinto no apuesta contra eso.' };
  }
  if (/sospechoso/i.test(t)) {
    x = t.match(/EV\s*([+\-−]?[\d.,]+)%/);
    return { nivel: 'alerta', corto: `Demasiado buena para ser cierta${x ? ` (EV ${pctTxt(x[1])})` : ''}`,
      largo: 'Un EV así de alto casi siempre es un error: la línea de tu casa no es la misma que la de Pinnacle o la cuota está ' +
        'desactualizada. Si igual la quieres, revisa en tu casa que sea exactamente la misma apuesta y la misma línea.' };
  }
  if ((x = t.match(/^EV\s*([+\-−]?[\d.,]+)%\s*<\s*([+\-−]?[\d.,]+)%/))) {
    const cv = num(c.cuota_valor);
    return { nivel: 'info', corto: `Le falta valor (EV ${pctTxt(x[1])}, pide ${pctTxt(x[2])})`,
      largo: `Tu casa paga poco para lo probable que es. Jacinto pide al menos ${pctTxt(x[2])} de ventaja` +
        `${tarj ? ' en tarjetas (con el modelo que corrige a Pinnacle según el árbitro)' : esLadoMas(pron) ? ' en las líneas «Más de», que vienen rindiendo peor que las «Menos de»' : props ? ' en córners por equipo' : ''}.` +
        (cv && cv > 1 ? ` Con cuota ${cuota(cv)} o más sí tendría valor.` : '') };
  }
  if ((x = t.match(/^cuota\s*([\d.,]+)\s*<\s*([\d.,]+)/))) {
    return { nivel: 'info', corto: `Cuota muy baja (bajo ${cuota(numDe(x[2]))})`,
      largo: `Bajo ${cuota(numDe(x[2]))} se arriesga mucho para ganar poco: Jacinto no apuesta ahí aunque sea muy probable.` };
  }
  if ((x = t.match(/^cuota\s*([\d.,]+)\s*>\s*([\d.,]+)/))) {
    return { nivel: 'info', corto: `Cuota muy alta (sobre ${cuota(numDe(x[2]))})`,
      largo: `Sobre ${cuota(numDe(x[2]))} la apuesta es poco probable y las rachas malas se hacen largas.` };
  }
  if (/sin cuota/i.test(t)) {
    return { nivel: 'info', corto: 'Sin cuotas para comparar',
      largo: 'Falta el precio de Pinnacle o el de tu casa para este partido, así que no se puede medir si hay valor.' };
  }
  if (/tope del d[ií]a/i.test(t)) return { nivel: 'info', corto: 'Tope del día alcanzado', largo: 'Ya se apostó el máximo permitido para hoy.' };
  if (/tope del partido/i.test(t)) return { nivel: 'info', corto: 'Tope del partido alcanzado', largo: 'Tenía valor, pero en este partido ya se apostó el máximo permitido por partido.' };
  if (/kelly/i.test(t)) return { nivel: 'info', corto: 'Ventaja muy chica', largo: 'La ventaja alcanza para un monto menor al mínimo, así que no se apuesta.' };
  return { nivel: 'info', corto: t || 'Sin apuesta', largo: '' };
}
const ICONO_NIVEL = { ok: ico('ok'), info: ico('info'), alerta: ico('alerta'), veto: ico('veto') };
/** Detalle del "¿Por qué?" de un partido revisado. */
function htmlPorQue(m, d) {
  const c = m.contexto || {}, e = explicarMotivo(m.motivo, m), filas = [];
  if (e.largo) filas.push(`<p class="pq-txt">${esc(e.largo)}</p>`);
  const nums = [];
  if (num(m.prob) !== null) nums.push([/tarjeta/i.test(m.pronostico || '') ? 'Prob. (modelo tarjetas v7)' : 'Prob. real (Pinnacle)', pct(m.prob, false, 0)]);
  if (num(m.prob) > 0) nums.push(['Cuota justa', cuota(100 / num(m.prob))]);
  if (num(c.pin) !== null) nums.push(['Paga Pinnacle', cuota(c.pin)]);
  if (num(m.cuota) !== null) nums.push([`Paga ${c.casa || 'tu casa'}`, cuota(m.cuota)]);
  if (num(m.ev) !== null) nums.push(['EV', `<b class="${signoClase(m.ev)}">${pct(m.ev)}</b>`]);
  if (num(c.ev_min) !== null && m.estado !== 'APUESTA') nums.push(['EV que pide Jacinto', pctTxt(c.ev_min)]);
  if (nums.length) filas.push(`<dl class="pq-nums">${nums.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v.indexOf('<') === 0 ? v : esc(v)}</dd></div>`).join('')}</dl>`);
  if (c.estimada) filas.push(`<p class="pq-txt">${ico('alerta', 'nivel-alerta')} La cuota de la casa venía atrasada (estimada): verifica el precio real antes de apostar.</p>`);
  if (c.nuevo) filas.push(`<p class="pq-txt">${ico('nuevo')} Mercado nuevo (hándicap, goles o córners por equipo, empate no apuesta): compite por EV como los demás.</p>`);
  const picks = (Array.isArray(c.picks) ? c.picks : []).filter((o) => Array.isArray(o) && o[0]);
  if (picks.length > 1) {     // v2.5 (bot v7.15): varias apuestas en el mismo partido
    filas.push('<h4>Apuestas en este partido</h4><ul class="pq-lista">' + picks.map((o) =>
      `<li>${ico('ok', 'nivel-ok')} <b>${esc(o[0])}</b> <span class="nw">@ ${cuota(o[1])}</span> · prob ${pct(o[2], false, 0)} · ` +
      `<span class="nw ${signoClase(o[3])}">EV ${pct(o[3])}</span>${num(o[4]) ? ' · ' + clp(o[4]) : ''}</li>`).join('') + '</ul>');
  }
  const vetos = (Array.isArray(c.vetos) ? c.vetos : []).filter((v) => Array.isArray(v) && v[0]);
  if (vetos.length) {
    filas.push('<h4>Vetos de la ficha</h4><ul class="pq-lista">' + vetos.map((v) =>
      `<li>${ico('veto', 'nivel-veto')} <b>${esc(v[0])}</b>: ${esc(v[2] || VETOS[v[1]] || v[1] || '')}</li>`).join('') + '</ul>');
  }
  if (c.ficha || c.resumen) {
    filas.push('<h4>Ficha del partido</h4>' + (c.ficha ? `<p class="pq-ficha">${esc(String(c.ficha).split(' | ').join(' · '))}</p>` : '') +
      (c.resumen ? `<p class="pq-txt">${esc(c.resumen)}</p>` : ''));
  }
  const otras = (Array.isArray(c.otras) ? c.otras : []).filter((o) => Array.isArray(o) && o[0]);
  if (otras.length) {
    filas.push('<h4>Otras opciones que miró</h4><ul class="pq-lista">' + otras.map((o) => {
      const eo = explicarMotivo(o[4], { pronostico: o[0], contexto: c });
      return `<li><b>${esc(o[0])}</b> <span class="nw">@ ${cuota(o[1])}</span> · prob ${pct(o[2], false, 0)} · ` +
        `<span class="nw ${signoClase(o[3])}">EV ${pct(o[3])}</span><br><small>${ICONO_NIVEL[eo.nivel] || ''} ${esc(o[4] === 'OK' ? 'También tenía valor' : eo.corto)}</small></li>`;
    }).join('') + '</ul>');
  }
  const cuando = [];
  if (m.analizado) cuando.push('Revisado ' + esc(hace(m.analizado)));
  if (num(m.horas_antes) !== null) cuando.push(`${String(num(m.horas_antes)).replace('.', ',')} h antes del partido`);
  if (cuando.length) filas.push(`<p class="pq-cuando">${cuando.join(' · ')}</p>`);
  if (!m.contexto) filas.push('<p class="pq-cuando">El detalle completo (ficha, vetos y otras opciones) aparece desde la próxima revisión del bot.</p>');
  return filas.join('');
}
const normTxt = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const GRACIA_MANUAL_MS = 10 * 60 * 1000;   // igual que el bot: hasta 10 min después del inicio
// v2.8.3 (28-12, Frank): también apuesta con el partido EN MARCHA, así que el botón de la casa (y el "Copiar
// apuesta") siguen saliendo después del inicio. Se esconden recién cuando el partido ya no puede estar jugándose.
const EN_JUEGO_MS = 3 * 60 * 60 * 1000;    // inicio + 3 h: 90 min, entretiempo y descuento, con holgura de sobra
function jugandoseAun(kickoff, ahoraMs) {
  const ko = Date.parse(kickoff);
  return isNaN(ko) || ko + EN_JUEGO_MS > (ahoraMs || Date.now());   // sin hora conocida, se muestra igual
}
/** ¿Se puede anotar como apuesta manual? (sin valor o sin cuotas, con pronóstico y antes del inicio) */
function apostable(m, ahoraMs) {
  if (!m || !m.id || !m.pronostico || m.estado === 'APUESTA') return false;
  const ko = Date.parse(m.kickoff);
  return !isNaN(ko) && ko + GRACIA_MANUAL_MS > (ahoraMs || Date.now());
}
/** v2.6: clave de una apuesta (partido + pronóstico), para saber si ya la mandaste a anotar. */
const claveApuesta = (id, pron) => String(id == null ? '' : id) + '|' + normTxt(pron);
function yaAnotada(d, m) {
  const l = d && d.hoy && Array.isArray(d.hoy.apuestas) ? d.hoy.apuestas : [];
  return l.some((a) => a && a.id === m.id && normTxt(a.pronostico) === normTxt(m.pronostico));
}
const PFILTROS = [['todas', 'Todos'], ['apuesta', 'Apostados'], ['descartados', 'Descartados']];
/** v2.0: partidos que revisó Jacinto (hoy y mañana), con el "¿Por qué?" y el botón "Apostar igual". */
function htmlMercados(d, filtro, ahoraMs, pendientes) {
  d = d || {};
  const todos = (Array.isArray(d.mercados) ? d.mercados.filter(Boolean) : [])
    .sort((a, b) => String(a.kickoff || '').localeCompare(String(b.kickoff || '')));
  const ap = (m) => m.estado === 'APUESTA';
  const n = { todas: todos.length, apuesta: todos.filter(ap).length };
  n.descartados = n.todas - n.apuesta;
  if (!PFILTROS.some(([k]) => k === filtro)) filtro = 'todas';
  const chips = PFILTROS.map(([k, t]) =>
    `<button type="button" class="chipf${filtro === k ? ' activo' : ''}" data-filtro="${k}" aria-pressed="${filtro === k}">${t} <span>${n[k]}</span></button>`).join('');
  const lista = filtro === 'apuesta' ? todos.filter(ap) : filtro === 'descartados' ? todos.filter((m) => !ap(m)) : todos;
  const hoyStr = (d.hoy && d.hoy.fecha) || fechaChile(new Date());
  const filas = lista.map((m) => {
    const e = MERC[m.estado] || [m.estado ? String(m.estado) : '—', 'sincuotas'], det = [], ex = explicarMotivo(m.motivo, m);
    if (num(m.prob) !== null) det.push('prob ' + pct(m.prob, false, 0));
    if (num(m.ev) !== null) det.push(`<b class="nw ${signoClase(m.ev)}">EV ${pct(m.ev)}</b>`);
    const anotada = !ap(m) && yaAnotada(d, m);
    const enviada = !ap(m) && !anotada && !!pendientes && pendientes.has(claveApuesta(m.id, m.pronostico));   // v2.6: ya la mandaste a anotar
    const puede = !anotada && !enviada && apostable(m, ahoraMs);
    const accion = anotada ? `<span class="anotada">${ico('ok')} Ya la anotaste</span>`
      : enviada ? '<span class="anotada enviando">Anotando…</span>'
      : puede ? `<button type="button" class="btn-apostar${ex.nivel === 'veto' || ex.nivel === 'alerta' ? ' riesgo' : ''}" ` +
        `data-apostar="${esc(m.id)}">Apostar igual</button>` : '';
    return `<li class="merc m-${e[1]} n-${ex.nivel}"><div class="m1"><span class="hora">${esc(etiquetaHora(m.kickoff, hoyStr, true))}` +
      `${m.competicion ? ' · ' + esc(m.competicion) : ''}</span><span class="badge ${e[1]}">${esc(e[0])}</span></div>` +
      `<div class="m2">${esc(m.partido || '')}</div>` +
      (m.pronostico ? `<div class="m3"><span class="m3l">${ap(m) ? 'Apuesta' : 'Mejor opción'}:</span> <b>${esc(m.pronostico)}</b>` +
        `${num(m.cuota) ? ` <span class="nw">@ ${cuota(m.cuota)}</span>` : ''}${det.length ? ' · ' + det.join(' · ') : ''}</div>` : '') +
      `<div class="m4 nivel-${ex.nivel}">${ICONO_NIVEL[ex.nivel] || ''}<span>${esc(ex.corto)}</span></div>` +
      // v2.6: una sola fila con ¿Por qué?, los links cortos y el botón (abierto, el ¿Por qué? ocupa toda la fila)
      `<div class="m-fila"><details class="porque" data-k="m:${esc(m.id)}"><summary><span>¿Por qué?</span><span class="flecha" aria-hidden="true">›</span></summary>` +
      `<div class="pq">${htmlPorQue(m, d)}</div></details>` +
      htmlLinks(m, jugandoseAun(m.kickoff, ahoraMs), true) + accion + '</div></li>';
  }).join('');
  return { filtro, chips, html: lista.length ? `<ul class="mercados">${filas}</ul>`
    : `<p class="vacio">${todos.length ? 'Nada en este filtro.' : 'Todavía no hay partidos revisados hoy.'}</p>` };
}

/** v2.0: apuestas "actuales" = las que siguen en juego (hoy y días anteriores sin cerrar) y las que terminaron hoy. */
function apuestasActuales(d) {
  const hoy = d && d.hoy && Array.isArray(d.hoy.apuestas) ? d.hoy.apuestas.filter(Boolean) : [];
  const viejas = (d && Array.isArray(d.historial) ? d.historial : []).filter((a) => a && !CERRADAS[a.estado]);
  const abiertas = hoy.filter((a) => !CERRADAS[a.estado]).concat(viejas)
    .sort((a, b) => String(a.kickoff || '').localeCompare(String(b.kickoff || '')));
  const cerradas = hoy.filter((a) => CERRADAS[a.estado]).sort((a, b) => String(b.kickoff || '').localeCompare(String(a.kickoff || '')));
  return { abiertas, cerradas };
}
function htmlLista(l, hoyStr, vacio) {
  return l.length ? l.map((a) => htmlApuesta(a, hoyStr)).join('') : `<p class="vacio">${vacio}</p>`;
}

function htmlDias(d) {
  const dias = (d && Array.isArray(d.dias) ? d.dias : []).filter((x) => x && x.fecha).slice(-14);
  if (!dias.length) return '<p class="vacio">Aún no hay días con apuestas.</p>';
  const W = 340, H = 176, top = 22, alto = H - top - 36, lado = 6;
  const vals = dias.map((x) => num(x.ganancia) || 0);
  const maxP = Math.max(0, ...vals), maxN = Math.max(0, ...vals.map((v) => -v)), rango = (maxP + maxN) || 1;
  const y0 = top + alto * (maxP / rango), paso = (W - 2 * lado) / dias.length, ancho = Math.max(6, Math.min(34, paso * 0.62));
  const muchos = dias.length > 8, iMax = vals.indexOf(Math.max(...vals)), iMin = vals.indexOf(Math.min(...vals));
  const barras = dias.map((x, i) => {
    const v = vals[i], h = v === 0 ? 1.5 : Math.max(2, Math.abs(v) / rango * alto);
    const cx = (lado + paso * i + paso / 2).toFixed(1), y = v >= 0 ? y0 - h : y0;
    const conTexto = !muchos || i === iMax || i === iMin || i === dias.length - 1, conFecha = !muchos || (dias.length - 1 - i) % 2 === 0;
    return `<g><title>${esc(fechaCorta(x.fecha))}: ${esc(clp(v, true))} en ${esc(plural(num(x.n) || 0, 'apuesta', 'apuestas'))} (apostado ${esc(clp(x.apostado))})</title>` +
      `<rect class="${v > 0 ? 'b-pos' : v < 0 ? 'b-neg' : 'b-cero'}" x="${(cx - ancho / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${ancho.toFixed(1)}" height="${h.toFixed(1)}" rx="3"></rect>` +
      (conTexto ? `<text class="v" x="${cx}" y="${(v >= 0 ? y - 5 : y + h + 12).toFixed(1)}" text-anchor="middle">${esc(clpCorto(v))}</text>` : '') +
      (conFecha ? `<text class="f" x="${cx}" y="${H - 10}" text-anchor="middle">${esc(fechaCorta(x.fecha))}</text>` : '') + '</g>';
  }).join('');
  const suma = (f) => dias.reduce((a, x) => a + (num(f(x)) || 0), 0), tot = suma((x) => x.ganancia);
  return `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ganancia por día en los últimos ${plural(dias.length, 'día', 'días')} con apuestas">` +
    `<line class="cero" x1="${lado}" x2="${W - lado}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}"></line>${barras}</svg>` +
    `<p class="resumen-dias">${plural(dias.length, 'día', 'días')} · ${plural(suma((x) => x.n), 'apuesta', 'apuestas')} · apostado ${clp(suma((x) => x.apostado))}` +
    ` · resultado <b class="${signoClase(tot)}">${clp(tot, true)}</b></p>`;
}

const DIAS_SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const diaSemana = (ymd) => { const t = new Date(String(ymd || '').slice(0, 10) + 'T12:00:00Z'); return isNaN(t) ? '' : DIAS_SEM[t.getUTCDay()]; };
const CERRADAS = { HIT: 1, MISS: 1, NULO: 1 };
const claseHist = (e) => (e === 'HIT' ? 'hit' : e === 'MISS' ? 'miss' : e === 'NULO' ? 'nulo' : 'pend');
const HFILTROS = [['todas', 'Todas'], ['hit', 'Ganadas'], ['miss', 'Perdidas'], ['pend', 'Por cerrar']];
function htmlFilaHist(a, i) {
  const e = ESTADOS[a.estado] || [a.estado ? String(a.estado) : 'Pendiente', 'pend'], tipo = String(a.tipo || '').toUpperCase();
  const tag = (a.no_apostada ? ' <span class="tipo noap">No apostada</span>' : '') +
    (tipo === 'MANUAL' ? ' <span class="tipo manual">Manual</span>' : tipo === 'DIARIA' ? ' <span class="tipo diaria">Diaria</span>' : '');
  const det = [`<b>${esc(a.pronostico || '')}</b> <span class="nw">@ ${cuota(a.cuota)}</span>`];
  if (num(a.apuesta) !== null && !a.no_apostada) det.push(`<span class="nw">${clp(a.apuesta)}</span>`);
  const info = [];
  if (a.competicion) info.push(esc(a.competicion));
  if (a.marcador) info.push('Marcador ' + esc(a.marcador));
  if (num(a.clv) !== null) info.push(`CLV <span class="${signoClase(a.clv)}">${pct(a.clv)}</span>`);
  const gan = CERRADAS[a.estado] && num(a.ganancia) !== null && !a.no_apostada
    ? `<b class="nw ${signoClase(a.ganancia)}">${clp(a.ganancia, true)}</b>` : '';
  const comp = i == null ? '' : `<button type="button" class="icono-mini" data-compartir-h="${i}" aria-label="Compartir esta apuesta">${ico('compartir')}</button>`;   // v2.7
  return `<li class="hfila e-${e[1]}"><div class="h1"><span class="hpart">${esc(a.partido || '')}</span><span class="hder2"><span class="estado ${e[1]}">${esc(e[0])}</span>${comp}</span></div>` +
    `<div class="h2">${det.join(' · ')}${tag}</div>` + (info.length || gan ? `<div class="h3"><span>${info.join(' · ')}</span>${gan}</div>` : '') + '</li>';
}
/** Historial de apuestas de días anteriores, agrupado por día (del más nuevo al más viejo). */
function htmlHistorial(d, filtro, nDias, dia) {
  const base = d && Array.isArray(d.historial) ? d.historial : [], indice = new Map();
  base.forEach((a, i) => indice.set(a, i));
  const todas = base.filter((a) => a && a.fecha);
  if (!todas.length) {
    return { filtro: 'todas', chips: '', mas: false,
      html: `<p class="vacio">${d && Array.isArray(d.historial) ? 'Todavía no hay apuestas de días anteriores.' : 'El historial aparece después de la próxima corrida del bot.'}</p>` };
  }
  const n = { todas: todas.length, hit: 0, miss: 0, pend: 0 };
  todas.forEach((a) => { const c = claseHist(a.estado); if (c !== 'nulo') n[c]++; });
  if (!HFILTROS.some(([k]) => k === filtro) || !n[filtro]) filtro = 'todas';
  dia = dia ? String(dia).slice(0, 10) : '';
  const chips = HFILTROS.filter(([k]) => k === 'todas' || n[k]).map(([k, t]) =>
    `<button type="button" class="chipf${filtro === k ? ' activo' : ''}" data-hfiltro="${k}" aria-pressed="${filtro === k}">${t} <span>${n[k]}</span></button>`).join('') +
    (dia ? `<button type="button" class="chipf activo dia" data-hdia-quitar aria-label="Quitar el filtro del día ${esc(fechaCorta(dia))}">${esc(fechaCorta(dia))} ✕</button>` : '');   // v2.7
  let lista = filtro === 'todas' ? todas : todas.filter((a) => claseHist(a.estado) === filtro);
  if (dia) lista = lista.filter((a) => String(a.fecha).slice(0, 10) === dia);
  if (dia && !lista.length) {
    const hoyF = d && d.hoy && d.hoy.fecha;
    return { filtro, chips, mas: false, html: `<p class="vacio">${dia === hoyF ? 'Las apuestas de hoy están en la pestaña Apuestas.' : 'Ese día no hay apuestas en el historial.'}</p>` };
  }
  const grupos = [], pos = {};
  lista.forEach((a) => {
    const f = String(a.fecha).slice(0, 10);
    if (!(f in pos)) { pos[f] = grupos.length; grupos.push({ fecha: f, l: [] }); }
    grupos[pos[f]].l.push(a);
  });
  grupos.sort((x, y) => y.fecha.localeCompare(x.fecha));
  nDias = Math.max(1, nDias || 7);
  const html = grupos.slice(0, nDias).map((g, i) => {
    g.l.sort((x, y) => String(x.kickoff || '').localeCompare(String(y.kickoff || '')));
    const cerr = g.l.filter((a) => CERRADAS[a.estado]), gan = cerr.reduce((s, a) => s + (num(a.ganancia) || 0), 0);
    const w = g.l.filter((a) => a.estado === 'HIT').length, p = g.l.filter((a) => a.estado === 'MISS').length;
    const cab = `<summary class="hdia"><span><b>${esc(diaSemana(g.fecha))} ${esc(fechaCorta(g.fecha))}</b> · ${plural(g.l.length, 'apuesta', 'apuestas')}` +
      `${cerr.length ? ` · <span class="pos">${w} ✓</span> <span class="neg">${p} ✗</span>` : ''}</span><span class="hder">${cerr.length ? `<b class="nw ${signoClase(gan)}">${clp(gan, true)}</b>` : ''}` +
      '<span class="flecha" aria-hidden="true">›</span></span></summary>';
    // abierto: el día más reciente, o todos si estás filtrando (ganadas/perdidas/por cerrar)
    return `<details class="hgrupo" data-k="h:${esc(g.fecha)}"${i === 0 || filtro !== 'todas' || dia ? ' open' : ''}>${cab}<ul class="hlista">${g.l.map((a) => htmlFilaHist(a, indice.get(a))).join('')}</ul></details>`;
  }).join('');
  return { filtro, chips, html, mas: grupos.length > nDias && !dia };
}

function htmlReglas(d) {
  const p = (d && d.parametros) || {}, li = [];
  if (num(p.ev_min_principal) !== null) {
    const pr = num(p.ev_min_prueba), prueba = pr !== null && pr < num(p.ev_min_principal);
    li.push(`Apuesta solo si el <b>EV</b> es ≥ ${pct(prueba ? pr : p.ev_min_principal)} en mercados principales (1X2, doble oportunidad, goles, ambos marcan)` +
      (prueba ? ` <i>(prueba EV1: las de ${pct(pr)} a ${pct(p.ev_min_principal)} se miden aparte)</i>, ≥ ${pct(p.ev_min_principal)} en` : ' y') +
      ' córners totales' +
      (num(p.ev_min_props) !== null ? ` y ≥ ${pct(p.ev_min_props)} en córners por equipo${p.tarjetas_pausa ? '' : ' y tarjetas'}` : '') + '.' +
      (num(p.ev_min_mas) !== null ? ` Cualquier «Más de» pide ≥ ${pct(p.ev_min_mas)} (las «Más» venían perdiendo y las «Menos» ganando).` : ''));
    if (p.tarjetas_pausa) li.push('<b>Tarjetas en pausa</b>: se analizan y se anotan, pero no se apuestan.');
    if (num(p.apuestas_partido) !== null && num(p.apuestas_partido) > 1) {
      li.push(`Hasta <b>${num(p.apuestas_partido)} apuestas por partido</b> (las de mayor EV; todos los mercados compiten igual)` +
        (num(p.partido_max_pct) !== null ? `, con máximo ${pct(p.partido_max_pct, false)} de la banca por partido` : '') + '.');
    }
  }
  if (num(p.kelly) !== null) {
    li.push('Monto: Kelly × ' + String(p.kelly).replace('.', ',') +
      (num(p.max_pct) !== null ? `, máximo ${pct(p.max_pct, false)} de la banca por apuesta` : '') +
      (num(p.dia_max_pct) !== null ? ` y ${pct(p.dia_max_pct, false)} por día` : '') + '.');
  }
  if (p.diaria != null) li.push(p.diaria ? 'Si un día no aparece valor, se hace una apuesta diaria con monto mínimo (marcada «Diaria»).' : 'Los días sin valor no se apuesta.');
  li.push('<b>EV</b> (valor esperado): cuánto paga la casa por sobre la probabilidad real de Pinnacle. Positivo = la apuesta tiene ventaja.',
    '<b>CLV</b>: cuánto mejor fue tu cuota que la de cierre de Pinnacle. Si se mantiene positivo, el modelo tiene ventaja real aunque haya rachas malas.',
    '<b>Cuota mínima</b>: bajo esa cuota la apuesta ya no tiene valor; si la casa paga menos, no apuestes.');
  return `<ul class="reglas">${li.map((x) => `<li>${x}</li>`).join('')}</ul>`;
}
function htmlProximas(d) {
  const l = (d && Array.isArray(d.proximas) ? d.proximas : []).filter(Boolean);
  return l.length ? `<p class="proximas">Próximas automáticas (hora Chile): ${l.map(esc).join(' · ')}</p>` : '';
}

function estadoRun(r) {
  if (!r) return null;
  if (r.status !== 'completed') return r.status === 'in_progress' ? { t: 'Corriendo', c: 'st-run' } : { t: 'En cola', c: 'st-cola' };
  if (r.conclusion === 'success') return { t: 'Listo ✓', c: 'st-ok' };
  if (r.conclusion === 'cancelled' || r.conclusion === 'skipped') return { t: r.conclusion === 'skipped' ? 'Omitida' : 'Cancelada', c: 'st-neutral' };
  return { t: 'Falló ✗', c: 'st-mal' };
}
function htmlCorridas(runs, ahoraMs) {
  runs = (Array.isArray(runs) ? runs : []).filter(Boolean);
  if (!runs.length) return '<p class="vacio">No hay corridas recientes.</p>';
  return '<ul class="corridas">' + runs.slice(0, 6).map((r) => {
    const e = estadoRun(r), ini = r.run_started_at || r.created_at;
    const tipo = r.event === 'schedule' ? 'automática' : r.event === 'workflow_dispatch' ? 'manual' : (r.event || '');
    let dur = '';
    if (r.status === 'completed' && ini && r.updated_at) {
      const s = Math.max(0, (new Date(r.updated_at) - new Date(ini)) / 1000);
      dur = s >= 60 ? Math.round(s / 60) + ' min' : Math.round(s) + ' s';
    }
    const url = /^https:\/\/github\.com\//.test(String(r.html_url || '')) ? r.html_url : '';
    const dentro = `<span class="estado-run ${e.c}">${esc(e.t)}</span><span class="run-tit">${esc(r.display_title || r.name || 'Corrida')}</span>` +
      `<span class="run-meta">${esc(tipo)} · ${esc(hace(r.created_at, ahoraMs))}${dur ? ' · ' + dur : ''}</span>`;
    return '<li>' + (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${dentro}</a>` : `<div class="run-fila">${dentro}</div>`) + '</li>';
  }).join('') + '</ul>';
}

// v2.2: abrir el partido en Flashscore
const FS_BUSCAR = 'https://s.livesport.services/api/v2/search/?lang-id=1&type-ids=2&project-id=2&project-type-id=1&sport-ids=1&q=';
const ESTADOS_BR = 'SP|RJ|MG|RS|PR|BA|SC|GO|CE|PE|PA|AM|MT|MS|ES|AL|RN|PB|PI|SE|MA|TO|DF';
const SIGLAS_CLUB = /\b(FC|CF|SC|CA|CD|SE|EC|AC|AS|US|RC|CR|AFC|BC|FR|SV|CFC|SSC|Calcio|1907)\b/g;
const DIACRITICOS = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');
const sinTildes = (s) => String(s || '').normalize('NFD').replace(DIACRITICOS, '');
/** "FC Barcelona vs Atletico Madrid" -> ["FC Barcelona", "Atletico Madrid"] (null si no se puede separar). */
function equiposDe(partido) {
  const p = String(partido || '').split(/\s+vs\.?\s+/i);
  return p.length === 2 && p[0].trim() && p[1].trim() ? [p[0].trim(), p[1].trim()] : null;
}
const GENERICOS = new Set(('fc cf sc ca cd se ec ac as us rc cr afc bc fr sv cfc ssc fk sk if bk calcio club deportivo real ' +
  'sporting united city de del la el los las y e do da di 1907').split(' '));
/** Palabras que identifican al equipo (sin siglas ni palabras comunes): "SE Palmeiras SP" -> ["palmeiras", "sp"]. */
const tokensSig = (s) => sinTildes(s).toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !GENERICOS.has(t));
/** Cuántas palabras del nombre buscado aparecen en el nombre de Flashscore (iguales, o una empieza con la otra si
 *  la corta tiene 4+ letras: "manchester" ~ "manchester", "inter" ~ "internacional"; "ave" NO ~ "aves"). */
function coincidencias(buscado, candidato) {
  const c = tokensSig(candidato);
  return tokensSig(buscado).filter((t) => c.some((u) => u === t ||
    (Math.min(t.length, u.length) >= 4 && (u.startsWith(t) || t.startsWith(u))))).length;
}
/** Nombres a buscar en Flashscore, del más probable al más corto ("SE Palmeiras SP" -> "Palmeiras", "SE Palmeiras"...). */
function variantesEquipo(nombre) {
  const limpio = (s) => s.replace(/\s+/g, ' ').trim();
  const v1 = limpio(sinTildes(nombre).replace(new RegExp(' +(' + ESTADOS_BR + ')$'), ''));
  const v2 = limpio(v1.replace(SIGLAS_CLUB, ''));
  const pal = v2.split(' ');
  const sig = pal.filter((w) => !GENERICOS.has(w.toLowerCase()));
  const salida = [v2, v1];
  if (pal.length >= 2) salida.push(pal.slice(0, -1).join(' '));      // "Lazio Rome" -> "Lazio", "Real Betis Seville" -> "Real Betis"
  if (pal.length >= 3) salida.push(pal.slice(0, 2).join(' '));       // "Real Sociedad San Sebastian" -> "Real Sociedad"
  if (sig.length && sig.length < pal.length) salida.push(sig.join(' '));  // "Deportivo Toluca" -> "Toluca"
  if (sig.length >= 2) salida.push(sig.reduce((a, b) => (b.length > a.length ? b : a), ''));  // la palabra más larga
  return salida.filter((s, i) => s && s.length >= 3 && salida.indexOf(s) === i);
}
/** Equipos de fútbol masculino de la búsqueda que de verdad se parecen al nombre buscado (sin juveniles, reservas
 *  ni femenino), del que más se parece al que menos (empate: el orden de Flashscore, que pone primero al más conocido). */
function equiposFS(js, buscado) {
  return (Array.isArray(js) ? js : []).filter((x) => x && x.id && x.url && (x.type || {}).id === 2 &&
    (x.sport || {}).id === 1 && (!x.gender || x.gender.id === 1) &&
    !/\b(U-?\d{2}|II|B|C|W|Res\.?|Reserves?|Women|Fem\.?)$/i.test(String(x.name || '')))
    .map((x, i) => ({ id: String(x.id), url: String(x.url), nombre: String(x.name || ''), pais: ((x.defaultCountry || {}).name) || '',
      i, c: buscado ? coincidencias(buscado, x.name) : 1 }))
    .filter((x) => x.c > 0).sort((a, b) => b.c - a.c || a.i - b.i).slice(0, 5)
    .map(({ id, url, nombre, pais }) => ({ id, url, nombre, pais }));
}
/** El mejor par local/visita: los primeros de cada búsqueda, prefiriendo dos del mismo país (partido de liga). */
function elegirPar(a, b) {
  let mejor = null;
  (a || []).forEach((x, i) => (b || []).forEach((y, j) => {
    if (x.id === y.id) return;
    const s = i + j + (x.pais && x.pais === y.pais ? 0 : 3);
    if (!mejor || s < mejor.s) mejor = { s, x, y };
  }));
  return mejor ? [mejor.x, mejor.y] : null;
}
/** Página del partido en Flashscore Chile: con los dos equipos abre el próximo (o el último) partido entre ellos. */
function urlFlashscore(x, y) {
  if (x && y) return `https://www.flashscore.cl/detalle-del-partido/futbol/${x.url}-${x.id}/${y.url}-${y.id}/`;
  const e = x || y;
  return e ? `https://www.flashscore.cl/equipo/${e.url}/${e.id}/` : null;
}
/** Código del partido (mid) dentro de la página de Flashscore: con él se arma el link que abre la app de Flashscore. */
const RE_MID = /event_id_c":"([A-Za-z0-9]{8})"/;
const midDeHtml = (txt) => { const m = String(txt || '').match(RE_MID); return m ? m[1] : null; };
/** v2.2.2: el link que comparte la app de Flashscore: lo abre la app (Android e iPhone) y, sin app, la web del partido. */
const urlCompartidoFS = (mid) => 'https://www.flashscore.cl/r/?t=1&id=' + encodeURIComponent(mid);
/** Si no se encuentra en Flashscore: búsqueda en Google (el primer resultado suele ser el partido en Flashscore). */
const urlBusquedaFlashscore = (partido) =>
  'https://www.google.com/search?q=' + encodeURIComponent(`${String(partido || '').trim()} flashscore`);
/** Ícono simple de "abre afuera" (línea, del color del texto). */
const ICONO_COPIAR = '<svg class="ico" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" ' +
  'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/>' +
  '<path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
const ICONO_AFUERA = '<svg class="ico" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" ' +
  'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/>' +
  '<path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
/** v2.8 (25-12): el partido en la web de TU casa. El bot manda la URL en casa_url (antes betano). Si la casa es
    Betano y solo llegó el código, se arma el link de Betano Chile
    (www.betanosports.com/cuotas-de-partido/<slug>/<código>/), que abre la app de Betano en el partido (probado en
    Android). Para cualquier otra casa se usa la URL tal cual. null si no hay ninguna (no se muestra el botón). */
const BETANO_CL = 'https://www.betanosports.com/cuotas-de-partido/';
let CASA_NOMBRE = '';            // nombre de la casa (lo manda el bot en parametros.casa)
let CASA_DOMINIO = '';           // v2.8.1: la direccion de TU casa (Ajustes). Vacio = no se muestra el boton.
let CASA_PREFIJO = '';           // v2.8.2: trozo fijo del camino, si tu casa lo usa (p.ej. "/es")
/** v2.8.1 (28-12): 1xbet.com manda a su pagina de bloqueo (probado: 302 -> /es/block), asi que el link generico
    que entrega OddsPapi no sirve. El boton directo solo aparece si pones en Ajustes la direccion que SI te abre
    tu casa; entonces se arma con esa direccion y el codigo del partido. Betano sigue funcionando como antes. */
function fijarCasaDominio(d) {
  // v2.8.2: se acepta "1xlite-15988.pro" o "1xlite-15988.pro/es" (algunas casas cuelgan todo de un idioma).
  const limpio = String(d || '').trim().replace(/^https?:\/\//i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  const corte = limpio.indexOf('/');
  CASA_DOMINIO = (corte < 0 ? limpio : limpio.slice(0, corte)).toLowerCase();
  CASA_PREFIJO = corte < 0 ? '' : limpio.slice(corte).replace(/\/+$/, '');
  return CASA_DOMINIO + CASA_PREFIJO;
}
function nombreCasa(a) { return String((a && a.casa) || CASA_NOMBRE || 'tu casa').replace(/\s*\(estimada\)/i, ''); }
function fijarCasa(d) { CASA_NOMBRE = String((d && d.parametros && d.parametros.casa) || ''); return CASA_NOMBRE; }
function urlCasa(a) {
  let u = null;
  try { u = new URL(String((a && (a.casa_url || a.betano)) || '')); } catch (e) { u = null; }
  if (u && u.protocol !== 'https:') u = null;
  const id = String((a && (a.casa_id || a.betano_id)) || '').trim();
  const esBetano = u && /(^|[.])betanosports[.]com$/i.test(u.hostname);
  if (CASA_DOMINIO && !esBetano) {            // tu direccion + el camino que manda la casa
    const camino = u ? u.pathname + u.search : (/^[0-9]{5,12}$/.test(id) ? '/line/' + id : '');
    return camino ? 'https://' + CASA_DOMINIO + CASA_PREFIJO + camino : null;
  }
  if (esBetano) return u.href;
  if (u) return null;                         // sin tu direccion, el link generico cae en la pagina de bloqueo
  if (!/^[0-9]{5,12}$/.test(id)) return null;
  return BETANO_CL + 'partido/' + id + '/';
}
/** v2.8.1: el texto que se copia para buscar la apuesta a mano en tu casa. */
function textoApuesta(a) {
  if (!a) return '';
  return [a.partido, a.pronostico, a.cuota ? 'cuota ' + cuota(a.cuota) : ''].filter(Boolean).join(' · ');
}
const urlBetano = urlCasa;       // nombre viejo (lo usan las pruebas)
/** Links bajo un partido (apuesta o mercado): Flashscore siempre; tu casa solo si hay link y todavía se puede apostar. */
function htmlLinks(a, conCasa, corto) {
  if (!a || !a.partido) return '';
  const bt = conCasa ? urlCasa(a) : null;
  const casa = nombreCasa(a);
  // v2.8.1: si no hay link directo, al menos se copia la apuesta para buscarla en la casa
  const cp = conCasa && !bt && a.pronostico
    ? `<button type="button" class="lnk cp" data-copiar="${esc(textoApuesta(a))}" aria-label="Copiar la apuesta para buscarla en ${esc(casa)}">${corto ? 'Copiar' : 'Copiar apuesta'} ${ICONO_COPIAR}</button>`
    : '';
  return `<div class="links"><a class="lnk fs" href="${esc(urlBusquedaFlashscore(a.partido))}" target="_blank" rel="noopener" ` +
    `data-fs="${esc(a.partido)}" aria-label="Ver el partido en Flashscore">${corto ? 'Flashscore' : 'Ver en Flashscore'} ${ICONO_AFUERA}</a>` +
    cp +
    (bt ? `<a class="lnk bt" href="${esc(bt)}" target="_blank" rel="noopener" aria-label="Apostar en ${esc(casa)}">${corto ? esc(casa) : 'Apostar en ' + esc(casa)} ${ICONO_AFUERA}</a>` : '') +
    '</div>';
}

const api = { esc, num, miles, clp, clpCorto, pct, cuota, signoClase, horaChile, fechaChile, fechaCorta, sumarDias, etiquetaHora, hace,
  parseCSV, leerEstado, htmlHero, htmlMercados, htmlDias, htmlReglas, htmlProximas, htmlCorridas, estadoRun,
  htmlHistorial, apostable, yaAnotada, claveApuesta, explicarMotivo, exigeEvProps, esLadoMas, evMinimoPara, pctTxt, htmlPorQue, apuestasActuales, htmlLista, htmlApuesta,
  ICONO_NIVEL, ico, cuotaEditable, infoCambioCuota, FS_BUSCAR, equiposDe, variantesEquipo, equiposFS, coincidencias, elegirPar, urlFlashscore, urlBusquedaFlashscore,
  midDeHtml, urlCompartidoFS, htmlLinks, urlCasa, urlBetano, nombreCasa, fijarCasa, fijarCasaDominio, textoApuesta,
  jugandoseAun,
  racha, diasResultados, serieBanca, htmlSparkline, htmlAnillo, htmlCalendario, mesSumar, faseApuesta, htmlLinea, plural };
raiz.JacintoNucleo = api;
if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
