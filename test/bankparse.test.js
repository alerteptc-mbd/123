const test = require('node:test');
const assert = require('node:assert');
const { parseBankMessage, toNumber } = require('../lib/bankparse');

test('toNumber', () => {
  assert.strictEqual(toNumber('1,500,000'), 1500000);
  assert.strictEqual(toNumber('1.500.000'), 1500000);
  assert.strictEqual(toNumber('1,500,000.00'), 1500000);
  assert.strictEqual(toNumber('25000'), 25000);
});

const cases = [
  ['VCB', 'SD TK 0011004123456 +5,000,000VND luc 12-12-2026 08:30:15. SD 12,345,678VND. Ref MBVCB.123.NGUYEN VAN A chuyen tien luong', 'income', 5000000],
  ['VCB out', 'Vietcombank: SD TK 0011004123456 -250,000VND luc 11-12-2026 19:05:00. SD 7,345,678VND. Ref 123.thanh toan dien', 'expense', 250000],
  ['MB', 'TK 0123456789|GD: +2,000,000VND 12/12/26 10:00|SD: 3,500,000VND|ND: ME CHUYEN TIEN', 'income', 2000000],
  ['VietinBank', 'VietinBank:12/12/2026 10:15|TK:10xxxx123|GD:-200,000VND|SDC:1,800,000VND|ND:Thanh toan hoa don nuoc', 'expense', 200000],
  ['BIDV', 'TK1234567 tai BIDV +1,000,000VND vao 09:12 12/12/2026. So du:4,000,000VND. ND: tra tien', 'income', 1000000],
  ['Techcombank', 'Techcombank\nTK 1903xxxx\nPS: -1.250.000 VND\nSo du: 10.000.000 VND\nND: Mua sam Shopee', 'expense', 1250000],
  ['ACB', 'ACB: TK 12345(VND) - 350,000 luc 20:11 10/12/2026. So du 9,650,000. GD: CK ve nha', 'expense', 350000],
  ['keyword', 'Tài khoản 123 vừa nhận 300.000 VND từ NGUYEN VAN B. Nội dung: tien an', 'income', 300000],
  ['keyword out', 'Tai khoan cua ban da bi tru 150,000 VND. Noi dung: phi dich vu', 'expense', 150000],
];

for (const [name, msg, type, amount] of cases) {
  test('parse ' + name, () => {
    const r = parseBankMessage(msg);
    assert.ok(r, 'parsed');
    assert.strictEqual(r.type, type);
    assert.strictEqual(r.amount, amount);
  });
}

test('time + note + bank', () => {
  const r = parseBankMessage('VietinBank:12/12/2026 10:15|TK:10xxxx123|GD:-200,000VND|SDC:1,800,000VND|ND:Thanh toan hoa don nuoc');
  assert.strictEqual(r.time, '2026-12-12T03:15:00.000Z');
  assert.strictEqual(r.note, 'Thanh toan hoa don nuoc');
  assert.strictEqual(r.bank, 'VietinBank');
  assert.strictEqual(r.balance, 1800000);
});

test('garbage', () => {
  assert.strictEqual(parseBankMessage('Xin chao ca nha'), null);
  assert.strictEqual(parseBankMessage(''), null);
});
