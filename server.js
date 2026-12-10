// Inducción Enfermería – Maternidad Provincial
// Servidor sin dependencias externas: Node 22.13+ (node:http + node:sqlite).
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const COORD_CODE_DEFAULT = process.env.COORD_CODE || 'MATERNIDAD2026';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const TZ = 'America/Argentina/Buenos_Aires';
const MAX_FILE = 15 * 1024 * 1024; // 15 MB por archivo
const PUB = path.join(__dirname, 'public');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'induccion.db'));
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS usuarios(id INTEGER PRIMARY KEY, legajo TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL,
  area TEXT, turno TEXT, ingreso TEXT, rol TEXT NOT NULL DEFAULT 'agente', activo INTEGER NOT NULL DEFAULT 1,
  hash TEXT NOT NULL, debe_cambiar INTEGER NOT NULL DEFAULT 0, creado INTEGER, ultima_actividad INTEGER);
CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL, creado INTEGER);
CREATE TABLE IF NOT EXISTS config(clave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE IF NOT EXISTS protocolos(id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, area TEXT, descripcion TEXT,
  version TEXT, resumen TEXT, enlace TEXT, novedad INTEGER DEFAULT 0, archivo_nombre TEXT, archivo_tipo TEXT,
  archivo BLOB, creado INTEGER);
CREATE TABLE IF NOT EXISTS cuestionarios(qid TEXT PRIMARY KEY, titulo TEXT, items TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS resultados(usuario_id INTEGER, qid TEXT, puntaje INTEGER, total INTEGER,
  respuestas TEXT, fecha TEXT, PRIMARY KEY(usuario_id, qid));
CREATE TABLE IF NOT EXISTS consultas(id INTEGER PRIMARY KEY, usuario_id INTEGER, area TEXT, texto TEXT, creado INTEGER);
`);

// Datos iniciales
const DEF = {
  nombre: 'Maternidad Provincial',
  mision: 'Brindar atención integral, segura y humanizada a mujeres, personas gestantes y recién nacidos de la provincia, con equipos comprometidos, formación continua y respeto por los derechos de cada familia.',
  vision: 'Ser la maternidad de referencia provincial por la calidad y seguridad de su atención, la excelencia de su enfermería y un modelo de maternidad segura y centrada en la familia.',
  codigo: COORD_CODE_DEFAULT,
};
for (const [k, v] of Object.entries(DEF)) db.prepare('INSERT OR IGNORE INTO config VALUES(?,?)').run(k, v);
if (db.prepare('SELECT COUNT(*) n FROM cuestionarios').get().n === 0) {
  const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed', 'preguntas.json'), 'utf8'));
  const ins = db.prepare('INSERT INTO cuestionarios VALUES(?,?,?)');
  for (const [qid, c] of Object.entries(seed)) ins.run(qid, c.titulo, JSON.stringify(c.items));
}
const AREAS = ['guardia', 'utpr', 'uti', 'int1', 'int2'];
const AREA_N = { guardia: 'Guardia', utpr: 'UTPR', uti: 'UTI', int1: 'Internación 18 a 41', int2: 'Internación 42 a 63', general: 'General' };
const AREA_INFO = {
  guardia: 'Guardia: triage, camas frías (observación transitoria de pacientes estables), shock room (emergencias) y boxes de consulta.',
  utpr: 'UTPR: recuperación quirúrgica (4 camas), 8 unidades de trabajo de parto, parto y recuperación, y 2 salas de legrado.',
  uti: 'UTI: terapia intensiva de 6 camas para pacientes obstétricas y ginecológicas críticas.',
  int1: 'Internación camas 18 a 41: embarazadas y pacientes ginecológicas; por necesidad de cama, también puérperas en recuperación.',
  int2: 'Internación camas 42 a 63: puerperio quirúrgico y de parto normal, con recién nacidos con antibióticos, luminoterapia y antirretrovirales.',
};

// Utilidades
const cfg = k => db.prepare('SELECT valor FROM config WHERE clave=?').get(k)?.valor ?? '';
function hoy() { // fecha local Argentina YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function sumarDias(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); }
const habilitado = (u, qid) => sumarDias(u.ingreso, (Number(qid.split('-')[1]) - 1) * 10) <= hoy();
function hashPass(p) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(p, salt, 64).toString('hex'); }
function checkPass(p, h) { const [salt, k] = h.split(':'); const a = Buffer.from(k, 'hex'); const b = crypto.scryptSync(p, salt, 64); return a.length === b.length && crypto.timingSafeEqual(a, b); }
const clean = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const ymdOk = s => /^\d{4}-\d{2}-\d{2}$/.test(s);

function send(res, code, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  res.writeHead(code, { 'Content-Type': isBuf ? 'application/octet-stream' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isBuf ? body : JSON.stringify(body));
}
class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const fail = (code, msg) => { throw new HttpError(code, msg); };

function readBody(req, limit = 22 * 1024 * 1024) {
  return new Promise((ok, ko) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { ko(new HttpError(413, 'El archivo es demasiado grande (máximo 15 MB).')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { ko(new HttpError(400, 'Datos inválidos')); } });
    req.on('error', ko);
  });
}
function cookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])); }
function usuarioDe(req) {
  const t = cookies(req).sid; if (!t) return null;
  const u = db.prepare('SELECT u.* FROM sesiones s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=?').get(t);
  if (!u || !u.activo) return null;
  return u;
}
function abrirSesion(res, u) {
  const t = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sesiones VALUES(?,?,?)').run(t, u.id, Date.now());
  const secure = process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 60}${secure}`);
}
const publico = u => ({ id: u.id, legajo: u.legajo, nombre: u.nombre, area: u.area, turno: u.turno, ingreso: u.ingreso, rol: u.rol, activo: !!u.activo, debe_cambiar: !!u.debe_cambiar, ultima_actividad: u.ultima_actividad });
function resultadosDe(uid) {
  const r = {}; for (const x of db.prepare('SELECT * FROM resultados WHERE usuario_id=?').all(uid)) r[x.qid] = { p: x.puntaje, t: x.total, f: x.fecha, r: JSON.parse(x.respuestas) };
  return r;
}
const protoMeta = p => ({ id: p.id, titulo: p.titulo, area: p.area, descripcion: p.descripcion, version: p.version, resumen: p.resumen, enlace: p.enlace, novedad: !!p.novedad, archivo_nombre: p.archivo_nombre, archivo_tipo: p.archivo_tipo, creado: p.creado });

