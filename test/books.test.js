const test = require('node:test');
const assert = require('node:assert');
const { checkBook, renameMember, validateTx } = require('../server');

const fam = () => ({
  devices: [{ member: 'Bố' }, { member: 'Vợ' }], settings: { opening: { wallets: { 'Bố': { cash: 1, bank: 2 }, 'Chồng': { cash: 10, bank: 20 } } } }, rules: [],
  txs: [{ id: 's', type: 'save', amount: 56e6, member: 'Bố' }],
});
const wd = (f, id, b) => { const t = validateTx({ type: 'withdraw', bookId: 's', ...b }); t.id = id; checkBook(f, t); f.txs.push(t); return t; };

test('rút một phần nhiều lần rồi hết sổ', () => {
  const f = fam();
  assert.strictEqual(wd(f, 'a', { amount: 7e6 }).principal, 7e6);
  assert.throws(() => wd(f, 'x', { amount: 60e6, principal: 50e6 }), /chỉ còn/);
  assert.strictEqual(wd(f, 'b', { amount: 50e6, principal: 49e6 }).principal, 49e6);
  assert.throws(() => wd(f, 'c', { amount: 1 }), /rút hết/);
});
test('sửa lần rút không tính trùng chính nó; gốc sổ không nhỏ hơn số đã rút', () => {
  const f = fam();
  wd(f, 'a', { amount: 50e6 });
  const t = validateTx({ amount: 56e6, principal: null }, f.txs[1]); checkBook(f, t);
  assert.strictEqual(t.principal, 56e6);
  assert.throws(() => checkBook(f, { ...f.txs[0], amount: 40e6 }), /nhỏ hơn/);
  assert.throws(() => checkBook(f, { ...f.txs[0], type: 'expense' }), /loại khác/);
});
test('đổi tên sang người đã có thì gộp hết', () => {
  const f = fam();
  f.txs.push({ id: 't', type: 'transfer', member: 'Vợ', toMember: 'Bố', amount: 5 });
  f.rules.push({ type: 'transfer', member: 'Bố', toMember: 'Chồng', method: 'bank', toMethod: 'bank', active: true });
  assert.strictEqual(renameMember(f, 'Bố', 'Chồng'), 2);
  assert.ok(!JSON.stringify(f).includes('Bố'));
  assert.deepStrictEqual(f.settings.opening.wallets, { 'Chồng': { cash: 11, bank: 22 } });
  assert.strictEqual(f.rules[0].active, false);
});
