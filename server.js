'use strict';
/**
 * Sổ Thu Chi Gia Đình – server (Node.js >= 18, không cần thư viện ngoài)
 *   PORT=3000 DATA_FILE=./data/db.json node server.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createStore } = require('./lib/store');
const { getRates } = require('./lib/rates');
const { parseBankMessage } = require('./lib/bankparse');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json');
const PUBLIC = path.join(__dirname, 'public');
const store = createStore({ databaseUrl: process.env.DATABASE_URL, dataFile: DATA_FILE });

// nâng cấp dữ liệu cũ: số dư tiền mặt chung -> ví của quản trị viên; giao dịch chưa có hình thức
function migrate() {
 for (const f of Object.values(store.data.families)) {
  const o = f.settings.opening || (f.settings.opening = {});
  if (!o.wallets) {
    const owner = (f.devices.find((d) => d.owner) || f.devices[0] || {}).member || 'Chung';
    o.wallets = o.cash ? { [owner]: { cash: o.cash, bank: 0 } } : {};
    delete o.cash;
  }
  for (const t of f.txs) if (!t.method) t.method = t.source === 'bank' ? 'bank' : 'cash';
 }
}

/* ------------------------------------------------------------------ helpers */

const TX_TYPES = ['income', 'expense', 'transfer', 'gold_buy', 'gold_sell', 'usd_buy', 'usd_sell', 'save', 'withdraw'];
const METHODS = ['cash', 'bank']; // tiền mặt | chuyển khoản / tài khoản
const QTY_TYPES = ['gold_buy', 'gold_sell', 'usd_buy', 'usd_sell'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const DEFAULT_CATEGORIES = {
  expense: ['Ăn uống', 'Đi chợ', 'Nhà cửa & điện nước', 'Đi lại & xăng xe', 'Mua sắm', 'Con cái & học hành',
    'Sức khỏe', 'Hiếu hỉ & biếu tặng', 'Giải trí & du lịch', 'Điện thoại & Internet', 'Trả nợ', 'Khác'],
  income: ['Lương', 'Thưởng', 'Kinh doanh', 'Lãi tiết kiệm', 'Được cho/tặng', 'Thu nợ', 'Khác'],
};

const id = (n = 9) => crypto.randomBytes(n).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const now = () => new Date().toISOString();
const genCode = () => {
  let c = '';
  const bytes = crypto.randomBytes(8);
  for (const b of bytes) c += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return c;
};
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function send(res, status, body, headers = {}) {
  const json = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(json);
}

function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'Dữ liệu quá lớn'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJSON(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'JSON không hợp lệ');
  }
}

// giới hạn số lần nhập mã sai theo IP
const attempts = new Map();
function rateLimit(ip, max = 10, windowMs = 10 * 60 * 1000) {
  const t = Date.now();
  const a = attempts.get(ip);
  if (!a || a.reset < t) {
    attempts.set(ip, { count: 1, reset: t + windowMs });
    return;
  }
  a.count++;
  if (a.count > max) throw new HttpError(429, 'Thử quá nhiều lần, vui lòng đợi ít phút');
}

const clientIp = (req) => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;

/* ------------------------------------------------------------------ model */

function bump(f) {
  f.rev = (f.rev || 0) + 1;
  f.updatedAt = now();
  store.save(f.id);
}

function newDevice(body, { owner = false, approved = true, ua = '' } = {}) {
  const token = id(32);
  return {
    token,
    device: {
      id: id(6),
      name: str(body.deviceName, 40) || 'Thiết bị',
      member: str(body.member, 30) || 'Thành viên',
      tokenHash: sha(token),
      hookToken: id(18),
      owner,
      approved,
      ua: str(ua, 160),
      createdAt: now(),
      lastSeen: now(),
    },
  };
}

function publicDevice(d, me) {
  return {
    id: d.id, name: d.name, member: d.member, owner: !!d.owner, approved: d.approved !== false,
    ua: d.ua, createdAt: d.createdAt, lastSeen: d.lastSeen, isMe: d.id === me.id,
  };
}

function familyState(f, me) {
  return {
    rev: f.rev || 0,
    family: { id: f.id, name: f.name, code: f.code, createdAt: f.createdAt, settings: f.settings },
    me: { ...publicDevice(me, me), hookToken: me.hookToken },
    members: [...new Set([
      ...f.devices.filter((d) => d.approved !== false).map((d) => d.member),
      ...Object.keys((f.settings.opening && f.settings.opening.wallets) || {}),
      ...(f.settings.extraMembers || []),
      ...f.txs.flatMap((t) => [t.member, t.toMember]),
    ].filter(Boolean))],
    txs: f.txs,
    unparsed: f.unparsed || [],
    rules: f.rules || [],
  };
}

