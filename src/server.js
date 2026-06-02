// 마에스틱 쇼츠 관리 MVP - HTTP 서버 (Node 내장 모듈만 사용)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';
import { db } from './db.js';
import { seed } from './seed.js';
import {
  hashSecret, verifySecret, createSession, getSession, destroySession, isValidPin,
} from './auth.js';
import { generate, aiConfig } from './ai.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, '..', 'public');
const PORT = process.env.PORT || 3000;

// 최초 부팅 시 시드 (데이터 없으면 생성)
seed({ reset: false });

// ───────────────────────── 유틸 ─────────────────────────
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(payload);
}
const ok = (res, body) => send(res, 200, body);
const bad = (res, msg, code = 400) => send(res, code, { error: msg });

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > -1) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 5e6) reject(new Error('payload too large'));
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}

// 세션 주체 로드
function getAuth(req) {
  const sid = parseCookies(req).sid;
  const sess = getSession(sid);
  if (!sess) return null;
  if (sess.subject_type === 'admin') {
    const admin = db.prepare('SELECT id, username, name FROM admins WHERE id = ?').get(sess.subject_id);
    return admin ? { type: 'admin', token: sid, admin } : null;
  }
  const cust = db.prepare('SELECT id, name, product FROM customers WHERE id = ?').get(sess.subject_id);
  return cust ? { type: 'customer', token: sid, customer: cust } : null;
}

// 고객 리소스 접근 권한: 관리자는 전체, 고객은 본인만
function canAccessCustomer(auth, customerId) {
  if (!auth) return false;
  if (auth.type === 'admin') return true;
  return auth.customer.id === String(customerId);
}

// ───────────────────────── 라우터 ─────────────────────────
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

function match(pattern, pathname) {
  const pk = pattern.split('/').filter(Boolean);
  const pp = pathname.split('/').filter(Boolean);
  if (pk.length !== pp.length) return null;
  const params = {};
  for (let i = 0; i < pk.length; i++) {
    if (pk[i].startsWith(':')) params[pk[i].slice(1)] = decodeURIComponent(pp[i]);
    else if (pk[i] !== pp[i]) return null;
  }
  return params;
}

// ===== 인증 =====
route('POST', '/api/login/admin', async (req, res) => {
  const { username, password } = await readBody(req);
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username || '');
  if (!admin || !verifySecret(password, admin.pw_salt, admin.pw_hash)) return bad(res, '아이디 또는 비밀번호가 올바르지 않습니다.', 401);
  const token = createSession('admin', admin.id);
  ok2(res, { role: 'admin', name: admin.name }, token);
});

route('POST', '/api/login/customer', async (req, res) => {
  const { customer_id, pin } = await readBody(req);
  const cust = db.prepare('SELECT * FROM customers WHERE id = ? AND active = 1').get(String(customer_id || ''));
  if (!cust || !verifySecret(pin, cust.pin_salt, cust.pin_hash)) return bad(res, '고객번호 또는 PIN이 올바르지 않습니다.', 401);
  const token = createSession('customer', cust.id);
  ok2(res, { role: 'customer', id: cust.id, name: cust.name }, token);
});

function ok2(res, body, token) {
  const cookie = `sid=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=43200`;
  send(res, 200, body, { 'Set-Cookie': cookie });
}

