'use strict';
/* Sổ Thu Chi Gia Đình – frontend (không framework) */

/* ============================================================ utilities */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('vi-VN');
const fmt = (n) => nf.format(Math.round(n || 0)) + ' ₫';
const fmtN = (n, d = 0) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: d }).format(n || 0);
const fmtSigned = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
function fmtShort(n) {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e9) return s + fmtN(a / 1e9, a >= 1e10 ? 1 : 2) + ' tỷ';
  if (a >= 1e6) return s + fmtN(a / 1e6, a >= 1e8 ? 0 : 1) + ' tr';
  if (a >= 1e3) return s + fmtN(a / 1e3, 0) + 'k';
  return s + fmtN(a);
}
const pad = (n) => String(n).padStart(2, '0');
const ym = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const monthLabel = (k) => { const [y, m] = k.split('-'); return `Tháng ${+m}/${y}`; };
const shiftMonth = (k, n) => { const [y, m] = k.split('-').map(Number); return ym(new Date(y, m - 1 + n, 1)); };
const toLocalInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtTime = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtDate = (iso) => { const d = new Date(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const WD = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
function dayLabel(iso) {
  const d = new Date(iso), t = new Date();
  const y = new Date(); y.setDate(t.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, t)) return 'Hôm nay';
  if (same(d, y)) return 'Hôm qua';
  return `${WD[d.getDay()]}, ${fmtDate(iso)}`;
}
function ago(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 90) return 'vừa xong';
  if (s < 3600) return Math.round(s / 60) + ' phút trước';
  if (s < 86400) return Math.round(s / 3600) + ' giờ trước';
  return Math.round(s / 86400) + ' ngày trước';
}
const parseMoney = (s) => { const n = parseInt(String(s || '').replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : 0; };
const parseQty = (s) => { const n = parseFloat(String(s || '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

const TYPES = {
  expense: { label: 'Tiền ra', e: '💸', sign: -1 },
  income: { label: 'Tiền vào', e: '💰', sign: 1 },
  transfer: { label: 'Chuyển tiền', e: '🔁', sign: 0 },
  gold_buy: { label: 'Mua vàng', e: '🟡', sign: -1 },
  gold_sell: { label: 'Bán vàng', e: '🪙', sign: 1 },
  save: { label: 'Gửi tiết kiệm', e: '🏦', sign: -1 },
  withdraw: { label: 'Rút tiết kiệm', e: '🏧', sign: 1 },
  usd_buy: { label: 'Mua USD', e: '💵', sign: -1 },
  usd_sell: { label: 'Bán USD', e: '💱', sign: 1 },
};
const CAT_ICON = {
  'Ăn uống': '🍜', 'Đi chợ': '🛒', 'Nhà cửa & điện nước': '🏠', 'Đi lại & xăng xe': '🛵', 'Mua sắm': '🛍️',
  'Con cái & học hành': '🎒', 'Sức khỏe': '💊', 'Hiếu hỉ & biếu tặng': '🎁', 'Giải trí & du lịch': '🎬',
  'Điện thoại & Internet': '📶', 'Trả nợ': '📄', 'Lương': '💼', 'Thưởng': '🎉', 'Kinh doanh': '📈',
  'Lãi tiết kiệm': '🏦', 'Được cho/tặng': '🧧', 'Thu nợ': '📥',
};
// thứ tự ở đây là thứ tự nút trong form; chuyển khoản đứng trước và là mặc định
const METHOD = { bank: { label: 'Chuyển khoản', short: 'CK', e: '🏦' }, cash: { label: 'Tiền mặt', short: 'TM', e: '💵' } };
const methodOf = (t) => t.method || (t.source === 'bank' ? 'bank' : 'cash');
const iconOf = (t) => (t.type === 'income' || t.type === 'expense') ? (CAT_ICON[t.category] || TYPES[t.type].e) : TYPES[t.type].e;

/* ============================================================ state & api */
const S = {
  token: localStorage.getItem('tc_token') || '',
  data: null, // familyState
  rates: null,
  month: ym(new Date()),
  filter: 'all',
  query: '',
  member: '', // lọc theo người ở trang Giao dịch
  span: 0, // >0: trang Giao dịch xem gộp nhiều tháng, tính lùi từ S.month
  showTable: false,
  range: localStorage.getItem('tc_range') === '12' ? 12 : 6,
  allCats: false,
};

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let j = {};
  try { j = await res.json(); } catch { /* ignore */ }
  if (!res.ok) {
    const e = new Error(j.error || 'Lỗi kết nối (' + res.status + ')');
    e.status = res.status; e.data = j;
    throw e;
  }
  return j;
}

function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), ms);
}

async function loadState(force) {
  try {
    const r = await api('/api/state' + (S.data && !force ? '?rev=' + S.data.rev : ''));
    if (r.changed === false) return false;
    S.data = r;
    return true;
  } catch (e) {
    if (e.status === 401) { logout(true); throw e; }
    if (e.status === 403 && e.data && e.data.pending) { S.pending = e.data; S.data = null; throw e; }
    throw e;
  }
}

async function loadRates(force) {
  try {
    S.rates = await api('/api/rates' + (force ? '?force=1' : ''));
    if (S.rates.errors && S.rates.errors.length) console.warn('Rates:', S.rates.errors);
  } catch (e) { console.warn(e); }
}

function logout(silent) {
  localStorage.removeItem('tc_token');
  S.token = ''; S.data = null;
  if (!silent) toast('Đã thoát khỏi gia đình');
  render();
}

/* ============================================================ sáng / tối */
const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2z"/></svg>';
const isDark = () => document.documentElement.dataset.theme === 'dark';
const sysDark = window.matchMedia('(prefers-color-scheme: dark)');
function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  // chọn trùng với máy thì bỏ ghi nhớ, để app lại tự theo cài đặt của máy
  if (next === (sysDark.matches ? 'dark' : 'light')) localStorage.removeItem('tc_theme'); else localStorage.setItem('tc_theme', next);
  window.applyTheme(); render();
}
sysDark.addEventListener('change', () => { window.applyTheme(); if (S.data && $('#sheet').hidden) render(); });
document.addEventListener('click', (e) => { if (e.target.closest('[data-theme-toggle]')) toggleTheme(); });

/* ============================================================ computations */
function prices() {
  const st = S.data.family.settings;
  const r = S.rates || {};
  let gold = null, goldSrc = '', goldAt = null;
  if (st.manualGold) { gold = st.manualGold; goldSrc = 'Nhập tay'; goldAt = st.manualGold.at; }
  else if (r.gold) {
    gold = (st.goldType === 'bar' ? r.gold.bar : r.gold.ring) || r.gold.ring;
    goldSrc = r.gold.source; goldAt = r.goldAt;
  }
  let usd = null, usdSrc = '', usdAt = null;
  if (st.manualUsd) { usd = st.manualUsd; usdSrc = 'Nhập tay'; usdAt = st.manualUsd.at; }
  else if (r.usd) { usd = r.usd; usdSrc = r.usd.source; usdAt = r.usdAt; }
  return { gold, goldSrc, goldAt, usd, usdSrc, usdAt };
}

function holdings() {
  const st = S.data.family.settings;
  const o = st.opening || {};
  const txs = [...S.data.txs].sort((a, b) => a.time.localeCompare(b.time));
  // ví theo từng người: { 'Bố': { cash, bank }, ... }
  const wallets = {};
  const W = (m) => wallets[m || '?'] || (wallets[m || '?'] = { cash: 0, bank: 0 });
  const add = (m, method, v) => { W(m)[method === 'bank' ? 'bank' : 'cash'] += v; };
  for (const [m, w] of Object.entries(o.wallets || {})) { add(m, 'cash', +w.cash || 0); add(m, 'bank', +w.bank || 0); }
  if (o.cash) add('Chung', 'cash', +o.cash); // dữ liệu cũ
  let savings = +o.savings || 0;
  const g = { qty: +o.goldQty || 0, cost: +o.goldCost || 0, realized: 0 };
  const u = { qty: +o.usdQty || 0, cost: +o.usdCost || 0, realized: 0 };
  let interest = 0;
  const sell = (h, q, amount) => {
    const avg = h.qty > 0 ? h.cost / h.qty : 0;
    const take = Math.min(q, h.qty);
    h.realized += amount - avg * q;
    h.cost -= avg * take;
    h.qty = Math.max(0, h.qty - q);
    if (h.qty < 1e-9) { h.qty = 0; h.cost = 0; }
  };
  for (const t of txs) {
    const m = t.member, me = methodOf(t), a = t.amount;
    switch (t.type) {
      case 'income': add(m, me, a); break;
      case 'expense': add(m, me, -a); break;
      case 'transfer': add(m, me, -a); add(t.toMember, t.toMethod, a); break;
      case 'gold_buy': add(m, me, -a); g.qty += t.qty; g.cost += a; break;
      case 'gold_sell': add(m, me, a); sell(g, t.qty, a); break;
      case 'usd_buy': add(m, me, -a); u.qty += t.qty; u.cost += a; break;
      case 'usd_sell': add(m, me, a); sell(u, t.qty, a); break;
      case 'save': add(m, me, -a); savings += a; break;
      case 'withdraw': {
        const p = t.principal || a;
        add(m, me, a); savings -= p; interest += a - p; break;
      }
    }
  }
  for (const k of Object.keys(wallets)) if (!wallets[k].cash && !wallets[k].bank && !S.data.members.includes(k)) delete wallets[k];
  const cashTotal = Object.values(wallets).reduce((s, w) => s + w.cash, 0);
  const bankTotal = Object.values(wallets).reduce((s, w) => s + w.bank, 0);
  const p = prices();
  const goldValue = p.gold ? g.qty * p.gold.buy : g.cost;
  const usdValue = p.usd ? u.qty * p.usd.buy : u.cost;
  const total = cashTotal + bankTotal + savings + goldValue + usdValue;
  return { wallets, cashTotal, bankTotal, cash: cashTotal + bankTotal, savings, gold: g, usd: u, goldValue, usdValue, total, interest, p };
}

/* ---- sổ tiết kiệm ---- */
const TERMS = [0, 1, 2, 3, 6, 9, 12, 13, 18, 24, 36];
const termLabel = (m) => (m ? m + ' tháng' : 'Không kỳ hạn');
const DAY = 86400e3;
function addMonths(iso, m) {
  const d = new Date(iso), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + m);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.toISOString();
}
/** lãi = gốc × lãi suất/năm × số ngày / 365 (cách tính phổ biến của ngân hàng VN) */
const calcInterest = (principal, rate, from, to) => Math.max(0, Math.round(principal * (rate / 100) * ((new Date(to) - new Date(from)) / DAY) / 365));
const toDateInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function books() {
  const wds = new Map();
  for (const t of S.data.txs) if (t.type === 'withdraw' && t.bookId) wds.set(t.bookId, [...(wds.get(t.bookId) || []), t]);
  const now = Date.now();
  return S.data.txs.filter((t) => t.type === 'save').map((t) => {
    const outs = (wds.get(t.id) || []).sort((a, b) => a.time.localeCompare(b.time));
    const taken = outs.reduce((s, x) => s + (x.principal || x.amount), 0);
    const got = outs.reduce((s, x) => s + x.amount, 0);
    const left = Math.max(0, t.amount - taken); // tiền gốc còn trong sổ
    const mat = t.maturity ? new Date(t.maturity).getTime() : null;
    const start = new Date(t.time).getTime();
    const full = t.expectedInterest || (t.rate && t.maturity ? calcInterest(t.amount, t.rate, t.time, t.maturity) : 0);
    return {
      id: t.id, tx: t, name: t.bookName || t.bank || 'Sổ tiết kiệm', bank: t.bank || '', member: t.member,
      original: t.amount, principal: left, taken, got, earned: got - taken, outs,
      start: t.time, termMonths: t.termMonths || 0, rate: t.rate || 0, maturity: t.maturity,
      expected: Math.round(full * left / t.amount), // lãi chỉ tính trên phần gốc còn lại
      accrued: t.rate ? calcInterest(left, t.rate, t.time, new Date(Math.min(now, mat || now)).toISOString()) : 0,
      close: left <= 0 ? outs[outs.length - 1] : null,
      daysLeft: mat ? Math.ceil((mat - now) / DAY) : null,
      progress: mat ? Math.min(1, Math.max(0, (now - start) / (mat - start || 1))) : null,
    };
  }).sort((a, b) => (a.close ? 1 : 0) - (b.close ? 1 : 0) || (a.maturity || '9').localeCompare(b.maturity || '9'));
}
/** các lần rút tiết kiệm chưa gắn với sổ nào */
const looseWithdraws = () => S.data.txs.filter((t) => t.type === 'withdraw' && !t.bookId);

function bookCardHTML(b) {
  const due = b.daysLeft != null && b.daysLeft <= 0, soon = b.daysLeft != null && b.daysLeft > 0 && b.daysLeft <= 7;
  return `<div class="book ${b.close ? 'closed' : ''}" data-book="${esc(b.id)}">
    <div class="row"><b>🏦 ${esc(b.name)}</b><b class="num">${fmtShort(b.close ? b.original : b.principal)}</b></div>
    ${b.taken && !b.close ? `<div class="small">Gửi ${fmtShort(b.original)} · đã rút <b class="neg">−${fmtShort(b.taken)}</b> · còn <b>${fmtShort(b.principal)}</b></div>` : ''}
    <div class="small muted">${esc(b.member || '')} · ${termLabel(b.termMonths)}${b.rate ? ' · ' + fmtN(b.rate, 2) + '%/năm' : ''}</div>
    ${b.close ? `<div class="small">✅ Đã tất toán ${fmtDate(b.close.time)} · nhận ${fmtShort(b.got)}${b.earned > 0 ? ` (lãi <span class="pos">${fmtShort(b.earned)}</span>)` : ''}</div>`
    : b.maturity ? `<div class="progress" style="margin-top:8px"><span style="width:${(b.progress * 100).toFixed(1)}%"></span></div>
      <div class="row small" style="margin-top:6px"><span>${fmtDate(b.start)} → <b>${fmtDate(b.maturity)}</b></span>
        <span class="${due ? 'neg' : soon ? 'warn' : 'muted'}">${due ? '⏰ Đã đến hạn' : soon ? `⏳ còn ${b.daysLeft} ngày` : `còn ${b.daysLeft} ngày`}</span></div>
      <div class="row small"><span class="muted">Lãi dự kiến</span><b class="pos num">+${fmt(b.expected)}</b></div>
      <div class="row small"><span class="muted">Nhận khi đáo hạn</span><b class="num">${fmt(b.principal + b.expected)}</b></div>`
    : `<div class="small muted">Gửi từ ${fmtDate(b.start)}${b.accrued ? ` · lãi tạm tính ${fmtShort(b.accrued)}` : ''}</div>`}
  </div>`;
}

function openBookSheet(b) {
  openSheet(`<h3>${esc(b.name)}<button data-close>✕</button></h3>
    <div class="kv"><span>Người đứng tên</span><b>${esc(b.member || '')}</b></div>
    ${b.bank && b.bank !== b.name ? `<div class="kv"><span>Ngân hàng</span><b>${esc(b.bank)}</b></div>` : ''}
    <div class="kv"><span>Tiền gốc đã gửi</span><b class="num">${fmt(b.original)}</b></div>
    ${b.outs.map((x) => `<div class="kv tap" data-out="${esc(x.id)}"><span>Rút ngày ${fmtDate(x.time)}</span><b class="num"><span class="neg">−${fmt(x.principal || x.amount)}</span>${x.amount > x.principal ? ` <span class="small pos">lãi ${fmtShort(x.amount - x.principal)}</span>` : ''} ›</b></div>`).join('')}
    ${b.outs.length ? `<div class="kv"><span>Còn trong sổ</span><b class="num big">${fmt(b.principal)}</b></div>` : ''}
    <div class="kv"><span>Ngày gửi</span><b>${fmtDate(b.start)}</b></div>
    <div class="kv"><span>Kỳ hạn</span><b>${termLabel(b.termMonths)}</b></div>
    <div class="kv"><span>Lãi suất</span><b>${b.rate ? fmtN(b.rate, 2) + '%/năm' : '—'}</b></div>
    ${b.maturity ? `<div class="kv"><span>Ngày đáo hạn</span><b>${fmtDate(b.maturity)}${!b.close && b.daysLeft > 0 ? ` (còn ${b.daysLeft} ngày)` : ''}</b></div>` : ''}
    ${!b.close ? `<div class="kv"><span>Lãi dự kiến</span><b class="num pos">+${fmt(b.expected)}</b></div><div class="kv"><span>Lãi tạm tính đến hôm nay</span><b class="num">${fmt(b.accrued)}</b></div>` : ''}
    ${b.close ? `<div class="kv"><span>Đã tất toán</span><b>${fmtDate(b.close.time)} · nhận ${fmt(b.got)}</b></div>` : ''}
    <div style="height:14px"></div>
    ${b.close ? '' : `<button class="btn" id="bk-part">Rút một phần</button>
      <button class="btn ghost" id="bk-close">Tất toán, rút hết ${fmtShort(b.principal)}</button>
      ${b.maturity ? '<button class="btn ghost" id="bk-renew">🔁 Tái tục sang kỳ mới</button>' : ''}`}
    <button class="btn ghost" id="bk-edit">✏️ Sửa thông tin sổ</button>`);
  if ($('#bk-close')) $('#bk-close').onclick = () => openTxSheet(null, { type: 'withdraw', bookId: b.id, full: true });
  if ($('#bk-part')) $('#bk-part').onclick = () => openTxSheet(null, { type: 'withdraw', bookId: b.id });
  $$('[data-out]').forEach((el) => el.onclick = () => openTxSheet(S.data.txs.find((t) => t.id === el.dataset.out)));
  if ($('#bk-edit')) $('#bk-edit').onclick = () => openTxSheet(b.tx);
  if ($('#bk-renew')) $('#bk-renew').onclick = () => openRenewSheet(b);
}