function validateTx(b, existing = {}) {
  const t = { ...existing };
  const type = b.type ?? existing.type;
  if (!TX_TYPES.includes(type)) throw new HttpError(400, 'Loại giao dịch không hợp lệ');
  t.type = type;
  const amount = Math.round(Number(b.amount ?? existing.amount));
  if (!(amount > 0 && amount < 1e14)) throw new HttpError(400, 'Số tiền không hợp lệ');
  t.amount = amount;
  if (QTY_TYPES.includes(type)) {
    const qty = Number(b.qty ?? existing.qty);
    if (!(qty > 0 && qty < 1e9)) throw new HttpError(400, 'Số lượng không hợp lệ');
    t.qty = Math.round(qty * 1000) / 1000;
  } else if (type === 'withdraw') {
    const p = Number('principal' in b ? b.principal : existing.principal);
    t.principal = p > 0 ? Math.round(p) : amount;
  } else {
    delete t.qty;
  }
  const method = b.method ?? existing.method ?? 'cash';
  if (!METHODS.includes(method)) throw new HttpError(400, 'Hình thức không hợp lệ');
  t.method = method;
  const time = new Date(b.time ?? existing.time ?? Date.now());
  if (isNaN(time)) throw new HttpError(400, 'Thời gian không hợp lệ');
  t.time = time.toISOString();
  t.category = str(b.category ?? existing.category, 40);
  t.note = str(b.note ?? existing.note, 300);
  if (b.member != null) t.member = str(b.member, 30);
  if (b.pending != null) t.pending = !!b.pending;
  // sổ tiết kiệm: thông tin nằm trên giao dịch "Gửi tiết kiệm"
  const BOOK = ['bookName', 'bank', 'termMonths', 'rate', 'maturity', 'expectedInterest'];
  if (type === 'save') {
    const v = (k) => (k in b ? b[k] : existing[k]);
    t.bookName = str(v('bookName'), 60);
    t.bank = str(v('bank'), 40);
    const term = Math.round(Number(v('termMonths')) || 0);
    t.termMonths = Math.min(120, Math.max(0, term));
    const rate = Number(v('rate')) || 0;
    if (rate < 0 || rate > 50) throw new HttpError(400, 'Lãi suất không hợp lệ');
    t.rate = Math.round(rate * 1000) / 1000;
    const mat = v('maturity') ? new Date(v('maturity')) : null;
    if (mat && isNaN(mat)) throw new HttpError(400, 'Ngày đáo hạn không hợp lệ');
    t.maturity = mat ? mat.toISOString() : null;
    t.expectedInterest = Math.max(0, Math.round(Number(v('expectedInterest')) || 0));
  } else for (const k of BOOK) delete t[k];
  if (type === 'withdraw') {
    const bid = 'bookId' in b ? b.bookId : existing.bookId;
    if (bid) t.bookId = str(bid, 20); else delete t.bookId;
  } else delete t.bookId;
  if (type === 'transfer') {
    t.toMember = str(b.toMember ?? existing.toMember, 30);
    t.toMethod = b.toMethod ?? existing.toMethod ?? 'bank';
    if (!t.toMember) throw new HttpError(400, 'Chọn người nhận');
    if (!METHODS.includes(t.toMethod)) throw new HttpError(400, 'Hình thức nhận không hợp lệ');
    if (t.member && t.toMember === t.member && t.toMethod === t.method)
      throw new HttpError(400, 'Người chuyển và người nhận trùng nhau');
    t.category = '';
  } else {
    delete t.toMember;
    delete t.toMethod;
  }
  return t;
}

/* -------- khớp chuyển tiền nội bộ với thông báo ngân hàng --------
 * Chồng ghi "chuyển cho vợ 2tr (chuyển khoản)": nếu tin báo -2tr của chồng
 * hoặc +2tr của vợ về sau (hay đã về trước, đang chờ duyệt) thì coi là
 * cùng một giao dịch, không ghi thêm thu/chi.
 */
const MATCH_WINDOW = 3 * 86400e3;
const near = (a, b) => Math.abs(new Date(a) - new Date(b)) <= MATCH_WINDOW;

