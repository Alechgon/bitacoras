(() => {
'use strict';
const BASE = window.PINTURA_BASE;
const LS = 'pintura.ov.v1';
const LUNES = '2026-12-28';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const EST = {pintado:'Pintado', pendiente:'Sin pintar', proceso:'En proceso', no:'No se pinta'};
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

/* ---------- datos + cambios guardados ---------- */
/* Estado compartido en GitHub: rama "pintura-datos" del repo bitacoras, archivo estado.json.
   Todos leen de ahí. Para escribir, cada equipo se conecta una vez con un token de GitHub (queda solo en ese equipo).
   Cada guardado es un commit: ese es el historial. La rama no es la del sitio, así que no republica el panel. */
const GH = {owner: 'Alechgon', repo: 'bitacoras', branch: 'pintura-datos', path: 'estado.json'};
const API = `https://api.github.com/repos/${GH.owner}/${GH.repo}/contents/${GH.path}`;
const RAW = `https://raw.githubusercontent.com/${GH.owner}/${GH.repo}/${GH.branch}/${GH.path}`;
const HIST = `https://github.com/${GH.owner}/${GH.repo}/commits/${GH.branch}`;
const K = {sov: 'pintura.sov.v2', pend: 'pintura.pend.v2', sv: 'pintura.sv.v2', quien: 'pintura.quien', tok: 'pintura.ghtoken'};
const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
let SOV = rd(K.sov, {}), PEND = rd(K.pend, []), SV = rd(K.sv, 0), QUIEN = rd(K.quien, ''), TOKEN = rd(K.tok, '');
let NET = null, AUTH = null, INF = false, LAST = 0, FT = null, BACK = 0;
(() => { const old = rd(LS, null); if (old && typeof old === 'object' && Object.keys(old).length) { for (const [k, o] of Object.entries(old)) PEND.push({rbd: k, campos: o}); wr(K.pend, PEND); } try { localStorage.removeItem(LS); } catch (e) { } })();
let OV = {};
let ROWS = [], BY = new Map();
function applyOps(base, ops) {
  const ov = JSON.parse(JSON.stringify(base || {}));
  for (const op of ops) {
    if (op.reemplazar) { for (const k of Object.keys(ov)) delete ov[k]; Object.assign(ov, JSON.parse(JSON.stringify(op.reemplazar))); continue; }
    const k = String(op.rbd); if (op.reset) { delete ov[k]; continue; }
    ov[k] = {...(ov[k] || {}), ...(op.campos || {})};
  }
  return ov;
}
function rebuild() {
  OV = applyOps(SOV, PEND);
  const m = new Map(BASE.rows.map(r => [String(r.rbd), {...r}]));
  for (const [k, o] of Object.entries(OV)) {
    if (o && o._del) { m.delete(k); continue; }
    m.set(k, {...(m.get(k) || {rbd: isNaN(+k) ? k : +k, _new: true, est: 'pendiente'}), ...o});
  }
  ROWS = [...m.values()]; BY = m;
}
function queue(op) { PEND.push(op); wr(K.pend, PEND); rebuild(); setSync(); scheduleFlush(); }
function patch(rbd, p, silent) {
  const r = BY.get(String(rbd)); queue({rbd: String(rbd), campos: p, nom: r ? r.nom : ''}); if (!silent) render();
}
function scheduleFlush(ms = 1200) { clearTimeout(FT); FT = setTimeout(flush, ms); }
const b64e = s => btoa(unescape(encodeURIComponent(s)));
const b64d = s => decodeURIComponent(escape(atob(String(s).replace(/\s/g, ''))));
const ghHead = () => ({Authorization: 'Bearer ' + TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'});
async function ghGet(useTok) {
  if (useTok && TOKEN) {
    const r = await fetch(`${API}?ref=${GH.branch}&t=${Date.now()}`, {headers: ghHead(), cache: 'no-store'});
    if (r.status === 401 || r.status === 403 || r.status === 404) { const e = new Error('auth ' + r.status); e.auth = true; throw e; }
    if (!r.ok) throw new Error('gh ' + r.status);
    const j = await r.json(); return {st: JSON.parse(b64d(j.content)), sha: j.sha};
  }
  const r = await fetch(`${RAW}?t=${Date.now()}`, {cache: 'no-store'});
  if (!r.ok) throw new Error('raw ' + r.status);
  return {st: await r.json(), sha: null};
}
function setServer(st) { SOV = (st && st.ov) || {}; SV = (st && st.v) || 0; wr(K.sov, SOV); wr(K.sv, SV); }
async function pull() {
  if (INF) return;
  try {
    let g;
    try { g = await ghGet(true); AUTH = TOKEN ? true : null; }
    catch (e) { if (e.auth) { AUTH = false; g = await ghGet(false); } else throw e; }
    NET = true; LAST = Date.now();
    if ((g.st.v || 0) !== SV || JSON.stringify(g.st.ov || {}) !== JSON.stringify(SOV)) { setServer(g.st); rebuild(); if (!INF) render(); }
  } catch (e) { NET = false; }
  setSync();
  if (NET && TOKEN && AUTH !== false && PEND.length) scheduleFlush(300);
}
function resumen(ops) {
  const t = ops.map(o => o.reemplazar ? 'reemplazó todo' : o.reset ? `restauró ${o.nom || o.rbd}` :
    (o.campos && o.campos.est === 'pintado') ? `pintado ${o.nom || o.rbd}` : (o.campos && o.campos.est === 'pendiente') ? `desmarcó ${o.nom || o.rbd}` : `editó ${o.nom || o.rbd}`);
  const u = [...new Set(t)];
  return (u.slice(0, 3).join(', ') + (u.length > 3 ? ` y ${u.length - 3} más` : '')).slice(0, 120);
}
async function flush() {
  if (INF || !PEND.length || !TOKEN || AUTH === false) { setSync(); return; }
  INF = true; const sent = PEND.slice(); setSync();
  try {
    for (let i = 0; ; i++) {
      const g = await ghGet(true);
      const nst = {ov: applyOps(g.st.ov || {}, sent), v: (g.st.v || 0) + 1, actualizado: new Date().toISOString(), por: QUIEN || ''};
      const r = await fetch(API, {method: 'PUT', headers: {...ghHead(), 'Content-Type': 'application/json'},
        body: JSON.stringify({message: `pintura: ${QUIEN || 'sin nombre'} · ${resumen(sent)}`, content: b64e(JSON.stringify(nst, null, 1) + '\n'), sha: g.sha, branch: GH.branch})});
      if (r.ok) { setServer(nst); break; }
      if (r.status === 401 || r.status === 403 || r.status === 404) { AUTH = false; throw new Error('auth'); }
      if ((r.status === 409 || r.status === 422) && i < 4) continue;   // alguien guardó justo antes: se vuelve a leer y se aplica encima
      throw new Error('put ' + r.status);
    }
    PEND = PEND.slice(sent.length); wr(K.pend, PEND); BACK = 0; NET = true; AUTH = true; LAST = Date.now();
    INF = false; rebuild(); render();
  } catch (e) {
    if (AUTH !== false) { NET = navigator.onLine ? NET : false; BACK = Math.min((BACK || 4000) * 2, 120000); scheduleFlush(BACK); }
  } finally { INF = false; setSync(); if (PEND.length && !BACK && AUTH !== false) scheduleFlush(300); }
}
function syncTxt() {
  if (INF) return ['…', 'Guardando en GitHub…', 'sv'];
  if (TOKEN && AUTH === false) return ['●', 'Token de GitHub no válido · revisa en el menú', 'lo'];
  if (NET === false) return ['●', PEND.length ? `Sin conexión · ${PEND.length} cambio(s) por subir` : 'Sin conexión', 'pe'];
  if (!TOKEN) return ['●', PEND.length ? `${PEND.length} cambio(s) sin guardar · conecta GitHub` : 'Solo lectura · conecta GitHub para editar', 'lo'];
  if (PEND.length) return ['●', `${PEND.length} cambio(s) por subir`, 'pe'];
  if (NET) return ['●', 'Guardado en GitHub', 'ok'];
  return ['●', 'Conectando…', 'sv'];
}
function setSync() {
  const el = document.getElementById('sync'); if (!el) return;
  const [d, t, c] = syncTxt(); el.className = 'sync ' + c; el.innerHTML = `<i>${d}</i> ${esc(t)}`;
}
async function conectar() {
  const t = prompt('Pega el token de GitHub (empieza con github_pat_). Queda guardado solo en este equipo.', '');
  if (t == null) return;
  const v = t.trim(); if (!v) return;
  const prev = TOKEN; TOKEN = v;
  try { await ghGet(true); wr(K.tok, TOKEN); AUTH = true; toast('Conectado a GitHub'); if (!QUIEN) { const n = prompt('¿Tu nombre? (sale en el historial)', ''); if (n) { QUIEN = n.trim(); wr(K.quien, QUIEN); } } pull(); scheduleFlush(200); }
  catch (e) { TOKEN = prev; toast(e.auth ? 'Ese token no sirve para este repositorio' : 'No se pudo conectar. Revisa la señal.'); }
  render();
}
setInterval(() => { if (document.visibilityState === 'visible') { if (PEND.length && TOKEN) flush(); else pull(); } }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(); });
window.addEventListener('online', () => { BACK = 0; pull(); });
rebuild();

const inScope = r => r.est !== 'no';
const isDone = r => r.est === 'pintado';
const m2t = r => r.m2 ? Math.round(r.m2.reduce((a, b) => a + (+b || 0), 0)) : null;
const fdate = d => d ? d.split('-').reverse().join('-') : '';
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const painterOf = a => (a || '').replace(/\s*·\s*\d+$/, '').replace(/\s*\(x2\)/i, '').trim();
const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
const tipoCorto = r => r.prog === 'JUNAEB' ? 'Colegio' : (r.tipo || 'Jardín');

/* ---------- navegación ---------- */
const VIEWS = ['resumen', 'lunes', 'control', 'lista', 'calculo'];
let VIEW = 'resumen';
function go() {
  const h = location.hash.slice(1);
  VIEW = VIEWS.includes(h) ? h : 'resumen';
  for (const v of VIEWS) $('#v-' + v).hidden = v !== VIEW;
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === VIEW));
  render(); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', go);

function render() {
  header();
  if (VIEW === 'resumen') vResumen();
  else if (VIEW === 'lunes') vLunes();
  else if (VIEW === 'control') vControl();
  else if (VIEW === 'lista') vLista();
  else if (VIEW === 'calculo') vCalculo();
}
function header() {
  const s = ROWS.filter(inScope), d = s.filter(isDone).length;
  $('#hp').innerHTML = `<b>${d}/${s.length}</b>${pct(d, s.length)}% pintado`;
  $('#ddinfo').innerHTML = `${esc(syncTxt()[1])}.${LAST ? ' Última revisión: ' + new Date(LAST).toLocaleTimeString('es-CL', {hour: '2-digit', minute: '2-digit'}) + '.' : ''} Tu nombre en el historial: <b>${esc(QUIEN || 'sin nombre')}</b>. ${TOKEN ? 'Este equipo está conectado a GitHub y puede editar.' : 'Este equipo solo mira: para guardar cambios, conéctalo a GitHub.'}`;
  const cg = $('#ddgh'); if (cg) cg.textContent = TOKEN ? 'Desconectar GitHub de este equipo' : 'Conectar GitHub (para guardar cambios)';
  setSync();
}

/* ---------- RESUMEN ---------- */
function bar(label, a, b, p = 0) {
  return `<div class="bar"><div class="l"><b>${esc(label)}</b><span>${a} de ${b} · ${pct(a, b)}%</span></div><div class="t"><i style="width:${b ? a * 100 / b : 0}%"></i>${p ? `<i class="p" style="width:${p * 100 / b}%"></i>` : ''}</div></div>`;
}
function vResumen() {
  const s = ROWS.filter(inScope), d = s.filter(isDone), pr = s.filter(r => r.est === 'proceso');
  const col = s.filter(r => r.prog === 'JUNAEB'), jar = s.filter(r => r.prog !== 'JUNAEB');
  const P = pct(d.length, s.length), C = 2 * Math.PI * 54;
  const group = (arr, key) => { const m = new Map(); for (const r of arr) { const k = r[key] || '—'; m.set(k, [...(m.get(k) || []), r]); } return m; };
  const byPor = [...group(d, 'por')].sort((a, b) => b[1].length - a[1].length);
  const byFecha = [...group(d, 'fecha')].sort((a, b) => (a[0] === '—' ? '' : a[0]).localeCompare(b[0] === '—' ? '' : b[0]));
  const dims = (key, order) => { const g = group(s, key); return (order || [...g.keys()].sort()).filter(k => g.has(k)).map(k => { const a = g.get(k); return bar(k, a.filter(isDone).length, a.length, a.filter(r => r.est === 'proceso').length); }).join(''); };
  const faltan = s.filter(r => !isDone(r));
  const fg = group(faltan, 'com');
  $('#v-resumen').innerHTML = `
  <h2>Resumen general</h2>
  <div class="card hero">
    <div class="donut"><svg width="132" height="132" viewBox="0 0 132 132"><circle cx="66" cy="66" r="54" fill="none" stroke="#edf0f2" stroke-width="14"/><circle cx="66" cy="66" r="54" fill="none" stroke="url(#gg)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C * P / 100} ${C}"/><defs><linearGradient id="gg"><stop offset="0" stop-color="#5D8E13"/><stop offset="1" stop-color="#7DB61C"/></linearGradient></defs></svg><div class="c"><b>${P}%</b><span>pintado</span></div></div>
    <div class="kpis">
      <div class="kpi ok"><b>${d.length}</b><span>Pintados</span></div>
      <div class="kpi no"><b>${s.length - d.length}</b><span>Faltan</span></div>
      <div class="kpi pr"><b>${pr.length}</b><span>En proceso</span></div>
      <div class="kpi"><b>${s.length}</b><span>Total a pintar</span></div>
    </div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Colegios y jardines</h3>
      ${bar('Colegios JUNAEB', col.filter(isDone).length, col.length, col.filter(r => r.est === 'proceso').length)}
      ${bar('Jardines y salas cuna', jar.filter(isDone).length, jar.length)}
      <p class="note">${ROWS.filter(r => r.est === 'no').length} establecimientos no se pintan y no se cuentan.</p></div>
    <div class="card"><h3>Por comuna</h3>${dims('com')}</div>
    <div class="card"><h3>Por programa</h3>${dims('prog', ['JUNAEB', 'JUNJI', 'INTEGRA'])}</div>
    <div class="card"><h3>Por dependencia</h3>${dims('dep')}</div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Quién ha pintado</h3>
      ${byPor.map(([p, a], i) => `<div class="rank"><div class="n">${a.length}</div><div class="w"><b>${esc(p === '—' ? 'Sin registrar' : p)}</b><div class="chips">${a.map(r => `<span class="chip g">${esc(r.nom)}</span>`).join('')}</div></div></div>`).join('') || '<p class="muted">Aún no hay pintados.</p>'}
    </div>
    <div class="card"><h3>Cronología</h3><div class="tl">
      ${byFecha.map(([f, a]) => { const ps = [...new Set(a.map(r => r.por || 'Sin registrar'))]; return `<div class="it"><b>${f === '—' ? 'Antes del lunes 28-12' : fdate(f)}</b> · ${a.length} pintado${a.length > 1 ? 's' : ''}<div class="small muted">${esc(ps.join(', '))}</div></div>`; }).join('')}
    </div></div>
  </div>
  <div class="card"><h3>Lo que falta (${faltan.length})</h3>
    ${[...fg].map(([c, a]) => `<p class="small" style="margin:8px 0 4px"><b>${esc(c)}</b> · ${a.length}</p><div class="chips">${a.sort((x, y) => x.prog.localeCompare(y.prog) || x.nom.localeCompare(y.nom)).map(r => `<span class="chip ${r.est === 'proceso' ? 'a' : 'r'}">${esc(r.nom)}</span>`).join('')}</div>`).join('')}
    <p style="margin:14px 0 0"><a href="#control" class="btn" style="display:inline-block;text-decoration:none">Ir al control</a></p>
  </div>`;
}

/* ---------- LUNES 28 ---------- */
function vLunes() {
  const L = BASE.lunes || [];
  const ids = L.flatMap(x => [x.a, x.b]);
  const done = ROWS.filter(r => r.fecha === LUNES && r.est === 'pintado');
  const proc = ids.filter(id => (BY.get(String(id)) || {}).est === 'proceso').length;
  const cell = (id, p) => {
    const r = BY.get(String(id)); if (!r) return '';
    let dot = 'no', t = 'No alcanzó';
    if (r.est === 'pintado' && r.fecha === LUNES) { dot = 'ok'; t = 'Pintado el lunes'; }
    else if (r.est === 'proceso') { dot = 'pr'; t = 'Quedó a medias'; }
    else if (r.est === 'pintado') { dot = 'af'; t = `Pintado ${r.fecha ? 'el ' + fdate(r.fecha) : 'aparte'} por ${r.por || '—'}`; }
    const nx = r.est !== 'pintado' && r.asig ? ` · <span class="chip o">Miércoles: ${esc(painterOf(r.asig))}</span>` : '';
    return `<div class="c"><span class="dot ${dot}">${dot === 'ok' || dot === 'af' ? '✓' : dot === 'pr' ? '½' : '✕'}</span><div><b style="font-weight:600">${r.rbd} ${esc(r.nom)}</b><div class="small muted">${t}${nx}</div></div></div>`;
  };
  $('#v-lunes').innerHTML = `
  <h2>Lunes 28 de diciembre</h2>
  <div class="counter"><div><b>${ids.length}</b><span>Planificados</span></div><div><b style="color:var(--gr)">${done.length}</b><span>Pintados</span></div><div><b style="color:var(--amb)">${proc}</b><span>A medias</span></div><div><b style="color:var(--red)">${ids.length - done.length - proc}</b><span>No alcanzados</span></div></div>
  <div class="card">
    ${L.map(x => { const n = [x.a, x.b].filter(id => { const r = BY.get(String(id)); return r && r.est === 'pintado' && r.fecha === LUNES; }).length; return `<div class="pair"><div class="h"><b>${esc(x.p)}</b><span class="chip ${n === 2 ? 'g' : n ? 'a' : 'r'}">${n} de 2</span></div>${cell(x.a)}${cell(x.b)}</div>`; }).join('')}
  </div>
  <p class="note">Gris azulado = se pintó otro día o lo hizo otra persona. Se actualiza solo cuando marcas en Control.</p>`;
}

/* ---------- CONTROL ---------- */
const CF = {f: 'faltan', q: '', prog: '', asig: ''};
function vControl() {
  const s = ROWS.filter(inScope), d = s.filter(isDone).length;
  const asigs = [...new Set(ROWS.map(r => painterOf(r.asig)).filter(Boolean))].sort();
  let list = ROWS.filter(r => {
    if (CF.f === 'faltan' && (isDone(r) || r.est === 'no')) return false;
    if (CF.f === 'pintados' && !isDone(r)) return false;
    if (CF.f === 'proceso' && r.est !== 'proceso') return false;
    if (CF.f === 'todos' && r.est === 'no') return false;
    if (CF.prog && r.prog !== CF.prog) return false;
    if (CF.asig && painterOf(r.asig) !== CF.asig) return false;
    if (CF.q && !matchQ(r, CF.q)) return false;
    return true;
  });
  list.sort((a, b) => (a.prog === 'JUNAEB' ? 0 : 1) - (b.prog === 'JUNAEB' ? 0 : 1) || a.com.localeCompare(b.com) || a.nom.localeCompare(b.nom));
  const sec = $('#v-control');
  if (!$('#cq', sec)) sec.innerHTML = `
  <h2>Control de pintado</h2>
  <div class="stick">
    <div class="counter" id="ccount"></div>
    <div class="toolbar"><div class="seg" id="cseg"></div></div>
    <div class="toolbar">
      <div class="search">${SEARCH}<input id="cq" placeholder="Buscar nombre, RBD, comuna…" enterkeyhint="search"></div>
      <select class="f" id="cprog"></select>
      <select class="f" id="casig"></select>
    </div>
  </div>
  <div id="clist"></div>
  <p class="note">Toca el cuadro para marcar o desmarcar como pintado. Toca el nombre o ⋯ para editar quién pintó, la fecha y el resto de los datos.</p>`;
  $('#ccount').innerHTML = `<div><b style="color:var(--gr)">${d}</b><span>Pintados</span></div><div><b style="color:var(--red)">${s.length - d}</b><span>Faltan</span></div><div><b>${pct(d, s.length)}%</b><span>Avance</span></div>`;
  $('#cseg').innerHTML = [['faltan', 'Faltan'], ['pintados', 'Pintados'], ['proceso', 'En proceso'], ['todos', 'Todos']].map(([k, t]) => `<button data-f="${k}" class="${CF.f === k ? 'on' : ''}">${t}</button>`).join('');
  $('#cprog').innerHTML = `<option value="">Todos los programas</option>${['JUNAEB', 'JUNJI', 'INTEGRA'].map(p => `<option ${CF.prog === p ? 'selected' : ''}>${p}</option>`).join('')}`;
  $('#casig').innerHTML = `<option value="">Plan miércoles: todos</option>${asigs.map(p => `<option ${CF.asig === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}`;
  if ($('#cq').value !== CF.q && document.activeElement !== $('#cq')) $('#cq').value = CF.q;
  $('#clist').innerHTML = list.map(cRow).join('') || `<div class="empty">${CHECK.replace('3.2', '2')}<p>No hay establecimientos con este filtro.</p></div>`;
}
function cRow(r) {
  const sub = [r.rbd, tipoCorto(r), r.prog, r.com].filter(Boolean).join(' · ');
  let w = '';
  if (isDone(r)) w = `<div class="w" style="color:#3f6a0b">Pintado${r.por ? ' por <b style="display:inline;font-size:12px">' + esc(r.por) + '</b>' : ''}${r.fecha ? ' · ' + fdate(r.fecha) : ' · antes del 28-12'}${r.cert === 'Pendiente' ? ' · <span class="chip a">certificado pendiente</span>' : ''}</div>`;
  else if (r.est === 'proceso') w = `<div class="w" style="color:#8a6400">En proceso${r.por ? ' · ' + esc(r.por) : ''}</div>`;
  if (!isDone(r) && r.asig) w += `<div class="w"><span class="chip o">Miércoles 30: ${esc(painterOf(r.asig))}</span></div>`;
  return `<div class="crow ${r.est}" data-rbd="${esc(r.rbd)}"><button class="chk" data-tg="${esc(r.rbd)}" aria-pressed="${isDone(r)}"><span class="bx">${CHECK}</span><span>${isDone(r) ? 'PINTADO' : 'PINTAR'}</span></button><div class="cinfo" data-ed="${esc(r.rbd)}"><b>${esc(r.nom)}</b><div class="s">${esc(sub)}</div>${w}</div><button class="more" data-ed="${esc(r.rbd)}" aria-label="Editar">⋯</button></div>`;
}
function toggle(rbd) {
  const r = BY.get(String(rbd)); if (!r) return;
  const prev = {est: r.est, por: r.por || '', fecha: r.fecha || ''};
  if (isDone(r)) patch(rbd, {est: 'pendiente', por: '', fecha: ''}, true);
  else patch(rbd, {est: 'pintado', fecha: r.fecha || today(), por: r.por || painterOf(r.asig)}, true);
  render();
  const now = BY.get(String(rbd));
  toast(`${now.nom}: ${isDone(now) ? 'marcado como pintado' : 'vuelve a sin pintar'}${TOKEN ? '' : ' (solo en este equipo: conecta GitHub en ⋮)'}`, () => patch(rbd, prev));
}

/* ---------- ESTABLECIMIENTOS ---------- */
const LF = {q: '', prog: '', com: '', dep: '', sup: '', est: '', sort: 'prog', dir: 1};
const COLS = [
  ['rbd', 'RBD'], ['nom', 'Establecimiento'], ['tipo', 'Tipo'], ['prog', 'Programa'], ['dep', 'Dependencia'], ['com', 'Comuna'], ['dir', 'Dirección'],
  ['sup', 'Supervisora'], ['pae', 'Encargado PAE'], ['gas', 'Gas'], ['m2', 'm²'], ['est', 'Estado'], ['por', 'Pintado por'], ['fecha', 'Fecha']];
function vLista() {
  const opts = k => [...new Set(ROWS.map(r => r[k]).filter(Boolean))].sort();
  let list = ROWS.filter(r => (!LF.prog || r.prog === LF.prog) && (!LF.com || r.com === LF.com) && (!LF.dep || r.dep === LF.dep) && (!LF.sup || r.sup === LF.sup) && (!LF.est || r.est === LF.est) && (!LF.q || matchQ(r, LF.q)));
  const key = LF.sort;
  const val = r => key === 'm2' ? (m2t(r) || 0) : key === 'prog' ? `${r.prog === 'JUNAEB' ? 0 : 1}${r.com}${r.nom}` : String(r[key] ?? '');
  list.sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'number' ? x - y : x.localeCompare(y, 'es', {numeric: true})) * LF.dir; });
  const sel = (k, label, arr, map) => `<option value="">${label}</option>${arr.map(v => `<option value="${esc(v)}" ${LF[k] === v ? 'selected' : ''}>${esc(map ? map[v] : v)}</option>`).join('')}`;
  const sec = $('#v-lista');
  if (!$('#lq', sec)) sec.innerHTML = `
  <h2>Todos los establecimientos <span class="muted" style="font-size:14px;font-weight:500" id="lcount"></span></h2>
  <div class="toolbar"><div class="search">${SEARCH}<input id="lq" placeholder="Buscar nombre, RBD, dirección, encargado…" enterkeyhint="search"></div></div>
  <div class="toolbar"><select class="f" id="lprog"></select><select class="f" id="lcom"></select><select class="f" id="ldep"></select><select class="f" id="lsup"></select><select class="f" id="lest"></select><button class="btn sec" id="lcsv">Descargar</button></div>
  <div class="tblw"><table><thead><tr id="lhead"></tr></thead><tbody id="lbody"></tbody></table></div>
  <p class="note"><span class="approx">≈</span> = dependencia deducida, por confirmar. Las demás salen del SLEP Santa Corina, del SAE 2027 del SLEP Santiago Centro y de los registros de JUNJI e Integra. Toca una fila para editarla.</p>`;
  $('#lcount').textContent = `(${list.length} de ${ROWS.length})`;
  $('#lprog').innerHTML = sel('prog', 'Programa', ['JUNAEB', 'JUNJI', 'INTEGRA']);
  $('#lcom').innerHTML = sel('com', 'Comuna', opts('com'));
  $('#ldep').innerHTML = sel('dep', 'Dependencia', opts('dep'));
  $('#lsup').innerHTML = sel('sup', 'Supervisora', opts('sup'));
  $('#lest').innerHTML = sel('est', 'Estado', ['pintado', 'pendiente', 'proceso', 'no'], EST);
  if ($('#lq').value !== LF.q && document.activeElement !== $('#lq')) $('#lq').value = LF.q;
  $('#lhead').innerHTML = COLS.map(([k, t]) => `<th data-s="${k}" class="${LF.sort === k ? 's' + (LF.dir < 0 ? ' u' : '') : ''}">${t}</th>`).join('');
  $('#lbody').innerHTML = list.map(r => `<tr class="${r.est}" data-ed="${esc(r.rbd)}"><td>${esc(r.rbd)}</td><td class="nm">${esc(r.nom)}</td><td>${esc(r.tipo)}</td><td>${esc(r.prog)}</td><td>${esc(r.dep)}${r.depOk ? '' : ' <span class="approx" title="Deducido, por confirmar">≈</span>'}</td><td>${esc(r.com)}</td><td class="wrap">${esc(r.dir)}</td><td>${esc(r.sup)}</td><td>${esc(r.pae)}</td><td>${esc(r.gas)}</td><td>${m2t(r) ?? ''}</td><td><span class="st ${r.est}">${EST[r.est] || ''}</span></td><td>${esc(r.por)}</td><td>${fdate(r.fecha)}</td></tr>`).join('') || `<tr><td colspan="${COLS.length}" class="empty">Sin resultados</td></tr>`;
}

/* ---------- búsqueda difusa ---------- */
function normMap(s) { // normaliza letra por letra y guarda la posición original
  let n = '', map = [];
  const str = String(s ?? '');
  for (let i = 0; i < str.length; i++) {
    let c = str[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!/[a-z0-9ñ]/.test(c)) c = ' ';
    for (const ch of c) { n += ch; map.push(i); }
  }
  return {n, map};
}
const norm = s => normMap(s).n.replace(/\s+/g, ' ').trim();
function lev(a, b) {
  if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
  let p = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[b.length];
}
function tokSim(q, t) {
  if (t.startsWith(q)) return 0.9 + 0.1 * q.length / t.length;
  if (t.includes(q)) return 0.8;
  const pre = t.slice(0, q.length);
  const s1 = 1 - lev(q, pre) / Math.max(q.length, 1);
  const s2 = 1 - lev(q, t) / Math.max(q.length, t.length);
  return Math.max(0, s1 * 0.85, s2);
}
const IDX = new Map();
function idxOf(r) {
  const k = r.rbd + '|' + r.nom;
  if (!IDX.has(k)) { const nm = normMap(r.nom); IDX.set(k, {nm, n: nm.n.replace(/\s+/g, ' ').trim(), toks: nm.n.split(' ').filter(Boolean)}); }
  return IDX.get(k);
}
function score(r, q) {
  const qn = norm(q); if (!qn) return 0;
  if (/^\d+$/.test(qn)) return String(r.rbd).startsWith(qn) ? 1 - (String(r.rbd).length - qn.length) * 0.01 : 0;
  const I = idxOf(r);
  if (I.n === qn) return 1;
  let s = 0;
  const pos = I.n.indexOf(qn);
  if (pos === 0) s = 0.97; else if (pos > 0) s = 0.92 - Math.min(pos, 40) * 0.002;
  const qt = qn.split(' ');
  let acc = 0, wt = 0;
  for (const t of qt) { let b = 0; for (const u of I.toks) b = Math.max(b, tokSim(t, u)); acc += b * t.length; wt += t.length; }
  let ts = wt ? acc / wt : 0;
  // letras en orden
  const flat = qn.replace(/ /g, ''); let j = 0;
  for (const ch of I.n) if (ch === flat[j]) j++;
  if (j === flat.length) ts = Math.min(1, ts + 0.06);
  return Math.max(s, ts * 0.95);
}
function matchQ(r, q) {
  const qn = norm(q); if (!qn) return true;
  const hay = norm([r.rbd, r.nom, r.com, r.dir, r.pae, r.sup, r.dep, r.prog, r.por, r.asig].join(' '));
  if (qn.split(' ').every(t => hay.includes(t))) return true;
  return score(r, q) >= 0.72;
}
function highlight(r, q) {
  const I = idxOf(r), mark = new Array(r.nom.length).fill(false);
  const qn = norm(q);
  if (qn && !/^\d+$/.test(qn)) {
    for (const t of qn.split(' ')) {
      let p = I.nm.n.indexOf(t);
      if (p >= 0) { for (let i = p; i < p + t.length; i++) mark[I.nm.map[i]] = true; continue; }
      let best = null, bs = 0;
      for (let k = 0; k < I.toks.length; k++) { const sc = tokSim(t, I.toks[k]); if (sc > bs) { bs = sc; best = I.toks[k]; } }
      if (best && bs > 0.5) { const bp = (' ' + I.nm.n + ' ').indexOf(' ' + best + ' '); if (bp >= 0) { let j = 0; for (let i = bp; i < bp + best.length && j < t.length; i++) if (I.nm.n[i] === t[j]) { mark[I.nm.map[i]] = true; j++; } } }
    }
  }
  let out = '', open = false;
  for (let i = 0; i < r.nom.length; i++) {
    if (mark[i] && !open) { out += '<mark>'; open = true; }
    if (!mark[i] && open) { out += '</mark>'; open = false; }
    out += esc(r.nom[i]);
  }
  return out + (open ? '</mark>' : '');
}

/* ---------- CÁLCULO ---------- */
const ALLP = ['JUNAEB', 'JUNJI', 'INTEGRA'];
const CS = {vivo: null, dest: null, r: 2, map: false, me: null, pg: new Set(ALLP)};
let MAP = null, LAY = null, LL = null;
function hav(a, b) {
  const R = 6371, t = Math.PI / 180, dl = (b.lat - a.lat) * t, dn = (b.lon - a.lon) * t;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const kmTxt = k => k < 1 ? Math.round(k * 1000) + ' m' : k.toFixed(k < 10 ? 2 : 1).replace('.', ',') + ' km';
function pointOf(which) {
  const v = CS[which];
  if (v === 'me') return CS.me ? {rbd: 'me', nom: 'Mi ubicación', lat: CS.me.lat, lon: CS.me.lon, est: 'me'} : null;
  return v != null ? BY.get(String(v)) : null;
}
function vCalculo() {
  for (const w of ['vivo', 'dest']) {
    const p = pointOf(w), inp = $('#in-' + w);
    if (p && document.activeElement !== inp) { inp.value = p.rbd === 'me' ? '📍 Mi ubicación' : `${p.nom} · ${p.rbd}`; }
    inp.classList.toggle('sel', !!p);
  }
  const v = pointOf('vivo'), d = pointOf('dest');
  $('#bolt').disabled = !(v && v.lat);
  let h = '';
  if (v && d && v.lat && d.lat) {
    const k = hav(v, d);
    const gm = `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${v.lat},${v.lon}&destination=${d.lat},${d.lon}`;
    h = `<div class="dist"><div><div class="small muted">En vivo → Destino</div><div class="big">${kmTxt(k)}</div><div class="small muted">en línea recta · ≈ ${kmTxt(k * 1.3)} en auto</div></div><a class="btn" style="text-decoration:none;margin-left:auto" href="${gm}" target="_blank" rel="noopener">Cómo llegar</a></div>
    <p class="small" style="margin:10px 0 0">${stLine(v)}<br>${stLine(d)}</p>`;
  } else if (v || d) {
    h = `<p class="small muted" style="margin:4px 0 0">${v ? stLine(v) : ''}${v && d ? '<br>' : ''}${d ? stLine(d) : ''}</p><p class="note">Elige los dos para ver la distancia. Con el rayo ves todo lo que hay a la redonda.</p>`;
  } else h = '<p class="note" style="margin:0">Escribe aunque sea con errores: la lista compara letra por letra y te muestra qué tan parecido es. El rayo abre el mapa con los cercanos.</p>';
  $('#calc-res').innerHTML = h;
  if (CS.map) drawMap();
}
function stLine(p) {
  if (p.rbd === 'me') return '<b>📍 Mi ubicación</b>';
  return `<b>${esc(p.nom)}</b> (${p.rbd}) · <span class="st ${p.est}">${EST[p.est]}</span>${p.por && isDone(p) ? ' · ' + esc(p.por) : ''}`;
}
function acRender(which) {
  const inp = $('#in-' + which), box = $('#acl-' + which);
  const q = inp.value.trim();
  let items = [];
  if (which === 'vivo' && (!q || /mi ub/i.test(q))) items.push({me: true});
  if (q) {
    items = items.concat(ROWS.filter(r => r.lat).map(r => ({r, s: score(r, q)})).filter(x => x.s >= 0.3).sort((a, b) => b.s - a.s).slice(0, 8));
  }
  box.dataset.sel = '0';
  box.innerHTML = items.map((x, i) => x.me
    ? `<div class="aci ${i === 0 ? 'on' : ''}" data-me="1"><div class="t"><b>📍 Mi ubicación actual</b><small>Usa el GPS del celular</small></div></div>`
    : `<div class="aci ${i === 0 ? 'on' : ''}" data-pick="${esc(x.r.rbd)}"><span class="st ${x.r.est}" title="${EST[x.r.est]}"></span><div class="t"><b>${highlight(x.r, q)}</b><small>${x.r.rbd} · ${tipoCorto(x.r)} · ${esc(x.r.com)} · ${EST[x.r.est]}</small></div><div class="sim">${Math.round(x.s * 100)}%<i><u style="width:${Math.round(x.s * 100)}%"></u></i></div></div>`).join('')
    || (q ? '<div class="aci"><div class="t"><small>Sin coincidencias. Prueba con otra palabra o el RBD.</small></div></div>' : '');
}
function acPick(which, el) {
  if (el.dataset.me) {
    if (!navigator.geolocation) { toast('Este equipo no entrega ubicación'); return; }
    toast('Buscando tu ubicación…');
    navigator.geolocation.getCurrentPosition(p => { CS.me = {lat: p.coords.latitude, lon: p.coords.longitude}; CS[which] = 'me'; closeAc(); render(); toast('Ubicación lista. Toca el rayo.'); },
      () => toast('No se pudo obtener la ubicación (revisa permisos)'), {enableHighAccuracy: true, timeout: 12000});
    return;
  }
  if (!el.dataset.pick) return;
  CS[which] = el.dataset.pick; closeAc(); $('#in-' + which).blur(); render();
}
function closeAc() { $('#acl-vivo').innerHTML = ''; $('#acl-dest').innerHTML = ''; }
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (LL) return LL;
  LL = new Promise((ok, ko) => {
    const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(c);
    const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'; s.onload = ok; s.onerror = () => { LL = null; ko(); }; document.head.appendChild(s);
  });
  return LL;
}
async function bolt() {
  const v = pointOf('vivo'); if (!v || !v.lat) return;
  try { await loadLeaflet(); } catch (e) { toast('No se pudo cargar el mapa. Revisa la conexión.'); return; }
  CS.map = true; $('#mapwrap').hidden = false;
  if (!MAP) {
    MAP = L.map('map', {zoomControl: true, preferCanvas: true}).setView([v.lat, v.lon], 14);
    const calle = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '© OpenStreetMap'});
    const calle2 = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, attribution: '© Esri'});
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, attribution: '© Esri'});
    calle.addTo(MAP); L.control.layers({'Calles': calle, 'Calles (Esri)': calle2, 'Satélite': sat}, null, {position: 'topright'}).addTo(MAP);
    LAY = L.layerGroup().addTo(MAP);
    MAP.on('popupopen', e => { const n = e.popup.getElement(); if (n && !n._pp) { n._pp = 1; n.addEventListener('click', popAct); } });
  }
  drawMap(true);
  setTimeout(() => { MAP.invalidateSize(); $('#mapwrap').scrollIntoView({behavior: 'smooth', block: 'start'}); }, 60);
}
const COLOR = {pintado: '#5D8E13', pendiente: '#d64545', proceso: '#e0a100', no: '#9aa0a6'};
function drawMap(fit) {
  if (!MAP) return;
  const v = pointOf('vivo'); if (!v || !v.lat) return;
  const d = pointOf('dest'); const R = CS.r;
  LAY.clearLayers();
  L.circle([v.lat, v.lon], {radius: R * 1000, color: '#DD7C08', weight: 2, fillColor: '#F49A0F', fillOpacity: .07, dashArray: '6 6'}).addTo(LAY);
  const near = ROWS.filter(r => r.lat && String(r.rbd) !== String(v.rbd) && CS.pg.has(r.prog)).map(r => ({r, k: hav(v, r)})).filter(x => x.k <= R).sort((a, b) => a.k - b.k);
  for (const {r, k} of near) {
    L.circleMarker([r.lat, r.lon], {radius: 9, color: '#fff', weight: 2, fillColor: COLOR[r.est], fillOpacity: 1}).bindPopup(pop(r, k)).bindTooltip(r.nom, {direction: 'top', offset: [0, -8]}).addTo(LAY);
  }
  L.marker([v.lat, v.lon], {icon: L.divIcon({className: '', html: '<div class="vivo-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11]}), zIndexOffset: 1000})
    .bindPopup(v.rbd === 'me' ? '<b>Mi ubicación</b>' : pop(v, 0)).addTo(LAY);
  if (d && d.lat && String(d.rbd) !== String(v.rbd)) {
    L.polyline([[v.lat, v.lon], [d.lat, d.lon]], {color: '#2d6cdf', weight: 3, dashArray: '8 8'}).addTo(LAY);
    L.marker([d.lat, d.lon], {icon: L.divIcon({className: '', html: '<div class="dest-pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9]}), zIndexOffset: 900}).bindPopup(d.rbd === 'me' ? '<b>Mi ubicación</b>' : pop(d, hav(v, d))).addTo(LAY);
  }
  if (fit) MAP.fitBounds(L.latLng(v.lat, v.lon).toBounds(R * 2000), {padding: [12, 12]});
  document.querySelectorAll('#rads button').forEach(b => b.classList.toggle('on', +b.dataset.r === R));
  const all = CS.pg.size === ALLP.length;
  document.querySelectorAll('#progs button').forEach(b => b.classList.toggle('on', b.dataset.pg === 'ALL' ? all : (!all && CS.pg.has(b.dataset.pg))));
  const np = near.filter(x => isDone(x.r)).length, nn = near.filter(x => x.r.est === 'pendiente').length;
  $('#near').innerHTML = `<h3>A ${R} km de ${esc(v.rbd === 'me' ? 'tu ubicación' : v.nom)}${all ? '' : ' · solo ' + [...CS.pg].join(' y ')}</h3>
  <div class="chips" style="margin:-4px 0 6px"><span class="chip">${near.length} cercanos</span><span class="chip g">${np} pintados</span><span class="chip r">${nn} sin pintar</span>${near.length - np - nn ? `<span class="chip a">${near.length - np - nn} otros</span>` : ''}</div>
  ${near.map(({r, k}) => `<div class="near"><span class="st ${r.est}"></span><div class="t"><b>${esc(r.nom)}</b><small>${r.rbd} · ${tipoCorto(r)} · ${EST[r.est]}${isDone(r) && r.por ? ' · ' + esc(r.por) : ''}</small></div><span class="km">${kmTxt(k)}</span><div class="acts"><button data-dest="${esc(r.rbd)}" title="Usar como destino">Destino</button></div></div>`).join('') || '<p class="muted">No hay establecimientos en este radio. Prueba con uno más grande.</p>'}`;
}
function pop(r, k) {
  const gm = `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lon}`;
  return `<div class="pp"><b>${esc(r.nom)}</b>${r.rbd} · ${tipoCorto(r)} · ${esc(r.prog)}<br>${esc(r.dir || '')}<br><span class="st ${r.est}">${EST[r.est]}</span>${isDone(r) && r.por ? ' · ' + esc(r.por) : ''}${k ? ' · ' + kmTxt(k) : ''}
  <div class="a"><button data-pdest="${esc(r.rbd)}">Destino</button><button data-pvivo="${esc(r.rbd)}">En vivo</button>${r.est !== 'no' ? `<button data-ptg="${esc(r.rbd)}">${isDone(r) ? 'Desmarcar' : 'Marcar pintado'}</button>` : ''}<a href="${gm}" target="_blank" rel="noopener">Maps</a></div></div>`;
}
function popAct(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pdest) { CS.dest = b.dataset.pdest; MAP.closePopup(); render(); }
  else if (b.dataset.pvivo) { CS.vivo = b.dataset.pvivo; MAP.closePopup(); render(); drawMap(true); }
  else if (b.dataset.ptg) { MAP.closePopup(); toggle(b.dataset.ptg); }
}

/* ---------- editor ---------- */
const FIELDS = [
  ['nom', 'Establecimiento', 'text', 'full'], ['rbd', 'RBD', 'text'], ['tipo', 'Tipo', ['Colegio', 'Jardín', 'Sala cuna', 'Jardín y sala cuna']],
  ['prog', 'Programa', ['JUNAEB', 'JUNJI', 'INTEGRA']], ['com', 'Comuna', ['Estación Central', 'Santiago']], ['dep', 'Dependencia', 'list:dep', 'full'],
  ['dir', 'Dirección', 'text', 'full'], ['sup', 'Supervisora', 'list:sup'], ['pae', 'Encargado PAE', 'text'], ['gas', 'Gas', 'list:gas'],
  ['m2c', 'm² cocina', 'num'], ['m2b', 'm² bodega/pasillo', 'num'], ['m2v', 'm² baño/vestidor', 'num'],
  ['est', 'Estado', [['pendiente', 'Sin pintar'], ['pintado', 'Pintado'], ['proceso', 'En proceso'], ['no', 'No se pinta']]], ['por', 'Pintado por', 'list:por'],
  ['fecha', 'Fecha pintado', 'date'], ['cert', 'Certificado', [['', '—'], ['Sí', 'Sí'], ['Pendiente', 'Pendiente']]], ['asig', 'Plan miércoles 30', 'list:asig', 'full'],
  ['nota', 'Notas', 'area', 'full'], ['lat', 'Latitud', 'num'], ['lon', 'Longitud', 'num']];
let EDIT = null;
function openEdit(rbd) {
  const isNew = rbd == null;
  const r = isNew ? {rbd: '', nom: '', tipo: 'Colegio', prog: 'JUNAEB', com: 'Estación Central', est: 'pendiente'} : BY.get(String(rbd));
  if (!r) return; EDIT = isNew ? null : String(rbd);
  const lists = {};
  for (const k of ['dep', 'sup', 'gas', 'por', 'asig']) lists[k] = [...new Set(ROWS.map(x => x[k]).filter(Boolean))].sort();
  const val = k => k === 'm2c' ? (r.m2 ? r.m2[0] : '') : k === 'm2b' ? (r.m2 ? r.m2[1] : '') : k === 'm2v' ? (r.m2 ? r.m2[2] : '') : (r[k] ?? '');
  const inp = ([k, , t]) => {
    const v = esc(val(k));
    if (Array.isArray(t)) return `<select name="${k}">${t.map(o => { const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(a)}" ${String(val(k)) === a ? 'selected' : ''}>${esc(b)}</option>`; }).join('')}</select>`;
    if (t === 'area') return `<textarea name="${k}">${v}</textarea>`;
    if (t === 'num') return `<input name="${k}" type="number" step="any" inputmode="decimal" value="${v}">`;
    if (t === 'date') return `<input name="${k}" type="date" value="${v}">`;
    if (t.startsWith('list:')) { const L2 = t.slice(5); return `<input name="${k}" list="dl-${L2}" value="${v}"><datalist id="dl-${L2}">${lists[L2].map(o => `<option value="${esc(o)}">`).join('')}</datalist>`; }
    return `<input name="${k}" value="${v}" ${k === 'rbd' && !isNew ? 'readonly style="background:#f3f4f5"' : ''}>`;
  };
  $('#mdl').innerHTML = `<h3>${isNew ? 'Agregar establecimiento' : esc(r.nom)}</h3><div class="small muted">${isNew ? 'Completa al menos el RBD y el nombre.' : `RBD ${r.rbd} · ${esc(r.prog)} · ${esc(r.com)}`}</div>
  <form id="ef"><div class="fg">${FIELDS.map(f => `<div class="${f[3] === 'full' ? 'full' : ''}"><label>${f[1]}</label>${inp(f)}</div>`).join('')}</div>
  <div class="mact">${!isNew && OV[EDIT] && BASE.rows.some(b => String(b.rbd) === EDIT) ? '<button type="button" class="btn dn" id="erst">Restaurar original</button>' : ''}${!isNew ? '<button type="button" class="btn dn" id="edel">Eliminar</button>' : ''}<span class="sp"></span><button type="button" class="btn sec" id="ecan">Cancelar</button><button class="btn gr">Guardar</button></div></form>`;
  $('#ovl').hidden = false;
}
function closeEdit() { $('#ovl').hidden = true; EDIT = null; }
function saveEdit(f) {
  const fd = Object.fromEntries(new FormData(f).entries());
  const key = EDIT || String(fd.rbd || '').trim();
  if (!key || !fd.nom.trim()) { toast('Falta RBD o nombre'); return; }
  if (!EDIT && BY.has(key)) { toast('Ese RBD ya existe'); return; }
  const cur = BY.get(key) || {};
  const p = {};
  for (const [k, , t] of FIELDS) {
    if (['m2c', 'm2b', 'm2v', 'rbd'].includes(k)) continue;
    let v = fd[k] ?? '';
    if (t === 'num') v = v === '' ? null : +v;
    if (String(v ?? '') !== String(cur[k] ?? '')) p[k] = v;
  }
  const m = [fd.m2c, fd.m2b, fd.m2v].map(x => x === '' || x == null ? 0 : +x);
  const curm = cur.m2 || [0, 0, 0];
  if (m.some((x, i) => x !== (+curm[i] || 0))) p.m2 = m.some(Boolean) ? m : null;
  if (p.est === 'pintado' && !fd.fecha && !cur.fecha) p.fecha = today();
  if (!EDIT) { p.rbd = isNaN(+key) ? key : +key; p.depOk = 0; }
  if (Object.keys(p).length) patch(key, p); closeEdit(); toast('Guardado');
}

/* ---------- utilidades ---------- */
let TT = null, UNDO = null;
function toast(t, undo) {
  $('#toastTx').textContent = t; UNDO = undo || null; $('#toastBtn').hidden = !undo;
  $('#toast').classList.add('on'); clearTimeout(TT); TT = setTimeout(() => $('#toast').classList.remove('on'), undo ? 5000 : 2600);
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function csv() {
  const H = ['RBD', 'Establecimiento', 'Tipo', 'Programa', 'Dependencia', 'Dependencia confirmada', 'Comuna', 'Dirección', 'Supervisora', 'Encargado PAE', 'Gas', 'm² cocina', 'm² bodega/pasillo', 'm² baño/vestidor', 'm² total', 'Estado', 'Pintado por', 'Fecha', 'Certificado', 'Plan miércoles 30', 'Notas', 'Latitud', 'Longitud'];
  const q = v => { v = String(v ?? ''); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const rows = [...ROWS].sort((a, b) => (a.prog === 'JUNAEB' ? 0 : 1) - (b.prog === 'JUNAEB' ? 0 : 1) || a.com.localeCompare(b.com) || a.nom.localeCompare(b.nom));
  const L2 = rows.map(r => [r.rbd, r.nom, r.tipo, r.prog, r.dep, r.depOk ? 'Sí' : 'Por confirmar', r.com, r.dir, r.sup, r.pae, r.gas, ...(r.m2 || ['', '', '']), m2t(r) ?? '', EST[r.est], r.por, fdate(r.fecha), r.cert, r.asig, r.nota, r.lat, r.lon].map(q).join(';'));
  download(`pintura_establecimientos_${today()}.csv`, '\ufeff' + [H.join(';'), ...L2].join('\r\n'), 'text/csv;charset=utf-8');
}

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const tg = t.closest('[data-tg]'); if (tg) { toggle(tg.dataset.tg); return; }
  const ed = t.closest('[data-ed]'); if (ed && !t.closest('a')) { openEdit(ed.dataset.ed); return; }
  const f = t.closest('[data-f]'); if (f) { CF.f = f.dataset.f; render(); return; }
  const th = t.closest('th[data-s]'); if (th) { const k = th.dataset.s; if (LF.sort === k) LF.dir *= -1; else { LF.sort = k; LF.dir = 1; } render(); return; }
  if (t.closest('#lcsv')) { csv(); return; }
  const pk = t.closest('.aci'); if (pk) { acPick(pk.closest('#acl-vivo') ? 'vivo' : 'dest', pk); return; }
  const ds = t.closest('[data-dest]'); if (ds) { CS.dest = ds.dataset.dest; render(); window.scrollTo({top: 0, behavior: 'smooth'}); return; }
  const rd = t.closest('#rads button'); if (rd) { CS.r = +rd.dataset.r; drawMap(true); return; }
  const pg = t.closest('#progs button');
  if (pg) {
    const k = pg.dataset.pg, all = CS.pg.size === ALLP.length;
    if (k === 'ALL') CS.pg = new Set(ALLP);
    else if (all) CS.pg = new Set([k]);
    else { CS.pg.has(k) ? CS.pg.delete(k) : CS.pg.add(k); if (!CS.pg.size) CS.pg = new Set(ALLP); }
    drawMap(); return;
  }
  if (t.closest('#bolt')) { bolt(); return; }
  if (t.closest('#swap')) { [CS.vivo, CS.dest] = [CS.dest, CS.vivo]; render(); if (CS.map && pointOf('vivo')) drawMap(true); return; }
  if (t.closest('#menuBtn')) { $('#dd').hidden = !$('#dd').hidden; return; }
  const act = t.closest('#dd [data-act]');
  if (act) {
    $('#dd').hidden = true; const a = act.dataset.act;
    if (a === 'csv') csv();
    else if (a === 'exp') download(`pintura_respaldo_${today()}.json`, JSON.stringify({app: 'pintura', base: BASE.v, fecha: new Date().toISOString(), ov: OV}, null, 1), 'application/json');
    else if (a === 'imp') $('#fileImp').click();
    else if (a === 'add') openEdit(null);
    else if (a === 'reset') { if (confirm('¿Volver a los datos originales? Esto borra los cambios de TODOS los que usan el link.')) { queue({reemplazar: {}}); render(); toast('Datos originales restaurados'); } }
    else if (a === 'quien') { const n = prompt('¿Tu nombre? (sale en el historial de cambios)', QUIEN || ''); if (n != null) { QUIEN = n.trim(); wr(K.quien, QUIEN); render(); toast('Listo, ' + (QUIEN || 'sin nombre')); } }
    else if (a === 'gh') { if (TOKEN) { if (confirm('¿Desconectar GitHub de este equipo? Podrás seguir mirando.')) { TOKEN = ''; AUTH = null; try { localStorage.removeItem(K.tok); } catch (e) { } render(); } } else conectar(); }
    else if (a === 'hist') window.open(HIST, '_blank', 'noopener');
    else if (a === 'sync') { BACK = 0; toast('Sincronizando…'); PEND.length && TOKEN ? flush() : pull(); }
    return;
  }
  if (!t.closest('#dd') ) $('#dd').hidden = true;
  if (!t.closest('.ac')) closeAc();
  if (t.id === 'ovl' || t.closest('#ecan')) { closeEdit(); return; }
  if (t.closest('#erst')) { const r = BY.get(EDIT); queue({rbd: EDIT, reset: true, nom: r ? r.nom : ''}); closeEdit(); render(); toast('Restaurado'); return; }
  if (t.closest('#edel')) { const k = EDIT, r = BY.get(k); if (confirm(`¿Eliminar ${r ? r.nom : k} de la lista?`)) { if (r && r._new) queue({rbd: k, reset: true, nom: r.nom}); else patch(k, {_del: true}, true); closeEdit(); render(); toast('Eliminado'); } return; }
});
$('#toastBtn').addEventListener('click', () => { const u = UNDO; UNDO = null; $('#toast').classList.remove('on'); if (u) u(); });
document.addEventListener('submit', e => { if (e.target.id === 'ef') { e.preventDefault(); saveEdit(e.target); } });
let deb = null;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'cq') { clearTimeout(deb); deb = setTimeout(() => { CF.q = t.value; render(); }, 120); }
  else if (t.id === 'lq') { clearTimeout(deb); deb = setTimeout(() => { LF.q = t.value; render(); }, 120); }
  else if (t.id === 'in-vivo' || t.id === 'in-dest') { const w = t.id.slice(3); if (CS[w] != null) { CS[w] = null; t.classList.remove('sel'); vCalculoLite(); } acRender(w); }
});
function vCalculoLite() { const keepV = $('#in-vivo').value, keepD = $('#in-dest').value; vCalculo(); $('#in-vivo').value = keepV; $('#in-dest').value = keepD; }
document.addEventListener('focusin', e => { if (e.target.id === 'in-vivo' || e.target.id === 'in-dest') { const w = e.target.id.slice(3); if (CS[w] != null) e.target.select(); acRender(w); } });
document.addEventListener('keydown', e => {
  const t = e.target; if (t.id !== 'in-vivo' && t.id !== 'in-dest') { if (e.key === 'Escape') { closeEdit(); $('#dd').hidden = true; } return; }
  const box = $('#acl-' + t.id.slice(3)), its = [...box.querySelectorAll('.aci')]; if (!its.length) return;
  let i = +box.dataset.sel || 0;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length; its.forEach((x, j) => x.classList.toggle('on', j === i)); box.dataset.sel = i; its[i].scrollIntoView({block: 'nearest'}); }
  else if (e.key === 'Enter') { e.preventDefault(); acPick(t.id.slice(3), its[i]); }
  else if (e.key === 'Escape') closeAc();
});
document.addEventListener('change', e => {
  const t = e.target, m = {cprog: [CF, 'prog'], casig: [CF, 'asig'], lprog: [LF, 'prog'], lcom: [LF, 'com'], ldep: [LF, 'dep'], lsup: [LF, 'sup'], lest: [LF, 'est']}[t.id];
  if (m) { m[0][m[1]] = t.value; render(); }
  if (t.id === 'fileImp' && t.files[0]) {
    t.files[0].text().then(tx => { const j = JSON.parse(tx); if (!j || typeof j.ov !== 'object') throw 0; if (!confirm('¿Reemplazar todos los cambios (de todos) por los del respaldo?')) return; queue({reemplazar: j.ov}); render(); toast('Respaldo cargado'); })
      .catch(() => toast('Ese archivo no es un respaldo válido')).finally(() => { t.value = ''; });
  }
});
window.addEventListener('storage', e => { if (e.key === K.sov || e.key === K.pend) { SOV = rd(K.sov, {}); PEND = rd(K.pend, []); rebuild(); render(); } });

go();
pull();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const had = !!navigator.serviceWorker.controller; let done = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done) { done = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
}
})();