// Rutas de la API
async function api(req, res, url) {
  const m = req.method, p = url.pathname;
  const u = usuarioDe(req);
  const need = () => { if (!u) fail(401, 'Tenés que ingresar.'); db.prepare('UPDATE usuarios SET ultima_actividad=? WHERE id=?').run(Date.now(), u.id); return u; };
  const coord = () => { need(); if (u.rol !== 'coordinacion') fail(403, 'Solo coordinación.'); return u; };

  if (m === 'POST' && p === '/api/registro') {
    const b = await readBody(req);
    const legajo = clean(b.legajo, 30), nombre = clean(b.nombre, 120), pass = String(b.password || '');
    if (!legajo || !nombre) fail(400, 'Completá nombre y legajo.');
    if (pass.length < 6) fail(400, 'La contraseña debe tener al menos 6 caracteres.');
    if (!AREAS.includes(b.area)) fail(400, 'Elegí un área.');
    if (!ymdOk(b.ingreso)) fail(400, 'Fecha de ingreso inválida.');
    if (db.prepare('SELECT 1 FROM usuarios WHERE legajo=?').get(legajo)) fail(409, 'Ese legajo ya está registrado. Ingresá con tu contraseña o pedí a coordinación que la blanquee.');
    const rol = b.codigo && clean(b.codigo) === cfg('codigo') ? 'coordinacion' : 'agente';
    if (b.codigo && rol !== 'coordinacion') fail(400, 'El código de coordinación no es correcto. Dejalo vacío si sos agente.');
    const r = db.prepare('INSERT INTO usuarios(legajo,nombre,area,turno,ingreso,rol,hash,creado,ultima_actividad) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(legajo, nombre, b.area, clean(b.turno, 20), b.ingreso, rol, hashPass(pass), Date.now(), Date.now());
    const nu = db.prepare('SELECT * FROM usuarios WHERE id=?').get(r.lastInsertRowid);
    abrirSesion(res, nu); return send(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/ingreso') {
    const b = await readBody(req);
    const x = db.prepare('SELECT * FROM usuarios WHERE legajo=?').get(clean(b.legajo, 30));
    if (!x || !checkPass(String(b.password || ''), x.hash)) fail(401, 'Legajo o contraseña incorrectos.');
    if (!x.activo) fail(403, 'Tu acceso fue dado de baja. Consultá con coordinación.');
    abrirSesion(res, x); return send(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/salir') {
    const t = cookies(req).sid; if (t) db.prepare('DELETE FROM sesiones WHERE token=?').run(t);
    res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0'); return send(res, 200, { ok: true });
  }
  if (m === 'GET' && p === '/api/publico') return send(res, 200, { nombre: cfg('nombre') });

  if (m === 'GET' && p === '/api/yo') {
    need();
    const cs = db.prepare('SELECT qid,titulo,items FROM cuestionarios').all().map(c => ({ qid: c.qid, titulo: c.titulo, n: JSON.parse(c.items).length }));
    return send(res, 200, { usuario: publico(u), resultados: resultadosDe(u.id), cuestionarios: cs, hoy: hoy(),
      config: { nombre: cfg('nombre'), mision: cfg('mision'), vision: cfg('vision'), ...(u.rol === 'coordinacion' ? { codigo: cfg('codigo') } : {}) }, chat: !!GEMINI_KEY });
  }
  if (m === 'POST' && p === '/api/cambiar-clave') {
    need(); const b = await readBody(req);
    if (String(b.nueva || '').length < 6) fail(400, 'La contraseña debe tener al menos 6 caracteres.');
    if (!u.debe_cambiar && !checkPass(String(b.actual || ''), u.hash)) fail(400, 'La contraseña actual no es correcta.');
    db.prepare('UPDATE usuarios SET hash=?, debe_cambiar=0 WHERE id=?').run(hashPass(String(b.nueva)), u.id);
    return send(res, 200, { ok: true });
  }
  if (m === 'PUT' && p === '/api/perfil') {
    need(); const b = await readBody(req);
    const area = AREAS.includes(b.area) ? b.area : u.area;
    db.prepare('UPDATE usuarios SET nombre=?, area=?, turno=? WHERE id=?').run(clean(b.nombre, 120) || u.nombre, area, clean(b.turno, 20) || u.turno, u.id);
    return send(res, 200, { ok: true });
  }
  if (m === 'PUT' && p === '/api/config') {
    coord(); const b = await readBody(req);
    for (const k of ['nombre', 'mision', 'vision', 'codigo']) if (typeof b[k] === 'string' && b[k].trim()) db.prepare('UPDATE config SET valor=? WHERE clave=?').run(clean(b[k], 2000), k);
    return send(res, 200, { ok: true });
  }

  // Protocolos y novedades
  if (m === 'GET' && p === '/api/protocolos') { need(); return send(res, 200, db.prepare('SELECT * FROM protocolos ORDER BY creado DESC').all().map(protoMeta)); }
  if (m === 'POST' && p === '/api/protocolos') {
    coord(); const b = await readBody(req);
    const titulo = clean(b.titulo, 200); if (!titulo) fail(400, 'Falta el título.');
    let blob = null, nombre = null, tipo = null;
    if (b.archivo && b.archivo.base64) {
      blob = Buffer.from(b.archivo.base64, 'base64'); if (blob.length > MAX_FILE) fail(413, 'El archivo supera los 15 MB.');
      nombre = clean(b.archivo.nombre, 200); tipo = clean(b.archivo.tipo, 100) || 'application/octet-stream';
    }
    const enlace = /^https:\/\//.test(b.enlace || '') ? clean(b.enlace, 1000) : '';
    const area = AREAS.includes(b.area) ? b.area : 'general';
    db.prepare('INSERT INTO protocolos(titulo,area,descripcion,version,resumen,enlace,novedad,archivo_nombre,archivo_tipo,archivo,creado) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(titulo, area, clean(b.descripcion, 500), clean(b.version, 60), clean(b.resumen, 20000), enlace, b.novedad ? 1 : 0, nombre, tipo, blob, Date.now());
    return send(res, 200, { ok: true });
  }
  let mm;
  if ((mm = p.match(/^\/api\/protocolos\/(\d+)$/)) && m === 'DELETE') { coord(); db.prepare('DELETE FROM protocolos WHERE id=?').run(Number(mm[1])); return send(res, 200, { ok: true }); }
  if ((mm = p.match(/^\/api\/archivo\/(\d+)$/)) && m === 'GET') {
    need(); const x = db.prepare('SELECT archivo, archivo_nombre, archivo_tipo FROM protocolos WHERE id=?').get(Number(mm[1]));
    if (!x || !x.archivo) fail(404, 'Archivo no encontrado.');
    const inline = /^(application\/pdf|image\/|text\/plain)/.test(x.archivo_tipo || '');
    return send(res, 200, Buffer.from(x.archivo), { 'Content-Type': inline ? x.archivo_tipo : 'application/octet-stream', 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(x.archivo_nombre || 'archivo')}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox" });
  }

  // Cuestionarios
  if ((mm = p.match(/^\/api\/cuestionario\/([a-z0-9]+-[123])$/))) {
    need(); const qid = mm[1];
    const c = db.prepare('SELECT * FROM cuestionarios WHERE qid=?').get(qid); if (!c) fail(404, 'Cuestionario inexistente.');
    const items = JSON.parse(c.items);
    const hecho = db.prepare('SELECT * FROM resultados WHERE usuario_id=? AND qid=?').get(u.id, qid);
    if (m === 'GET') {
      if (hecho || u.rol === 'coordinacion') return send(res, 200, { qid, titulo: c.titulo, items, resultado: hecho ? { p: hecho.puntaje, t: hecho.total, f: hecho.fecha, r: JSON.parse(hecho.respuestas) } : null });
      if (!habilitado(u, qid)) fail(403, 'Este cuestionario todavía no está habilitado.');
      return send(res, 200, { qid, titulo: c.titulo, items: items.map(i => ({ texto: i.texto, opciones: i.opciones })), resultado: null });
    }
    if (m === 'POST') {
      if (hecho) fail(409, 'Ya realizaste este cuestionario.');
      if (!habilitado(u, qid)) fail(403, 'Este cuestionario todavía no está habilitado.');
      const b = await readBody(req); const r = items.map((_, i) => Number.isInteger(b.respuestas?.[i]) ? b.respuestas[i] : -1);
      if (r.some(x => x < 0)) fail(400, 'Respondé todas las preguntas.');
      const puntaje = r.filter((x, i) => x === items[i].correcta).length;
      db.prepare('INSERT INTO resultados VALUES(?,?,?,?,?,?)').run(u.id, qid, puntaje, items.length, JSON.stringify(r), hoy());
      return send(res, 200, { qid, titulo: c.titulo, items, resultado: { p: puntaje, t: items.length, f: hoy(), r } });
    }
    if (m === 'PUT') {
      coord(); const b = await readBody(req);
      const its = (b.items || []).map(i => ({ texto: clean(i.texto, 500), opciones: (i.opciones || []).map(o => clean(o, 300)).slice(0, 6), correcta: Number(i.correcta), explicacion: clean(i.explicacion, 600) }))
        .filter(i => i.texto && i.opciones.length >= 2 && i.correcta >= 0 && i.correcta < i.opciones.length);
      if (!its.length) fail(400, 'El cuestionario necesita al menos una pregunta completa.');
      db.prepare('UPDATE cuestionarios SET titulo=?, items=? WHERE qid=?').run(clean(b.titulo, 120) || c.titulo, JSON.stringify(its), qid);
      return send(res, 200, { ok: true });
    }
  }

  // Chat de consultas con Gemini
  if (m === 'POST' && p === '/api/chat') {
    need(); const b = await readBody(req);
    const area = AREAS.includes(b.area) ? b.area : '';
    const msgs = (Array.isArray(b.mensajes) ? b.mensajes : []).slice(-12).map(x => ({ role: x.role === 'assistant' ? 'model' : 'user', parts: [{ text: clean(x.content, 4000) }] }));
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') fail(400, 'Escribí tu consulta.');
    db.prepare('INSERT INTO consultas(usuario_id,area,texto,creado) VALUES(?,?,?,?)').run(u.id, area || 'general', msgs[msgs.length - 1].parts[0].text.slice(0, 800), Date.now());
    if (!GEMINI_KEY) return send(res, 200, { texto: 'El asistente todavía no está configurado. Tu consulta quedó registrada para coordinación; mientras tanto, consultá a tu supervisora de turno.' });
    const prots = db.prepare('SELECT titulo, area, version, descripcion, resumen FROM protocolos').all().filter(x => !area || x.area === area || x.area === 'general');
    let ctx = ''; for (const x of prots) { if (ctx.length > 60000) break; ctx += `\n### ${x.titulo} [${AREA_N[x.area] || 'General'}]${x.version ? ' v' + x.version : ''}\n${x.descripcion || ''}\n${x.resumen || ''}\n`; }
    const sys = `Sos el asistente del programa de inducción de enfermería de la ${cfg('nombre')} (Argentina). Respondés en español rioplatense, claro y breve (máximo 8 líneas o una lista corta), a enfermeras y enfermeros de reciente ingreso.
Organización: ${Object.values(AREA_INFO).join(' ')}
${area ? 'La consulta es sobre el área: ' + AREA_N[area] + '.' : ''}
Protocolos institucionales cargados:${ctx || ' (todavía no hay protocolos cargados)'}
Reglas: basá tus respuestas primero en los protocolos cargados y nombrá el protocolo que usás. Si no hay protocolo sobre el tema, decilo y dá solo orientación general de enfermería basada en guías reconocidas (OMS, Ministerio de Salud de la Nación), aclarando que debe confirmarse con la supervisora. No indiques dosis de medicamentos que no figuren en un protocolo cargado. Ante una situación de urgencia, lo primero es pedir ayuda: avisar al médico de guardia y a la supervisora. No pidas ni repitas datos identificatorios de pacientes. Sin asteriscos ni markdown; usá guiones para listas.`;
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: msgs, generationConfig: { temperature: 0.3, maxOutputTokens: 900 } }),
        signal: AbortSignal.timeout(45000),
      });
      const j = await r.json();
      if (!r.ok) { console.error('Gemini', r.status, JSON.stringify(j).slice(0, 400)); return send(res, 200, { texto: r.status === 429 ? 'Hay muchas consultas en este momento. Probá de nuevo en un minuto.' : 'No pude responder ahora. Consultá a tu supervisora de turno.' }); }
      const texto = (j.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
      return send(res, 200, { texto: texto || 'No pude responder esa consulta. Probá reformularla o consultá a tu supervisora.' });
    } catch (e) { console.error('Gemini', e.message); return send(res, 200, { texto: 'No pude responder ahora. Consultá a tu supervisora de turno.' }); }
  }

  // Panel de coordinación
  if (m === 'GET' && p === '/api/panel') {
    coord();
    const us = db.prepare('SELECT * FROM usuarios ORDER BY nombre').all().map(x => ({ ...publico(x), resultados: resultadosDe(x.id) }));
    const cs = db.prepare('SELECT * FROM cuestionarios').all().map(c => ({ qid: c.qid, titulo: c.titulo, items: JSON.parse(c.items) }));
    const qs = db.prepare('SELECT c.*, u.nombre FROM consultas c LEFT JOIN usuarios u ON u.id=c.usuario_id ORDER BY c.creado DESC LIMIT 80').all();
    return send(res, 200, { usuarios: us, cuestionarios: cs, consultas: qs, hoy: hoy() });
  }
  if ((mm = p.match(/^\/api\/usuarios\/(\d+)\/(estado|rol|blanquear)$/)) && m === 'POST') {
    coord(); const id = Number(mm[1]); const x = db.prepare('SELECT * FROM usuarios WHERE id=?').get(id); if (!x) fail(404, 'No existe.');
    const b = await readBody(req);
    if (mm[2] === 'estado') {
      if (id === u.id) fail(400, 'No podés darte de baja a vos misma.');
      db.prepare('UPDATE usuarios SET activo=? WHERE id=?').run(b.activo ? 1 : 0, id);
      if (!b.activo) db.prepare('DELETE FROM sesiones WHERE usuario_id=?').run(id);
      return send(res, 200, { ok: true });
    }
    if (mm[2] === 'rol') {
      if (id === u.id) fail(400, 'No podés cambiar tu propio rol.');
      db.prepare('UPDATE usuarios SET rol=? WHERE id=?').run(b.rol === 'coordinacion' ? 'coordinacion' : 'agente', id); return send(res, 200, { ok: true });
    }
    if (mm[2] === 'blanquear') {
      const temp = String(crypto.randomInt(100000, 999999));
      db.prepare('UPDATE usuarios SET hash=?, debe_cambiar=1 WHERE id=?').run(hashPass(temp), id);
      db.prepare('DELETE FROM sesiones WHERE usuario_id=?').run(id);
      return send(res, 200, { temporal: temp });
    }
  }
  fail(404, 'No encontrado.');
}

// Archivos estáticos
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
function estatico(req, res, url) {
  let f = path.normalize(path.join(PUB, decodeURIComponent(url.pathname)));
  if (!f.startsWith(PUB)) return send(res, 400, { error: 'Ruta inválida' });
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.endsWith('.html') ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(f).pipe(res);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/salud') return send(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) fail(403, 'Origen no permitido.');
      return await api(req, res, url);
    }
    estatico(req, res, url);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.code, { error: e.message });
    console.error(e); send(res, 500, { error: 'Error del servidor.' });
  }
}).listen(PORT, () => console.log(`Inducción Enfermería escuchando en el puerto ${PORT} · datos en ${DATA_DIR}`));
