'use strict';
/**
 * Évaluation des formations - Poste Tunisienne
 * Serveur en ligne multi-utilisateurs : API + application web (PWA) + tableau de bord.
 * Node >= 22.13 (SQLite intégré, aucune dépendance native).
 */
const express = require('express');
const QRCode = require('qrcode');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const { CATEGORIES, QUESTIONS, SCALE } = require('./questions');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------------------------------------------------------------- base de données
const db = new DatabaseSync(path.join(DATA_DIR, 'eval.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT,
  pass TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'viewer',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
  trainer TEXT, structure TEXT, location TEXT, date_start TEXT, date_end TEXT,
  expected INTEGER, status TEXT NOT NULL DEFAULT 'open',
  created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS responses (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  device TEXT, comment TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (session_id, device)
);
CREATE TABLE IF NOT EXISTS answers (
  response_id INTEGER NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  qid TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY (response_id, qid)
);
CREATE INDEX IF NOT EXISTS idx_resp_session ON responses(session_id);
`);

const QIDS = QUESTIONS.map(q => q.id);
const Q_BY_ID = Object.fromEntries(QUESTIONS.map(q => [q.id, q]));

// ---------------------------------------------------------------- utilitaires sécurité
function getSetting(k) { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); return r && r.v; }
function setSetting(k, v) { db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v); }

let SECRET = process.env.SECRET || getSetting('secret');
if (!SECRET) { SECRET = crypto.randomBytes(32).toString('hex'); setSetting('secret', SECRET); }

function hashPass(p) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(p, salt, 64).toString('hex');
}
function checkPass(p, stored) {
  const [salt, h] = String(stored).split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex'), b = crypto.scryptSync(p, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}
function verify(tok) {
  if (!tok || !tok.includes('.')) return null;
  const [body, mac] = tok.split('.');
  const exp = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(exp);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(c => {
    const i = c.indexOf('=');
    if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}

// Premier démarrage : création du compte administrateur
if (db.prepare('SELECT COUNT(*) c FROM users').get().c === 0) {
  const username = process.env.ADMIN_USER || 'admin';
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
  db.prepare('INSERT INTO users(username,name,pass,role) VALUES(?,?,?,?)')
    .run(username, 'Administrateur', hashPass(password), 'admin');
  console.log('\n================ COMPTE ADMINISTRATEUR CRÉÉ ================');
  console.log('  Identifiant  : ' + username);
  console.log('  Mot de passe : ' + password + (generated ? '   (à changer dès la première connexion)' : ''));
  console.log('=============================================================\n');
}

// anti-abus (en mémoire)
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) { buckets.set(key, arr); return true; }
  arr.push(now); buckets.set(key, arr); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of buckets) if (!v.some(t => now - t < 3600e3)) buckets.delete(k); }, 600e3).unref();

// ---------------------------------------------------------------- application
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  return req.protocol + '://' + req.get('host');
}
function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let c = '';
    for (const b of crypto.randomBytes(6)) c += A[b % A.length];
    if (!db.prepare('SELECT 1 FROM sessions WHERE code=?').get(c)) return c;
  }
}

// ---- authentification
function auth(req, res, next) {
  const p = verify(parseCookies(req).tok);
  const u = p && db.prepare('SELECT id,username,name,role FROM users WHERE id=?').get(p.uid);
  if (!u) return res.status(401).json({ error: 'auth' });
  req.user = u; next();
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}

app.post('/api/login', (req, res) => {
  const { username = '', password = '' } = req.body || {};
  if (limited('login:' + req.ip, 10, 15 * 60e3)) return res.status(429).json({ error: 'Trop de tentatives, réessayez dans quelques minutes.' });
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(String(username).trim());
  if (!u || !checkPass(String(password), u.pass)) return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
  const tok = sign({ uid: u.id, exp: Date.now() + 12 * 3600e3 });
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `tok=${encodeURIComponent(tok)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${12 * 3600}${secure}`);
  res.json({ id: u.id, username: u.username, name: u.name, role: u.role });
});
app.post('/api/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'tok=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/me', auth, (req, res) => res.json(req.user));
app.post('/api/admin/password', auth, (req, res) => {
  const { current = '', next = '' } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!checkPass(String(current), u.pass)) return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  if (String(next).length < 8) return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
  db.prepare('UPDATE users SET pass=? WHERE id=?').run(hashPass(String(next)), u.id);
  res.json({ ok: true });
});

// ---- API publique (formés)
app.get('/api/questions', (req, res) => res.json({ categories: CATEGORIES, questions: QUESTIONS, scale: SCALE }));

function publicSession(s) {
  return { code: s.code, title: s.title, structure: s.structure, location: s.location,
           date_start: s.date_start, date_end: s.date_end, status: s.status };
}
app.get('/api/s/:code', (req, res) => {
  const s = db.prepare('SELECT * FROM sessions WHERE code=?').get(String(req.params.code).toUpperCase());
  if (!s) return res.status(404).json({ error: 'notfound' });
  res.json(publicSession(s));
});
app.post('/api/s/:code/respond', (req, res) => {
  if (limited('resp:' + req.ip, 150, 10 * 60e3)) return res.status(429).json({ error: 'rate' });
  const s = db.prepare('SELECT * FROM sessions WHERE code=?').get(String(req.params.code).toUpperCase());
  if (!s) return res.status(404).json({ error: 'notfound' });
  if (s.status !== 'open') return res.status(409).json({ error: 'closed' });
  const { answers, comment, device } = req.body || {};
  if (!answers || typeof answers !== 'object') return res.status(400).json({ error: 'invalid' });
  for (const id of QIDS) {
    const v = answers[id];
    if (!Number.isInteger(v) || v < 1 || v > 5) return res.status(400).json({ error: 'invalid', detail: id });
  }
  const dev = typeof device === 'string' && /^[\w-]{8,64}$/.test(device) ? device : null;
  const cm = typeof comment === 'string' ? comment.trim().slice(0, 500) : '';
  try {
    db.exec('BEGIN');
    const r = db.prepare('INSERT INTO responses(session_id,device,comment) VALUES(?,?,?)').run(s.id, dev, cm || null);
    const ins = db.prepare('INSERT INTO answers(response_id,qid,value) VALUES(?,?,?)');
    for (const id of QIDS) ins.run(r.lastInsertRowid, id, answers[id]);
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    if (String(e.message).includes('UNIQUE')) return res.status(409).json({ error: 'already' });
    console.error(e); return res.status(500).json({ error: 'server' });
  }
  res.json({ ok: true });
});

// QR code d'une session (public : il ne contient que le lien d'évaluation)
app.get('/api/qr/:code.:fmt', async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  if (!db.prepare('SELECT 1 FROM sessions WHERE code=?').get(code)) return res.status(404).end();
  const url = baseUrl(req) + '/e/' + code;
  res.setHeader('Cache-Control', 'no-cache');
  if (req.params.fmt === 'svg') {
    res.type('image/svg+xml').send(await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0a2f6b', light: '#ffffff' } }));
  } else if (req.params.fmt === 'png') {
    const size = Math.min(2000, Math.max(200, Number(req.query.size) || 800));
    const buf = await QRCode.toBuffer(url, { width: size, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#0a2f6b', light: '#ffffff' } });
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="QR-evaluation-${code}.png"`);
    res.type('image/png').send(buf);
  } else res.status(404).end();
});

