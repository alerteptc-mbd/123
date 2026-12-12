'use strict';
/**
 * Lấy giá vàng 9999 và tỷ giá USD/VND từ nhiều nguồn, có dự phòng.
 * Kết quả được cache 10 phút. Giá vàng trả về theo đơn vị VND / chỉ.
 */

const CACHE_MS = 10 * 60 * 1000;
let cache = null;
let inflight = null;

async function fetchText(url, opts = {}, timeout = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (family-budget-app)', Accept: '*/*', ...(opts.headers || {}) },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

const num = (v) => {
  if (v == null) return NaN;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  // "25,450.00" -> 25450 ; "8.350.000" -> 8350000
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return parseFloat(s.replace(/,/g, ''));
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return parseFloat(s.replace(/,/g, ''));
};

/* ---------------- USD ---------------- */

async function usdFromVCB() {
  const xml = await fetchText('https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx?b=10');
  const m = xml.match(/<Exrate[^>]*CurrencyCode="USD"[^>]*\/?>/i);
  if (!m) throw new Error('no USD');
  const attr = (k) => (m[0].match(new RegExp(k + '="([^"]*)"', 'i')) || [])[1];
  const buy = num(attr('Transfer')) || num(attr('Buy'));
  const sell = num(attr('Sell'));
  if (!(buy > 1000 && sell > 1000)) throw new Error('bad USD');
  return { buy, sell, source: 'Vietcombank' };
}

async function usdFromER() {
  const j = JSON.parse(await fetchText('https://open.er-api.com/v6/latest/USD'));
  const mid = j && j.rates && j.rates.VND;
  if (!(mid > 1000)) throw new Error('bad USD');
  return { buy: Math.round(mid * 0.99), sell: Math.round(mid * 1.005), source: 'open.er-api (tham khảo)' };
}

/* ---------------- Gold ---------------- */

// SJC: giá theo lượng
async function goldFromSJC() {
  const txt = await fetchText('https://sjc.com.vn/GoldPrice/Services/PriceService.ashx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'method=GetCurrentGoldPricesByBranch&BranchId=1',
  });
  const j = JSON.parse(txt);
  const list = (j && j.data) || [];
  const pick = (re) => list.find((x) => re.test(x.TypeName || ''));
  const ring = pick(/nh[aẫ]n/i) || pick(/99[,.]99/);
  const bar = pick(/1L|miếng|mieng/i);
  const conv = (x) => x && { buy: num(x.BuyValue) / 10, sell: num(x.SellValue) / 10 };
  const r = conv(ring);
  const b = conv(bar);
  if (!r || !(r.buy > 100000)) throw new Error('bad SJC');
  return { ring: r, bar: b, source: 'SJC' };
}

// Bảo Tín Minh Châu: giá theo chỉ
async function goldFromBTMC() {
  const txt = await fetchText('http://api.btmc.vn/api/BTMCAPI/getpricebtmc?key=3kd8ub1llcg9t45hnoh8hmn7t5kc2v');
  const j = JSON.parse(txt);
  const rows = (j && j.DataList && j.DataList.Data) || [];
  const items = rows.map((r) => {
    const i = r['@row'];
    return { name: r['@n_' + i] || '', karat: r['@k_' + i] || '', buy: num(r['@pb_' + i]), sell: num(r['@ps_' + i]) };
  });
  const ring = items.find((x) => /nh[aẫ]n tr[oò]n/i.test(x.name) && /999\.9|9999/.test(x.karat + x.name)) ||
    items.find((x) => /999\.9|9999/.test(x.karat) && /nh[aẫ]n/i.test(x.name));
  const bar = items.find((x) => /sjc/i.test(x.name)) || items.find((x) => /mi[eế]ng/i.test(x.name));
  if (!ring || !(ring.buy > 100000)) throw new Error('bad BTMC');
  // một số phiên bản trả về đơn vị nghìn đồng
  const norm = (x) => x && (x.buy < 100000 ? { buy: x.buy * 1000, sell: x.sell * 1000 } : x);
  return { ring: norm(ring), bar: norm(bar), source: 'Bảo Tín Minh Châu' };
}

async function firstOk(fns) {
  const errors = [];
  for (const fn of fns) {
    try {
      return await fn();
    } catch (e) {
      errors.push(fn.name + ': ' + e.message);
    }
  }
  const err = new Error(errors.join('; '));
  err.all = errors;
  throw err;
}

async function refresh() {
  const [usd, gold] = await Promise.allSettled([
    firstOk([usdFromVCB, usdFromER]),
    firstOk([goldFromSJC, goldFromBTMC]),
  ]);
  const prev = cache || {};
  const out = {
    usd: usd.status === 'fulfilled' ? usd.value : prev.usd || null,
    gold: gold.status === 'fulfilled' ? { ring: gold.value.ring, bar: gold.value.bar, source: gold.value.source } : prev.gold || null,
    updatedAt: new Date().toISOString(),
    errors: [usd, gold].filter((x) => x.status === 'rejected').map((x) => x.reason.message),
  };
  if (usd.status === 'fulfilled') out.usdAt = out.updatedAt; else out.usdAt = prev.usdAt || null;
  if (gold.status === 'fulfilled') out.goldAt = out.updatedAt; else out.goldAt = prev.goldAt || null;
  cache = { ...out, fetchedAt: Date.now() };
  return cache;
}

async function getRates(force = false) {
  if (!force && cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache;
  if (!inflight) inflight = refresh().finally(() => (inflight = null));
  return inflight;
}

module.exports = { getRates };