function openRenewSheet(b) {
  const start = b.maturity;
  openSheet(`<h3>Tái tục sổ<button data-close>✕</button></h3>
    <p class="small muted" style="margin-top:0">Tất toán sổ cũ ngày ${fmtDate(start)} và mở sổ mới cùng ngày.</p>
    <div class="field"><label>Lãi thực nhận kỳ cũ</label><input class="input" id="rn-int" inputmode="numeric" value="${nf.format(b.expected)}"></div>
    <div class="field"><label>Tiền lãi</label><div class="mseg"><button type="button" data-rn="in" class="on">Nhập vào gốc</button><button type="button" data-rn="out">Rút ra (về ${METHOD[methodOf(b.tx)].label.toLowerCase()})</button></div></div>
    <div class="row2"><div class="field"><label>Kỳ hạn mới</label><select class="input" id="rn-term">${TERMS.filter(Boolean).map((m) => `<option value="${m}" ${m === b.termMonths ? 'selected' : ''}>${termLabel(m)}</option>`).join('')}</select></div>
      <div class="field"><label>Lãi suất mới (%/năm)</label><input class="input" id="rn-rate" inputmode="decimal" value="${String(b.rate).replace('.', ',')}"></div></div>
    <div class="raw" id="rn-sum"></div>
    <button class="btn" id="rn-go">Tái tục</button>`);
  let mode = 'in';
  moneyInput($('#rn-int'));
  const calc = () => {
    const int = parseMoney($('#rn-int').value), term = +$('#rn-term').value, rate = parseQty($('#rn-rate').value);
    const principal = b.principal + (mode === 'in' ? int : 0);
    const mat = addMonths(start, term);
    const exp = calcInterest(principal, rate, start, mat);
    $('#rn-sum').innerHTML = `Sổ mới: gốc <b>${fmt(principal)}</b> · ${termLabel(term)} · ${fmtN(rate, 2)}%<br>Đáo hạn <b>${fmtDate(mat)}</b> · lãi dự kiến <b class="pos">+${fmt(exp)}</b>`;
    return { int, term, rate, principal, mat, exp };
  };
  $$('[data-rn]').forEach((x) => x.onclick = () => { mode = x.dataset.rn; $$('[data-rn]').forEach((y) => y.classList.toggle('on', y === x)); calc(); });
  ['#rn-int', '#rn-rate'].forEach((i) => $(i).addEventListener('input', calc)); $('#rn-term').onchange = calc;
  calc();
  $('#rn-go').onclick = async () => {
    const c = calc();
    const method = methodOf(b.tx);
    try {
      await api('/api/txs', { method: 'POST', body: { type: 'withdraw', bookId: b.id, amount: b.principal + c.int, principal: b.principal, time: start, member: b.member, method, note: 'Tái tục ' + b.name } });
      await api('/api/txs', { method: 'POST', body: { type: 'save', amount: c.principal, time: start, member: b.member, method, bookName: b.tx.bookName, bank: b.bank, termMonths: c.term, rate: c.rate, maturity: c.mat, expectedInterest: c.exp, note: 'Tái tục' } });
      closeSheet(); await loadState(true); render(); toast('Đã tái tục sổ ' + b.name);
    } catch (e) { toast(e.message); }
  };
}

/* ---- giao dịch định kỳ ---- */
const RULE_TYPES = ['income', 'expense', 'transfer', 'save'];
function ruleNext(r) {
  const m = r.nextMonth || r.startMonth;
  if (!m || (r.endMonth && m > r.endMonth)) return null;
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(y, mo, 0).getDate();
  return new Date(y, mo - 1, Math.min(r.day, last), 8);
}
const ruleNextStr = (r) => { const d = ruleNext(r); return d ? fmtDate(d.toISOString()) : 'đã kết thúc'; };
function ruleLine(r) {
  const what = r.type === 'transfer' ? `${r.member} → ${r.toMember}` : `${TYPES[r.type].label} · ${r.member}`;
  return { title: r.name || what, sub: `${r.day === 31 ? 'Cuối' : 'Ngày ' + r.day} hàng tháng · ${what} · ${METHOD[r.method || 'cash'].e}${r.type === 'transfer' ? '→' + METHOD[r.toMethod || 'bank'].e : ''}` };
}
function upcomingRules(days = 7) {
  const lim = Date.now() + days * DAY;
  return (S.data.rules || []).filter((r) => r.active).map((r) => ({ r, d: ruleNext(r) })).filter((x) => x.d && x.d.getTime() <= lim).sort((a, b) => a.d - b.d);
}
function openRulesSheet() {
  const rules = S.data.rules || [];
  openSheet(`<h3>Định kỳ hàng tháng<button data-close>✕</button></h3>
    <p class="small muted" style="margin-top:0">Tự ghi giao dịch vào ngày cố định mỗi tháng. VD: ngày 10 Bố chuyển 1 triệu tiết kiệm cho Con, ngày 5 đóng học phí, ngày 1 nhận lương.</p>
    <div id="rules-list">${rules.length ? rules.map((r) => { const l = ruleLine(r); return `<div class="book ${r.active ? '' : 'closed'}" data-rule="${esc(r.id)}">
      <div class="row"><b>${r.type === 'transfer' ? '🔁' : TYPES[r.type].e} ${esc(l.title)}</b><b class="num">${fmtShort(r.amount)}</b></div>
      <div class="small muted">${esc(l.sub)}</div>
      <div class="small" style="margin-top:4px">${r.active ? `Lần tới: <b>${ruleNextStr(r)}</b>` : '⏸ Tạm dừng'}${r.confirm ? ' · cần xác nhận' : ''}${r.endMonth ? ' · đến ' + esc(r.endMonth.split('-').reverse().join('/')) : ''}</div></div>`; }).join('')
      : '<div class="empty">Chưa có định kỳ nào</div>'}</div>
    <button class="btn" id="rule-new">+ Thêm định kỳ</button>`);
  $('#rule-new').onclick = () => openTxSheet(null, { asRule: true });
  $$('[data-rule]').forEach((el) => el.onclick = () => openTxSheet(rules.find((r) => r.id === el.dataset.rule), { asRule: true }));
}

function monthTxs(key) {
  return S.data.txs.filter((t) => ym(new Date(t.time)) === key);
}

/** phần được tính là thu / chi của 1 giao dịch (rút tiết kiệm: chỉ phần lãi là thu) */
const inOf = (t) => (t.type === 'income' ? t.amount : t.type === 'withdraw' && t.principal ? Math.max(0, t.amount - t.principal) : 0);
const outOf = (t) => (t.type === 'expense' ? t.amount : 0);

function monthSummary(key) {
  let income = 0, expense = 0;
  const byCat = new Map(), byMember = new Map();
  const byMethod = { cash: 0, bank: 0 };
  for (const t of monthTxs(key)) {
    income += inOf(t);
    if (t.type === 'expense') {
      expense += t.amount;
      byMethod[methodOf(t)] += t.amount;
      const c = t.category || 'Chưa phân loại';
      byCat.set(c, (byCat.get(c) || 0) + t.amount);
      byMember.set(t.member || '?', (byMember.get(t.member || '?') || 0) + t.amount);
    }
  }
  const sortDesc = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  return { income, expense, net: income - expense, cats: sortDesc(byCat), members: sortDesc(byMember), byMethod };
}

/* ============================================================ tooltip */
const tip = {
  show(html, x, y) {
    const el = $('#tip');
    el.innerHTML = html; el.hidden = false;
    const r = el.getBoundingClientRect();
    let left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2));
    let top = y - r.height - 12;
    if (top < 8) top = y + 16;
    el.style.left = left + 'px'; el.style.top = top + 'px';
  },
  hide() { $('#tip').hidden = true; $$('.hit.on').forEach((h) => h.classList.remove('on')); },
};
document.addEventListener('scroll', () => tip.hide(), { passive: true });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.hit,[data-tip]')) tip.hide(); });

/* ============================================================ render root */
const app = $('#app');

function render() {
  tip.hide();
  if (!S.token) { $('#tabbar').hidden = true; return renderWelcome(); }
  if (S.pending) { $('#tabbar').hidden = true; return renderPending(); }
  if (!S.data) { app.innerHTML = '<div class="empty">Đang tải…</div>'; return; }
  $('#tabbar').hidden = false;
  const route = (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
  $$('#tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === route));
  ({ home: renderHome, txs: renderTxs, assets: renderAssets, settings: renderSettings }[route] || renderHome)();
}

function header(title, sub) {
  const me = S.data.me;
  return `<div class="top"><div style="flex:1;min-width:0"><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>
    <button class="theme-btn" data-theme-toggle aria-label="${isDark() ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}">${isDark() ? ICON_SUN : ICON_MOON}</button>
    <span class="chip-me">👤 ${esc(me.member)}</span></div>`;
}
const monthBar = () => `<div class="monthbar"><button data-m="-1" aria-label="Tháng trước">‹</button><b>${monthLabel(S.month)}</b><button data-m="1" aria-label="Tháng sau">›</button></div>`;
function bindMonthBar() {
  $$('.monthbar button').forEach((b) => b.onclick = () => { S.month = shiftMonth(S.month, +b.dataset.m); render(); });
}

/* ============================================================ welcome / join */
function renderWelcome() {
  const mode = S.welcomeMode || 'join';
  const code = new URLSearchParams(location.search).get('code') || '';
  app.innerHTML = `
  <div class="welcome">
    <img class="logo" src="/icon.svg" alt="">
    <h1>Sổ Thu Chi Gia Đình</h1>
    <div class="muted">Cả nhà cùng ghi chép thu chi, theo dõi tài sản, vàng & đô.</div>
  </div>
  <div class="seg"><button data-mode="join" class="${mode === 'join' ? 'on' : ''}">Vào bằng mã</button><button data-mode="create" class="${mode === 'create' ? 'on' : ''}">Tạo gia đình mới</button></div>
  <form class="card" id="wform">
    ${mode === 'join' ? `<div class="field"><label>Mã gia đình (8 ký tự)</label><input class="input" name="code" required autocomplete="off" autocapitalize="characters" placeholder="VD: ABCD-2345" value="${esc(code)}" style="text-transform:uppercase;letter-spacing:2px;font-weight:700"></div>`
      : `<div class="field"><label>Tên gia đình</label><input class="input" name="familyName" required placeholder="VD: Nhà mình"></div>`}
    <div class="field"><label>Bạn là ai trong nhà?</label><input class="input" name="member" required placeholder="VD: Bố, Mẹ, Minh…" list="memberlist"></div>
    <datalist id="memberlist"><option>Bố</option><option>Mẹ</option><option>Chồng</option><option>Vợ</option><option>Con</option><option>Ông</option><option>Bà</option></datalist>
    <div class="field"><label>Tên thiết bị này</label><input class="input" name="deviceName" value="${esc(guessDevice())}"></div>
    <button class="btn" type="submit">${mode === 'join' ? 'Vào gia đình' : 'Tạo & lấy mã gia đình'}</button>
  </form>
  <p class="muted small" style="text-align:center">Mỗi gia đình có 1 mã riêng. Ai có mã sẽ vào xem & nhập chung được.<br>Quản trị viên có thể gỡ thiết bị hoặc bật duyệt thiết bị mới.</p>`;
  $$('.seg button').forEach((b) => b.onclick = () => { S.welcomeMode = b.dataset.mode; render(); });
  $('#wform').onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const btn = $('button[type=submit]', e.target); btn.disabled = true;
    try {
      const r = await api(mode === 'join' ? '/api/join' : '/api/family', { method: 'POST', body: fd });
      S.token = r.token; localStorage.setItem('tc_token', r.token);
      history.replaceState(null, '', location.pathname + '#/' + (mode === 'create' ? 'settings' : ''));
      await boot();
      if (mode === 'create') toast('Đã tạo! Gửi mã gia đình cho người nhà để cùng vào.', 4000);
    } catch (err) {
      if (err.status === 403) { await boot(); return; }
      toast(err.message); btn.disabled = false;
    }
  };
}
function guessDevice() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  const m = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build|\))/);
  if (m) return m[1].trim();
  if (/Android/.test(ua)) return 'Điện thoại Android';
  if (/Mac/.test(ua)) return 'Máy Mac';
  if (/Windows/.test(ua)) return 'Máy tính Windows';
  return 'Thiết bị';
}
function renderPending() {
  app.innerHTML = `<div class="welcome"><img class="logo" src="/icon.svg" alt=""><h1>Đang chờ duyệt</h1>
    <p class="muted">Thiết bị này đã gửi yêu cầu vào <b>${esc(S.pending.familyName || 'gia đình')}</b>.<br>Nhờ quản trị viên mở mục <b>Gia đình → Thiết bị</b> để duyệt.</p></div>
    <button class="btn" id="recheck">Kiểm tra lại</button><button class="btn ghost" id="cancel">Hủy & dùng mã khác</button>`;
  $('#recheck').onclick = () => { S.pending = null; boot(); };
  $('#cancel').onclick = () => { S.pending = null; logout(true); };
}

/* ============================================================ home */
const ASSET_SERIES = [
  { key: 'cash', name: 'Tiền mặt', color: 'var(--s1)' },
  { key: 'bank', name: 'Tài khoản NH', color: 'var(--s2)' },
  { key: 'savings', name: 'Tiết kiệm', color: 'var(--s3)' },
  { key: 'gold', name: 'Vàng', color: 'var(--s4)' },
  { key: 'usd', name: 'Ngoại tệ (USD)', color: 'var(--s5)' },
];

function allocationHTML(h) {
  const vals = { cash: Math.max(0, h.cashTotal), bank: Math.max(0, h.bankTotal), savings: Math.max(0, h.savings), usd: Math.max(0, h.usdValue), gold: Math.max(0, h.goldValue) };
  const sum = Object.values(vals).reduce((a, b) => a + b, 0) || 1;
  const segs = ASSET_SERIES.filter((s) => vals[s.key] > 0).map((s) =>
    `<span class="seg-a" data-tip="${esc(s.name)}|${vals[s.key]}|${(vals[s.key] / sum * 100).toFixed(1)}" style="flex:${vals[s.key]};background:${s.color}"></span>`).join('');
  const legend = ASSET_SERIES.map((s) => `<div class="li"><span class="sw" style="background:${s.color}"></span><div>
      <div class="nm">${s.name}</div><div class="vl num">${fmtShort(vals[s.key])} <span class="pc">${Math.round(vals[s.key] / sum * 100)}%</span></div></div></div>`).join('');
  return `<div class="alloc" role="img" aria-label="Tỉ lệ tài sản">${segs}</div><div class="legend">${legend}</div>`;
}

function walletsHTML(h) {
  const rows = Object.entries(h.wallets).sort((a, b) => (b[1].cash + b[1].bank) - (a[1].cash + a[1].bank));
  if (!rows.length) return '<div class="empty">Chưa có ai. Nhập số dư ban đầu ở mục Tài sản.</div>';
  const c = (v) => `<td class="${v < 0 ? 'neg' : ''}">${fmtShort(v)}</td>`;
  return `<table class="tbl num"><tr><th>Người</th><th>💵 Tiền mặt</th><th>🏦 Tài khoản</th><th>Tổng</th></tr>
    ${rows.map(([m, w]) => `<tr><td>${esc(m)}</td>${c(w.cash)}${c(w.bank)}<td><b>${fmtShort(w.cash + w.bank)}</b></td></tr>`).join('')}
    ${rows.length > 1 ? `<tr><td><b>Cả nhà</b></td>${c(h.cashTotal)}${c(h.bankTotal)}<td><b>${fmtShort(h.cash)}</b></td></tr>` : ''}</table>`;
}