// ---------------------------------------------------------------- statistiques
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const round = (x, n = 2) => (x == null ? null : Math.round(x * 10 ** n) / 10 ** n);

function sessionStats(sid) {
  const n = db.prepare('SELECT COUNT(*) c FROM responses WHERE session_id=?').get(sid).c;
  const rows = db.prepare(`SELECT a.qid, a.value, COUNT(*) c FROM answers a
     JOIN responses r ON r.id=a.response_id WHERE r.session_id=? GROUP BY a.qid, a.value`).all(sid);
  const questions = {};
  for (const q of QUESTIONS) questions[q.id] = { dist: [0, 0, 0, 0, 0], avg: null };
  for (const r of rows) if (questions[r.qid]) questions[r.qid].dist[r.value - 1] = r.c;
  for (const q of QUESTIONS) {
    const d = questions[q.id].dist, t = d.reduce((x, y) => x + y, 0);
    questions[q.id].avg = t ? round(d.reduce((s, c, i) => s + c * (i + 1), 0) / t) : null;
    questions[q.id].n = t;
  }
  const categories = {};
  for (const c of CATEGORIES) {
    const vals = QUESTIONS.filter(q => q.cat === c.id).map(q => questions[q.id].avg).filter(v => v != null);
    categories[c.id] = { avg: round(avg(vals)) };
  }
  const all = QUESTIONS.map(q => questions[q.id].avg).filter(v => v != null);
  const g1 = questions.g1.dist, g1t = g1.reduce((x, y) => x + y, 0);
  const timeline = db.prepare(`SELECT substr(created_at,1,10) day, COUNT(*) c FROM responses
     WHERE session_id=? GROUP BY day ORDER BY day`).all(sid).map(r => ({ day: r.day, count: r.c }));
  return {
    count: n, questions, categories,
    overall: round(avg(all)),
    satisfaction: g1t ? Math.round(((g1[3] + g1[4]) / g1t) * 100) : null, // % de 🙂/😍 à "Je suis satisfait(e)"
    timeline,
  };
}

