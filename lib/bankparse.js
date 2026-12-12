'use strict';
/**
 * Đọc nội dung SMS / thông báo biến động số dư của ngân hàng Việt Nam
 * và trả về { type: 'income'|'expense', amount, time, note, bank, balance }.
 *
 * Không phụ thuộc mẫu cố định của từng ngân hàng: tìm số tiền có dấu +/-
 * (bỏ qua phần "Số dư"), nếu không có dấu thì đoán theo từ khóa.
 */

const BANKS = [
  ['VCB', /vietcombank|\bvcb\b/i],
  ['Techcombank', /techcombank|\btcb\b/i],
  ['MB', /\bmb ?bank\b|\bmbbank\b|\bmb\b/i],
  ['BIDV', /\bbidv\b/i],
  ['VietinBank', /vietinbank|\bctg\b/i],
  ['Agribank', /agribank/i],
  ['ACB', /\bacb\b/i],
  ['VPBank', /vpbank/i],
  ['TPBank', /tpbank/i],
  ['Sacombank', /sacombank|\bstb\b/i],
  ['VIB', /\bvib\b/i],
  ['HDBank', /hdbank/i],
  ['SHB', /\bshb\b/i],
  ['OCB', /\bocb\b/i],
  ['MSB', /\bmsb\b/i],
  ['SeABank', /seabank/i],
  ['Timo', /\btimo\b/i],
  ['Cake', /\bcake\b/i],
  ['MoMo', /\bmomo\b/i],
  ['ZaloPay', /zalopay/i],
];

function stripAccents(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** "1,500,000" | "1.500.000" | "1500000" | "1,500,000.00" -> 1500000 */
function toNumber(str) {
  let s = String(str).trim().replace(/\s/g, '');
  // phần thập phân kiểu ",00" / ".00" ở cuối -> bỏ
  s = s.replace(/[.,]\d{2}$/, '');
  s = s.replace(/[.,]/g, '');
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : NaN;
}

const NUM = '(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2})?|\\d{4,})';
const CUR = '\\s*(?:vnd|vnđ|đ|d\\b|dong)?';

// Phần số dư cần bỏ qua (không phải số tiền giao dịch)
const BALANCE_RE = new RegExp(
  '(?:so du(?: kha dung| cuoi| hien tai)?|sd(?:c|cuoi)?|balance|bal|sdkd)\\s*(?:tk|tai khoan)?\\s*[:=]?\\s*[+-]?\\s*' + NUM + CUR,
  'gi'
);

function detectBank(text) {
  for (const [name, re] of BANKS) if (re.test(text)) return name;
  return '';
}

function parseTime(t) {
  // dd/mm/yyyy hh:mm(:ss) | dd-mm-yyyy | dd/mm/yy | hh:mm dd/mm/yyyy
  const d = t.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  const h = t.match(/(\d{1,2})[:h](\d{2})(?::(\d{2}))?/);
  if (!d) return null;
  let [, dd, mm, yy] = d;
  let year = parseInt(yy, 10);
  if (year < 100) year += 2000;
  const month = parseInt(mm, 10);
  const day = parseInt(dd, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const hour = h ? parseInt(h[1], 10) : 12;
  const min = h ? parseInt(h[2], 10) : 0;
  const sec = h && h[3] ? parseInt(h[3], 10) : 0;
  if (hour > 23 || min > 59) return null;
  // Giờ Việt Nam (UTC+7)
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}+07:00`;
  const dt = new Date(iso);
  return isNaN(dt) ? null : dt.toISOString();
}

function extractNote(text) {
  const m = text.match(/(?:\bND|noi dung(?: gd)?|nội dung(?: gd)?|content|description|mo ta|mô tả|\bGD\s*:\s*(?=[A-Za-zÀ-ỹ]))\s*[:\-]?\s*([^|\n]+)/i);
  if (!m) {
    const r = text.match(/\bRef\s*:?\s*([^|\n]+)/i);
    if (!r) return '';
    return r[1].replace(/^(?:[\w-]+\.)+/, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  }
  return m[1].replace(/\s+/g, ' ').trim().replace(/[.;]+$/, '').slice(0, 200);
}

function parseBankMessage(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const plain = stripAccents(raw);

  // bỏ phần số dư để không nhầm
  const noBal = plain.replace(BALANCE_RE, ' ');

  let type = null;
  let amount = NaN;

  // 1) số tiền có dấu: "+1,000,000VND", "PS: -500,000", "GD: +2.000.000 VND"
  const signed = new RegExp('(^|[^\\w])([+-])\\s?' + NUM + CUR, 'i');
  const sm = noBal.match(signed);
  if (sm) {
    type = sm[2] === '+' ? 'income' : 'expense';
    amount = toNumber(sm[3]);
  }

  // 2) "So tien GD: 1,000,000" + từ khóa
  if (!sm || !(amount > 0)) {
    const lower = noBal.toLowerCase();
    const isIn = /(nhan|ghi co|cong|chuyen den|tien vao|received|credit|nap tien vao)/.test(lower);
    const isOut = /(tru|ghi no|thanh toan|chuyen di|tien ra|rut tien|debit|chi tieu|da chi)/.test(lower);
    const um = noBal.match(new RegExp('(?:so tien(?: gd)?|gd|ps|amount|st)\\s*[:=]?\\s*' + NUM + CUR, 'i')) ||
      noBal.match(new RegExp(NUM + '\\s*(?:vnd|vnđ|đ|dong)', 'i'));
    if (um) {
      amount = toNumber(um[1]);
      if (isIn && !isOut) type = 'income';
      else if (isOut && !isIn) type = 'expense';
      else if (isIn && isOut) {
        const iIn = lower.search(/(nhan|ghi co|cong|chuyen den|tien vao|received|credit)/);
        const iOut = lower.search(/(tru|ghi no|thanh toan|chuyen di|tien ra|rut tien|debit)/);
        type = iIn < iOut ? 'income' : 'expense';
      }
    }
  }

  if (!(amount > 0) || !type) return null;

  const balAll = [...plain.matchAll(new RegExp('(?:so du(?: kha dung| cuoi| hien tai)?|sd(?:c|cuoi)?|balance|sdkd)\\s*(?:tk|tai khoan)?\\s*[:=]?\\s*' + NUM + CUR + '(?![\\d])', 'gi'))];
  const balM = balAll.length ? balAll[balAll.length - 1] : null;

  return {
    type,
    amount,
    time: parseTime(plain) || new Date().toISOString(),
    note: extractNote(raw),
    bank: detectBank(raw),
    balance: balM ? toNumber(balM[1]) : null,
  };
}

module.exports = { parseBankMessage, toNumber, parseTime };