/** tổng tiền gốc đã rút khỏi 1 sổ (bỏ qua giao dịch exceptId) */
const bookWithdrawn = (f, bookId, exceptId) => f.txs.reduce((s, x) =>
  (x.type === 'withdraw' && x.bookId === bookId && x.id !== exceptId ? s + (x.principal || x.amount) : s), 0);

/** một sổ có thể rút nhiều lần; hết gốc thì coi là đã tất toán */
function checkBook(f, t) {
  const taken = t.id ? bookWithdrawn(f, t.id) : 0;
  if (taken && t.type !== 'save') throw new HttpError(400, 'Sổ này đã có lần rút tiền, không đổi sang loại khác được');
  if (taken && t.amount < taken) throw new HttpError(400, 'Tiền gốc không được nhỏ hơn số đã rút khỏi sổ');
  if (t.type !== 'withdraw') return;
  if (t.principal > t.amount) throw new HttpError(400, 'Tiền nhận về phải ≥ tiền gốc');
  if (!t.bookId) return;
  const book = f.txs.find((x) => x.id === t.bookId && x.type === 'save');
  if (!book) throw new HttpError(400, 'Không tìm thấy sổ tiết kiệm');
  const left = book.amount - bookWithdrawn(f, t.bookId, t.id);
  if (left <= 0) throw new HttpError(400, 'Sổ này đã rút hết tiền');
  if (t.principal === t.amount) t.principal = Math.min(left, t.amount);
  if (t.principal > left) throw new HttpError(400, `Sổ chỉ còn ${left.toLocaleString('vi-VN')} ₫ tiền gốc`);
}

/* -------- tên người trong nhà -------- */
const sameName = (a, b) => String(a).normalize('NFC').toLowerCase() === String(b).normalize('NFC').toLowerCase();
const allMembers = (f) => [...new Set([
  ...f.devices.map((d) => d.member),
  ...Object.keys((f.settings.opening && f.settings.opening.wallets) || {}),
  ...(f.settings.extraMembers || []),
  ...f.txs.flatMap((t) => [t.member, t.toMember]),
  ...(f.rules || []).flatMap((r) => [r.member, r.toMember]),
].filter(Boolean))];
/** "bố" nhập trên máy mới = "Bố" đã có */
const canonMember = (f, name) => allMembers(f).find((m) => sameName(m, name)) || name;

/** đổi tên 1 người ở mọi nơi; nếu tên mới đã có thì 2 người được gộp làm một */
function renameMember(f, from, to) {
  let n = 0;
  const fix = (o, k) => { if (o[k] === from) { o[k] = to; return 1; } return 0; };
  for (const t of f.txs) { n += fix(t, 'member') | fix(t, 'toMember'); fix(t, 'updatedBy'); }
  for (const d of f.devices) fix(d, 'member');
  for (const u of f.unparsed || []) fix(u, 'member');
  for (const x of f.rules || []) {
    const hit = fix(x, 'member') | fix(x, 'toMember');
    fix(x, 'createdBy');
    // sau khi gộp, định kỳ tự chuyển cho chính mình không còn ý nghĩa
    if (hit && x.type === 'transfer' && x.member === x.toMember && x.method === x.toMethod) x.active = false;
  }
  const w = f.settings.opening && f.settings.opening.wallets;
  if (w && w[from]) {
    const a = w[from], b = w[to] || {};
    delete w[from];
    w[to] = { cash: (+a.cash || 0) + (+b.cash || 0), bank: (+a.bank || 0) + (+b.bank || 0) };
  }
  if (f.settings.extraMembers) f.settings.extraMembers = [...new Set(f.settings.extraMembers.map((x) => (x === from ? to : x)))];
  return n;
}

function absorbPendingForTransfer(f, tr) {
  let n = 0;
  const take = (pred, flag) => {
    if (tr[flag]) return;
    const i = f.txs.findIndex((x) => x.pending && x.source === 'bank' && x.amount === tr.amount && near(x.time, tr.time) && pred(x));
    if (i < 0) return;
    tr[flag] = f.txs[i].raw || true;
    f.txs.splice(i, 1);
    n++;
  };
  if (tr.method === 'bank') take((x) => x.type === 'expense' && x.member === tr.member, 'bankOut');
  if (tr.toMethod === 'bank') take((x) => x.type === 'income' && x.member === tr.toMember, 'bankIn');
  return n;
}