function ratesHTML(p) {
  const st = S.data.family.settings;
  const goldName = st.goldType === 'bar' ? 'Vàng miếng SJC' : 'Vàng nhẫn 9999';
  const g = p.gold, u = p.usd;
  return `<div class="rates">
    <div class="rate" id="rate-gold"><div class="rt"><span>${goldName} / chỉ</span>${p.goldSrc === 'Nhập tay' ? '<span class="tag">tay</span>' : ''}</div>
      ${g ? `<div class="rv num">${fmtShort(g.sell)}</div><div class="rs num">Mua vào ${fmtShort(g.buy)} · bán ra ${fmtShort(g.sell)}</div><div class="rs">${esc(p.goldSrc)} · ${ago(p.goldAt)}</div>`
        : `<div class="rv">—</div><div class="rs">Chưa lấy được giá. Chạm để nhập tay.</div>`}</div>
    <div class="rate" id="rate-usd"><div class="rt"><span>Tỷ giá USD</span>${p.usdSrc === 'Nhập tay' ? '<span class="tag">tay</span>' : ''}</div>
      ${u ? `<div class="rv num">${fmtN(u.sell)}</div><div class="rs num">Mua ${fmtN(u.buy)} · bán ${fmtN(u.sell)}</div><div class="rs">${esc(p.usdSrc)} · ${ago(p.usdAt)}</div>`
        : `<div class="rv">—</div><div class="rs">Chưa lấy được tỷ giá. Chạm để nhập tay.</div>`}</div>
  </div>`;
}

function catBarsHTML(entries, total, kind = 'cat') {
  if (!entries.length) return '<div class="empty">Chưa có khoản chi nào trong tháng</div>';
  const max = entries[0][1];
  return `<div class="hbars">${entries.map(([name, v]) => `
    <div class="hb" data-${kind}="${esc(name)}"><div class="row"><span>${kind === 'cat' ? (CAT_ICON[name] || '•') + ' ' : ''}${esc(name)}</span>
      <span class="v num">${fmt(v)}<small>${(v / total * 100).toFixed(v / total < 0.1 ? 1 : 0)}%</small></span></div>
      <div class="track"><div class="fill" style="width:${(v / max * 100).toFixed(1)}%"></div></div></div>`).join('')}</div>`;
}

/** màu gắn với danh mục, không đổi theo tháng: 8 mục chi nhiều nhất từ trước đến nay có màu riêng, còn lại màu xám */
function catColors() {
  const sum = new Map();
  for (const t of S.data.txs) if (t.type === 'expense') { const c = t.category || 'Chưa phân loại'; sum.set(c, (sum.get(c) || 0) + t.amount); }
  const top = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]);
  const order = S.data.family.settings.categories.expense;
  const pos = (c) => { const i = order.indexOf(c); return i < 0 ? 999 : i; };
  top.sort((a, b) => pos(a) - pos(b) || a.localeCompare(b));
  return (c) => (top.includes(c) ? `var(--c${top.indexOf(c) + 1})` : 'var(--c0)');
}
/** chi theo danh mục của tháng trước; tháng đang chạy thì chỉ lấy đến cùng ngày để so cho công bằng */
function prevSpend() {
  const cur = S.month === ym(new Date()), day = new Date().getDate(), by = new Map();
  let total = 0;
  for (const t of monthTxs(shiftMonth(S.month, -1))) {
    if (t.type !== 'expense' || (cur && new Date(t.time).getDate() > day)) continue;
    const c = t.category || 'Chưa phân loại';
    by.set(c, (by.get(c) || 0) + t.amount); total += t.amount;
  }
  return { by, total, label: cur ? 'cùng kỳ tháng trước' : 'tháng trước' };
}
function spendHTML(m) {
  if (!m.cats.length) return '<div class="empty">Chưa có khoản chi nào trong tháng</div>';
  const color = catColors(), prev = prevSpend(), total = m.expense;
  const pct = (v) => { const p = v / total * 100; return p < 1 ? '<1%' : Math.round(p) + '%'; };
  const diff = (v, p) => { const d = v - p; return Math.abs(d) < 1000 ? 'không đổi' : `<b class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '▲' : '▼'} ${fmtShort(Math.abs(d))}</b>`; };
  const HEAD = 5, head = m.cats.slice(0, HEAD), rest = m.cats.slice(HEAD), restSum = rest.reduce((s, x) => s + x[1], 0);
  const seg = (n, v, bg, e, attr) => `<span ${attr} style="flex:${v} 1 0;background:${bg}" title="${esc(n)} ${pct(v)}">${v / total >= 0.09 ? e : ''}</span>`;
  const shown = S.allCats ? m.cats : head;
  return `<div class="spend-top"><div class="hero num">${fmtN(total)} <small>₫</small></div>
      ${prev.total ? `<div class="small muted">${diff(total, prev.total)} so với ${prev.label} (${fmtShort(prev.total)})</div>` : ''}</div>
    <div class="strip" role="img" aria-label="Tỉ lệ chi theo danh mục">${head.map(([n, v]) => seg(n, v, color(n), CAT_ICON[n] || '•', `data-cat="${esc(n)}"`)).join('')}${restSum ? seg('Các mục còn lại', restSum, 'var(--c0)', '…', '') : ''}</div>
    <div class="spend">${shown.map(([n, v]) => `<div class="sp" data-cat="${esc(n)}"><span class="ic" style="--c:${color(n)}">${CAT_ICON[n] || '•'}</span>
      <div class="mid"><b>${esc(n)}</b><span class="small muted">${prev.total ? (prev.by.has(n) ? diff(v, prev.by.get(n)) : 'mới phát sinh') : ''}</span></div>
      <div class="amt num"><b>${fmtN(v)}</b><span class="small muted">${pct(v)}</span></div></div>`).join('')}</div>
    ${rest.length ? `<button class="linkbtn" id="more-cats">${S.allCats ? 'Thu gọn' : `Xem thêm ${rest.length} mục (${fmtShort(restSum)})`}</button>` : ''}`;
}

function trendHTML() {
  const months = [];
  for (let i = S.range - 1; i >= 0; i--) months.push(shiftMonth(S.month, -i));
  const rows = months.map((k) => ({ k, ...monthSummary(k) }));
  const W = 340, H = 170, L = 38, B = 22, T = 8;
  const max = Math.max(1e6, ...rows.map((r) => Math.max(r.income, r.expense)));
  const nice = niceMax(max);
  const y = (v) => T + (H - T - B) * (1 - v / nice);
  const gw = (W - L) / rows.length, bw = Math.min(16, gw / 3.2);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Thu chi ${S.range} tháng">`;
  const div = [3, 6, 1.5].includes(+(nice / Math.pow(10, Math.floor(Math.log10(nice)))).toFixed(1)) ? 3 : 4; // vạch chia ra số tròn
  for (let i = 0; i <= div; i++) {
    const v = nice * i / div, yy = y(v);
    svg += `<line class="${i ? 'grid' : 'base'}" x1="${L}" x2="${W}" y1="${yy}" y2="${yy}"/><text x="${L - 6}" y="${yy + 4}" text-anchor="end">${fmtShort(v).replace(' ', '')}</text>`;
  }
  rows.forEach((r, i) => {
    const cx = L + gw * i + gw / 2;
    const bar = (v, x, c) => {
      if (v <= 0) return '';
      const top = y(v), h = Math.max(1, y(0) - top), rr = Math.min(4, h, bw / 2);
      return `<path d="M${x},${y(0)} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${y(0)} Z" fill="${c}"/>`;
    };
    svg += bar(r.income, cx - bw - 1, 'var(--income)') + bar(r.expense, cx + 1, 'var(--expense)');
    const [yy, mm] = r.k.split('-');
    svg += `<text x="${cx}" y="${H - 6}" text-anchor="middle" ${r.k === S.month ? 'style="fill:var(--ink);font-weight:700"' : ''}>T${+mm}${mm === '01' && S.range === 6 ? '/' + yy.slice(2) : ''}</text>`;
    svg += `<rect class="hit" data-i="${i}" x="${L + gw * i}" y="${T}" width="${gw}" height="${H - T - B}" rx="6"/>`;
  });
  svg += '</svg>';
  const table = `<table class="tbl num"><tr><th>Tháng</th><th>Thu</th><th>Chi</th><th>Còn lại</th></tr>${rows.map((r) =>
    `<tr><td>${monthLabel(r.k).replace('Tháng ', 'T')}</td><td data-list="income" data-month="${r.k}"><u>${fmtShort(r.income)}</u></td><td data-list="expense" data-month="${r.k}"><u>${fmtShort(r.expense)}</u></td><td class="${r.net >= 0 ? 'pos' : 'neg'}">${fmtShort(r.net)}</td></tr>`).join('')}</table>`;
  const act = rows.filter((r) => r.income || r.expense), tot = (k) => rows.reduce((s, r) => s + r[k], 0);
  const lab = (k) => k.split('-').reverse().join('/').replace(/^0/, '');
  const sumUp = `<div class="small muted" style="margin:-4px 0 10px">${lab(months[0])} – ${lab(months[months.length - 1])}</div>
    <div class="tiles" style="margin-bottom:12px"><div class="tile tap" role="button" tabindex="0" data-list="income" data-span="${S.range}"><div class="k">Tổng thu ›</div><div class="v num pos">${fmtShort(tot('income'))}</div></div>
      <div class="tile tap" role="button" tabindex="0" data-list="expense" data-span="${S.range}"><div class="k">Tổng chi ›</div><div class="v num neg">${fmtShort(tot('expense'))}</div></div>
      <div class="tile"><div class="k">Chi TB/tháng</div><div class="v num">${fmtShort(tot('expense') / (act.length || 1))}</div></div></div>`;
  return { html: `${sumUp}<div class="keys"><span><i style="background:var(--income)"></i>Thu</span><span><i style="background:var(--expense)"></i>Chi</span></div>
    <div class="chart" id="trend">${svg}</div>
    <div class="pick" id="trend-pick" hidden></div>
    <button class="linkbtn" id="toggle-table">${S.showTable ? 'Ẩn bảng số liệu' : 'Xem bảng số liệu'}</button>${S.showTable ? table : ''}`, rows };
}
function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function txRowHTML(t, interestOnly) {
  const ty = TYPES[t.type];
  if (t.type === 'transfer') {
    const self = t.member === t.toMember;
    const flow = `${METHOD[methodOf(t)].e} → ${METHOD[t.toMethod || 'bank'].e}`;
    const sub = [fmtTime(t.time), flow, t.note].filter(Boolean).join(' · ');
    const title = self ? `${esc(t.member)}: ${t.toMethod === 'cash' ? 'rút tiền mặt' : 'nộp tiền vào TK'}` : `${esc(t.member || '?')} → ${esc(t.toMember || '?')}`;
    return `<div class="tx" data-id="${esc(t.id)}"><div class="ic">🔁</div>
      <div class="mid"><div class="t1">${title}${t.bankIn || t.bankOut ? '<span class="badge bank">NH ✓</span>' : ''}${t.source === 'auto' ? '<span class="badge bank">định kỳ</span>' : ''}${t.pending ? '<span class="badge">chờ duyệt</span>' : ''}</div><div class="t2">${esc(sub)}</div></div>
      <div class="amt num">${fmtN(t.amount)}<small>Chuyển nội bộ</small></div></div>`;
  }
  const bookOf = (id) => S.data.txs.find((x) => x.id === id);
  const bk = t.type === 'save' ? t : t.type === 'withdraw' && t.bookId ? bookOf(t.bookId) : null;
  const title = (t.type === 'income' || t.type === 'expense') ? (t.category || (t.pending ? 'Chưa phân loại' : ty.label))
    : bk ? `${t.type === 'save' ? 'Gửi' : 'Rút từ'} ${bk.bookName || bk.bank || 'sổ tiết kiệm'}${t.type === 'save' && bk.termMonths ? ' · ' + bk.termMonths + 'T' : ''}`
    : ty.label + (t.qty ? (t.type.startsWith('gold') ? ` ${fmtN(t.qty, 3)} chỉ` : ` ${fmtN(t.qty, 2)} USD`) : '');
  const sub = [fmtTime(t.time), t.member, METHOD[methodOf(t)].label, t.note].filter(Boolean).join(' · ');
  // xanh = tiền vào, đỏ = tiền ra; gửi/rút tiết kiệm, vàng, USD chỉ đổi dạng tài sản nên để màu thường
  if (interestOnly) return `<div class="tx" data-id="${esc(t.id)}"><div class="ic in">🏦</div>
    <div class="mid"><div class="t1">Lãi ${esc((bk && (bk.bookName || bk.bank)) || 'tiết kiệm')}</div><div class="t2">${esc([fmtTime(t.time), t.member, 'rút gốc ' + fmtShort(t.principal)].filter(Boolean).join(' · '))}</div></div>
    <div class="amt num pos">+${fmtN(inOf(t))}<small>Lãi tiết kiệm</small></div></div>`;
  const cls = t.type === 'income' ? 'pos' : t.type === 'expense' ? 'neg' : '';
  return `<div class="tx" data-id="${esc(t.id)}"><div class="ic ${t.type === 'income' ? 'in' : t.type === 'expense' ? 'out' : ''}">${iconOf(t)}</div>
    <div class="mid"><div class="t1">${esc(title)}${t.pending ? '<span class="badge">chờ duyệt</span>' : ''}${t.source === 'bank' && !t.pending ? '<span class="badge bank">NH</span>' : ''}${t.source === 'auto' ? '<span class="badge bank">định kỳ</span>' : ''}</div><div class="t2">${esc(sub)}</div></div>
    <div class="amt num ${cls}">${ty.sign > 0 ? '+' : '−'}${fmtN(t.amount)}<small>${esc(ty.label)}</small></div></div>`;
}
function bindTxRows(root = app) {
  $$('.tx', root).forEach((el) => el.onclick = () => openTxSheet(S.data.txs.find((t) => t.id === el.dataset.id)));
}

/** mở trang Giao dịch đã lọc sẵn */
function openTxList(f) {
  Object.assign(S, { filter: 'all', member: '', query: '', span: 0 }, f);
  location.hash = '#/txs';
}