route('POST', '/api/logout', async (req, res) => {
  const sid = parseCookies(req).sid;
  destroySession(sid);
  send(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; Path=/; Max-Age=0' });
});

route('GET', '/api/me', async (req, res, { auth }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  if (auth.type === 'admin') return ok(res, { role: 'admin', name: auth.admin.name, ai: aiConfig() });
  return ok(res, { role: 'customer', id: auth.customer.id, name: auth.customer.name, product: auth.customer.product, ai: aiConfig() });
});

// ===== 고객 =====
route('GET', '/api/customers', async (req, res, { auth }) => {
  if (auth?.type !== 'admin') return bad(res, '관리자 권한이 필요합니다.', 403);
  const rows = db.prepare(`SELECT id, name, product, monthly_amount, contract_rounds, monthly_qty, note, active FROM customers ORDER BY id`).all();
  ok(res, rows);
});

route('GET', '/api/customers/:id', async (req, res, { auth, params }) => {
  if (!canAccessCustomer(auth, params.id)) return bad(res, '접근 권한이 없습니다.', 403);
  const row = db.prepare(`SELECT id, name, product, monthly_amount, contract_rounds, monthly_qty, note FROM customers WHERE id = ?`).get(params.id);
  if (!row) return bad(res, '고객을 찾을 수 없습니다.', 404);
  ok(res, row);
});

// ===== 업로드 현황 =====
route('GET', '/api/uploads', async (req, res, { auth, query }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const cid = query.get('customer_id') || (auth.type === 'customer' ? auth.customer.id : null);
  const year = Number(query.get('year') || 2026);
  const month = Number(query.get('month') || 3);
  if (auth.type === 'customer') {
    if (!canAccessCustomer(auth, cid)) return bad(res, '접근 권한이 없습니다.', 403);
    const rows = db.prepare(`SELECT * FROM upload_status WHERE customer_id=? AND year=? AND month=? ORDER BY week`).all(auth.customer.id, year, month);
    return ok(res, rows);
  }
  // 관리자: 특정 고객 또는 전체
  if (cid) {
    const rows = db.prepare(`SELECT * FROM upload_status WHERE customer_id=? AND year=? AND month=? ORDER BY week`).all(cid, year, month);
    return ok(res, rows);
  }
  const rows = db.prepare(`
    SELECT u.*, c.name AS customer_name, c.product FROM upload_status u
    JOIN customers c ON c.id = u.customer_id
    WHERE u.year=? AND u.month=? ORDER BY c.id, u.week`).all(year, month);
  ok(res, rows);
});

route('PUT', '/api/uploads/:id', async (req, res, { auth, params }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const row = db.prepare('SELECT * FROM upload_status WHERE id = ?').get(params.id);
  if (!row) return bad(res, '항목을 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, row.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  const body = await readBody(req);
  if (auth.type === 'customer') {
    // 고객은 메모(고객요청)만 수정 가능
    db.prepare(`UPDATE upload_status SET memo=?, updated_at=datetime('now') WHERE id=?`).run(body.memo ?? row.memo, params.id);
  } else {
    const fields = ['weekly_qty', 'upload_cycle', 'contract_round', 'produced', 'cumulative', 'scheduled', 'subscribers', 'memo'];
    const sets = fields.filter((f) => f in body);
    if (sets.length) {
      const sql = `UPDATE upload_status SET ${sets.map((f) => `${f}=?`).join(', ')}, updated_at=datetime('now') WHERE id=?`;
      db.prepare(sql).run(...sets.map((f) => body[f]), params.id);
    }
  }
  ok(res, db.prepare('SELECT * FROM upload_status WHERE id = ?').get(params.id));
});

route('POST', '/api/uploads', async (req, res, { auth }) => {
  if (auth?.type !== 'admin') return bad(res, '관리자 권한이 필요합니다.', 403);
  const b = await readBody(req);
  if (!b.customer_id || !b.week) return bad(res, 'customer_id, week 필수');
  const info = db.prepare(`
    INSERT INTO upload_status (customer_id, year, month, week, weekly_qty, upload_cycle, contract_round, produced, cumulative, scheduled, subscribers, memo)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(customer_id, year, month, week) DO UPDATE SET
      weekly_qty=excluded.weekly_qty, upload_cycle=excluded.upload_cycle, contract_round=excluded.contract_round,
      produced=excluded.produced, cumulative=excluded.cumulative, scheduled=excluded.scheduled,
      subscribers=excluded.subscribers, memo=excluded.memo, updated_at=datetime('now')
  `).run(b.customer_id, b.year || 2026, b.month || 3, b.week, b.weekly_qty, b.upload_cycle, b.contract_round, b.produced, b.cumulative, b.scheduled, b.subscribers, b.memo);
  ok(res, { id: info.lastInsertRowid });
});

// ===== 기사 Pick =====
route('GET', '/api/picks', async (req, res, { auth, query }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const cid = auth.type === 'customer' ? auth.customer.id : query.get('customer_id');
  if (auth.type === 'customer' && !canAccessCustomer(auth, cid)) return bad(res, '접근 권한이 없습니다.', 403);
  const rows = cid
    ? db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM articles a WHERE a.set_id=p.id) AS article_count,
                  (SELECT COUNT(*) FROM articles a WHERE a.set_id=p.id AND a.selected=1) AS selected_count
                  FROM pick_sets p WHERE p.customer_id=? ORDER BY p.id DESC`).all(cid)
    : db.prepare(`SELECT p.*, c.name AS customer_name FROM pick_sets p JOIN customers c ON c.id=p.customer_id ORDER BY p.id DESC`).all();
  ok(res, rows);
});

route('POST', '/api/picks', async (req, res, { auth }) => {
  if (auth?.type !== 'admin') return bad(res, '관리자만 Pick 세트를 생성할 수 있습니다.', 403);
  const b = await readBody(req);
  if (!b.customer_id) return bad(res, 'customer_id 필수');
  const info = db.prepare(`INSERT INTO pick_sets (customer_id, title, year, month, week) VALUES (?,?,?,?,?)`)
    .run(b.customer_id, b.title || '기사 Pick', b.year || 2026, b.month || 3, b.week || 1);
  ok(res, { id: info.lastInsertRowid });
});

route('GET', '/api/picks/:id', async (req, res, { auth, params }) => {
  const set = db.prepare('SELECT * FROM pick_sets WHERE id = ?').get(params.id);
  if (!set) return bad(res, '세트를 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, set.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  const articles = db.prepare('SELECT * FROM articles WHERE set_id = ? ORDER BY source DESC, id').all(params.id);
  ok(res, { ...set, articles });
});

route('POST', '/api/picks/:id/articles', async (req, res, { auth, params }) => {
  const set = db.prepare('SELECT * FROM pick_sets WHERE id = ?').get(params.id);
  if (!set) return bad(res, '세트를 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, set.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  const b = await readBody(req);
  if (!b.title) return bad(res, '기사 제목은 필수입니다.');
  const source = auth.type === 'admin' ? 'admin' : 'customer';
  const limit = source === 'admin' ? 10 : 5;
  const count = db.prepare('SELECT COUNT(*) n FROM articles WHERE set_id=? AND source=?').get(params.id, source).n;
  if (count >= limit) return bad(res, `${source === 'admin' ? '관리자 추천' : '고객 입력'} 기사는 최대 ${limit}개까지 가능합니다.`);
  const info = db.prepare(`INSERT INTO articles (set_id, source, title, url, summary) VALUES (?,?,?,?,?)`)
    .run(params.id, source, b.title, b.url || null, b.summary || null);
  ok(res, { id: info.lastInsertRowid, source });
});

route('POST', '/api/picks/:id/select', async (req, res, { auth, params }) => {
  const set = db.prepare('SELECT * FROM pick_sets WHERE id = ?').get(params.id);
  if (!set) return bad(res, '세트를 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, set.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  const b = await readBody(req);
  const ids = Array.isArray(b.article_ids) ? b.article_ids.map(Number) : [];
  if (ids.length > 5) return bad(res, '최대 5개까지만 선택할 수 있습니다.');
  // 해당 세트의 기사인지 검증
  const valid = db.prepare(`SELECT id FROM articles WHERE set_id=?`).all(params.id).map((r) => r.id);
  for (const id of ids) if (!valid.includes(id)) return bad(res, '잘못된 기사 ID가 포함되어 있습니다.');
  db.prepare('UPDATE articles SET selected=0 WHERE set_id=?').run(params.id);
  const sel = db.prepare('UPDATE articles SET selected=1 WHERE id=?');
  for (const id of ids) sel.run(id);
  db.prepare(`UPDATE pick_sets SET status='selected' WHERE id=?`).run(params.id);
  ok(res, { selected: ids });
});

route('DELETE', '/api/articles/:id', async (req, res, { auth, params }) => {
  const art = db.prepare(`SELECT a.*, p.customer_id FROM articles a JOIN pick_sets p ON p.id=a.set_id WHERE a.id=?`).get(params.id);
  if (!art) return bad(res, '기사를 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, art.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  // 고객은 본인이 입력한(customer) 기사만 삭제 가능
  if (auth.type === 'customer' && art.source !== 'customer') return bad(res, '관리자 추천 기사는 삭제할 수 없습니다.', 403);
  db.prepare('DELETE FROM articles WHERE id=?').run(params.id);
  ok(res, { ok: true });
});

// ===== 대본 =====
route('GET', '/api/scripts', async (req, res, { auth, query }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const cid = auth.type === 'customer' ? auth.customer.id : query.get('customer_id');
  const rows = cid
    ? db.prepare(`SELECT id, customer_id, title, version, status, author_type, updated_at FROM scripts WHERE customer_id=? ORDER BY id DESC`).all(cid)
    : db.prepare(`SELECT s.id, s.customer_id, c.name customer_name, s.title, s.version, s.status, s.author_type, s.updated_at FROM scripts s JOIN customers c ON c.id=s.customer_id ORDER BY s.id DESC`).all();
  if (auth.type === 'customer' && !canAccessCustomer(auth, cid)) return bad(res, '접근 권한이 없습니다.', 403);
  ok(res, rows);
});

route('POST', '/api/scripts', async (req, res, { auth }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const b = await readBody(req);
  const cid = auth.type === 'customer' ? auth.customer.id : b.customer_id;
  if (!canAccessCustomer(auth, cid)) return bad(res, '접근 권한이 없습니다.', 403);
  if (!b.title || !b.content) return bad(res, '제목과 내용은 필수입니다.');
  const info = db.prepare(`INSERT INTO scripts (customer_id, article_id, title, content, author_type, status) VALUES (?,?,?,?,?, 'uploaded')`)
    .run(cid, b.article_id || null, b.title, b.content, auth.type);
  ok(res, { id: info.lastInsertRowid });
});

route('GET', '/api/scripts/:id', async (req, res, { auth, params }) => {
  const s = db.prepare('SELECT * FROM scripts WHERE id=?').get(params.id);
  if (!s) return bad(res, '대본을 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, s.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  const reviews = db.prepare('SELECT * FROM script_reviews WHERE script_id=? ORDER BY id').all(params.id);
  ok(res, { ...s, reviews });
});

route('PUT', '/api/scripts/:id', async (req, res, { auth, params }) => {
  const s = db.prepare('SELECT * FROM scripts WHERE id=?').get(params.id);
  if (!s) return bad(res, '대본을 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, s.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  const b = await readBody(req);
  const newVersion = b.content && b.content !== s.content ? s.version + 1 : s.version;
  db.prepare(`UPDATE scripts SET title=?, content=?, version=?, status=?, updated_at=datetime('now') WHERE id=?`)
    .run(b.title ?? s.title, b.content ?? s.content, newVersion, b.status ?? s.status, params.id);
  ok(res, db.prepare('SELECT * FROM scripts WHERE id=?').get(params.id));
});

// 검토 의견 + 상태 변경 (approve/revise/comment)
route('POST', '/api/scripts/:id/reviews', async (req, res, { auth, params }) => {
  const s = db.prepare('SELECT * FROM scripts WHERE id=?').get(params.id);
  if (!s) return bad(res, '대본을 찾을 수 없습니다.', 404);
  if (!canAccessCustomer(auth, s.customer_id)) return bad(res, '접근 권한이 없습니다.', 403);
  const b = await readBody(req);
  if (!b.comment) return bad(res, '의견 내용은 필수입니다.');
  const decision = ['approve', 'revise', 'comment'].includes(b.decision) ? b.decision : 'comment';
  db.prepare(`INSERT INTO script_reviews (script_id, reviewer_type, comment, decision) VALUES (?,?,?,?)`)
    .run(params.id, auth.type, b.comment, decision);
  const newStatus = decision === 'approve' ? 'approved' : decision === 'revise' ? 'revision' : 'review';
  db.prepare(`UPDATE scripts SET status=?, updated_at=datetime('now') WHERE id=?`).run(newStatus, params.id);
  ok(res, { ok: true, status: newStatus });
});

// ===== 고객별 AI 프롬프트 =====
route('GET', '/api/prompts', async (req, res, { auth, query }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const cid = auth.type === 'customer' ? auth.customer.id : query.get('customer_id');
  if (!cid) return bad(res, 'customer_id가 필요합니다.');
  if (!canAccessCustomer(auth, cid)) return bad(res, '접근 권한이 없습니다.', 403);
  ok(res, db.prepare('SELECT * FROM ai_prompts WHERE customer_id=? ORDER BY id DESC').all(cid));
});

route('POST', '/api/prompts', async (req, res, { auth }) => {
  if (auth?.type !== 'admin') return bad(res, '프롬프트 관리는 관리자 권한이 필요합니다.', 403);
  const b = await readBody(req);
  if (!b.customer_id || !b.name) return bad(res, 'customer_id, name 필수');
  const info = db.prepare(`INSERT INTO ai_prompts (customer_id, name, provider, model, system_prompt, user_template) VALUES (?,?,?,?,?,?)`)
    .run(b.customer_id, b.name, b.provider || 'gpt', b.model || null, b.system_prompt || '', b.user_template || '');
  ok(res, { id: info.lastInsertRowid });
});

route('PUT', '/api/prompts/:id', async (req, res, { auth, params }) => {
  if (auth?.type !== 'admin') return bad(res, '관리자 권한이 필요합니다.', 403);
  const p = db.prepare('SELECT * FROM ai_prompts WHERE id=?').get(params.id);
  if (!p) return bad(res, '프롬프트를 찾을 수 없습니다.', 404);
  const b = await readBody(req);
  db.prepare(`UPDATE ai_prompts SET name=?, provider=?, model=?, system_prompt=?, user_template=?, active=?, updated_at=datetime('now') WHERE id=?`)
    .run(b.name ?? p.name, b.provider ?? p.provider, b.model ?? p.model, b.system_prompt ?? p.system_prompt, b.user_template ?? p.user_template, b.active != null ? (b.active ? 1 : 0) : p.active, params.id);
  ok(res, db.prepare('SELECT * FROM ai_prompts WHERE id=?').get(params.id));
});

route('DELETE', '/api/prompts/:id', async (req, res, { auth, params }) => {
  if (auth?.type !== 'admin') return bad(res, '관리자 권한이 필요합니다.', 403);
  db.prepare('DELETE FROM ai_prompts WHERE id=?').run(params.id);
  ok(res, { ok: true });
});

// ===== AI 생성 (GPT/Claude) =====
route('GET', '/api/ai/config', async (req, res, { auth }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  ok(res, aiConfig());
});

route('POST', '/api/ai/generate', async (req, res, { auth }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const b = await readBody(req);
  let cid = auth.type === 'customer' ? auth.customer.id : b.customer_id;
  let provider = b.provider, model = b.model, system = b.system_prompt, userTemplate = b.user_template;
  if (b.prompt_id) {
    const p = db.prepare('SELECT * FROM ai_prompts WHERE id=?').get(b.prompt_id);
    if (!p) return bad(res, '프롬프트를 찾을 수 없습니다.', 404);
    cid = p.customer_id; provider = p.provider; model = p.model; system = p.system_prompt; userTemplate = p.user_template;
  }
  if (!canAccessCustomer(auth, cid)) return bad(res, '접근 권한이 없습니다.', 403);
  const result = await generate({ provider, model, systemPrompt: system, userTemplate, vars: b.vars || {} });
  const info = db.prepare(`INSERT INTO ai_runs (customer_id, prompt_id, provider, model, input, output, status) VALUES (?,?,?,?,?,?,?)`)
    .run(cid, b.prompt_id || null, result.provider, result.model, JSON.stringify({ system, userTemplate, vars: b.vars || {} }), result.output, result.status);
  ok(res, { id: info.lastInsertRowid, ...result });
});

route('GET', '/api/ai/runs', async (req, res, { auth, query }) => {
  if (!auth) return bad(res, '로그인이 필요합니다.', 401);
  const cid = auth.type === 'customer' ? auth.customer.id : query.get('customer_id');
  if (!cid) return bad(res, 'customer_id가 필요합니다.');
  if (!canAccessCustomer(auth, cid)) return bad(res, '접근 권한이 없습니다.', 403);
  ok(res, db.prepare('SELECT id, provider, model, output, status, created_at FROM ai_runs WHERE customer_id=? ORDER BY id DESC LIMIT 50').all(cid));
});

// ───────────────────────── 정적 파일 ─────────────────────────
async function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const safe = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const filePath = join(PUBLIC_DIR, safe);
  if (!filePath.startsWith(PUBLIC_DIR)) return bad(res, 'forbidden', 403);
  try {
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    // SPA 폴백
    try {
      const data = await readFile(join(PUBLIC_DIR, 'index.html'));
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(data);
    } catch { bad(res, 'not found', 404); }
  }
}

// ───────────────────────── 서버 ─────────────────────────
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const { pathname } = url;

    if (pathname.startsWith('/api/')) {
      const auth = getAuth(req);
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const params = match(r.pattern, pathname);
        if (params) return await r.handler(req, res, { auth, params, query: url.searchParams });
      }
      return bad(res, '존재하지 않는 API입니다.', 404);
    }
    await serveStatic(req, res, pathname);
  } catch (err) {
    console.error(err);
    bad(res, err.message || 'server error', 500);
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 마에스틱 쇼츠 관리 서버 실행: http://localhost:${PORT}`);
  console.log('   관리자: admin / maestic2026');
  console.log('   고객 예: 012 / 1012 (뉴스덕)\n');
});