function matchTransferForBank(f, member, r, raw) {
  const flag = r.type === 'income' ? 'bankIn' : 'bankOut';
  const tr = f.txs.find((x) => x.type === 'transfer' && !x[flag] && x.amount === r.amount && near(x.time, r.time) &&
    (r.type === 'income' ? x.toMember === member && x.toMethod === 'bank' : x.member === member && x.method === 'bank'));
  if (!tr) return null;
  tr[flag] = raw;
  return tr;
}

/* ------------------------------------------------------------------ auth */

const seenAt = new Map();
function auth(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const ref = token && store.byToken.get(sha(token));
  if (!ref) throw new HttpError(401, 'Thiết bị chưa đăng nhập hoặc đã bị gỡ');
  const f = store.data.families[ref.familyId];
  const d = f && f.devices.find((x) => x.id === ref.deviceId);
  if (!d) throw new HttpError(401, 'Thiết bị đã bị gỡ');
  if (d.approved === false) throw new HttpError(403, 'Đang chờ chủ gia đình duyệt thiết bị này', { pending: true, familyName: f.name });
  const t = Date.now();
  if (t - (seenAt.get(d.id) || 0) > 60_000) {
    d.lastSeen = now();
    seenAt.set(d.id, t);
    store.save(f.id);
  }
  return { f, d };
}

function requireOwner(d) {
  if (!d.owner) throw new HttpError(403, 'Chỉ quản trị viên gia đình mới làm được việc này');
}

/* ------------------------------------------------------------------ routes */

const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler });
};

// Tạo gia đình mới
route('POST', '/api/family', async (req) => {
  const b = await readJSON(req);
  rateLimit(clientIp(req), 20);
  const name = str(b.familyName, 50) || 'Gia đình';
  let code;
  do code = genCode(); while (store.byCode.has(code));
  const { token, device } = newDevice(b, { owner: true, ua: req.headers['user-agent'] });
  const f = {
    id: id(8), name, code, createdAt: now(), rev: 1,
    settings: {
      requireApproval: false,
      goldType: 'ring',
      manualGold: null,
      manualUsd: null,
      opening: { wallets: {}, savings: 0, goldQty: 0, goldCost: 0, usdQty: 0, usdCost: 0 },
      categories: DEFAULT_CATEGORIES,
      budget: 0,
    },
    devices: [device],
    txs: [],
    unparsed: [],
  };
  store.data.families[f.id] = f;
  store.reindex();
  store.save(f.id);
  return { token };
});

// Vào gia đình bằng mã
route('POST', '/api/join', async (req) => {
  const b = await readJSON(req);
  rateLimit(clientIp(req));
  const fid = store.byCode.get(normCode(b.code));
  if (!fid) throw new HttpError(404, 'Mã gia đình không đúng');
  const f = store.data.families[fid];
  const approved = !f.settings.requireApproval;
  if (b.member) b.member = canonMember(f, str(b.member, 30));
  const { token, device } = newDevice(b, { approved, ua: req.headers['user-agent'] });
  f.devices.push(device);
  store.reindex();
  bump(f);
  return { token, pending: !approved, familyName: f.name };
});

route('GET', '/api/state', async (req, p, q) => {
  const { f, d } = auth(req);
  if (runRules(f)) bump(f);
  if (q.get('rev') && Number(q.get('rev')) === (f.rev || 0)) return { changed: false, rev: f.rev };
  return familyState(f, d);
});

route('GET', '/api/rates', async (req, p, q) => {
  auth(req);
  return getRates(q.get('force') === '1');
});

/* ---- giao dịch ---- */
route('POST', '/api/txs', async (req) => {
  const { f, d } = auth(req);
  const b = await readJSON(req);
  const t = validateTx(b);
  t.id = id(8);
  checkBook(f, t);
  t.member = t.member || d.member;
  t.deviceId = d.id;
  t.source = b.source === 'paste' ? 'paste' : 'manual';
  t.pending = false;
  t.createdAt = now();
  t.updatedAt = t.createdAt;
  f.txs.push(t);
  const merged = t.type === 'transfer' ? absorbPendingForTransfer(f, t) : 0;
  bump(f);
  return { tx: t, rev: f.rev, merged };
});

