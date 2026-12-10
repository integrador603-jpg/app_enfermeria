'use strict';
{
const AREAS = window.AREAS;
const AR = Object.fromEntries(AREAS.map(a => [a.id, a]));
const QIDS = AREAS.flatMap(a => [1, 2, 3].map(n => a.id + '-' + n));
const S = { me: null, res: {}, cs: {}, cfg: {}, hoy: '', chatOn: false, prot: [], panel: null, chat: [], demo: false, busy: false, quiz: null };
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pd = s => { const [y, m, d] = String(s || '').split('-').map(Number); return y ? new Date(y, m - 1, d) : null; };
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addD = (s, n) => { const d = pd(s); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
const fdate = s => { const d = typeof s === 'string' ? pd(s) : s; return d ? d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : ''; };
const col = v => v == null ? 'var(--mut)' : v >= 80 ? 'var(--ok)' : v >= 60 ? 'var(--warn)' : 'var(--bad)';
const qTitle = q => S.cs[q]?.titulo || q;

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(j.error || 'Error de conexión'); e.status = r.status; throw e; }
  return j;
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 3200); }

/* ---------- ingreso / registro ---------- */
async function boot() {
  try { await loadMe(); shell(); route(); }
  catch (e) { if (e.status === 401) authView('in'); else $('#root').innerHTML = `<div class="auth"><div class="card"><b>No se pudo conectar.</b><p class="sm mut">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Reintentar</button></div></div>`; }
}
async function loadMe() {
  const j = await api('GET', '/api/yo');
  S.me = j.usuario; S.res = j.resultados; S.cfg = j.config; S.hoy = j.hoy; S.chatOn = j.chat;
  S.cs = Object.fromEntries(j.cuestionarios.map(c => [c.qid, c]));
  document.title = 'Inducción Enfermería · ' + S.cfg.nombre;
}
async function authView(mode) {
  let nombre = 'Maternidad Provincial'; try { nombre = (await api('GET', '/api/publico')).nombre; } catch {}
  const opts = AREAS.map(a => `<option value="${a.id}">${esc(a.n)}</option>`).join('');
  $('#root').innerHTML = `<div class="auth"><div class="card">
   <div class="brand" style="color:var(--pl)">${logo('#6b1d47', '#fff')}<div>${esc(nombre)}<small style="color:var(--mut)">Programa de inducción · Enfermería</small></div></div>
   <div class="seg"><button type="button" data-m="in" aria-pressed="${mode === 'in'}">Ingresar</button><button type="button" data-m="up" aria-pressed="${mode === 'up'}">Registrarme</button></div>
   ${mode === 'in' ? `<form id="af"><label for="lg">Número de legajo</label><input id="lg" name="legajo" required inputmode="numeric" autocomplete="username">
     <label for="pw">Contraseña</label><input id="pw" name="password" type="password" required autocomplete="current-password">
     <p class="err" id="ae"></p><button class="btn" style="width:100%">Ingresar</button>
     <p class="note">¿Te olvidaste la contraseña? Pedile a coordinación que la blanquee.</p></form>`
   : `<form id="af"><p class="sm mut" style="margin:0">Se hace una sola vez. Después ingresás con tu legajo y tu contraseña.</p>
     <label for="nm">Nombre y apellido</label><input id="nm" name="nombre" required autocomplete="name">
     <label for="lg">Número de legajo</label><input id="lg" name="legajo" required inputmode="numeric">
     <label for="ar">Área asignada</label><select id="ar" name="area">${opts}</select>
     <label for="tu">Turno</label><select id="tu" name="turno"><option>Mañana</option><option>Tarde</option><option>Noche</option><option>Rotativo</option></select>
     <label for="in">Fecha de ingreso</label><input id="in" name="ingreso" type="date" required value="${ymd(new Date())}">
     <label for="pw">Elegí una contraseña (mínimo 6 caracteres)</label><input id="pw" name="password" type="password" required minlength="6" autocomplete="new-password">
     <details style="margin-top:12px"><summary class="sm" style="cursor:pointer">Soy coordinación</summary><label for="cd">Código de coordinación</label><input id="cd" name="codigo" autocomplete="off"></details>
     <p class="err" id="ae"></p><button class="btn" style="width:100%">Crear mi cuenta</button></form>`}
  </div></div>`;
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => authView(b.dataset.m));
  $('#af').onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector('.btn'); btn.disabled = true; $('#ae').textContent = '';
    const b = Object.fromEntries(new FormData(e.target));
    try { await api('POST', mode === 'in' ? '/api/ingreso' : '/api/registro', b); await boot(); }
    catch (err) { $('#ae').textContent = err.message; btn.disabled = false; }
  };
}
function logo(bg, fg) { return `<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="${bg}" opacity=".9"/><path d="M18 27s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 26 16c0 6-8 11-8 11z" fill="${fg}"/><path d="M18 14v8M14 18h8" stroke="${bg}" stroke-width="2.4" stroke-linecap="round"/></svg>`; }