function listSessions() {
  const rows = db.prepare(`SELECT s.*, u.name AS creator,
     (SELECT COUNT(*) FROM responses r WHERE r.session_id=s.id) AS n,
     (SELECT AVG(a.value) FROM answers a JOIN responses r ON r.id=a.response_id WHERE r.session_id=s.id) AS mean,
     (SELECT MAX(created_at) FROM responses r WHERE r.session_id=s.id) AS last_at,
     (SELECT 100.0*SUM(a.value>=4)/COUNT(*) FROM answers a JOIN responses r ON r.id=a.response_id
        WHERE r.session_id=s.id AND a.qid='g1') AS sat
     FROM sessions s LEFT JOIN users u ON u.id=s.created_by
     ORDER BY COALESCE(s.date_start, s.created_at) DESC, s.id DESC`).all();
  return rows.map(s => ({ ...s, mean: round(s.mean), sat: s.sat == null ? null : Math.round(s.sat) }));
}

// ---------------------------------------------------------------- API administration
function cleanSession(b) {
  const t = v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);
  const d = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const exp = Number.isInteger(Number(b.expected)) && Number(b.expected) > 0 ? Number(b.expected) : null;
  return { title: t(b.title), trainer: t(b.trainer), structure: t(b.structure), location: t(b.location),
           date_start: d(b.date_start), date_end: d(b.date_end), expected: exp };
}

app.get('/api/admin/overview', auth, (req, res) => {
  const sessions = listSessions();
  const total = sessions.reduce((s, x) => s + x.n, 0);
  const weighted = sessions.filter(s => s.mean != null);
  const cats = {};
  for (const c of CATEGORIES) {
    const r = db.prepare(`SELECT AVG(a.value) m FROM answers a WHERE a.qid IN (${QUESTIONS.filter(q => q.cat === c.id).map(() => '?').join(',')})`)
      .get(...QUESTIONS.filter(q => q.cat === c.id).map(q => q.id));
    cats[c.id] = round(r.m);
  }
  const g = db.prepare("SELECT 100.0*SUM(value>=4)/COUNT(*) s FROM answers WHERE qid='g1'").get().s;
  res.json({
    sessions: sessions.length, open: sessions.filter(s => s.status === 'open').length,
    responses: total,
    mean: round(db.prepare('SELECT AVG(value) m FROM answers').get().m),
    satisfaction: g == null ? null : Math.round(g),
    categories: cats, weighted: weighted.length,
  });
});

app.get('/api/admin/sessions', auth, (req, res) => res.json(listSessions()));

app.post('/api/admin/sessions', auth, adminOnly, (req, res) => {
  const s = cleanSession(req.body || {});
  if (!s.title) return res.status(400).json({ error: 'Le titre de la formation est obligatoire.' });
  const code = newCode();
  const r = db.prepare(`INSERT INTO sessions(code,title,trainer,structure,location,date_start,date_end,expected,created_by)
     VALUES(?,?,?,?,?,?,?,?,?)`).run(code, s.title, s.trainer, s.structure, s.location, s.date_start, s.date_end, s.expected, req.user.id);
  res.json({ id: Number(r.lastInsertRowid), code });
});

function loadSession(req, res) {
  const s = db.prepare('SELECT * FROM sessions WHERE id=?').get(Number(req.params.id));
  if (!s) { res.status(404).json({ error: 'notfound' }); return null; }
  return s;
}