route('PUT', '/api/txs/:id', async (req, p) => {
  const { f, d } = auth(req);
  const b = await readJSON(req);
  const i = f.txs.findIndex((x) => x.id === p.id);
  if (i < 0) throw new HttpError(404, 'Không tìm thấy giao dịch');
  const t = validateTx(b, f.txs[i]);
  checkBook(f, t);
  if (b.pending == null) t.pending = false;
  t.updatedAt = now();
  t.updatedBy = d.member;
  const before = f.txs[i];
  f.txs[i] = t;
  // tin ngân hàng được đổi thành "chuyển tiền": đánh dấu phía đã có tin, khớp phía còn lại
  if (t.type === 'transfer' && before.type !== 'transfer' && before.source === 'bank') {
    t[before.type === 'income' ? 'bankIn' : 'bankOut'] = before.raw || true;
  }
  const merged = t.type === 'transfer' ? absorbPendingForTransfer(f, t) : 0;
  bump(f);
  return { tx: t, rev: f.rev, merged };
});

route('DELETE', '/api/txs/:id', async (req, p) => {
  const { f } = auth(req);
  const i = f.txs.findIndex((x) => x.id === p.id);
  if (i < 0) throw new HttpError(404, 'Không tìm thấy giao dịch');
  if (f.txs[i].type === 'save' && f.txs.some((x) => x.type === 'withdraw' && x.bookId === p.id))
    throw new HttpError(400, 'Sổ này đã có lần rút tiền — hãy xóa các giao dịch rút trước');
  f.txs.splice(i, 1);
  bump(f);
  return { ok: true, rev: f.rev };
});

// Đọc thử 1 tin nhắn ngân hàng (dán tay)
route('POST', '/api/parse', async (req) => {
  auth(req);
  const b = await readJSON(req);
  const r = parseBankMessage(b.text);
  if (!r) throw new HttpError(422, 'Không đọc được số tiền trong tin nhắn này');
  return r;
});

/* ---- giao dịch định kỳ hàng tháng ----
 * VD: ngày 10 hàng tháng Bố chuyển 1tr (TK) cho Con. Server tự ghi giao dịch khi đến ngày
 * (kiểm tra mỗi giờ và mỗi lần có người mở app; nếu server ngủ sẽ ghi bù các tháng bị lỡ).
 */
const RULE_TYPES = ['income', 'expense', 'transfer', 'save'];
const VN_OFFSET = 7 * 3600e3;
const vnMonth = (date = new Date()) => new Date(date.getTime() + VN_OFFSET).toISOString().slice(0, 7);
const nextMonth = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
};
function dueDate(month, day) {
  const [y, mo] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); // ngày 31 -> ngày cuối tháng
  const dd = String(Math.min(day, last)).padStart(2, '0');
  return new Date(`${month}-${dd}T08:00:00+07:00`);
}

function validateRule(b, existing = {}) {
  const tpl = validateTx({ ...existing, ...b, time: new Date().toISOString() });
  if (!RULE_TYPES.includes(tpl.type)) throw new HttpError(400, 'Định kỳ chỉ hỗ trợ: tiền vào, tiền ra, chuyển tiền, gửi tiết kiệm');
  const r = { ...existing };
  for (const k of ['type', 'amount', 'method', 'toMember', 'toMethod', 'category', 'note', 'member']) {
    if (tpl[k] !== undefined) r[k] = tpl[k]; else delete r[k];
  }
  const v = (k) => (k in b ? b[k] : existing[k]);
  r.name = str(v('name'), 60);
  const day = Math.round(Number(v('day')));
  if (!(day >= 1 && day <= 31)) throw new HttpError(400, 'Ngày trong tháng phải từ 1 đến 31');
  r.day = day;
  const mm = (x) => (/^\d{4}-\d{2}$/.test(String(x || '')) ? String(x) : null);
  r.startMonth = mm(v('startMonth')) || vnMonth();
  r.endMonth = mm(v('endMonth'));
  if (r.endMonth && r.endMonth < r.startMonth) throw new HttpError(400, 'Tháng kết thúc phải sau tháng bắt đầu');
  r.confirm = !!v('confirm');
  r.active = v('active') == null ? true : !!v('active');
  // đổi tháng bắt đầu -> tính lại tháng chạy tiếp theo
  if (!existing.nextMonth || ('startMonth' in b && b.startMonth !== existing.startMonth)) r.nextMonth = r.startMonth;
  return r;
}