/* ---------- estructura ---------- */
const NAV = [['inicio', 'Inicio', 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z'], ['protocolos', 'Protocolos', 'M6 3h9l5 5v13H6zM14 3v6h6'], ['consultas', 'Consultas', 'M4 5h16v11H8l-4 4z'], ['carpeta', 'Carpeta', 'M3 6h7l2 2h9v11H3z'], ['evaluaciones', 'Evaluaciones', 'M9 11l2 2 4-4M5 4h14v16H5z'], ['panel', 'Panel', 'M4 20V10M10 20V4M16 20v-7M22 20H2']];
const isCoord = () => S.me?.rol === 'coordinacion';
function shell() {
  $('#root').innerHTML = `<header class="top"><div class="wrap"><div class="brand">${logo('rgba(255,255,255,.16)', '#fff')}<div><span>${esc(S.cfg.nombre)}</span><small>Programa de inducción · Enfermería</small></div></div><nav class="tabs" id="tabs"></nav></div></header><main id="app"></main><nav class="tabbar" id="tabbar"></nav>`;
  if (S.me.debe_cambiar) setTimeout(cambiarClave, 300);
}
function drawNav(cur) {
  const items = NAV.filter(n => n[0] !== 'panel' || isCoord());
  $('#tabs').innerHTML = items.map(n => `<a href="#${n[0]}" ${cur === n[0] ? 'aria-current="page"' : ''}>${n[1]}</a>`).join('') + `<a href="#cuenta" ${cur === 'cuenta' ? 'aria-current="page"' : ''}>Mi cuenta</a>`;
  $('#tabbar').innerHTML = items.map(n => `<a href="#${n[0]}" ${cur === n[0] ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${n[2]}"/></svg>${n[1]}</a>`).join('');
}
function route() {
  if (!S.me) return;
  const h = (location.hash || '#inicio').slice(1);
  let v = h, area = null;
  if (h.startsWith('area-') && AR[h.slice(5)]) { v = 'area'; area = h.slice(5); }
  if (h.startsWith('quiz-') && S.cs[h.slice(5)]) { v = 'quiz'; S.quiz = h.slice(5); }
  const views = { inicio: vInicio, area: () => vArea(area), protocolos: vProtocolos, carpeta: vCarpeta, consultas: vConsultas, evaluaciones: vEvaluaciones, quiz: vQuiz, panel: vPanel, cuenta: vCuenta };
  if (!views[v] || (v === 'panel' && !isCoord())) v = 'inicio';
  drawNav({ area: 'inicio', quiz: 'evaluaciones' }[v] || v);
  views[v](); scrollTo(0, 0);
}
addEventListener('hashchange', route);
const main = html => { $('#app').innerHTML = html; };

/* ---------- avance ---------- */
const rondaFecha = (u, n) => addD(u.ingreso, (n - 1) * 10);
function estado(u, res, hoy) {
  let avail = 0, done = 0, sum = 0, tot = 0, pend = 0;
  QIDS.forEach(q => { const n = +q.split('-')[1]; const open = rondaFecha(u, n) <= hoy; if (open) avail++; const r = res[q]; if (r) { done++; sum += r.p; tot += r.t; } else if (open) pend++; });
  const next = [1, 2, 3].map(n => rondaFecha(u, n)).find(d => d > hoy);
  return { avail, done, pend, avg: tot ? sum / tot * 100 : null, next };
}

/* ---------- inicio ---------- */
function vInicio() {
  const st = estado(S.me, S.res, S.hoy);
  main(`<div class="wrap" style="padding-block:28px 32px">
   <h1>Hola, ${esc(S.me.nombre.split(' ')[0])}</h1>
   <p class="mut" style="max-width:62ch;margin:0">Elegí un área para conocer cómo está organizada, qué protocolos la rigen y qué evaluaciones te esperan.</p>
   <div class="dir">${AREAS.map(a => `<a class="sign" style="--c:${a.c}" href="#area-${a.id}"><b>${a.k}</b><div><strong>${esc(a.n)}</strong><span>${esc(a.sub)}</span></div><i aria-hidden="true">→</i></a>`).join('')}</div>
   <div class="grid2" style="margin:22px 0">
    <div class="card"><h3 style="color:var(--pl)">Misión</h3><p style="margin:0">${esc(S.cfg.mision)}</p></div>
    <div class="card"><h3 style="color:var(--pl)">Visión</h3><p style="margin:0">${esc(S.cfg.vision)}</p></div></div>
   ${isCoord() ? '<button class="btn sec sm" id="mvBtn">Editar institución, misión y visión</button>' : ''}
   <div class="card" style="margin-top:16px"><h3>Tu recorrido</h3><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
    <div style="font:800 34px Outfit">${st.done}/15</div>
    <div class="sm mut" style="flex:1 1 200px">cuestionarios realizados · ${st.pend ? `<b style="color:var(--warn)">${st.pend} pendiente${st.pend > 1 ? 's' : ''}</b>` : 'al día'}${st.next ? ` · próxima ronda el ${fdate(st.next)}` : ''}</div>
    <a class="btn" href="#evaluaciones">Ir a evaluaciones</a></div>
    <p class="note" style="margin-bottom:0">Cada 10 días se habilita una ronda con un cuestionario por área: 3 rondas, 15 cuestionarios.</p></div></div>`);
  const mb = $('#mvBtn'); if (mb) mb.onclick = editConfig;
}

/* ---------- áreas ---------- */
async function loadProt() { try { S.prot = await api('GET', '/api/protocolos'); } catch (e) { toast(e.message); } }
function vArea(id) {
  const a = AR[id];
  main(`<div class="ahead" style="--c:${a.c}"><div class="wrap"><a href="#inicio" class="sm">← Áreas</a><h1 style="margin-top:8px">${esc(a.n)}</h1><p style="margin:0;max-width:62ch;opacity:.95">${esc(a.desc)}</p>${a.stats.length ? `<div class="stat">${a.stats.map(s => `<div>${esc(s[0])}<small>${esc(s[1])}</small></div>`).join('')}</div>` : ''}</div></div>
   <div class="wrap" style="padding-block:18px 32px;--c:${a.c}"><h2>Sectores</h2><div class="secs">${a.secs.map(s => `<div class="card sector"><h3>${esc(s[0])}</h3><p class="sm mut" style="margin:0">${esc(s[1])}</p></div>`).join('')}</div>
   <h2>Protocolos del área</h2><div class="plist" id="aProt"><p class="mut sm">Cargando…</p></div>
   <h2 style="margin-top:24px">Cuestionarios del área</h2><div class="qgrid">${[1, 2, 3].map(n => qCard(a.id + '-' + n)).join('')}</div>
   <p style="margin-top:20px"><a class="btn sec" href="#consultas" id="askA">Consultar una duda sobre ${esc(a.n)}</a></p></div>`);
  $('#askA').onclick = () => { S.chatArea = a.id; };
  loadProt().then(() => { const el = $('#aProt'); if (el) { el.innerHTML = protRows(S.prot.filter(p => p.area === a.id || p.area === 'general'), false); bindDel(el); } });
}

/* ---------- protocolos y carpeta ---------- */
function protRows(list, showArea) {
  if (!list.length) return `<div class="card mut sm">Todavía no hay archivos cargados${isCoord() ? '. Coordinación los carga desde Protocolos o Carpeta.' : '.'}</div>`;
  const semana = Date.now() - 7 * 864e5;
  return list.map(p => {
    const ext = p.archivo_nombre ? (p.archivo_nombre.split('.').pop() || '').slice(0, 4).toUpperCase() : (p.enlace ? 'LINK' : 'TXT');
    const href = p.archivo_nombre ? '/api/archivo/' + p.id : (p.enlace && /^https:\/\//.test(p.enlace) ? p.enlace : '');
    const A = AR[p.area];
    return `<div class="card prow"><div class="ico">${esc(ext)}</div><div><b>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener" style="color:inherit">${esc(p.titulo)}</a>` : esc(p.titulo)}</b>
     <div class="sm mut">${p.creado > semana ? '<span class="tag" style="background:var(--ac);color:#fff">Nuevo</span> ' : ''}${showArea ? (A ? `<span class="tag" style="background:${A.c};color:#fff">${esc(A.n)}</span> ` : '<span class="tag">General</span> ') : ''}${esc(p.descripcion || '')}</div>
     <div class="note">${p.version ? 'Versión ' + esc(p.version) + ' · ' : ''}${esc(fdate(new Date(p.creado)))}${p.novedad ? ' · novedad' : ''}${p.resumen ? ' · con puntos clave para el chat' : ''}</div></div>
     ${isCoord() ? `<button class="btn sec sm" data-del="${p.id}">Quitar</button>` : ''}</div>`;
  }).join('');
}
function bindDel(root) {
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = () => confirmBox('¿Quitar este archivo de la app?', 'Quitar', async () => {
    try { await api('DELETE', '/api/protocolos/' + b.dataset.del); toast('Quitado'); route(); } catch (e) { toast(e.message); }
  }));
}
function uploadForm(novedad) {
  if (!isCoord()) return '';
  return `<details class="card" style="margin-bottom:14px"><summary style="cursor:pointer;font-weight:700;min-height:28px">+ ${novedad ? 'Agregar a la carpeta' : 'Cargar protocolo'}</summary>
   <form id="upf"><label>Título</label><input name="titulo" required placeholder="Ej.: Hemorragia posparto – código rojo">
   <label>Área</label><select name="area">${AREAS.map(a => `<option value="${a.id}">${esc(a.n)}</option>`).join('')}<option value="general">General / todas las áreas</option></select>
   <label>Descripción breve</label><input name="descripcion" placeholder="Para qué sirve, a quién aplica">
   <label>Versión</label><input name="version" placeholder="Ej.: 2.0 – dic 2026">
   <label>Puntos clave (los usa el chat de consultas para responder)</label><textarea name="resumen" rows="5" placeholder="Pegá aquí los pasos o indicaciones principales del protocolo"></textarea>
   <label>Archivo (PDF, Word, imagen; máximo 15 MB)</label><input type="file" name="archivo" accept=".pdf,.doc,.docx,.txt,.xls,.xlsx,.ppt,.pptx,image/*">
   <label>…o enlace (por ejemplo, de Google Drive)</label><input name="enlace" type="url" placeholder="https://">
   <div style="margin-top:12px;display:flex;gap:8px;align-items:center"><button class="btn">Guardar</button><span class="sm mut" id="ust"></span></div></form></details>`;
}
function bindUpload(novedad) {
  const f = $('#upf'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const st = $('#ust'); const btn = f.querySelector('.btn'); const fd = new FormData(f); const file = fd.get('archivo');
    const b = { titulo: fd.get('titulo'), area: fd.get('area'), descripcion: fd.get('descripcion'), version: fd.get('version'), resumen: fd.get('resumen'), enlace: fd.get('enlace'), novedad };
    if (file && file.size) {
      if (file.size > 15 * 1024 * 1024) { st.textContent = 'El archivo supera los 15 MB.'; return; }
      st.textContent = 'Leyendo archivo…';
      b.archivo = { nombre: file.name, tipo: file.type, base64: await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = ko; r.readAsDataURL(file); }) };
    }
    btn.disabled = true; st.textContent = 'Guardando…';
    try { await api('POST', '/api/protocolos', b); toast('Guardado'); route(); } catch (err) { st.textContent = err.message; btn.disabled = false; }
  };
}
async function vProtocolos() {
  main(`<div class="wrap" style="padding-block:26px 32px"><h2>Protocolos institucionales</h2><p class="mut">La biblioteca oficial, ordenada por área. Tocá un protocolo para abrirlo.</p>
   <div class="filters"><input id="pq" placeholder="Buscar protocolo…" style="flex:2 1 220px"><select id="pa"><option value="">Todas las áreas</option>${AREAS.map(a => `<option value="${a.id}">${esc(a.n)}</option>`).join('')}<option value="general">General</option></select></div>
   ${uploadForm(false)}<div id="pList" class="plist"><p class="mut sm">Cargando…</p></div></div>`);
  bindUpload(false); await loadProt();
  const draw = () => {
    const q = $('#pq').value.toLowerCase(), a = $('#pa').value; const order = Object.fromEntries(AREAS.map((x, i) => [x.id, i]));
    const l = S.prot.filter(p => (!a || p.area === a) && (!q || (p.titulo + ' ' + (p.descripcion || '')).toLowerCase().includes(q))).sort((x, y) => (order[x.area] ?? 9) - (order[y.area] ?? 9) || x.titulo.localeCompare(y.titulo));
    $('#pList').innerHTML = protRows(l, true); bindDel($('#pList'));
  };
  $('#pq').oninput = draw; $('#pa').onchange = draw; draw();
}
async function vCarpeta() {
  main(`<div class="wrap" style="padding-block:26px 32px"><h2>Carpeta de novedades</h2><p class="mut">Protocolos nuevos, actualizaciones, circulares y archivos recientes. Lo último aparece primero.</p>${uploadForm(true)}<div id="kList" class="plist"><p class="mut sm">Cargando…</p></div></div>`);
  bindUpload(true); await loadProt();
  $('#kList').innerHTML = protRows(S.prot.slice(0, 60), true); bindDel($('#kList'));
}

/* ---------- consultas ---------- */
const SUG = ['¿Qué hago si una paciente en camas frías empeora?', '¿Cada cuánto controlo a una puérpera en recuperación?', '¿Qué cuidados lleva un recién nacido en luminoterapia?', '¿Cómo es el circuito de ingreso a UTI?'];
function vConsultas() {
  main(`<div class="wrap" style="padding-block:26px 16px"><h2>Consultas</h2>
   <p class="mut sm" style="margin:0">Dudas puntuales sobre circuitos, áreas y protocolos. Las respuestas se basan en los protocolos cargados; ante una urgencia, avisá a tu supervisora o al médico de guardia. No escribas nombres ni datos de pacientes. Tus consultas quedan registradas para el equipo de coordinación.</p>
   <div class="filters"><label for="ca" style="margin:0">Área</label><select id="ca"><option value="">General</option>${AREAS.map(a => `<option value="${a.id}">${esc(a.n)}</option>`).join('')}</select>${S.chat.length ? '<button class="btn sec sm" id="newc">Nueva consulta</button>' : ''}</div>
   <div class="chat" id="chat"></div><div class="chips" id="chips"></div>
   <form class="composer" id="cf"><input id="ci" placeholder="Escribí tu consulta…" autocomplete="off" aria-label="Tu consulta"><button class="btn">Enviar</button></form></div>`);
  if (S.chatArea) { $('#ca').value = S.chatArea; S.chatArea = null; }
  const nc = $('#newc'); if (nc) nc.onclick = () => { S.chat = []; vConsultas(); };
  drawChat();
  if (!S.chat.length) { $('#chips').innerHTML = SUG.map(t => `<button class="chip" type="button">${esc(t)}</button>`).join(''); $('#chips').querySelectorAll('.chip').forEach(b => b.onclick = () => { $('#ci').value = b.textContent; $('#cf').requestSubmit(); }); }
  $('#cf').onsubmit = async e => {
    e.preventDefault(); const t = $('#ci').value.trim(); if (!t || S.busy) return;
    $('#ci').value = ''; $('#chips').innerHTML = ''; S.chat.push({ role: 'user', content: t }); drawChat();
    const out = document.createElement('div'); out.className = 'msg a'; out.textContent = 'Pensando…'; $('#chat').appendChild(out); out.scrollIntoView({ block: 'end' });
    S.busy = true;
    try { const j = await api('POST', '/api/chat', { area: $('#ca').value, mensajes: S.chat }); out.textContent = j.texto; S.chat.push({ role: 'assistant', content: j.texto }); }
    catch (err) { out.textContent = err.message; S.chat.pop(); }
    S.busy = false; out.scrollIntoView({ block: 'end' });
  };
}
function drawChat() {
  const c = $('#chat'); c.innerHTML = '';
  if (!S.chat.length) { const d = document.createElement('div'); d.className = 'msg a'; d.textContent = 'Hola. Soy el asistente del programa de inducción. Preguntame sobre las áreas, los circuitos o los protocolos cargados. No reemplazo la indicación médica ni a tu supervisora.'; c.appendChild(d); }
  for (const m of S.chat) { const d = document.createElement('div'); d.className = 'msg ' + (m.role === 'user' ? 'u' : 'a'); d.textContent = m.content; c.appendChild(d); }
}

/* ---------- evaluaciones ---------- */
function qCard(q) {
  const [a, n] = q.split('-'); const A = AR[a]; const r = S.res[q]; const open = rondaFecha(S.me, +n); const can = open <= S.hoy;
  return `<div class="qc" style="--c:${A.c}"><div class="note">Ronda ${n} · ${esc(A.n)}</div><b>${esc(qTitle(q))}</b>
   ${r ? `<div class="big" style="color:${col(r.p / r.t * 100)}">${r.p}/${r.t}</div><a class="btn sec sm" href="#quiz-${q}">Ver respuestas</a>`
    : can ? `<div class="sm mut">${S.cs[q]?.n || ''} preguntas</div><a class="btn sm" href="#quiz-${q}" style="margin-top:auto">Comenzar</a>`
    : `<div class="sm mut" style="margin-top:auto">Se habilita el ${fdate(open)}</div>${isCoord() ? `<a class="sm" href="#quiz-${q}">Ver preguntas</a>` : ''}`}</div>`;
}
function vEvaluaciones() {
  const st = estado(S.me, S.res, S.hoy);
  main(`<div class="wrap" style="padding-block:26px 32px"><h2>Evaluaciones</h2>
   <p class="mut" style="margin:0">Ingreso: ${esc(fdate(S.me.ingreso))} · ${st.done} de 15 realizados${st.avg != null ? ` · promedio <b style="color:${col(st.avg)}">${Math.round(st.avg)}%</b>` : ''}</p>
   <div style="display:grid;gap:22px;margin:16px 0">${[1, 2, 3].map(n => `<div><h3>Ronda ${n} <span class="sm mut" style="font-weight:500">· ${rondaFecha(S.me, n) <= S.hoy ? 'habilitada desde' : 'se habilita el'} ${esc(fdate(rondaFecha(S.me, n)))}</span></h3><div class="qgrid">${AREAS.map(a => qCard(a.id + '-' + n)).join('')}</div></div>`).join('')}</div></div>`);
}
async function vQuiz() {
  const q = S.quiz, [a, n] = q.split('-'), A = AR[a];
  main(`<div class="wrap" style="padding-block:26px 32px"><a href="#evaluaciones" class="sm">← Todos los cuestionarios</a><h2 style="margin-top:10px;color:${A.c}">${esc(A.n)} · ${esc(qTitle(q))}</h2><div id="qz"><p class="mut sm">Cargando…</p></div></div>`);
  let c; try { c = await api('GET', '/api/cuestionario/' + q); } catch (e) { $('#qz').innerHTML = `<div class="card">${esc(e.message)}</div>`; return; }
  const draw = c => {
    const res = c.resultado; const showAns = res || isCoord();
    $('#qz').innerHTML = `<form>${c.items.map((it, i) => `<fieldset style="border:0;padding:0;margin:18px 0"><legend style="font-weight:700">${i + 1}. ${esc(it.texto)}</legend>${it.opciones.map((o, j) => {
      const ch = res ? res.r[i] === j : false; const cls = showAns && it.correcta != null ? (j === it.correcta ? 'ok' : ch ? 'no' : '') : '';
      return `<label class="op ${cls}"><input type="radio" name="q${i}" value="${j}" ${ch ? 'checked' : ''} ${showAns ? 'disabled' : ''} required><span>${esc(o)}</span></label>`;
    }).join('')}${showAns && it.explicacion ? `<p class="exp">${esc(it.explicacion)}</p>` : ''}</fieldset>`).join('')}
     ${res ? `<div class="card"><b>Resultado: ${res.p}/${res.t}</b> · realizado el ${esc(fdate(res.f))}</div>` : isCoord() ? '<p class="note">Vista de coordinación: las respuestas correctas están marcadas en verde.</p>' : '<button class="btn">Enviar respuestas</button> <span class="sm mut" id="qst"></span><p class="note">Tenés un solo intento por cuestionario.</p>'}</form>`;
    const f = $('#qz form'); f.onsubmit = async e => {
      e.preventDefault(); const fd = new FormData(f); const r = c.items.map((_, i) => Number(fd.get('q' + i)));
      f.querySelector('.btn').disabled = true; $('#qst').textContent = 'Enviando…';
      try { const j = await api('POST', '/api/cuestionario/' + q, { respuestas: r }); S.res[q] = j.resultado; draw(j); scrollTo(0, 0); toast(`Resultado: ${j.resultado.p}/${j.resultado.t}`); }
      catch (err) { $('#qst').textContent = err.message; f.querySelector('.btn').disabled = false; }
    };
  };
  draw(c);
}

/* ---------- mi cuenta ---------- */
function vCuenta() {
  main(`<div class="wrap" style="padding-block:26px 32px;max-width:640px"><h2>Mi cuenta</h2><div class="card">
   <form id="pf"><label>Nombre y apellido</label><input name="nombre" value="${esc(S.me.nombre)}" required>
   <label>Legajo</label><input value="${esc(S.me.legajo)}" disabled>
   <label>Área asignada</label><select name="area">${AREAS.map(a => `<option value="${a.id}" ${S.me.area === a.id ? 'selected' : ''}>${esc(a.n)}</option>`).join('')}</select>
   <label>Turno</label><select name="turno">${['Mañana', 'Tarde', 'Noche', 'Rotativo'].map(t => `<option ${S.me.turno === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
   <p class="note">Fecha de ingreso: ${esc(fdate(S.me.ingreso))}. Si es incorrecta, pedile a coordinación que la corrija.</p>
   <button class="btn">Guardar</button></form></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px"><button class="btn sec" id="cc">Cambiar contraseña</button><button class="btn sec" id="out">Cerrar sesión</button></div></div>`);
  $('#pf').onsubmit = async e => { e.preventDefault(); try { await api('PUT', '/api/perfil', Object.fromEntries(new FormData(e.target))); await loadMe(); toast('Guardado'); } catch (err) { toast(err.message); } };
  $('#cc').onclick = cambiarClave;
  $('#out').onclick = async () => { await api('POST', '/api/salir').catch(() => {}); S.me = null; location.hash = ''; authView('in'); };
}
function cambiarClave() {
  const forced = S.me.debe_cambiar;
  modal(`<h3>${forced ? 'Elegí una contraseña nueva' : 'Cambiar contraseña'}</h3>${forced ? '<p class="sm mut">Ingresaste con una contraseña temporal. Elegí una propia para seguir.</p>' : ''}
   <form>${forced ? '' : '<label>Contraseña actual</label><input name="actual" type="password" required autocomplete="current-password">'}
   <label>Contraseña nueva (mínimo 6 caracteres)</label><input name="nueva" type="password" minlength="6" required autocomplete="new-password">
   <p class="err" data-st></p><div style="display:flex;gap:8px"><button class="btn">Guardar</button>${forced ? '' : '<button type="button" class="btn sec" data-x>Cancelar</button>'}</div></form>`,
  async fd => { await api('POST', '/api/cambiar-clave', Object.fromEntries(fd)); S.me.debe_cambiar = false; toast('Contraseña actualizada'); });
}

/* ---------- modales ---------- */
function modal(html, onSubmit) {
  $('#mbody').innerHTML = html; $('#modal').hidden = false;
  $('#mbody').querySelectorAll('[data-x]').forEach(b => b.onclick = () => $('#modal').hidden = true);
  const f = $('#mbody form');
  if (f) f.onsubmit = async e => { e.preventDefault(); const st = f.querySelector('[data-st]'); if (st) st.textContent = 'Guardando…'; try { await onSubmit(new FormData(f), f); $('#modal').hidden = true; } catch (err) { if (st) st.textContent = err.message; } };
  const i = $('#mbody input:not([disabled]),#mbody textarea'); if (i) i.focus();
}
function confirmBox(t, ok, fn) { modal(`<p style="margin-top:0"><b>${esc(t)}</b></p><div style="display:flex;gap:8px"><button class="btn" id="okc">${esc(ok)}</button><button class="btn sec" data-x>Cancelar</button></div>`); $('#okc').onclick = () => { $('#modal').hidden = true; fn(); }; }
function editConfig() {
  modal(`<h3>Institución</h3><form><label>Nombre</label><input name="nombre" value="${esc(S.cfg.nombre)}"><label>Misión</label><textarea name="mision" rows="5">${esc(S.cfg.mision)}</textarea><label>Visión</label><textarea name="vision" rows="5">${esc(S.cfg.vision)}</textarea>
   <label>Código de coordinación</label><input name="codigo" value="${esc(S.cfg.codigo || '')}" autocomplete="off"><p class="note">Quien se registre con este código entra como coordinación. Cambialo y compartilo solo con coordinación.</p>
   <p class="err" data-st></p><div style="display:flex;gap:8px"><button class="btn">Guardar</button><button type="button" class="btn sec" data-x>Cancelar</button></div></form>`,
  async fd => { await api('PUT', '/api/config', Object.fromEntries(fd)); await loadMe(); shell(); route(); toast('Guardado'); });
}

/* ---------- panel de coordinación ---------- */
function demo() {
  const names = ['Ana Gómez', 'Lucía Ferreyra', 'Carla Díaz', 'Marcos Sosa', 'Paula Ríos', 'Julieta Ruiz', 'Sofía Herrera', 'Diego Paz']; let s = 7; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const cs = S.panel.cuestionarios; const Q = Object.fromEntries(cs.map(c => [c.qid, c.items]));
  return names.map((n, i) => {
    const u = { id: -i - 1, nombre: n, legajo: String(4100 + i), area: AREAS[i % 5].id, turno: ['Mañana', 'Tarde', 'Noche', 'Rotativo'][i % 4], ingreso: addD(S.hoy, -[28, 25, 22, 18, 14, 9, 5, 2][i]), rol: 'agente', activo: true, resultados: {} };
    QIDS.forEach(q => { const rn = +q.split('-')[1]; if (rondaFecha(u, rn) <= S.hoy && rnd() > (i === 3 ? .55 : .18) && Q[q]) { const sk = i === 3 ? .45 : .6 + rnd() * .35; const rr = Q[q].map(it => rnd() < sk ? it.correcta : (it.correcta + 1) % it.opciones.length); u.resultados[q] = { p: rr.filter((x, k) => x === Q[q][k].correcta).length, t: Q[q].length, f: rondaFecha(u, rn), r: rr }; } });
    return u;
  });
}
async function vPanel() {
  main(`<div class="wrap" style="padding-block:26px 40px" id="pn"><p class="mut">Cargando panel…</p></div>`);
  try { S.panel = await api('GET', '/api/panel'); } catch (e) { $('#pn').innerHTML = `<div class="card">${esc(e.message)}</div>`; return; }
  S.f = S.f || { area: '', turno: '', bajas: false }; drawPanel();
}
function drawPanel() {
  const P = S.panel, hoy = P.hoy, F = S.f;
  const all = S.demo ? demo() : P.usuarios.filter(u => u.rol === 'agente');
  const ag = all.filter(u => (F.bajas || u.activo) && (!F.area || u.area === F.area) && (!F.turno || u.turno === F.turno));
  const activos = ag.filter(u => u.activo);
  const Q = Object.fromEntries(P.cuestionarios.map(c => [c.qid, c.items]));
  const rows = ag.map(u => ({ u, s: estado(u, u.resultados, hoy) })).sort((a, b) => (a.s.avg ?? 101) - (b.s.avg ?? 101));
  const ra = rows.filter(r => r.u.activo);
  const avail = ra.reduce((t, r) => t + r.s.avail, 0), doneAv = ra.reduce((t, r) => t + (r.s.avail - r.s.pend), 0);
  let sum = 0, tot = 0; const byA = {}, byR = { 1: [0, 0], 2: [0, 0], 3: [0, 0] }, qs = {};
  activos.forEach(u => Object.entries(u.resultados || {}).forEach(([q, r]) => { const [a, n] = q.split('-'); sum += r.p; tot += r.t; (byA[a] = byA[a] || [0, 0]); byA[a][0] += r.p; byA[a][1] += r.t; byR[n][0] += r.p; byR[n][1] += r.t; (r.r || []).forEach((x, i) => { if (!Q[q] || !Q[q][i]) return; const k = q + '|' + i; qs[k] = qs[k] || [0, 0]; qs[k][1]++; if (x === Q[q][i].correcta) qs[k][0]++; }); }));
  const risk = ra.filter(r => r.s.avg != null && r.s.avg < 70).length, pend = ra.filter(r => r.s.pend > 0).length;
  const avg = tot ? Math.round(sum / tot * 100) : null, cump = avail ? Math.round(doneAv / avail * 100) : null;
  const hard = Object.entries(qs).filter(([, v]) => v[1] >= 2).map(([k, v]) => ({ k, v: v[0] / v[1] * 100, n: v[1] })).sort((a, b) => a.v - b.v).slice(0, 5);
  const cell = (u, q) => { const r = u.resultados?.[q]; const n = +q.split('-')[1]; if (r) { const v = r.p / r.t * 100; return `<td class="c" style="background:${col(v)};color:#fff" title="${esc(qTitle(q))}: ${r.p}/${r.t}">${r.p}/${r.t}</td>`; } return rondaFecha(u, n) <= hoy ? '<td class="c" style="border:2px dashed var(--warn)" title="Pendiente"></td>' : '<td class="c" style="background:var(--line);opacity:.5" title="Aún no habilitado"></td>'; };
  const stOf = (u, s) => !u.activo ? ['Dado de baja', 'var(--mut)'] : s.avg != null && s.avg < 70 ? ['En riesgo', 'var(--bad)'] : s.pend ? ['Con pendientes', 'var(--warn)'] : ['Al día', 'var(--ok)'];
  const coords = P.usuarios.filter(u => u.rol === 'coordinacion');
  $('#pn').innerHTML = `<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-end"><div><h2 style="margin:0">Seguimiento de ingresantes</h2><p class="mut sm" style="margin:4px 0 0">${S.demo ? '<b style="color:var(--warn)">Datos de ejemplo</b>: así se verá el panel con agentes reales.' : 'Avance y resultados de los cuestionarios.'}</p></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" id="share">Compartir app</button><button class="btn sec sm" id="dm">${S.demo ? 'Ver datos reales' : 'Ver con datos de ejemplo'}</button>${rows.length ? '<button class="btn sec sm" id="csv">Descargar CSV</button>' : ''}<button class="btn sec sm" id="cfgb">Institución y código</button></div></div>
   <div class="filters"><select id="fa"><option value="">Todas las áreas</option>${AREAS.map(a => `<option value="${a.id}" ${F.area === a.id ? 'selected' : ''}>${esc(a.n)}</option>`).join('')}</select>
    <select id="ft"><option value="">Todos los turnos</option>${['Mañana', 'Tarde', 'Noche', 'Rotativo'].map(t => `<option ${F.turno === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <label class="sm" style="display:flex;gap:6px;align-items:center;margin:0;font-weight:500"><input type="checkbox" id="fb" ${F.bajas ? 'checked' : ''} style="width:20px;min-height:20px"> Mostrar dados de baja</label></div>
   ${!rows.length ? `<div class="card">Todavía no hay agentes${F.area || F.turno ? ' con estos filtros' : ' registradas. Compartí la app con el botón "Compartir app"'}.</div>` : `
   <div class="kpis">
    <div class="card kpi"><div class="v">${activos.length}</div><div class="l">agentes activas</div></div>
    <div class="card kpi"><div class="v" style="color:${col(cump)}">${cump ?? '–'}%</div><div class="l">cumplimiento (${doneAv} de ${avail} habilitados)</div></div>
    <div class="card kpi"><div class="v" style="color:${col(avg)}">${avg ?? '–'}%</div><div class="l">promedio de respuestas correctas</div></div>
    <div class="card kpi"><div class="v" style="color:${risk ? 'var(--bad)' : 'var(--ok)'}">${risk}</div><div class="l">con promedio menor a 70% · ${pend} con pendientes</div></div></div>
   <div class="card"><h3>Grilla de evaluaciones</h3><p class="sm mut" style="margin-top:0">Una fila por agente, una columna por cuestionario (área × ronda). De menor a mayor promedio.</p>
    <div class="scroll"><table class="hm"><thead><tr><th></th>${AREAS.map(a => `<th class="ar" colspan="3" style="color:${a.c}">${esc(a.k === '1' || a.k === '2' ? 'Int. ' + a.k : a.n)}</th>`).join('')}<th class="ar">Prom.</th></tr><tr><th></th>${AREAS.map(() => [1, 2, 3].map(n => `<th class="ar mut">R${n}</th>`).join('')).join('')}<th></th></tr></thead>
    <tbody>${rows.map(({ u, s }) => `<tr style="${u.activo ? '' : 'opacity:.5'}"><td style="padding-right:10px;white-space:nowrap;font-size:13px"><b>${esc(u.nombre)}</b><div class="note">${esc(AR[u.area]?.n || '')}</div></td>${QIDS.map(q => cell(u, q)).join('')}<td class="n" style="padding-left:8px;font-weight:700;color:${col(s.avg)}">${s.avg != null ? Math.round(s.avg) + '%' : '–'}</td></tr>`).join('')}</tbody></table></div>
    <div class="legend"><span><i style="background:var(--ok)"></i>80% o más</span><span><i style="background:var(--warn)"></i>60–79%</span><span><i style="background:var(--bad)"></i>menos de 60%</span><span><i style="border:2px dashed var(--warn)"></i>pendiente</span><span><i style="background:var(--line)"></i>no habilitado</span></div></div>
   <div class="grid2" style="margin-top:16px"><div class="card"><h3>Promedio por área</h3><div class="bars">${AREAS.map(a => { const v = byA[a.id] ? byA[a.id][0] / byA[a.id][1] * 100 : null; return `<div class="bar"><span>${esc(a.n)}</span><div class="t"><i style="width:${v ?? 0}%;background:${a.c}"></i></div><span style="text-align:right">${v != null ? Math.round(v) + '%' : '–'}</span></div>`; }).join('')}</div>
    <h3 style="margin-top:18px">Promedio por ronda</h3><div class="bars">${[1, 2, 3].map(n => { const v = byR[n][1] ? byR[n][0] / byR[n][1] * 100 : null; return `<div class="bar"><span>Ronda ${n} (día ${(n - 1) * 10})</span><div class="t"><i style="width:${v ?? 0}%;background:var(--pl)"></i></div><span style="text-align:right">${v != null ? Math.round(v) + '%' : '–'}</span></div>`; }).join('')}</div></div>
    <div class="card"><h3>Preguntas con más errores</h3><p class="sm mut" style="margin-top:0">Señalan qué protocolos conviene reforzar.</p>${hard.length ? `<ol style="padding-left:20px;margin:0">${hard.map(h => { const [q, i] = h.k.split('|'); const [a] = q.split('-'); return `<li style="margin-bottom:10px"><span class="sm">${esc(Q[q][+i].texto)}</span><div class="note"><span style="color:${AR[a].c};font-weight:700">${esc(AR[a].n)}</span> · ${Math.round(h.v)}% de aciertos (${h.n} respuestas)</div></li>`; }).join('')}</ol>` : '<p class="sm mut">Se necesitan más respuestas.</p>'}</div></div>
   <div class="card" style="margin-top:16px"><h3>Agentes</h3><table class="stack"><thead><tr><th>Agente</th><th>Legajo</th><th>Área · turno</th><th>Ingreso</th><th>Realizados</th><th>Pendientes</th><th>Promedio</th><th>Estado</th><th></th></tr></thead>
    <tbody>${rows.map(({ u, s }) => { const st = stOf(u, s); return `<tr><td><b>${esc(u.nombre)}</b></td><td>${esc(u.legajo)}</td><td>${esc(AR[u.area]?.n || '')} · ${esc(u.turno || '')}</td><td class="n">${esc(fdate(u.ingreso))}</td><td class="n">${s.done}/15</td><td class="n">${s.pend}</td><td class="n" style="color:${col(s.avg)};font-weight:700">${s.avg != null ? Math.round(s.avg) + '%' : '–'}</td><td><span style="color:${st[1]};font-weight:700;font-size:13px;white-space:nowrap">● ${st[0]}</span></td><td>${S.demo ? '' : `<button class="btn sec sm" data-u="${u.id}">Gestionar</button>`}</td></tr>`; }).join('')}</tbody></table></div>`}
   <div class="card" style="margin-top:16px"><h3>Banco de preguntas</h3><p class="sm mut" style="margin-top:0">Editá las preguntas de cada cuestionario. Los cambios aplican a quienes todavía no lo rindieron.</p>
    <div class="filters"><select id="qsel">${QIDS.map(q => `<option value="${q}">${esc(AR[q.split('-')[0]].n)} · Ronda ${q.split('-')[1]} · ${esc(qTitle(q))}</option>`).join('')}</select><button class="btn sm" id="qed">Editar</button></div></div>
   <div class="card" style="margin-top:16px"><h3>Equipo de coordinación</h3>${coords.map(u => `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(u.nombre)} <span class="note">· legajo ${esc(u.legajo)}</span></span>${u.id !== S.me.id ? `<button class="btn sec sm" data-u="${u.id}">Gestionar</button>` : '<span class="note">vos</span>'}</div>`).join('')}</div>
   <div class="card" style="margin-top:16px"><h3>Consultas recientes del chat</h3>${P.consultas.length ? P.consultas.slice(0, 25).map(c => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="sm">${esc(c.texto)}</div><div class="note">${esc(c.nombre || '')} · ${esc(AR[c.area]?.n || 'General')} · ${esc(new Date(c.creado).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div></div>`).join('') : '<p class="sm mut">Todavía no hay consultas.</p>'}</div>`;
  $('#dm').onclick = () => { S.demo = !S.demo; drawPanel(); };
  $('#fa').onchange = e => { F.area = e.target.value; drawPanel(); }; $('#ft').onchange = e => { F.turno = e.target.value; drawPanel(); }; $('#fb').onchange = e => { F.bajas = e.target.checked; drawPanel(); };
  $('#cfgb').onclick = editConfig; $('#share').onclick = share; $('#qed').onclick = () => editQuiz($('#qsel').value);
  const cv = $('#csv'); if (cv) cv.onclick = () => csv(rows);
  document.querySelectorAll('[data-u]').forEach(b => b.onclick = () => gestionar(P.usuarios.find(u => u.id === +b.dataset.u)));
}
function csv(rows) {
  const h = ['Agente', 'Legajo', 'Area', 'Turno', 'Ingreso', 'Estado', ...QIDS, 'Realizados', 'Pendientes', 'Promedio %'];
  const lines = [h].concat(rows.map(({ u, s }) => [u.nombre, u.legajo, AR[u.area]?.n, u.turno, u.ingreso, u.activo ? 'Activa' : 'Baja', ...QIDS.map(q => u.resultados?.[q] ? u.resultados[q].p + '/' + u.resultados[q].t : ''), s.done, s.pend, s.avg != null ? Math.round(s.avg) : '']));
  const txt = '﻿' + lines.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = `seguimiento-induccion-${S.hoy}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function share() {
  const link = location.origin;
  const txt = `Hola, te damos la bienvenida al programa de inducción de enfermería de la ${S.cfg.nombre}. Ingresá a ${link} , tocá "Registrarme" y completá tus datos con tu número de legajo. Desde el celular podés agregarla a la pantalla de inicio.`;
  modal(`<h3>Compartir la app</h3><p class="sm mut">Mandá este mensaje a las ingresantes.</p><textarea rows="6" readonly id="shtxt">${esc(txt)}</textarea>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><a class="btn" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Enviar por WhatsApp</a><button class="btn sec" id="cpy">Copiar</button><button class="btn sec" data-x>Cerrar</button></div>`);
  $('#cpy').onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Copiado'); } catch { $('#shtxt').select(); toast('Seleccioná y copiá el texto'); } };
}
function gestionar(u) {
  const s = estado(u, u.resultados, S.panel.hoy);
  modal(`<h3>${esc(u.nombre)}</h3><p class="sm mut" style="margin-top:0">Legajo ${esc(u.legajo)} · ${esc(AR[u.area]?.n || '')} · ${esc(u.turno || '')} · ingreso ${esc(fdate(u.ingreso))}${u.ultima_actividad ? ' · última actividad ' + esc(new Date(u.ultima_actividad).toLocaleDateString('es-AR')) : ''}</p>
   ${u.rol === 'agente' ? `<div class="scroll"><table><thead><tr><th>Cuestionario</th><th>Resultado</th></tr></thead><tbody>${QIDS.map(q => { const r = u.resultados[q]; const n = +q.split('-')[1]; return `<tr><td>${esc(AR[q.split('-')[0]].n)} · R${n} · ${esc(qTitle(q))}</td><td class="n" style="color:${r ? col(r.p / r.t * 100) : 'var(--mut)'};font-weight:700">${r ? r.p + '/' + r.t : rondaFecha(u, n) <= S.panel.hoy ? 'pendiente' : 'desde ' + fdate(rondaFecha(u, n))}</td></tr>`; }).join('')}</tbody></table></div><p class="sm">Promedio: <b>${s.avg != null ? Math.round(s.avg) + '%' : '–'}</b></p>` : ''}
   <div style="display:grid;gap:8px;margin-top:12px">
    <button class="btn sec" data-a="blanquear">Blanquear contraseña</button>
    <button class="btn sec" data-a="rol">${u.rol === 'coordinacion' ? 'Quitar rol de coordinación' : 'Hacer coordinación'}</button>
    <button class="btn ${u.activo ? 'bad' : ''}" data-a="estado">${u.activo ? 'Dar de baja' : 'Reactivar'}</button>
    <button class="btn sec" data-x>Cerrar</button></div><p class="err" id="ge"></p>`);
  $('#mbody').querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    const a = b.dataset.a;
    try {
      if (a === 'blanquear') { const j = await api('POST', `/api/usuarios/${u.id}/blanquear`, {}); modal(`<h3>Contraseña temporal</h3><p>La contraseña temporal de ${esc(u.nombre)} es:</p><p style="font:800 34px Outfit;letter-spacing:.08em">${esc(j.temporal)}</p><p class="sm mut">Pasásela en persona. Al ingresar, la app le va a pedir que elija una nueva.</p><button class="btn" data-x>Listo</button>`); return; }
      if (a === 'rol') await api('POST', `/api/usuarios/${u.id}/rol`, { rol: u.rol === 'coordinacion' ? 'agente' : 'coordinacion' });
      if (a === 'estado') await api('POST', `/api/usuarios/${u.id}/estado`, { activo: !u.activo });
      $('#modal').hidden = true; toast('Listo'); vPanel();
    } catch (e) { $('#ge').textContent = e.message; }
  });
}
async function editQuiz(q) {
  let c; try { c = await api('GET', '/api/cuestionario/' + q); } catch (e) { toast(e.message); return; }
  const items = c.items.map(i => ({ ...i, opciones: [...i.opciones] }));
  const draw = () => {
    modal(`<h3>${esc(AR[q.split('-')[0]].n)} · Ronda ${q.split('-')[1]}</h3><form><label>Título del cuestionario</label><input name="titulo" value="${esc(c.titulo)}">
     ${items.map((it, i) => `<fieldset class="card" style="margin-top:12px;padding:12px"><legend class="sm" style="font-weight:700">Pregunta ${i + 1}</legend>
      <textarea data-i="${i}" data-k="texto" rows="2" required>${esc(it.texto)}</textarea>
      ${[0, 1, 2, 3].map(j => `<div style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="radio" name="c${i}" value="${j}" ${it.correcta === j ? 'checked' : ''} style="width:20px;min-height:20px;flex:none" aria-label="Correcta"><input data-i="${i}" data-o="${j}" value="${esc(it.opciones[j] || '')}" placeholder="Opción ${'ABCD'[j]}"></div>`).join('')}
      <label>Explicación</label><input data-i="${i}" data-k="explicacion" value="${esc(it.explicacion || '')}">
      <button type="button" class="btn sec sm" data-rm="${i}" style="margin-top:8px">Quitar pregunta</button></fieldset>`).join('')}
     <p class="note">Marcá con el círculo la opción correcta.</p>
     <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="button" class="btn sec" id="addq">+ Agregar pregunta</button><button class="btn">Guardar</button><button type="button" class="btn sec" data-x>Cancelar</button></div><p class="err" data-st></p></form>`,
    async (fd, f) => { sync(f); await api('PUT', '/api/cuestionario/' + q, { titulo: fd.get('titulo'), items: items.map(it => ({ ...it, opciones: it.opciones.filter(o => o.trim()) })) }); await loadMe(); toast('Preguntas guardadas'); if (S.panel) drawPanel(); });
    const f = $('#mbody form');
    $('#addq').onclick = () => { sync(f); items.push({ texto: '', opciones: ['', '', '', ''], correcta: 0, explicacion: '' }); draw(); };
    f.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { sync(f); items.splice(+b.dataset.rm, 1); draw(); });
  };
  const sync = f => { f.querySelectorAll('[data-i]').forEach(el => { const it = items[+el.dataset.i]; if (el.dataset.k) it[el.dataset.k] = el.value; else it.opciones[+el.dataset.o] = el.value; }); items.forEach((it, i) => { const r = f.querySelector(`input[name=c${i}]:checked`); if (r) it.correcta = +r.value; }); };
  draw();
}

$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && !S.me?.debe_cambiar) $('#modal').hidden = true; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot();
}