function renderHome() {
  const h = holdings();
  const m = monthSummary(S.month);
  const pend = S.data.txs.filter((t) => t.pending);
  const budget = S.data.family.settings.budget || 0;
  const trend = trendHTML();
  const recent = [...S.data.txs].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 6);
  app.innerHTML = `
    ${header(S.data.family.name, 'Tổng quan tài chính gia đình')}
    ${pend.length ? `<div class="banner" id="pend"><span>🔔 ${pend.length} giao dịch từ ngân hàng chờ phân loại</span>›</div>` : ''}
    ${books().filter((b) => !b.close && b.daysLeft != null && b.daysLeft <= 7).map((b) => `<div class="banner" data-bookb="${esc(b.id)}"><span>⏰ Sổ ${esc(b.name)} ${b.daysLeft <= 0 ? 'đã đến hạn ' + fmtDate(b.maturity) : `đáo hạn ${fmtDate(b.maturity)} (còn ${b.daysLeft} ngày)`} · lãi ${fmtShort(b.expected)}</span>›</div>`).join('')}
    ${(S.data.unparsed || []).length ? `<div class="banner" id="unp"><span>⚠️ ${S.data.unparsed.length} tin nhắn ngân hàng chưa đọc được</span>›</div>` : ''}
    <div class="card">
      <div class="hero-label">Tổng tài sản ước tính</div>
      <div class="hero num">${fmtN(h.total)} <small>₫</small></div>
      ${allocationHTML(h)}
    </div>
    <div class="quickadd"><button class="out" data-add-type="expense"><i>−</i>Ghi tiền ra</button><button class="in" data-add-type="income"><i>+</i>Ghi tiền vào</button></div>
    <div class="card"><h2>Tiền của từng người <small>tiền mặt / tài khoản</small></h2>${walletsHTML(h)}</div>
    ${ratesHTML(h.p)}
    ${monthBar()}
    <div class="card">
      <h2>Thu chi ${monthLabel(S.month).toLowerCase()}</h2>
      <div class="tiles">
        <div class="tile tap" role="button" tabindex="0" data-list="income"><div class="k">Tiền vào ›</div><div class="v num pos">${fmtShort(m.income)}</div></div>
        <div class="tile tap" role="button" tabindex="0" data-list="expense"><div class="k">Tiền ra ›</div><div class="v num neg">${fmtShort(m.expense)}</div></div>
        <div class="tile"><div class="k">Còn lại</div><div class="v num ${m.net >= 0 ? 'pos' : 'neg'}">${fmtShort(m.net)}</div></div>
      </div>
      ${m.expense ? `<div class="small muted" style="margin-top:10px">Đã chi: 💵 tiền mặt <b>${fmtShort(m.byMethod.cash)}</b> (${Math.round(m.byMethod.cash / m.expense * 100)}%) · 🏦 chuyển khoản <b>${fmtShort(m.byMethod.bank)}</b> (${Math.round(m.byMethod.bank / m.expense * 100)}%)</div>` : ''}
      ${budget ? `<div class="progress ${m.expense > budget ? 'over' : ''}"><span style="width:${Math.min(100, m.expense / budget * 100)}%"></span></div>
        <div class="small muted" style="margin-top:6px">Ngân sách ${fmtShort(budget)} · đã dùng ${Math.round(m.expense / budget * 100)}%${m.expense > budget ? ' — <b class="neg">vượt ' + fmtShort(m.expense - budget) + '</b>' : ''}</div>` : ''}
    </div>
    ${upcomingRules().length ? `<div class="card"><h2>📅 Định kỳ sắp tới <small>7 ngày</small></h2>${upcomingRules().map(({ r, d }) => { const l = ruleLine(r); return `<div class="list-row" data-rule-home="${esc(r.id)}" style="cursor:pointer"><div class="grow"><b>${esc(l.title)}</b><span class="small muted">${dayLabel(d.toISOString())} · ${esc(r.type === 'transfer' ? r.member + ' → ' + r.toMember : r.member)}</span></div><b class="num">${fmtShort(r.amount)}</b></div>`; }).join('')}</div>` : ''}
    <div class="card"><h2>Tiêu dùng cho việc gì?</h2>${spendHTML(m)}</div>
    ${m.members.length > 1 ? `<div class="card"><h2>Ai chi nhiều?</h2>${catBarsHTML(m.members, m.expense || 1, 'member')}</div>` : ''}
    <div class="card"><h2>Thu & chi <span class="pillseg">${[6, 12].map((n) => `<button data-range="${n}" class="${S.range === n ? 'on' : ''}" aria-pressed="${S.range === n}">${n} tháng</button>`).join('')}</span></h2>${trend.html}</div>
    <div class="card"><h2>Giao dịch gần đây <a href="#/txs" class="small">Xem tất cả ›</a></h2>
      ${recent.length ? recent.map((t) => txRowHTML(t)).join('') : '<div class="empty">Chưa có giao dịch. Bấm nút <b>+</b> để thêm.</div>'}</div>`;

  bindMonthBar();
  bindTxRows();
  $$('[data-add-type]').forEach((b) => b.onclick = () => openTxSheet(null, { type: b.dataset.addType }));
  if ($('#pend')) $('#pend').onclick = () => { S.filter = 'pending'; location.hash = '#/txs'; };
  if ($('#unp')) $('#unp').onclick = () => openUnparsedSheet();
  $$('[data-rule-home]').forEach((el) => el.onclick = () => openTxSheet((S.data.rules || []).find((r) => r.id === el.dataset.ruleHome), { asRule: true }));
  $$('[data-bookb]').forEach((el) => el.onclick = () => openBookSheet(books().find((b) => b.id === el.dataset.bookb)));
  $('#rate-gold').onclick = () => openPriceSheet('gold');
  $('#rate-usd').onclick = () => openPriceSheet('usd');
  $$('[data-range]').forEach((b) => b.onclick = () => { S.range = +b.dataset.range; localStorage.setItem('tc_range', S.range); render(); });
  if ($('#more-cats')) $('#more-cats').onclick = () => { S.allCats = !S.allCats; render(); };
  $('#toggle-table').onclick = () => { S.showTable = !S.showTable; render(); };
  $$('[data-cat]', app).forEach((el) => el.onclick = () => openTxList({ filter: 'expense', query: el.dataset.cat }));
  $$('.hb[data-member]', app).forEach((el) => el.onclick = () => openTxList({ filter: 'expense', member: el.dataset.member }));
  const bindList = (root) => $$('[data-list]', root).forEach((el) => {
    el.onclick = () => openTxList({ filter: el.dataset.list, span: +el.dataset.span || 0, month: el.dataset.month || S.month });
    el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } };
  });
  bindList(app);
  $$('[data-tip]').forEach((el) => {
    const show = (e) => { const [n, v, pc] = el.dataset.tip.split('|'); const r = el.getBoundingClientRect();
      tip.show(`<div class="t">${esc(n)}</div><div class="r"><b class="num">${fmt(+v)}</b><span class="muted">${pc}%</span></div>`, r.left + r.width / 2, r.top); };
    el.onpointerenter = show; el.onclick = show;
  });
  $$('#trend .hit').forEach((el) => {
    const show = () => {
      const r = trend.rows[+el.dataset.i];
      $$('#trend .hit.on').forEach((x) => x.classList.remove('on')); el.classList.add('on');
      const b = el.getBoundingClientRect();
      tip.show(`<div class="t">${monthLabel(r.k)}</div>
        <div class="r"><i style="background:var(--income)"></i><b class="num">${fmt(r.income)}</b><span class="muted">Thu</span></div>
        <div class="r"><i style="background:var(--expense)"></i><b class="num">${fmt(r.expense)}</b><span class="muted">Chi</span></div>
        <div class="r"><b class="num ${r.net >= 0 ? 'pos' : 'neg'}">${fmtSigned(r.net)}</b><span class="muted">Còn lại</span></div>`, b.left + b.width / 2, b.top);
    };
    el.addEventListener('pointerenter', show);
    // chạm vào 1 tháng: hiện nút mở danh sách thu / chi của đúng tháng đó
    el.addEventListener('click', () => {
      show();
      const r = trend.rows[+el.dataset.i], box = $('#trend-pick');
      box.hidden = false;
      box.innerHTML = `<button data-list="income" data-month="${r.k}"><span>Thu T${+r.k.slice(5)}</span><b class="num pos">${fmtShort(r.income)} ›</b></button><button data-list="expense" data-month="${r.k}"><span>Chi T${+r.k.slice(5)}</span><b class="num neg">${fmtShort(r.expense)} ›</b></button>`;
      bindList(box);
    });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.hide(); });
  });
}

/* ============================================================ transactions list */
const FILTERS = [
  ['all', 'Tất cả'], ['pending', 'Chờ duyệt'], ['expense', 'Tiền ra'], ['income', 'Tiền vào'],
  ['transfer', 'Chuyển tiền'], ['cash', 'Tiền mặt'], ['bank', 'Chuyển khoản'], ['gold', 'Vàng'], ['save', 'Tiết kiệm'], ['usd', 'USD'],
];
function filterTx(t) {
  switch (S.filter) {
    case 'pending': return t.pending;
    case 'expense': return t.type === 'expense';
    case 'income': return inOf(t) > 0;
    case 'transfer': return t.type === 'transfer';
    case 'cash': return methodOf(t) === 'cash' || (t.type === 'transfer' && t.toMethod === 'cash');
    case 'bank': return methodOf(t) === 'bank' || (t.type === 'transfer' && t.toMethod === 'bank');
    case 'gold': return t.type.startsWith('gold');
    case 'save': return t.type === 'save' || t.type === 'withdraw';
    case 'usd': return t.type.startsWith('usd');
    default: return true;
  }
}
function renderTxs() {
  const q = S.query.trim().toLowerCase();
  const pending = S.filter === 'pending', first = S.span ? shiftMonth(S.month, 1 - S.span) : S.month;
  const period = pending ? 'Tất cả giao dịch chờ duyệt' : S.span ? `${monthLabel(first)} – ${monthLabel(S.month).replace('Tháng ', '')}` : monthLabel(S.month);
  const base = pending ? S.data.txs : S.span ? S.data.txs.filter((t) => { const k = ym(new Date(t.time)); return k >= first && k <= S.month; }) : monthTxs(S.month);
  const all = base.filter(filterTx).filter((t) => !q || [t.category, t.note, t.member, t.toMember, TYPES[t.type].label].join(' ').toLowerCase().includes(q));
  const isOf = (t, m) => t.member === m || (t.type === 'transfer' && t.toMember === m);
  const list = all.filter((t) => !S.member || isOf(t, S.member)).sort((a, b) => b.time.localeCompare(a.time));
  const one = S.filter === 'income' ? inOf : S.filter === 'expense' ? outOf : null; // đang xem riêng thu hoặc riêng chi
  const sumBy = (l, f) => l.reduce((s, t) => s + f(t), 0);
  const people = [['', 'Cả nhà'], ...S.data.members.map((m) => [m, m])];
  const groups = new Map();
  for (const t of list) {
    const k = new Date(t.time).toDateString();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const tIn = sumBy(list, inOf), tOut = sumBy(list, outOf);
  app.innerHTML = `${header('Giao dịch', period)}
    ${pending ? '' : S.span ? `<div class="monthbar span"><b>${period}</b><button id="span-x">Xem 1 tháng ✕</button></div>` : monthBar()}
    <div class="chips">${FILTERS.map(([k, n]) => `<button class="chip ${S.filter === k ? 'on' : ''}" data-f="${k}">${n}${k === 'pending' ? ` (${S.data.txs.filter((t) => t.pending).length})` : ''}</button>`).join('')}</div>
    <input class="search" id="q" placeholder="🔍 Tìm theo mục, ghi chú, người nhập…" value="${esc(S.query)}">
    <div class="chips people" aria-label="Lọc theo người">${people.map(([k, n], i) => `<button class="chip ${S.member === k ? 'on' : ''}" data-person="${i}">${esc(n)}${one ? ` <b class="num">${fmtShort(sumBy(k ? all.filter((t) => isOf(t, k)) : all, one))}</b>` : ''}</button>`).join('')}</div>
    ${one ? `<div class="card total"><div class="small muted">${S.filter === 'income' ? 'Tổng thu' : 'Tổng chi'} · ${esc(S.member || 'Cả nhà')}${q ? ' · “' + esc(S.query.trim()) + '”' : ''}</div>
        <div class="hero num ${S.filter === 'income' ? 'pos' : 'neg'}">${S.filter === 'income' ? '+' : '−'}${fmtN(sumBy(list, one))} <small>₫</small></div><div class="small muted">${list.length} giao dịch · ${esc(period.toLowerCase())}</div></div>`
      : `<div class="inout num"><div role="button" tabindex="0" data-only="income"><span>↓ Tiền vào ›</span><b class="pos">+${fmtShort(tIn)}</b></div><div role="button" tabindex="0" data-only="expense"><span>↑ Tiền ra ›</span><b class="neg">−${fmtShort(tOut)}</b></div></div>`}
    <div class="card" style="padding-top:12px">${list.length ? [...groups.values()].map((g) => {
      const gi = sumBy(g, inOf), go = sumBy(g, outOf);
      return `<div class="day"><span>${dayLabel(g[0].time)}</span><span class="num">${gi ? `<b class="pos">+${fmtShort(gi)}</b>` : ''} ${go ? `<b class="neg">−${fmtShort(go)}</b>` : ''}</span></div>${g.map((t) => txRowHTML(t, S.filter === 'income' && t.type === 'withdraw')).join('')}`;
    }).join('') : '<div class="empty">Không có giao dịch phù hợp</div>'}</div>
    <button class="btn ghost" id="csv">⬇️ Xuất Excel (CSV) danh sách này</button>`;
  bindMonthBar();
  bindTxRows();
  $$('[data-person]').forEach((c) => c.onclick = () => { S.member = people[+c.dataset.person][0]; render(); });
  $$('[data-only]').forEach((c) => c.onclick = () => { S.filter = c.dataset.only; render(); });
  if ($('#span-x')) $('#span-x').onclick = () => { S.span = 0; render(); };
  $$('.chip[data-f]').forEach((c) => c.onclick = () => { S.filter = c.dataset.f; render(); });
  const qi = $('#q');
  qi.oninput = () => { S.query = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => { const pos = qi.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); }, 250); };
  $('#csv').onclick = () => exportCSV(list);
}