/** tạo các giao dịch đã đến hạn; trả về số giao dịch được tạo */
function runRules(f, nowDate = new Date()) {
  let n = 0;
  for (const r of f.rules || []) {
    if (!r.active) continue;
    for (let guard = 0; guard < 36; guard++) {
      const m = r.nextMonth || r.startMonth;
      if (r.endMonth && m > r.endMonth) break;
      const due = dueDate(m, r.day);
      if (due > nowDate) break;
      const t = {
        id: id(8), type: r.type, amount: r.amount, method: r.method, member: r.member,
        category: r.category || '', note: [r.name, r.note].filter(Boolean).join(' · '),
        time: due.toISOString(), source: 'auto', ruleId: r.id, pending: !!r.confirm,
        createdAt: now(), updatedAt: now(),
      };
      if (r.type === 'transfer') Object.assign(t, { toMember: r.toMember, toMethod: r.toMethod });
      f.txs.push(t);
      if (t.type === 'transfer') absorbPendingForTransfer(f, t);
      r.nextMonth = nextMonth(m);
      r.lastRun = m;
      n++;
    }
  }
  return n;
}

route('POST', '/api/rules', async (req) => {
  const { f, d } = auth(req);
  const b = await readJSON(req);
  const r = validateRule({ member: d.member, ...b });
  r.id = id(8);
  r.createdBy = d.member;
  r.createdAt = now();
  (f.rules || (f.rules = [])).push(r);
  const created = runRules(f);
  bump(f);
  return { rule: r, created };
});

route('PUT', '/api/rules/:id', async (req, p) => {
  const { f } = auth(req);
  const b = await readJSON(req);
  const i = (f.rules || []).findIndex((x) => x.id === p.id);
  if (i < 0) throw new HttpError(404, 'Không tìm thấy định kỳ');
  f.rules[i] = validateRule(b, f.rules[i]);
  const created = runRules(f);
  bump(f);
  return { rule: f.rules[i], created };
});

route('DELETE', '/api/rules/:id', async (req, p) => {
  const { f } = auth(req);
  f.rules = (f.rules || []).filter((x) => x.id !== p.id);
  bump(f);
  return { ok: true };
});

route('DELETE', '/api/unparsed/:id', async (req, p) => {
  const { f } = auth(req);
  f.unparsed = (f.unparsed || []).filter((x) => x.id !== p.id);
  bump(f);
  return { ok: true };
});

/* ---- gia đình & thiết bị ---- */
route('GET', '/api/devices', async (req) => {
  const { f, d } = auth(req);
  return { devices: f.devices.map((x) => publicDevice(x, d)) };
});

route('PATCH', '/api/devices/me', async (req) => {
  const { f, d } = auth(req);
  const b = await readJSON(req);
  if (b.name != null) d.name = str(b.name, 40) || d.name;
  if (b.member != null) d.member = canonMember(f, str(b.member, 30)) || d.member;
  bump(f);
  return { ok: true };
});

// Đổi tên / gộp người: áp dụng cho mọi giao dịch cũ, số dư, định kỳ và thiết bị
route('POST', '/api/members/rename', async (req) => {
  const { f, d } = auth(req);
  const b = await readJSON(req);
  const from = str(b.from, 30);
  let to = str(b.to, 30);
  if (from !== d.member) requireOwner(d);
  const all = allMembers(f);
  if (!all.includes(from)) throw new HttpError(404, 'Không tìm thấy người này');
  if (!to) throw new HttpError(400, 'Nhập tên mới');
  const other = all.find((m) => m !== from && sameName(m, to));
  if (other) {
    if (!b.merge) throw new HttpError(409, `Đã có người tên ${other}`, { exists: other });
    to = other;
  }
  const count = from === to ? 0 : renameMember(f, from, to);
  bump(f);
  return { member: to, merged: !!other, count };
});

route('POST', '/api/devices/me/hook', async (req) => {
  const { f, d } = auth(req);
  d.hookToken = id(18);
  store.reindex();
  bump(f);
  return { hookToken: d.hookToken };
});

route('PATCH', '/api/devices/:id', async (req, p) => {
  const { f, d } = auth(req);
  requireOwner(d);
  const b = await readJSON(req);
  const t = f.devices.find((x) => x.id === p.id);
  if (!t) throw new HttpError(404, 'Không tìm thấy thiết bị');
  if (b.approved != null) t.approved = !!b.approved;
  if (b.owner != null) {
    if (!b.owner && f.devices.filter((x) => x.owner).length <= 1 && t.owner)
      throw new HttpError(400, 'Gia đình cần ít nhất 1 quản trị viên');
    t.owner = !!b.owner;
  }
  if (b.member != null) t.member = str(b.member, 30) || t.member;
  if (b.name != null) t.name = str(b.name, 40) || t.name;
  bump(f);
  return { ok: true };
});