app.get('/api/admin/sessions/:id', auth, (req, res) => {
  const s = loadSession(req, res); if (!s) return;
  const comments = db.prepare(`SELECT r.id, r.comment, r.created_at,
      (SELECT AVG(value) FROM answers WHERE response_id=r.id) AS mean
      FROM responses r WHERE r.session_id=? AND r.comment IS NOT NULL ORDER BY r.id DESC LIMIT 200`).all(s.id)
    .map(c => ({ ...c, mean: round(c.mean, 1) }));
  res.json({ session: { ...s, url: baseUrl(req) + '/e/' + s.code }, stats: sessionStats(s.id), comments });
});
app.put('/api/admin/sessions/:id', auth, adminOnly, (req, res) => {
  const s = loadSession(req, res); if (!s) return;
  const b = req.body || {}, c = cleanSession(b);
  if (!c.title) return res.status(400).json({ error: 'Le titre de la formation est obligatoire.' });
  const status = b.status === 'closed' ? 'closed' : b.status === 'open' ? 'open' : s.status;
  db.prepare(`UPDATE sessions SET title=?,trainer=?,structure=?,location=?,date_start=?,date_end=?,expected=?,status=? WHERE id=?`)
    .run(c.title, c.trainer, c.structure, c.location, c.date_start, c.date_end, c.expected, status, s.id);
  res.json({ ok: true });
});
app.post('/api/admin/sessions/:id/status', auth, adminOnly, (req, res) => {
  const s = loadSession(req, res); if (!s) return;
  const st = req.body && req.body.status === 'closed' ? 'closed' : 'open';
  db.prepare('UPDATE sessions SET status=? WHERE id=?').run(st, s.id);
  res.json({ ok: true, status: st });
});
app.delete('/api/admin/sessions/:id', auth, adminOnly, (req, res) => {
  const s = loadSession(req, res); if (!s) return;
  db.prepare('DELETE FROM sessions WHERE id=?').run(s.id);
  res.json({ ok: true });
});
app.delete('/api/admin/sessions/:id/responses/:rid', auth, adminOnly, (req, res) => {
  const r = db.prepare('DELETE FROM responses WHERE id=? AND session_id=?').run(Number(req.params.rid), Number(req.params.id));
  res.json({ ok: true, deleted: r.changes });
});

app.get('/api/admin/sessions/:id/export.csv', auth, (req, res) => {
  const s = loadSession(req, res); if (!s) return;
  const esc = v => { v = v == null ? '' : String(v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ['Date', ...QUESTIONS.map(q => q.id + ' - ' + q.fr), 'Commentaire'];
  const lines = [head.map(esc).join(';')];
  const rs = db.prepare('SELECT id, comment, created_at FROM responses WHERE session_id=? ORDER BY id').all(s.id);
  const getA = db.prepare('SELECT qid, value FROM answers WHERE response_id=?');
  for (const r of rs) {
    const m = Object.fromEntries(getA.all(r.id).map(a => [a.qid, a.value]));
    lines.push([r.created_at, ...QIDS.map(id => m[id]), r.comment].map(esc).join(';'));
  }
  res.setHeader('Content-Disposition', `attachment; filename="evaluations-${s.code}.csv"`);
  res.type('text/csv; charset=utf-8').send('﻿' + lines.join('\r\n'));
});

// utilisateurs (multi-comptes)
app.get('/api/admin/users', auth, adminOnly, (req, res) =>
  res.json(db.prepare('SELECT id,username,name,role,created_at FROM users ORDER BY id').all()));
app.post('/api/admin/users', auth, adminOnly, (req, res) => {
  const { username = '', name = '', password = '', role = 'viewer' } = req.body || {};
  if (!/^[\w.@-]{3,40}$/.test(username)) return res.status(400).json({ error: 'Identifiant invalide (3 à 40 caractères, sans espaces).' });
  if (String(password).length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
  try {
    db.prepare('INSERT INTO users(username,name,pass,role) VALUES(?,?,?,?)')
      .run(username, String(name).trim().slice(0, 100) || username, hashPass(String(password)), role === 'admin' ? 'admin' : 'viewer');
  } catch { return res.status(409).json({ error: 'Cet identifiant existe déjà.' }); }
  res.json({ ok: true });
});
app.delete('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte.' });
  db.prepare('DELETE FROM users WHERE id=?').run(id);
  res.json({ ok: true });
});
app.post('/api/admin/users/:id/password', auth, adminOnly, (req, res) => {
  const p = String((req.body && req.body.password) || '');
  if (p.length < 8) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
  db.prepare('UPDATE users SET pass=? WHERE id=?').run(hashPass(p), Number(req.params.id));
  res.json({ ok: true });
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

// ---------------------------------------------------------------- pages
const PUB = path.join(__dirname, 'public');
app.get('/e/:code', (req, res) => res.sendFile(path.join(PUB, 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(PUB, 'admin.html')));
app.use(express.static(PUB, { maxAge: 0, etag: true }));
app.use('/api', (req, res) => res.status(404).json({ error: 'notfound' }));

app.listen(PORT, () => console.log(`Évaluation Formation - Poste Tunisienne : http://localhost:${PORT}  (admin : /admin)`));