function exportCSV(list) {
  const rows = [['Thời gian', 'Loại', 'Danh mục', 'Số tiền (VND)', 'Số lượng', 'Người', 'Hình thức', 'Người nhận', 'Nhận bằng', 'Ghi chú', 'Nguồn']];
  for (const t of [...list].sort((a, b) => a.time.localeCompare(b.time)))
    rows.push([fmtDate(t.time) + ' ' + fmtTime(t.time), TYPES[t.type].label, t.category || '', (TYPES[t.type].sign || 1) * t.amount, t.qty || '', t.member || '', METHOD[methodOf(t)].label, t.toMember || '', t.toMember ? METHOD[t.toMethod || 'bank'].label : '', t.note || '', t.source || '']);
  const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  download(`thu-chi-${S.month}.csv`, csv, 'text/csv');
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ============================================================ assets */
function renderAssets() {
  const h = holdings();
  const p = h.p;
  const g = h.gold, u = h.usd;
  const goldAvg = g.qty > 0 ? g.cost / g.qty : 0;
  const goldPL = p.gold ? h.goldValue - g.cost : 0;
  const usdAvg = u.qty > 0 ? u.cost / u.qty : 0;
  const usdPL = p.usd ? h.usdValue - u.cost : 0;
  const sum = Math.max(1, Math.max(0, h.cashTotal) + Math.max(0, h.bankTotal) + Math.max(0, h.savings) + Math.max(0, h.goldValue) + Math.max(0, h.usdValue));
  const pc = (v) => Math.round(Math.max(0, v) / sum * 100) + '%';
  const st = S.data.family.settings;
  const allBooks = books();
  // nếu có tiết kiệm từ trước khi ghi sổ thì các lần rút không gắn sổ có thể là rút từ khoản đó
  const loose = allBooks.length && !(+(st.opening || {}).savings) ? looseWithdraws() : [];
  const bk = { open: allBooks.filter((b) => !b.close), closed: allBooks.filter((b) => b.close) };
  app.innerHTML = `${header('Tài sản', 'Tổng ' + fmt(h.total))}
    <div class="card">${allocationHTML(h)}</div>
    ${ratesHTML(p)}
    <div class="card"><div class="asset-head"><span class="sw" style="background:var(--s1)"></span><span class="grow">Tiền mặt</span><span class="val num">${fmtShort(h.cashTotal)}</span></div>
      <div class="kv"><span>Tỉ trọng</span><b>${pc(h.cashTotal)}</b></div>
      <div class="asset-head" style="margin-top:12px"><span class="sw" style="background:var(--s2)"></span><span class="grow">Tài khoản ngân hàng</span><span class="val num">${fmtShort(h.bankTotal)}</span></div>
      <div class="kv"><span>Tỉ trọng</span><b>${pc(h.bankTotal)}</b></div>
      <div style="margin-top:8px">${walletsHTML(h)}</div>
      ${Object.values(h.wallets).some((w) => w.cash < 0 || w.bank < 0) ? '<div class="small neg" style="margin-top:6px">Có ví bị âm — có thể chưa nhập số dư ban đầu của người đó.</div>' : ''}</div>
    <div class="card"><div class="asset-head"><span class="sw" style="background:var(--s3)"></span><span class="grow">Tiết kiệm</span><span class="val num">${fmtShort(h.savings)}</span></div>
      <div class="kv"><span>Tiền gốc đang gửi</span><b class="num">${fmt(h.savings)}</b></div>
      <div class="kv"><span>Lãi dự kiến các sổ đang mở</span><b class="num pos">+${fmt(bk.open.reduce((s, b) => s + b.expected, 0))}</b></div>
      <div class="kv"><span>Lãi tạm tính đến hôm nay</span><b class="num">${fmt(bk.open.reduce((s, b) => s + b.accrued, 0))}</b></div>
      <div class="kv"><span>Lãi đã nhận</span><b class="num pos">${fmt(h.interest)}</b></div><div class="kv"><span>Tỉ trọng</span><b>${pc(h.savings)}</b></div>
      ${loose.length ? `<div class="fixbox"><b>Có ${fmtShort(loose.reduce((s, t) => s + (t.principal || t.amount), 0))} đã rút nhưng chưa trừ vào sổ nào</b>
        <div class="small">Chọn sổ cho từng lần rút để số tiền trong sổ khớp với tổng.</div>
        ${loose.map((t) => `<button data-loose="${esc(t.id)}"><span>${fmtDate(t.time)} · ${esc(t.member || '')} · <b>−${fmtShort(t.principal || t.amount)}</b></span><span>Chọn sổ ›</span></button>`).join('')}</div>` : ''}
      <div style="margin-top:10px">${bk.open.map(bookCardHTML).join('') || '<div class="muted small">Chưa có sổ nào đang mở.</div>'}</div>
      <button class="btn sm" id="bk-new" style="margin-top:4px">+ Mở sổ tiết kiệm</button>
      ${bk.closed.length ? `<details class="help" style="margin-top:8px"><summary>Sổ đã tất toán (${bk.closed.length})</summary>${bk.closed.map(bookCardHTML).join('')}</details>` : ''}</div>
    <div class="card"><div class="asset-head"><span class="sw" style="background:var(--s4)"></span><span class="grow">Vàng</span><span class="val num">${fmtShort(h.goldValue)}</span></div>
      <div class="kv"><span>Đang giữ</span><b class="num">${fmtN(g.qty, 3)} chỉ${g.qty >= 10 ? ` (${fmtN(g.qty / 10, 2)} lượng)` : ''}</b></div>
      <div class="kv"><span>Giá vốn trung bình</span><b class="num">${fmt(goldAvg)}/chỉ</b></div>
      <div class="kv"><span>Tổng vốn</span><b class="num">${fmt(g.cost)}</b></div>
      <div class="kv"><span>Giá trị nếu bán (${p.gold ? fmtShort(p.gold.buy) + '/chỉ' : 'chưa có giá'})</span><b class="num">${fmt(h.goldValue)}</b></div>
      <div class="kv"><span>Lãi/lỗ tạm tính</span><b class="num ${goldPL >= 0 ? 'pos' : 'neg'}">${p.gold ? fmtSigned(goldPL) + (g.cost ? ` (${(goldPL / g.cost * 100).toFixed(1)}%)` : '') : '—'}</b></div>
      ${g.realized ? `<div class="kv"><span>Lãi/lỗ đã chốt khi bán</span><b class="num ${g.realized >= 0 ? 'pos' : 'neg'}">${fmtSigned(g.realized)}</b></div>` : ''}
      <div class="kv"><span>Loại vàng định giá</span><b><select id="goldType" class="input" style="padding:4px 8px;font-size:14px;width:auto">
        <option value="ring" ${st.goldType !== 'bar' ? 'selected' : ''}>Nhẫn 9999</option><option value="bar" ${st.goldType === 'bar' ? 'selected' : ''}>Miếng SJC</option></select></b></div></div>
    <div class="card"><div class="asset-head"><span class="sw" style="background:var(--s5)"></span><span class="grow">Ngoại tệ USD</span><span class="val num">${fmtShort(h.usdValue)}</span></div>
      <div class="kv"><span>Đang giữ</span><b class="num">${fmtN(u.qty, 2)} USD</b></div>
      <div class="kv"><span>Tỷ giá mua TB</span><b class="num">${fmtN(usdAvg)}</b></div>
      <div class="kv"><span>Giá trị quy đổi</span><b class="num">${fmt(h.usdValue)}</b></div>
      <div class="kv"><span>Lãi/lỗ tạm tính</span><b class="num ${usdPL >= 0 ? 'pos' : 'neg'}">${p.usd ? fmtSigned(usdPL) : '—'}</b></div></div>
    <button class="btn ghost" id="opening">✏️ Sửa số dư ban đầu</button>
    <button class="btn ghost" id="refresh">🔄 Cập nhật giá vàng & tỷ giá</button>
    <p class="small muted">Tổng tài sản = tiền mặt/TK + tiết kiệm + vàng (theo giá tiệm mua vào) + USD (theo tỷ giá mua vào). Giá chỉ mang tính tham khảo.</p>`;
  $('#rate-gold').onclick = () => openPriceSheet('gold');
  $('#rate-usd').onclick = () => openPriceSheet('usd');
  $('#opening').onclick = openOpeningSheet;
  $('#bk-new').onclick = () => openTxSheet(null, { type: 'save', method: 'bank' });
  $$('[data-loose]').forEach((el) => el.onclick = () => openTxSheet(S.data.txs.find((t) => t.id === el.dataset.loose), { pickBook: true }));
  $$('[data-book]').forEach((el) => el.onclick = () => openBookSheet(allBooks.find((b) => b.id === el.dataset.book)));
  $('#refresh').onclick = async () => { toast('Đang cập nhật…'); await loadRates(true); render(); toast(S.rates && S.rates.errors && S.rates.errors.length ? 'Một số nguồn giá lỗi, có thể nhập tay' : 'Đã cập nhật'); };
  $('#goldType').onchange = (e) => saveSettings({ goldType: e.target.value });
}

async function saveSettings(body, msg) {
  try {
    await api('/api/family/settings', { method: 'PUT', body });
    await loadState(true); render();
    if (msg) toast(msg);
  } catch (e) { toast(e.message); }
}

/* ============================================================ settings */
async function renderSettings() {
  const f = S.data.family, me = S.data.me;
  const hookUrl = location.origin + '/hook/' + me.hookToken;
  const codeFmt = f.code.slice(0, 4) + '-' + f.code.slice(4);
  const inviteUrl = location.origin + '/?code=' + f.code;
  app.innerHTML = `${header('Gia đình', f.name)}
    <div class="card"><h2>Mã gia đình <small>gửi cho người nhà</small></h2>
      <div class="code">${esc(codeFmt)}</div>
      <div class="row2"><button class="btn sm ghost" id="copy-code" style="width:100%">📋 Sao chép</button><button class="btn sm ghost" id="share-code" style="width:100%">📤 Gửi lời mời</button></div>
      ${me.owner ? `<button class="linkbtn" id="regen-code" style="margin-top:8px">Đổi mã mới (mã cũ hết hiệu lực)</button>` : ''}
      ${me.owner ? `<div class="list-row"><div class="grow"><b>Duyệt thiết bị mới</b><span class="small muted">Người có mã phải chờ quản trị viên đồng ý</span></div>
        <label class="switch"><input type="checkbox" id="approval" ${f.settings.requireApproval ? 'checked' : ''}><span></span></label></div>` : ''}
    </div>
    <div class="card"><h2>Thiết bị trong gia đình <small id="dev-count"></small></h2><div id="devices"><div class="muted small">Đang tải…</div></div></div>
    <div class="card"><h2>Người trong nhà</h2>
      <p class="small muted" style="margin:0 0 4px">Đổi tên sẽ sửa cả giao dịch cũ. Nếu một người đang bị tách thành 2 tên, bấm vào tên cũ rồi gộp vào tên đúng.</p>
      ${S.data.members.map((m, i) => `<div class="list-row"><div class="grow"><b>${esc(m)}${m === me.member ? ' <span class="badge bank">bạn</span>' : ''}</b><span class="small muted">${S.data.txs.filter((t) => t.member === m || t.toMember === m).length} giao dịch</span></div>
        ${me.owner || m === me.member ? `<button class="btn sm ghost" data-ren="${i}">Đổi tên / gộp</button>` : ''}</div>`).join('')}</div>
    <div class="card"><h2>Thiết bị này</h2>
      <div class="field"><label>Người dùng máy này</label><input class="input" id="me-member" value="${esc(me.member)}"></div>
      <div class="field"><label>Tên thiết bị</label><input class="input" id="me-name" value="${esc(me.name)}"></div>
      <button class="btn sm" id="save-me">Lưu</button></div>
    <div class="card"><h2>Tự động đọc thông báo ngân hàng</h2>
      <p class="small muted" style="margin-top:0">Trình duyệt không thể tự đọc tin nhắn trên điện thoại, nên cần 1 app "chuyển tiếp" gửi nội dung tin nhắn/thông báo đến địa chỉ riêng của bạn dưới đây. Giao dịch sẽ vào mục <b>Chờ duyệt</b> để bạn chọn danh mục.</p>
      <div class="mono" id="hook">${esc(hookUrl)}</div>
      <div class="row2" style="margin-top:8px"><button class="btn sm ghost" id="copy-hook" style="width:100%">📋 Sao chép địa chỉ</button><button class="btn sm ghost" id="test-hook" style="width:100%">🧪 Gửi thử</button></div>
      <details class="help"><summary>Hướng dẫn cho Android</summary><ol>
        <li>Cài app chuyển tiếp thông báo/SMS lên webhook, ví dụ <b>MacroDroid</b> (miễn phí) hoặc "SMS Forwarder".</li>
        <li>MacroDroid: tạo Macro → Trigger <b>Notification Received</b> (chọn app ngân hàng) hoặc <b>SMS Received</b>.</li>
        <li>Action: <b>HTTP Request</b> → POST tới địa chỉ trên, Body dạng text: <code>[notification_title] [notification]</code> (hoặc <code>[sms_message]</code>).</li>
        <li>Bấm "Gửi thử" ở đây để kiểm tra kết nối.</li></ol></details>
      <details class="help"><summary>Hướng dẫn cho iPhone</summary><ol>
        <li>Mở app <b>Phím tắt (Shortcuts)</b> → Tự động hóa → Tạo mới → <b>Tin nhắn</b> → Người gửi là tên ngân hàng (VD: Vietcombank) → Chạy ngay.</li>
        <li>Thêm tác vụ <b>Nhận nội dung của URL</b>: URL là địa chỉ trên, Phương thức POST, Phần thân yêu cầu: <b>Văn bản</b> = <i>Nội dung tin nhắn</i>.</li>
        <li>iPhone chỉ đọc được SMS, không đọc được thông báo đẩy của app ngân hàng. Nếu ngân hàng chỉ báo qua app, hãy dùng nút <b>Dán tin nhắn</b> khi thêm giao dịch.</li></ol></details>
      <button class="linkbtn" id="regen-hook">Đổi địa chỉ (nếu lỡ lộ)</button>
      ${(S.data.unparsed || []).length ? `<button class="btn sm ghost" id="see-unp" style="margin-top:8px">Xem ${S.data.unparsed.length} tin chưa đọc được</button>` : ''}
    </div>
    <div class="card"><h2>Tùy chỉnh</h2>
      <div class="list-row" id="set-rules" style="cursor:pointer"><div class="grow"><b>🔁 Định kỳ hàng tháng</b><span class="small muted">${(S.data.rules || []).filter((r) => r.active).length ? (S.data.rules || []).filter((r) => r.active).length + ' khoản đang chạy' : 'VD: ngày 10 Bố chuyển tiết kiệm cho Con'}</span></div>›</div>
      <div class="list-row" id="set-budget" style="cursor:pointer"><div class="grow"><b>Ngân sách chi tiêu mỗi tháng</b><span class="small muted">${f.settings.budget ? fmt(f.settings.budget) : 'Chưa đặt'}</span></div>›</div>
      <div class="list-row" id="set-opening" style="cursor:pointer"><div class="grow"><b>Số dư ban đầu</b><span class="small muted">Tiền mặt & tài khoản của từng người, tiết kiệm, vàng, USD</span></div>›</div>
      <div class="list-row" id="set-cats" style="cursor:pointer"><div class="grow"><b>Danh mục thu chi</b><span class="small muted">${f.settings.categories.expense.length} mục chi · ${f.settings.categories.income.length} mục thu</span></div>›</div>
      <div class="list-row" id="set-price" style="cursor:pointer"><div class="grow"><b>Giá vàng / tỷ giá nhập tay</b><span class="small muted">${f.settings.manualGold || f.settings.manualUsd ? 'Đang dùng giá nhập tay' : 'Đang lấy tự động'}</span></div>›</div>
    </div>
    <div class="card"><h2>Dữ liệu</h2>
      <button class="btn ghost" id="export-json">⬇️ Sao lưu toàn bộ (JSON)</button>
      <button class="btn ghost" id="export-csv">⬇️ Xuất tất cả giao dịch (CSV)</button>
      <button class="btn danger" id="logout">Thoát gia đình trên thiết bị này</button>
    </div>
    <p class="small muted" style="text-align:center">Mẹo: trên điện thoại, chọn "Thêm vào màn hình chính" để dùng như app.</p>`;

  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast(msg); } catch { prompt('Sao chép:', text); } };
  $('#copy-code').onclick = () => copy(codeFmt, 'Đã sao chép mã gia đình');
  $('#share-code').onclick = async () => {
    const text = `Vào sổ thu chi "${f.name}" của nhà mình: mở ${inviteUrl} (mã: ${codeFmt})`;
    if (navigator.share) navigator.share({ title: 'Sổ Thu Chi Gia Đình', text }).catch(() => {}); else copy(text, 'Đã sao chép lời mời');
  };
  if ($('#regen-code')) $('#regen-code').onclick = async () => {
    if (!confirm('Đổi mã mới? Thiết bị đã vào vẫn dùng bình thường, nhưng mã cũ không dùng để vào được nữa.')) return;
    await api('/api/family/code', { method: 'POST' }); await loadState(true); render(); toast('Đã đổi mã');
  };
  if ($('#approval')) $('#approval').onchange = (e) => saveSettings({ requireApproval: e.target.checked }, e.target.checked ? 'Đã bật duyệt thiết bị mới' : 'Đã tắt duyệt');
  $$('[data-ren]').forEach((b) => b.onclick = () => openRenameSheet(S.data.members[+b.dataset.ren]));
  $('#save-me').onclick = async () => {
    const name = $('#me-member').value.trim(), devName = $('#me-name').value;
    const patch = async (body, msg) => { try { await api('/api/devices/me', { method: 'PATCH', body }); closeSheet(); await loadState(true); render(); toast(msg); } catch (e) { toast(e.message); } };
    if (!name || name === me.member) return patch({ name: devName }, 'Đã lưu');
    openSheet(`<h3>${esc(me.member)} → ${esc(name)}<button data-close>✕</button></h3>
      <button class="btn" id="nm-same">Vẫn là một người, chỉ đổi tên</button>
      <p class="small muted">Mọi giao dịch, số dư của ${esc(me.member)} chuyển sang tên ${esc(name)}.</p>
      <button class="btn ghost" id="nm-other">Máy này giờ do người khác dùng</button>
      <p class="small muted">Giao dịch cũ vẫn là của ${esc(me.member)}. Từ giờ máy này ghi cho ${esc(name)}.</p>`);
    $('#nm-same').onclick = async () => { await api('/api/devices/me', { method: 'PATCH', body: { name: devName } }).catch(() => {}); renameMember(me.member, name); };
    $('#nm-other').onclick = () => patch({ member: name, name: devName }, 'Máy này giờ ghi cho ' + name);
  };
  $('#copy-hook').onclick = () => copy(hookUrl, 'Đã sao chép địa chỉ webhook');
  $('#test-hook').onclick = async () => {
    const r = await fetch(hookUrl, { method: 'POST', body: `TEST: TK 0123456789 +10,000VND luc ${fmtDate(new Date().toISOString()).replace(/\//g, '-')} ${fmtTime(new Date().toISOString())}. SD 10,000VND. ND: thu nghiem ket noi` });
    if (r.ok) { await loadState(true); toast('Kết nối OK! Đã tạo 1 giao dịch thử trong mục Chờ duyệt'); render(); } else toast('Gửi thử thất bại');
  };
  $('#regen-hook').onclick = async () => {
    if (!confirm('Đổi địa chỉ webhook? Bạn sẽ phải cập nhật lại trong app chuyển tiếp.')) return;
    await api('/api/devices/me/hook', { method: 'POST' }); await loadState(true); render(); toast('Đã đổi địa chỉ');
  };
  if ($('#see-unp')) $('#see-unp').onclick = openUnparsedSheet;
  $('#set-budget').onclick = openBudgetSheet;
  $('#set-rules').onclick = openRulesSheet;
  $('#set-opening').onclick = openOpeningSheet;
  $('#set-cats').onclick = openCatsSheet;
  $('#set-price').onclick = () => openPriceSheet('gold');
  $('#export-json').onclick = () => download(`sao-luu-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ family: f, txs: S.data.txs }, null, 2), 'application/json');
  $('#export-csv').onclick = () => { const m = S.month; S.month = 'all'; exportCSV(S.data.txs); S.month = m; };
  $('#logout').onclick = async () => {
    if (!confirm('Thoát gia đình trên thiết bị này? Bạn có thể vào lại bằng mã.')) return;
    try { await api('/api/devices/' + me.id, { method: 'DELETE' }); } catch (e) { if (e.status !== 401) { toast(e.message); return; } }
    logout();
  };
  loadDevices();
}

async function renameMember(from, to, merge) {
  try {
    const r = await api('/api/members/rename', { method: 'POST', body: { from, to, merge } });
    closeSheet(); await loadState(true); render();
    toast(r.merged ? `Đã gộp ${from} vào ${r.member}` : `Đã đổi ${from} thành ${r.member}`, 3500);
  } catch (e) {
    const other = e.status === 409 && e.data.exists;
    if (!other) return toast(e.message);
    if (confirm(`Gộp "${from}" vào "${other}"? Mọi giao dịch và số dư của hai tên cộng lại làm một. Gộp rồi không tách lại được.`)) await renameMember(from, other, true);
  }
}
function openRenameSheet(from) {
  const others = S.data.members.filter((m) => m !== from);
  openSheet(`<h3>${esc(from)}<button data-close>✕</button></h3>
    <div class="field"><label>Đổi thành tên mới</label><input class="input" id="rn-name" maxlength="30" value="${esc(from)}"></div>
    <button class="btn" id="rn-ok">Đổi tên</button>
    ${others.length ? `<div class="field" style="margin-top:20px"><label>Hoặc ${esc(from)} chính là người này, gộp vào:</label><div class="cats">${others.map((m, i) => `<button data-mg="${i}">${esc(m)}</button>`).join('')}</div></div>` : ''}`);
  $('#rn-ok').onclick = () => { const v = $('#rn-name').value.trim(); if (v && v !== from) renameMember(from, v); else closeSheet(); };
  $$('[data-mg]').forEach((b) => b.onclick = () => renameMember(from, others[+b.dataset.mg]));
}

async function loadDevices() {
  const box = $('#devices');
  if (!box) return;
  try {
    const { devices } = await api('/api/devices');
    const me = S.data.me;
    $('#dev-count').textContent = devices.length + ' thiết bị';
    devices.sort((a, b) => (a.approved - b.approved) || (b.isMe - a.isMe) || b.lastSeen.localeCompare(a.lastSeen));
    box.innerHTML = devices.map((d) => `<div class="list-row">
      <div style="font-size:22px">${/iPhone|iPad|Android|điện thoại/i.test(d.name + d.ua) ? '📱' : '💻'}</div>
      <div class="grow"><b>${esc(d.member)} · ${esc(d.name)}${d.isMe ? ' <span class="badge bank">máy này</span>' : ''}${d.owner ? ' <span class="badge bank">quản trị</span>' : ''}${!d.approved ? ' <span class="badge">chờ duyệt</span>' : ''}</b>
        <span class="small muted">Hoạt động ${ago(d.lastSeen)} · vào ${fmtDate(d.createdAt)}</span></div>
      ${me.owner && !d.isMe ? `<button class="btn sm ghost" data-dev="${esc(d.id)}">${d.approved ? '⋯' : 'Duyệt'}</button>` : ''}</div>`).join('');
    $$('[data-dev]', box).forEach((b) => b.onclick = () => {
      const d = devices.find((x) => x.id === b.dataset.dev);
      if (!d.approved) return devAction(d, { approved: true }, 'Đã duyệt ' + d.member);
      openSheet(`<h3>${esc(d.member)} · ${esc(d.name)}<button data-close>✕</button></h3>
        <div class="kv"><span>Hoạt động gần nhất</span><b>${ago(d.lastSeen)}</b></div>
        <div class="kv"><span>Ngày vào</span><b>${fmtDate(d.createdAt)}</b></div>
        <div class="small muted" style="margin:8px 0 14px">${esc(d.ua)}</div>
        <button class="btn ghost" id="d-owner">${d.owner ? 'Bỏ quyền quản trị' : 'Cấp quyền quản trị'}</button>
        <button class="btn danger" id="d-remove">Gỡ thiết bị khỏi gia đình</button>`);
      $('#d-owner').onclick = () => devAction(d, { owner: !d.owner }, 'Đã cập nhật quyền');
      $('#d-remove').onclick = async () => {
        if (!confirm(`Gỡ "${d.name}" của ${d.member}? Thiết bị này sẽ phải nhập mã lại để vào.`)) return;
        try { await api('/api/devices/' + d.id, { method: 'DELETE' }); closeSheet(); toast('Đã gỡ thiết bị'); loadDevices(); } catch (e) { toast(e.message); }
      };
    });
  } catch (e) { box.textContent = e.message; }
}
async function devAction(d, body, msg) {
  try { await api('/api/devices/' + d.id, { method: 'PATCH', body }); closeSheet(); toast(msg); await loadState(true); render(); } catch (e) { toast(e.message); }
}

/* ============================================================ sheets */
function openSheet(html) {
  const sh = $('#sheet');
  S.live = null;
  sh.innerHTML = '<div class="grab"></div>' + html;
  sh.hidden = false; $('#sheet-backdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  $$('[data-close]', sh).forEach((b) => b.onclick = closeSheet);
  sh.scrollTop = 0;
}
function closeSheet() {
  S.live = null;
  $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true;
  document.body.style.overflow = '';
  if (location.hash.includes('add')) history.replaceState(null, '', '#/');
}
$('#sheet-backdrop').onclick = closeSheet;
// form đang mở tự cập nhật dòng "số dư sau khi ghi" sau mỗi thao tác
['input', 'change', 'click'].forEach((ev) => $('#sheet').addEventListener(ev, () => setTimeout(() => S.live && S.live())));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

function moneyInput(el) {
  el.addEventListener('input', () => {
    const n = parseMoney(el.value);
    el.value = n ? nf.format(n) : '';
    el.dispatchEvent(new Event('money'));
  });
}

/* ---- thêm / sửa giao dịch ---- */
/** rút hết sổ: gốc còn lại + lãi (đến hạn: lãi dự kiến; không kỳ hạn: lãi tạm tính; trước hạn: tự nhập) */
function takeAll(b, extra = 0) {
  const p = b.principal + extra;
  const int = !b.maturity ? b.accrued : b.daysLeft <= 0 ? b.expected : 0;
  return { principal: p, amount: p + int };
}
const TX_GROUPS = [
  { key: 'expense', types: ['expense'], label: 'Tiền ra', sub: 'chi tiêu', e: '−', cls: 'out' },
  { key: 'income', types: ['income'], label: 'Tiền vào', sub: 'lương, thưởng…', e: '+', cls: 'in' },
  { key: 'transfer', types: ['transfer'], label: 'Chuyển', sub: 'trong nhà', e: '⇄', cls: 'mv' },
  { key: 'save', types: ['save', 'withdraw'], names: ['Gửi vào sổ', 'Rút từ sổ'], label: '🏦 Tiết kiệm' },
  { key: 'gold_buy', types: ['gold_buy', 'gold_sell'], names: ['Mua vàng', 'Bán vàng'], label: '🟡 Vàng' },
  { key: 'usd_buy', types: ['usd_buy', 'usd_sell'], names: ['Mua USD', 'Bán USD'], label: '💵 USD' },
];
function typePickerHTML(cur, allowed) {
  const gs = TX_GROUPS.filter((g) => allowed.includes(g.key));
  const on = gs.find((g) => g.types.includes(cur));
  const small = gs.filter((g) => !g.cls);
  const subs = on && on.names ? on.types.filter((k) => allowed.includes(k)) : [];
  return `<div class="big3">${gs.filter((g) => g.cls).map((g) => `<button data-type="${g.key}" class="${g.cls} ${g === on ? 'on' : ''}"><i>${g.e}</i><b>${g.label}</b><small>${g.sub}</small></button>`).join('')}</div>
    <div class="small3">${small.map((g) => `<button data-type="${g.key}" class="${g === on ? 'on' : ''}">${g.label}</button>`).join('')}</div>
    ${subs.length > 1 ? `<div class="mseg" style="margin-bottom:14px">${subs.map((k) => `<button type="button" data-type="${k}" class="${k === cur ? 'on' : ''}">${on.names[on.types.indexOf(k)]}</button>`).join('')}</div>` : ''}`;
}
/** ví nào thay đổi bao nhiêu khi ghi giao dịch này */
function walletMoves(t) {
  if (t.type === 'transfer') return [[t.member, t.method, -t.amount], [t.toMember, t.toMethod, t.amount]];
  return [[t.member, t.method, TYPES[t.type].sign * t.amount]];
}
function openTxSheet(tx, preset = {}) {
  const editing = !!tx;
  const t = tx ? { ...tx, method: methodOf(tx) } : { type: preset.type || 'expense', amount: preset.amount || 0, time: preset.time || new Date().toISOString(), category: '', note: preset.note || '', member: S.data.me.member, method: preset.method || 'bank' };
  if (!tx && preset.bookId) {
    const b = books().find((x) => x.id === preset.bookId);
    if (b) {
      const matured = b.daysLeft != null && b.daysLeft <= 0;
      Object.assign(t, { bookId: b.id, member: b.member, method: methodOf(b.tx), principal: 0, amount: 0 });
      if (preset.full) Object.assign(t, takeAll(b), matured ? { time: b.maturity } : {});
    }
  }
  const R = !!preset.asRule; // chế độ "giao dịch định kỳ hàng tháng"
  if (R && !tx) {
    const d = new Date();
    Object.assign(t, { type: preset.type || 'transfer', method: 'bank', day: d.getDate(), startMonth: ym(d), endMonth: '', confirm: false, name: '' });
  }
  if (R) { t.time = new Date().toISOString(); }
  if (t.type === 'save' && !tx && !R) Object.assign(t, { termMonths: 6, rate: 0, bookName: '', bank: '' });
  const cats = S.data.family.settings.categories;
  const p = prices();
  const members = [...new Set([...S.data.members, t.member, t.toMember].filter(Boolean))];
  const memberOpts = (sel) => members.map((m) => `<option ${m === sel ? 'selected' : ''}>${esc(m)}</option>`).join('') + '<option value="__new">+ Người khác…</option>';
  const mseg = (attr, cur) => `<div class="mseg">${Object.entries(METHOD).map(([k, v]) => `<button type="button" ${attr}="${k}" class="${cur === k ? 'on' : ''}">${v.e} ${v.label}</button>`).join('')}</div>`;

  // số gốc còn rút được của 1 sổ (đang sửa lần rút nào thì cộng lại lần đó)
  const own = (b) => (editing && tx.type === 'withdraw' && tx.bookId === b.id ? tx.principal || tx.amount : 0);
  const avail = (b) => b.principal + own(b);
  const pickable = () => books().filter((b) => avail(b) > 0);
  if (editing && t.type === 'withdraw' && !t.bookId && !preset.pickBook) t.bookId = 'none';
  const pickBookHTML = () => {
    const open = pickable();
    if (!open.length) return '';
    const b = open.find((x) => x.id === t.bookId);
    return `<div class="field"><label>Rút từ sổ nào?</label><select class="input" id="f-bk-pick" style="font-size:15px">
      <option value="">Chọn sổ…</option>${open.map((x) => `<option value="${esc(x.id)}" ${x.id === t.bookId ? 'selected' : ''}>${esc(x.name)} · ${esc(x.member || '')} · còn ${fmtShort(avail(x))}${x.maturity ? ' · hạn ' + fmtDate(x.maturity) : ''}</option>`).join('')}
      <option value="none" ${t.bookId === 'none' ? 'selected' : ''}>Không thuộc sổ nào ở trên</option></select>
      ${b && b.daysLeft > 0 ? `<div class="small warn" style="margin-top:6px">Sổ còn ${b.daysLeft} ngày mới đến hạn. Phần rút trước thường chỉ được lãi không kỳ hạn.</div>` : ''}</div>`;
  };

  const draw = () => {
    const isQty = ['gold_buy', 'gold_sell', 'usd_buy', 'usd_sell'].includes(t.type);
    const isGold = t.type.startsWith('gold');
    const catList = t.type === 'income' ? cats.income : t.type === 'expense' ? cats.expense : null;
    const unitPrice = t.qty && t.amount ? Math.round(t.amount / t.qty) : 0;
    const isTr = t.type === 'transfer';
    if (isTr) {
      if (!t.toMember || (t.toMember === t.member && t.toMethod === t.method)) t.toMember = members.find((m) => m !== t.member) || t.member;
      if (!t.toMethod) t.toMethod = 'bank';
    }
    const methodLabel = { income: 'Nhận bằng', expense: 'Trả bằng', gold_buy: 'Trả bằng', usd_buy: 'Trả bằng', save: 'Lấy tiền từ', gold_sell: 'Nhận tiền bằng', usd_sell: 'Nhận tiền bằng', withdraw: 'Nhận về' }[t.type] || 'Hình thức';
    const repeatable = !editing && !R && RULE_TYPES.includes(t.type);
    openSheet(`<h3>${R ? (editing ? 'Sửa định kỳ hàng tháng' : 'Thêm định kỳ hàng tháng') : editing ? 'Sửa giao dịch' : 'Thêm giao dịch'}<button data-close>✕</button></h3>
      ${R && editing ? `<div class="raw">${t.active ? '🟢 Đang chạy' : '⏸ Đang tạm dừng'} · lần tới: <b>${t.active ? ruleNextStr(t) : '—'}</b>${t.lastRun ? ' · đã ghi đến tháng ' + esc(t.lastRun.split('-').reverse().join('/')) : ''}</div>` : ''}
      ${t.raw ? `<div class="raw">📩 ${esc(t.raw)}</div>` : ''}
      ${typePickerHTML(t.type, R ? RULE_TYPES : Object.keys(TYPES))}
      ${t.type === 'withdraw' ? pickBookHTML() : ''}
      ${isQty ? `<div class="row2">
          <div class="field"><label>${isGold ? 'Số chỉ' : 'Số USD'}</label><input class="input" id="f-qty" inputmode="decimal" value="${t.qty ? String(t.qty).replace('.', ',') : ''}" placeholder="${isGold ? 'VD: 2 hoặc 0,5' : 'VD: 100'}"></div>
          <div class="field"><label>${isGold ? 'Giá 1 chỉ' : 'Tỷ giá'}</label><input class="input" id="f-unit" inputmode="numeric" value="${unitPrice ? nf.format(unitPrice) : ''}"></div></div>
          ${isGold ? '<div class="small muted" style="margin:-8px 0 12px">1 lượng = 10 chỉ. Giá gợi ý lấy theo bảng giá hiện tại.</div>' : ''}` : ''}
      <div class="field"><label>${isQty ? 'Thành tiền (VND)' : t.type === 'withdraw' ? 'Rút bao nhiêu tiền gốc?' : t.type === 'save' ? 'Số tiền gửi (gốc)' : 'Số tiền (VND)'}</label>
        <input class="input amount-in num ${t.type === 'expense' ? 'neg' : t.type === 'income' ? 'pos' : ''}" id="f-amount" inputmode="numeric" value="${(t.type === 'withdraw' ? t.principal || t.amount : t.amount) ? nf.format(t.type === 'withdraw' ? t.principal || t.amount : t.amount) : ''}" placeholder="0" ${isQty ? '' : 'autofocus'}>
        ${isQty ? '' : `<div class="quick"><button data-q="000">,000</button><button data-add="50000">+50k</button><button data-add="100000">+100k</button><button data-add="500000">+500k</button><button data-add="1000000">+1tr</button>${t.type === 'withdraw' && t.bookId && t.bookId !== 'none' ? '<button data-all>Rút hết</button>' : ''}<button data-q="C">Xóa</button></div>`}</div>
      ${t.type === 'save' && !R ? `<div class="transfer-box">
          <div class="row2"><div class="field"><label>Tên sổ / ngân hàng</label><input class="input" id="f-bk-name" list="banklist" value="${esc(t.bookName || t.bank || '')}" placeholder="VD: VCB, Techcombank"></div>
            <div class="field"><label>Kỳ hạn</label><select class="input" id="f-bk-term">${TERMS.map((m) => `<option value="${m}" ${m === (t.termMonths || 0) ? 'selected' : ''}>${termLabel(m)}</option>`).join('')}</select></div></div>
          <datalist id="banklist">${['Vietcombank', 'BIDV', 'VietinBank', 'Agribank', 'Techcombank', 'MB', 'ACB', 'VPBank', 'TPBank', 'Sacombank', 'VIB', 'HDBank', 'SHB', 'OCB', 'MSB', 'SeABank', 'Cake', 'Timo'].map((x) => `<option>${x}</option>`).join('')}</datalist>
          <div class="row2"><div class="field"><label>Lãi suất (%/năm)</label><input class="input" id="f-bk-rate" inputmode="decimal" value="${t.rate ? String(t.rate).replace('.', ',') : ''}" placeholder="VD: 5,2"></div>
            <div class="field"><label>Ngày đáo hạn</label><input class="input" type="date" id="f-bk-mat" value="${t.maturity ? toDateInput(t.maturity) : ''}" style="font-size:14px"></div></div>
          <div class="field" style="margin-bottom:4px"><label>Lãi dự kiến (tự tính, sửa được)</label><input class="input" id="f-bk-int" inputmode="numeric" value="${t.expectedInterest ? nf.format(t.expectedInterest) : ''}"></div>
          <div class="small muted" id="f-bk-sum"></div>
        </div>` : ''}
      ${t.type === 'withdraw' ? `<div class="field"><label>Tiền lãi nhận kèm (nếu có)</label><input class="input" id="f-interest" inputmode="numeric" value="${t.principal && t.amount > t.principal ? nf.format(t.amount - t.principal) : ''}" placeholder="0"></div>` : ''}
      ${isTr ? `<div class="transfer-box">
          <label>Người chuyển</label><select class="input" id="f-member" style="font-size:15px;margin-bottom:6px">${memberOpts(t.member)}</select>${mseg('data-mfrom', t.method)}
          <div class="arrow">⬇︎ chuyển cho</div>
          <label>Người nhận</label><select class="input" id="f-to" style="font-size:15px;margin-bottom:6px">${memberOpts(t.toMember)}</select>${mseg('data-mto', t.toMethod)}
          <div class="small muted" style="margin-top:8px">Người chuyển bị trừ, người nhận được cộng đúng số tiền. Không tính là thu/chi của gia đình. Rút tiền ATM / nộp tiền vào TK: chọn cùng 1 người, khác hình thức.</div>
        </div>` : `<div class="field"><label>${methodLabel}</label>${mseg('data-method', t.method)}</div>`}
      ${catList ? `<div class="field"><label>Danh mục</label><div class="cats">${catList.map((c) => `<button data-cat="${esc(c)}" class="${t.category === c ? 'on' : ''}">${CAT_ICON[c] || ''} ${esc(c)}</button>`).join('')}</div></div>` : ''}
      ${R ? `<div class="transfer-box">
          <div class="field"><label>Tên (để nhớ)</label><input class="input" id="r-name" value="${esc(t.name || '')}" placeholder="VD: Tiết kiệm cho con, Tiền điện, Học phí"></div>
          <div class="row2"><div class="field"><label>Vào ngày</label><select class="input" id="r-day">${Array.from({ length: 31 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === t.day ? 'selected' : ''}>${d === 31 ? 'Cuối tháng' : 'Ngày ' + d}</option>`).join('')}</select></div>
            <div class="field"><label>Bắt đầu từ tháng</label><input class="input" type="month" id="r-start" value="${esc(t.startMonth || '')}" style="font-size:14px"></div></div>
          <div class="field"><label>Đến tháng (để trống = mãi mãi)</label><input class="input" type="month" id="r-end" value="${esc(t.endMonth || '')}" style="font-size:14px"></div>
          <div class="list-row" style="padding:4px 0 0;border:0"><div class="grow"><b>Cần xác nhận mỗi lần</b><span class="small muted">Bật: giao dịch vào mục Chờ duyệt để kiểm tra trước. Tắt: tự ghi luôn.</span></div>
            <label class="switch"><input type="checkbox" id="r-confirm" ${t.confirm ? 'checked' : ''}><span></span></label></div>
          <div class="small muted" id="r-sum" style="margin-top:8px"></div>
        </div>` : ''}
      <div class="${isTr ? '' : 'row2'}">
        ${R ? '' : `<div class="field"><label>${t.type === 'save' ? 'Ngày gửi' : 'Thời gian'}</label><input class="input" type="datetime-local" id="f-time" value="${toLocalInput(t.time)}" style="font-size:14px"></div>`}
        ${isTr ? '' : `<div class="field"><label>Của ai</label><select class="input" id="f-member" style="font-size:14px">${memberOpts(t.member)}</select></div>`}
      </div>
      <div class="field"><label>Ghi chú</label><input class="input" id="f-note" value="${esc(t.note)}" placeholder="VD: đi chợ Bến Thành"></div>
      ${repeatable ? `<div class="list-row" style="border:0;padding:0 0 12px"><div class="grow"><b>🔁 Lặp lại hàng tháng</b><span class="small muted" id="f-rep-hint">Tự ghi vào ngày ${new Date(t.time).getDate()} mỗi tháng sau</span></div>
        <label class="switch"><input type="checkbox" id="f-repeat" ${t._repeat ? 'checked' : ''}><span></span></label></div>` : ''}
      <div class="after" id="f-after" hidden></div>
      <button class="btn ${t.type === 'expense' ? 'out' : t.type === 'income' ? 'in' : ''}" id="f-save">${R ? (editing ? 'Lưu thay đổi' : 'Tạo định kỳ') : editing ? (t.pending ? '✓ Xác nhận' : 'Lưu thay đổi') : 'Lưu'}</button>
      ${R ? (editing ? `<button class="btn ghost" id="r-toggle">${t.active ? '⏸ Tạm dừng' : '▶️ Chạy lại'}</button><button class="btn danger" id="f-del">Xóa định kỳ</button>` : '') :
      editing ? '<button class="btn danger" id="f-del">Xóa giao dịch</button>' : '<button class="btn ghost" id="f-paste">📋 Dán tin nhắn ngân hàng</button>'}
      ${editing ? `<div class="small muted" style="text-align:center;margin-top:8px">Nhập bởi ${esc(tx.member || '?')} · ${fmtDate(tx.createdAt)} ${fmtTime(tx.createdAt)}${tx.updatedBy ? ' · sửa bởi ' + esc(tx.updatedBy) : ''}</div>` : ''}`);

    const sync = () => {
      t.amount = parseMoney($('#f-amount').value);
      t.note = $('#f-note').value; t.member = $('#f-member').value;
      if ($('#f-to')) t.toMember = $('#f-to').value;
      const tv = $('#f-time') && $('#f-time').value; if (tv) t.time = new Date(tv).toISOString();
      if ($('#f-repeat')) t._repeat = $('#f-repeat').checked;
      if (R) {
        t.name = $('#r-name').value.trim(); t.day = +$('#r-day').value;
        t.startMonth = $('#r-start').value || ym(new Date()); t.endMonth = $('#r-end').value || '';
        t.confirm = $('#r-confirm').checked;
      }
      if ($('#f-qty')) t.qty = parseQty($('#f-qty').value);
      if ($('#f-interest')) { t.principal = t.amount; t.amount += parseMoney($('#f-interest').value); }
      if ($('#f-bk-name')) {
        t.bookName = $('#f-bk-name').value.trim(); t.bank = t.bookName;
        t.termMonths = +$('#f-bk-term').value; t.rate = parseQty($('#f-bk-rate').value);
        const mv = $('#f-bk-mat').value; t.maturity = mv ? new Date(mv + 'T09:00:00').toISOString() : null;
        t.expectedInterest = parseMoney($('#f-bk-int').value);
      }
    };
    moneyInput($('#f-amount'));
    const pick = (attr, key) => $$(`[${attr}]`).forEach((b) => b.onclick = () => {
      t[key] = b.getAttribute(attr);
      $$(`[${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    });
    pick('data-method', 'method'); pick('data-mfrom', 'method'); pick('data-mto', 'toMethod');
    $$('#f-member, #f-to').forEach((sel) => sel.onchange = () => {
      if (sel.value !== '__new') return;
      const name = (prompt('Tên người (VD: Bà nội, Con gái):') || '').trim().slice(0, 30);
      if (name && !members.includes(name)) members.push(name);
      sync();
      if (sel.id === 'f-member') t.member = name || S.data.me.member; else t.toMember = name || '';
      draw();
    });
    if ($('#f-interest')) moneyInput($('#f-interest'));
    const setAll = (b) => { const a = takeAll(b, own(b)); $('#f-amount').value = nf.format(a.principal); $('#f-interest').value = a.amount > a.principal ? nf.format(a.amount - a.principal) : ''; };
    if ($('[data-all]')) $('[data-all]').onclick = () => setAll(books().find((x) => x.id === t.bookId));
    if ($('#f-bk-name')) {
      // tự tính ngày đáo hạn và lãi dự kiến; nếu người dùng tự sửa thì giữ nguyên
      const mat = $('#f-bk-mat'), int = $('#f-bk-int');
      moneyInput(int);
      let matManual = !!(tx && tx.maturity && tx.termMonths && toDateInput(addMonths(tx.time, tx.termMonths)) !== toDateInput(tx.maturity));
      let intManual = !!(tx && tx.expectedInterest);
      const recalc = () => {
        const amount = parseMoney($('#f-amount').value), term = +$('#f-bk-term').value, rate = parseQty($('#f-bk-rate').value);
        const tv = $('#f-time').value ? new Date($('#f-time').value).toISOString() : new Date().toISOString();
        if (!matManual) mat.value = term ? toDateInput(addMonths(tv, term)) : '';
        if (!intManual) int.value = amount && rate && mat.value ? nf.format(calcInterest(amount, rate, tv, new Date(mat.value + 'T09:00:00').toISOString())) : '';
        const e = parseMoney(int.value);
        $('#f-bk-sum').innerHTML = amount && e ? `Đến hạn nhận về: <b>${fmt(amount + e)}</b>` : '';
      };
      mat.oninput = () => { matManual = !!mat.value; recalc(); };
      int.addEventListener('input', () => { intManual = !!int.value; recalc(); });
      $('#f-bk-term').onchange = () => { matManual = false; recalc(); };
      ['#f-bk-rate', '#f-time'].forEach((i) => $(i).addEventListener('input', recalc));
      $('#f-amount').addEventListener('money', recalc);
      recalc();
    }
    if ($('#f-bk-pick')) $('#f-bk-pick').onchange = (e) => {
      sync();
      const b = books().find((x) => x.id === e.target.value);
      t.bookId = e.target.value || undefined;
      if (b && !editing) Object.assign(t, { member: b.member, method: methodOf(b.tx) });
      draw();
    };
    $$('[data-type]').forEach((b) => b.onclick = () => {
      sync();
      const prev = t.type;
      if (prev === b.dataset.type || (!b.closest('.mseg') && TX_GROUPS.some((g) => g.key === b.dataset.type && g.types.includes(prev)))) return;
      t.type = b.dataset.type;
      if (t.type === 'withdraw') { t.principal = t.amount; const o = pickable(); if (!t.bookId && o.length === 1) Object.assign(t, { bookId: o[0].id, member: o[0].member, method: methodOf(o[0].tx) }); }
      if (t.type === 'transfer' && prev !== 'transfer' && !t.raw) { t.method = 'bank'; t.toMethod = 'bank'; }
      if (t.type === 'save' && t.termMonths == null) t.termMonths = 6;
      if ((prev === 'income') !== (t.type === 'income') || !['income', 'expense'].includes(t.type)) t.category = '';
      if (['gold_buy', 'gold_sell', 'usd_buy', 'usd_sell'].includes(t.type) && prev !== t.type) {
        if (prev.slice(0, 3) !== t.type.slice(0, 3)) t.qty = 0;
        t.amount = 0; // để tính lại theo giá hiện tại
      }
      draw();
    });
    $$('[data-cat]').forEach((b) => b.onclick = () => { t.category = t.category === b.dataset.cat ? '' : b.dataset.cat; $$('[data-cat]').forEach((x) => x.classList.toggle('on', x.dataset.cat === t.category)); });
    $$('[data-add]').forEach((b) => b.onclick = () => { const el = $('#f-amount'); el.value = nf.format(parseMoney(el.value) + +b.dataset.add); el.dispatchEvent(new Event('input', { bubbles: true })); });
    $$('[data-q]').forEach((b) => b.onclick = () => { const el = $('#f-amount'); el.value = b.dataset.q === 'C' ? '' : nf.format(parseMoney(el.value) * 1000 || 0); el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); });
    if ($('#f-qty')) {
      const u = $('#f-unit'), q = $('#f-qty'), a = $('#f-amount');
      moneyInput(u);
      const recalc = () => { const qq = parseQty(q.value), uu = parseMoney(u.value); if (qq && uu) a.value = nf.format(Math.round(qq * uu)); };
      q.oninput = recalc; u.addEventListener('money', recalc);
      a.addEventListener('money', () => { const qq = parseQty(q.value), aa = parseMoney(a.value); if (qq && aa) u.value = nf.format(Math.round(aa / qq)); });
      if (!u.value) {
        const isG = t.type.startsWith('gold'), buy = t.type.endsWith('buy');
        const src = isG ? p.gold : p.usd;
        // mua thì trả theo giá tiệm bán ra; bán thì nhận theo giá tiệm mua vào
        if (src) u.value = nf.format(buy ? src.sell : src.buy);
        if (!a.value) recalc();
      }
      setTimeout(() => q.focus(), 50);
    } else setTimeout(() => $('#f-amount').focus(), 50);

    const label = $('#f-save').textContent;
    S.live = () => {
      if (!$('#f-after') || $('#f-member').value === '__new' || ($('#f-to') && $('#f-to').value === '__new')) return;
      sync();
      const box = $('#f-after'), lines = [];
      if (t.type === 'withdraw') {
        const b = books().find((x) => x.id === t.bookId);
        if (b) { const a = avail(b), n = a - (t.principal || 0); lines.push(`<div><span>🏦 Sổ ${esc(b.name)}</span><b class="num">${fmtN(a)} → <span class="${n < 0 ? 'neg' : ''}">${fmtN(n)}</span></b></div>`); }
      }
      if (!editing && !R) {
        const w = holdings().wallets;
        for (const [m, me, v] of walletMoves(t)) {
          const cur = (w[m] && w[m][me === 'bank' ? 'bank' : 'cash']) || 0;
          lines.push(`<div><span>${me === 'bank' ? 'Tài khoản' : 'Tiền mặt'} của ${esc(m)}</span><b class="num">${fmtN(cur)} → <span class="${v < 0 ? 'neg' : 'pos'}">${fmtN(cur + v)}</span></b></div>`);
        }
      }
      box.hidden = !(t.amount > 0 && lines.length);
      box.innerHTML = '<small>Sau khi ghi</small>' + lines.join('');
      if (!editing && !R) $('#f-save').textContent = t.amount > 0 ? `Lưu ${TYPES[t.type].label.toLowerCase()} ${fmt(t.amount)}` : label;
    };
    S.live();

    $('#f-save').onclick = async () => {
      sync();
      if (t.type === 'withdraw') {
        if ($('#f-bk-pick') && !t.bookId) return toast('Chọn sổ để rút');
        const b = books().find((x) => x.id === t.bookId);
        if (b && t.principal > avail(b)) return toast(`Sổ chỉ còn ${fmt(avail(b))} tiền gốc`);
      }
      if (!(t.amount > 0)) return toast('Nhập số tiền');
      if (['gold_buy', 'gold_sell', 'usd_buy', 'usd_sell'].includes(t.type) && !(t.qty > 0)) return toast('Nhập số lượng');
      if ((t.type === 'expense' || t.type === 'income') && !t.category) return toast('Chọn danh mục');
      if (t.type === 'transfer' && (!t.toMember || t.toMember === '__new')) return toast('Chọn người nhận');
      if (t.type === 'transfer' && t.toMember === t.member && t.toMethod === t.method) return toast('Người chuyển và nhận trùng nhau');
      if (t.type === 'save' && !R && t.termMonths && !t.maturity) return toast('Nhập ngày đáo hạn');
      const body = { type: t.type, method: t.method, toMember: t.toMember, toMethod: t.toMethod, amount: t.amount, qty: t.qty, principal: t.type === 'withdraw' ? t.principal : undefined, time: t.time, category: t.category, note: t.note, member: t.member, source: t._src };
      if (t.type === 'save' && !R) Object.assign(body, { bookName: t.bookName, bank: t.bank, termMonths: t.termMonths, rate: t.rate, maturity: t.maturity, expectedInterest: t.expectedInterest });
      if (t.type === 'withdraw') body.bookId = t.bookId === 'none' ? null : t.bookId || null;
      const btn = $('#f-save'); btn.disabled = true;
      if (R) {
        const rb = { ...body, name: t.name, day: t.day, startMonth: t.startMonth, endMonth: t.endMonth || null, confirm: t.confirm };
        delete rb.time; delete rb.qty; delete rb.principal; delete rb.source;
        try {
          const r = await api(editing ? '/api/rules/' + tx.id : '/api/rules', { method: editing ? 'PUT' : 'POST', body: rb });
          closeSheet(); await loadState(true); render();
          toast((editing ? 'Đã lưu định kỳ' : 'Đã tạo định kỳ') + (r.created ? ` · đã ghi ${r.created} giao dịch đến hạn` : ` · lần tới ${ruleNextStr(r.rule)}`), 4000);
          if ($('#rules-list')) openRulesSheet();
        } catch (e) { toast(e.message); btn.disabled = false; }
        return;
      }
      try {
        let r = {};
        if (editing) await api('/api/txs/' + tx.id, { method: 'PUT', body: { ...body, pending: false } });
        else r = await api('/api/txs', { method: 'POST', body });
        if (t._repeat && !editing) {
          const d = new Date(t.time);
          await api('/api/rules', { method: 'POST', body: { ...body, time: undefined, qty: undefined, principal: undefined, source: undefined,
            name: t.type === 'transfer' ? `${t.member} → ${t.toMember}` : (t.category || TYPES[t.type].label), day: d.getDate(), startMonth: shiftMonth(ym(d), 1) } });
        }
        closeSheet(); await loadState(true); render();
        if (t._repeat && !editing) toast(`Đã ghi & đặt lặp lại ngày ${new Date(t.time).getDate()} hàng tháng`, 3500); else
        toast(editing ? 'Đã lưu' : t.type === 'transfer'
          ? `${t.member} −${fmtShort(t.amount)} · ${t.toMember} +${fmtShort(t.amount)}${r.merged ? ' (đã khớp ' + r.merged + ' tin ngân hàng)' : ''}`
          : `Đã ghi ${TYPES[t.type].label.toLowerCase()} ${fmt(t.amount)}`, 3500);
      } catch (e) { toast(e.message); btn.disabled = false; }
    };
    if (R) {
      const sum = () => {
        if (!$('#r-sum')) return;
        sync();
        const amt = parseMoney($('#f-amount').value);
        const who = t.type === 'transfer' ? `${esc(t.member)} chuyển ${fmtShort(amt)} cho ${esc(t.toMember || '?')} (${METHOD[t.method].label.toLowerCase()} → ${METHOD[t.toMethod || 'bank'].label.toLowerCase()})`
          : `${TYPES[t.type].label} ${fmtShort(amt)} · ${esc(t.member)} · ${METHOD[t.method].label.toLowerCase()}`;
        $('#r-sum').innerHTML = `📅 ${t.day === 31 ? 'Ngày cuối' : 'Ngày ' + t.day} hàng tháng: ${who}.<br>Lần đầu: <b>${ruleNextStr({ ...t, nextMonth: t.startMonth, active: true })}</b>`;
      };
      ['#r-day', '#r-start', '#r-end', '#f-member', '#f-to'].forEach((i) => $(i) && $(i).addEventListener('change', sum));
      $('#f-amount').addEventListener('money', sum);
      $$('.mseg button').forEach((b) => b.addEventListener('click', () => setTimeout(sum)));
      sum();
      if ($('#r-toggle')) $('#r-toggle').onclick = async () => {
        try { await api('/api/rules/' + tx.id, { method: 'PUT', body: { active: !t.active } }); closeSheet(); await loadState(true); render(); toast(t.active ? 'Đã tạm dừng' : 'Đã chạy lại'); openRulesSheet(); } catch (e) { toast(e.message); }
      };
    }
    if ($('#f-repeat')) $('#f-repeat').onchange = () => { t._repeat = $('#f-repeat').checked; };
    if ($('#f-del') && R) $('#f-del').onclick = async () => {
      if (!confirm('Xóa định kỳ này? Các giao dịch đã ghi trước đó vẫn giữ nguyên.')) return;
      try { await api('/api/rules/' + tx.id, { method: 'DELETE' }); closeSheet(); await loadState(true); render(); toast('Đã xóa định kỳ'); openRulesSheet(); } catch (e) { toast(e.message); }
    };
    else if ($('#f-del')) $('#f-del').onclick = async () => {
      if (!confirm('Xóa giao dịch này?')) return;
      try { await api('/api/txs/' + tx.id, { method: 'DELETE' }); closeSheet(); await loadState(true); render(); toast('Đã xóa'); } catch (e) { toast(e.message); }
    };
    if ($('#f-paste')) $('#f-paste').onclick = () => openPasteSheet((r) => {
      Object.assign(t, { type: r.type, method: 'bank', amount: r.amount, time: r.time, note: [r.bank, r.note].filter(Boolean).join(' · '), _src: 'paste' });
      draw();
    });
  };
  draw();
}

function openPasteSheet(onDone) {
  openSheet(`<h3>Dán tin nhắn ngân hàng<button data-close>✕</button></h3>
    <p class="small muted" style="margin-top:0">Sao chép nội dung SMS / thông báo biến động số dư rồi dán vào đây. App sẽ tự lấy số tiền, thu hay chi, thời gian và nội dung.</p>
    <textarea class="input" id="p-text" placeholder="VD: TK 0123456789 -250,000VND luc 12-12-2026 19:05. SD 7,345,678VND. ND: thanh toan dien"></textarea>
    <div style="height:10px"></div>
    <button class="btn ghost" id="p-clip">📋 Lấy từ bộ nhớ tạm</button>
    <button class="btn" id="p-go">Đọc tin nhắn</button>`);
  $('#p-clip').onclick = async () => { try { $('#p-text').value = await navigator.clipboard.readText(); } catch { toast('Không đọc được bộ nhớ tạm, hãy nhấn giữ để dán'); } };
  $('#p-go').onclick = async () => {
    try { const r = await api('/api/parse', { method: 'POST', body: { text: $('#p-text').value } }); onDone(r); toast(`Đọc được: ${TYPES[r.type].label} ${fmt(r.amount)}`); }
    catch (e) { toast(e.message); }
  };
  setTimeout(() => $('#p-text').focus(), 50);
}

function openUnparsedSheet() {
  const list = S.data.unparsed || [];
  openSheet(`<h3>Tin chưa đọc được<button data-close>✕</button></h3>
    <p class="small muted" style="margin-top:0">Các tin nhắn gửi tới webhook nhưng không tìm thấy số tiền. Bạn có thể tạo giao dịch thủ công hoặc bỏ qua.</p>
    ${list.length ? list.map((u) => `<div class="raw">${esc(u.text)}<div style="margin-top:8px;display:flex;gap:8px;align-items:center"><span class="small" style="flex:1">${esc(u.member)} · ${ago(u.at)}</span>
      <button class="btn sm" data-u-add="${esc(u.id)}">Tạo GD</button><button class="btn sm ghost" data-u-del="${esc(u.id)}">Bỏ</button></div></div>`).join('') : '<div class="empty">Không có tin nào</div>'}`);
  $$('[data-u-del]').forEach((b) => b.onclick = async () => { await api('/api/unparsed/' + b.dataset.uDel, { method: 'DELETE' }); await loadState(true); render(); openUnparsedSheet(); });
  $$('[data-u-add]').forEach((b) => b.onclick = async () => {
    const u = list.find((x) => x.id === b.dataset.uAdd);
    await api('/api/unparsed/' + u.id, { method: 'DELETE' }); await loadState(true); render();
    openTxSheet(null, { note: u.text.slice(0, 120), time: u.at });
  });
}

function openPriceSheet(focus) {
  const st = S.data.family.settings;
  const r = S.rates || {};
  const g = st.manualGold, u = st.manualUsd;
  const auto = (x) => (x ? `${fmtN(x.buy)} / ${fmtN(x.sell)}` : 'không lấy được');
  openSheet(`<h3>Giá vàng & tỷ giá<button data-close>✕</button></h3>
    <div class="kv"><span>Nhẫn 9999 tự động (mua/bán, 1 chỉ)</span><b class="num small">${auto(r.gold && r.gold.ring)}</b></div>
    <div class="kv"><span>Miếng SJC tự động (1 chỉ)</span><b class="num small">${auto(r.gold && r.gold.bar)}</b></div>
    <div class="kv"><span>USD tự động</span><b class="num small">${auto(r.usd)}</b></div>
    <div class="small muted" style="margin:6px 0 16px">Nguồn: ${esc([r.gold && r.gold.source, r.usd && r.usd.source].filter(Boolean).join(', ') || '—')} · ${ago(r.updatedAt)}</div>
    <h3 style="font-size:15px">Nhập tay (ghi đè giá tự động)</h3>
    <div class="row2"><div class="field"><label>Vàng – tiệm mua vào/chỉ</label><input class="input" id="g-buy" inputmode="numeric" value="${g ? nf.format(g.buy) : ''}"></div>
      <div class="field"><label>Vàng – tiệm bán ra/chỉ</label><input class="input" id="g-sell" inputmode="numeric" value="${g ? nf.format(g.sell) : ''}"></div></div>
    <div class="row2"><div class="field"><label>USD – mua vào</label><input class="input" id="u-buy" inputmode="numeric" value="${u ? nf.format(u.buy) : ''}"></div>
      <div class="field"><label>USD – bán ra</label><input class="input" id="u-sell" inputmode="numeric" value="${u ? nf.format(u.sell) : ''}"></div></div>
    <button class="btn" id="pr-save">Lưu giá nhập tay</button>
    <button class="btn ghost" id="pr-auto">Dùng lại giá tự động</button>
    <button class="btn ghost" id="pr-refresh">🔄 Lấy giá mới nhất</button>`);
  ['g-buy', 'g-sell', 'u-buy', 'u-sell'].forEach((i) => moneyInput($('#' + i)));
  setTimeout(() => $(focus === 'usd' ? '#u-buy' : '#g-buy').focus(), 50);
  const val = (a, b) => { const x = parseMoney($(a).value), y = parseMoney($(b).value); return x && y ? { buy: x, sell: y } : null; };
  $('#pr-save').onclick = () => { closeSheet(); saveSettings({ manualGold: val('#g-buy', '#g-sell'), manualUsd: val('#u-buy', '#u-sell') }, 'Đã lưu giá'); };
  $('#pr-auto').onclick = () => { closeSheet(); saveSettings({ manualGold: null, manualUsd: null }, 'Đã chuyển về giá tự động'); };
  $('#pr-refresh').onclick = async () => { toast('Đang lấy giá…'); await loadRates(true); openPriceSheet(focus); render(); };
}

function openOpeningSheet() {
  const o = S.data.family.settings.opening || {};
  const m = (v) => (v ? nf.format(v) : '');
  const wallets = { ...(o.wallets || {}) };
  if (o.cash && !Object.keys(wallets).length) wallets[S.data.me.member] = { cash: o.cash, bank: 0 };
  const people = [...new Set([...S.data.members, ...Object.keys(wallets)])];
  const draw = () => {
    openSheet(`<h3>Số dư ban đầu<button data-close>✕</button></h3>
    <p class="small muted" style="margin-top:0">Tiền mỗi người đang có <b>trước khi</b> bắt đầu ghi chép. Các giao dịch sau đó sẽ cộng/trừ vào đây.</p>
    ${people.map((p, i) => `<div class="transfer-box"><b>${esc(p)}</b>
      <div class="row2" style="margin-top:8px"><div><label>💵 Tiền mặt</label><input class="input" data-w="${i}" data-k="cash" inputmode="numeric" value="${m(wallets[p] && wallets[p].cash)}"></div>
      <div><label>🏦 Tài khoản NH</label><input class="input" data-w="${i}" data-k="bank" inputmode="numeric" value="${m(wallets[p] && wallets[p].bank)}"></div></div></div>`).join('')}
    <button class="btn ghost sm" id="o-add" style="margin-bottom:14px">+ Thêm người</button>
    <div class="field"><label>Tiền gửi tiết kiệm (gốc, cả nhà)</label><input class="input" id="o-sav" inputmode="numeric" value="${m(o.savings)}"></div>
    <div class="row2"><div class="field"><label>Vàng đang có (chỉ)</label><input class="input" id="o-gq" inputmode="decimal" value="${o.goldQty ? String(o.goldQty).replace('.', ',') : ''}"></div>
      <div class="field"><label>Tổng tiền đã mua số vàng đó</label><input class="input" id="o-gc" inputmode="numeric" value="${m(o.goldCost)}"></div></div>
    <div class="row2"><div class="field"><label>USD đang có</label><input class="input" id="o-uq" inputmode="decimal" value="${o.usdQty ? String(o.usdQty).replace('.', ',') : ''}"></div>
      <div class="field"><label>Tổng tiền đã đổi số USD đó</label><input class="input" id="o-uc" inputmode="numeric" value="${m(o.usdCost)}"></div></div>
    <button class="btn" id="o-save">Lưu</button>`);
    $$('[data-w]').forEach((el) => { moneyInput(el); el.addEventListener('money', () => {
      const p = people[+el.dataset.w]; wallets[p] = { cash: 0, bank: 0, ...wallets[p], [el.dataset.k]: parseMoney(el.value) };
    }); });
    ['o-sav', 'o-gc', 'o-uc'].forEach((i) => moneyInput($('#' + i)));
    $('#o-add').onclick = () => {
      const name = (prompt('Tên người (VD: Bà nội):') || '').trim().slice(0, 30);
      if (name && !people.includes(name)) { people.push(name); draw(); }
    };
    $('#o-save').onclick = () => {
      const w = {};
      for (const p of people) w[p] = { cash: (wallets[p] && wallets[p].cash) || 0, bank: (wallets[p] && wallets[p].bank) || 0 };
      closeSheet();
      saveSettings({ opening: { wallets: w, savings: parseMoney($('#o-sav').value), goldQty: parseQty($('#o-gq').value), goldCost: parseMoney($('#o-gc').value), usdQty: parseQty($('#o-uq').value), usdCost: parseMoney($('#o-uc').value) } }, 'Đã lưu số dư ban đầu');
    };
  };
  draw();
}

function openBudgetSheet() {
  const b = S.data.family.settings.budget || 0;
  openSheet(`<h3>Ngân sách chi tiêu / tháng<button data-close>✕</button></h3>
    <div class="field"><input class="input amount-in" id="b-v" inputmode="numeric" value="${b ? nf.format(b) : ''}" placeholder="VD: 15.000.000"></div>
    <button class="btn" id="b-save">Lưu</button>`);
  moneyInput($('#b-v'));
  $('#b-save').onclick = () => { closeSheet(); saveSettings({ budget: parseMoney($('#b-v').value) }, 'Đã lưu ngân sách'); };
}

function openCatsSheet() {
  const c = S.data.family.settings.categories;
  openSheet(`<h3>Danh mục<button data-close>✕</button></h3>
    <p class="small muted" style="margin-top:0">Mỗi dòng 1 danh mục. Áp dụng cho cả gia đình.</p>
    <div class="field"><label>Danh mục chi (tiền ra)</label><textarea class="input" id="c-exp" rows="8">${esc(c.expense.join('\n'))}</textarea></div>
    <div class="field"><label>Danh mục thu (tiền vào)</label><textarea class="input" id="c-inc" rows="6">${esc(c.income.join('\n'))}</textarea></div>
    <button class="btn" id="c-save">Lưu</button>`);
  const lines = (id) => $(id).value.split('\n').map((s) => s.trim()).filter(Boolean);
  $('#c-save').onclick = () => { closeSheet(); saveSettings({ categories: { expense: lines('#c-exp'), income: lines('#c-inc') } }, 'Đã lưu danh mục'); };
}

/* ============================================================ boot */
$('#fab').onclick = () => openTxSheet(null);

async function boot() {
  if (!S.token) return render();
  try {
    await loadState(true);
  } catch (e) {
    if (!S.data) { render(); if (e.status !== 401 && e.status !== 403) toast(e.message); return; }
  }
  render();
  loadRates().then(() => { if (S.data) render(); });
}

window.addEventListener('hashchange', () => {
  if (location.hash === '#/add') { openTxSheet(null); return; }
  if (location.hash !== '#/txs') Object.assign(S, { query: '', filter: 'all', member: '', span: 0 });
  render(); window.scrollTo(0, 0);
  if (S.data) loadState().then((ch) => ch && render()).catch(() => {});
});

// đồng bộ định kỳ khi đang mở app
setInterval(async () => {
  if (document.hidden || !S.token || !S.data || !$('#sheet').hidden) return;
  try { if (await loadState()) render(); } catch { /* offline */ }
}, 15000);
setInterval(() => { if (!document.hidden && S.data) loadRates().then(() => $('#sheet').hidden && render()); }, 10 * 60 * 1000);
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && S.data && $('#sheet').hidden) { try { if (await loadState()) render(); } catch { /* ignore */ } }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot().then(() => { if (location.hash === '#/add' && S.data) openTxSheet(null); });