route('DELETE', '/api/devices/:id', async (req, p) => {
  const { f, d } = auth(req);
  if (p.id !== d.id) requireOwner(d);
  const t = f.devices.find((x) => x.id === p.id);
  if (!t) throw new HttpError(404, 'Không tìm thấy thiết bị');
  if (t.owner && f.devices.filter((x) => x.owner && x.approved !== false).length <= 1 && f.devices.length > 1)
    throw new HttpError(400, 'Hãy chỉ định quản trị viên khác trước khi gỡ thiết bị này');
  f.devices = f.devices.filter((x) => x.id !== p.id);
  if (!f.devices.length) {
    delete store.data.families[f.id];
  }
  store.reindex();
  bump(f);
  return { ok: true };
});

route('POST', '/api/family/code', async (req) => {
  const { f, d } = auth(req);
  requireOwner(d);
  let code;
  do code = genCode(); while (store.byCode.has(code));
  f.code = code;
  store.reindex();
  bump(f);
  return { code };
});

route('PUT', '/api/family/settings', async (req) => {
  const { f, d } = auth(req);
  const b = await readJSON(req);
  const s = f.settings;
  if (b.name != null) {
    requireOwner(d);
    f.name = str(b.name, 50) || f.name;
  }
  if (b.requireApproval != null) {
    requireOwner(d);
    s.requireApproval = !!b.requireApproval;
  }
  if (b.goldType != null) s.goldType = b.goldType === 'bar' ? 'bar' : 'ring';
  const price = (v) => (v && Number(v.buy) > 0 && Number(v.sell) > 0 ? { buy: Math.round(+v.buy), sell: Math.round(+v.sell), at: now() } : null);
  if ('manualGold' in b) s.manualGold = price(b.manualGold);
  if ('manualUsd' in b) s.manualUsd = price(b.manualUsd);
  if (b.opening) {
    const o = {};
    for (const k of ['savings', 'goldQty', 'goldCost', 'usdQty', 'usdCost']) {
      const v = Number(b.opening[k]);
      o[k] = Number.isFinite(v) ? v : 0;
    }
    o.wallets = {};
    for (const [m, w] of Object.entries(b.opening.wallets || {}).slice(0, 30)) {
      const name = str(m, 30);
      if (!name) continue;
      const cash = Math.round(Number(w && w.cash) || 0), bank = Math.round(Number(w && w.bank) || 0);
      o.wallets[name] = { cash, bank };
    }
    s.opening = o;
  }
  if (Array.isArray(b.extraMembers)) {
    s.extraMembers = [...new Set(b.extraMembers.map((x) => str(x, 30)).filter(Boolean))].slice(0, 20);
  }
  if (b.budget != null) s.budget = Math.max(0, Math.round(Number(b.budget) || 0));
  if (b.categories) {
    const clean = (arr) => [...new Set((Array.isArray(arr) ? arr : []).map((x) => str(x, 40)).filter(Boolean))].slice(0, 40);
    const e = clean(b.categories.expense);
    const i = clean(b.categories.income);
    if (e.length) s.categories.expense = e;
    if (i.length) s.categories.income = i;
  }
  bump(f);
  return { settings: s };
});

/* ---- webhook nhận thông báo ngân hàng ----
 * POST /hook/<token>  body: text thuần, hoặc JSON {text|message|body|content|title}
 * GET  /hook/<token>?text=...  (cho app chuyển tiếp chỉ hỗ trợ GET)
 */
async function hookHandler(req, p, q) {
  const ref = store.byHook.get(p.token);
  if (!ref) throw new HttpError(404, 'Webhook không tồn tại');
  const f = store.data.families[ref.familyId];
  const d = f && f.devices.find((x) => x.id === ref.deviceId);
  if (!d) throw new HttpError(404, 'Webhook không tồn tại');
  let text = q.get('text') || q.get('message') || '';
  if (req.method === 'POST') {
    const raw = await readBody(req, 64 * 1024);
    try {
      const j = JSON.parse(raw);
      text = typeof j === 'string' ? j : [j.title, j.text || j.message || j.body || j.content || j.msg || j.sms].filter(Boolean).join('\n');
    } catch {
      if (/^[\w%+.-]+=/.test(raw) && raw.includes('=')) {
        const u = new URLSearchParams(raw);
        text = u.get('text') || u.get('message') || u.get('body') || u.get('content') || raw;
      } else text = raw || text;
    }
  }
  text = String(text || '').trim().slice(0, 2000);
  if (!text) throw new HttpError(400, 'Thiếu nội dung tin nhắn');

  // chống trùng (app chuyển tiếp hay gửi 2 lần)
  const h = sha(text);
  const dupe = f.txs.find((t) => t.rawHash === h && Date.now() - new Date(t.createdAt) < 6 * 3600e3);
  if (dupe) return { ok: true, duplicate: true };

  const r = parseBankMessage(text);
  if (!r) {
    f.unparsed = [{ id: id(6), text, member: d.member, at: now() }, ...(f.unparsed || [])].slice(0, 30);
    bump(f);
    return { ok: false, message: 'Không đọc được số tiền, đã lưu vào mục chờ xử lý' };
  }
  const tr = matchTransferForBank(f, d.member, r, text);
  if (tr) {
    bump(f);
    return { ok: true, matchedTransfer: tr.id };
  }
  const t = {
    id: id(8),
    type: r.type,
    method: 'bank',
    amount: r.amount,
    time: r.time,
    category: '',
    note: [r.bank, r.note].filter(Boolean).join(' · ').slice(0, 300),
    member: d.member,
    deviceId: d.id,
    source: 'bank',
    bank: r.bank,
    balance: r.balance,
    raw: text,
    rawHash: h,
    pending: true,
    createdAt: now(),
    updatedAt: now(),
  };
  f.txs.push(t);
  bump(f);
  return { ok: true, tx: { type: t.type, amount: t.amount, time: t.time } };
}
route('POST', '/hook/:token', hookHandler);
route('GET', '/hook/:token', hookHandler);

route('GET', '/api/health', async () => ({ ok: true, time: now(), storage: store.kind.startsWith('file') ? 'file' : 'postgres' }));

/* ------------------------------------------------------------------ static */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon',
};

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || rel === '/sw.js' ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(buf);
  });
}

/* ------------------------------------------------------------------ server */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const isApi = url.pathname.startsWith('/api/') || url.pathname.startsWith('/hook/');
  if (isApi && req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }
  if (!isApi) return serveStatic(req, res, url.pathname);
  try {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.re);
      if (!m) continue;
      const params = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const out = await r.handler(req, params, url.searchParams);
      return send(res, 200, out, url.pathname.startsWith('/hook/') ? { 'Access-Control-Allow-Origin': '*' } : {});
    }
    throw new HttpError(404, 'Không tìm thấy');
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...(e.extra || {}) });
    console.error(e);
    return send(res, 500, { error: 'Lỗi máy chủ' });
  }
});

async function shutdown() {
  try {
    await (store.close ? store.close() : store.flush());
  } catch (e) {
    console.error(e);
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function start() {
  await store.init();
  migrate();
  server.listen(PORT, () => console.log(`Sổ Thu Chi Gia Đình chạy tại cổng ${PORT} (lưu trữ: ${store.kind})`));
  getRates().catch(() => {});

  // chạy giao dịch định kỳ mỗi giờ
  const tick = () => {
    for (const f of Object.values(store.data.families)) if (runRules(f)) bump(f);
  };
  tick();
  setInterval(tick, 3600e3).unref();

  if (!process.env.DATABASE_URL && process.env.RENDER)
    console.warn('CẢNH BÁO: chưa đặt DATABASE_URL – dữ liệu sẽ MẤT khi Render khởi động lại!');

  // Render gói free "ngủ" sau 15 phút không có truy cập -> tự gọi mình mỗi 10 phút để luôn thức
  // (750 giờ miễn phí/tháng đủ chạy 24/7 cho 1 dịch vụ). Tắt bằng KEEP_AWAKE=0.
  const selfUrl = process.env.RENDER_EXTERNAL_URL || process.env.KEEP_AWAKE_URL;
  if (selfUrl && process.env.KEEP_AWAKE !== '0') {
    setInterval(() => fetch(selfUrl.replace(/\/$/, '') + '/api/health').catch(() => {}), 10 * 60 * 1000).unref();
  }
}

if (require.main === module) {
  start().catch((e) => {
    console.error('Không khởi động được:', e.message);
    process.exit(1);
  });
}

module.exports = { server, store, start, runRules, dueDate, checkBook, renameMember, validateTx };
