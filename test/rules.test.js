const test = require('node:test');
const assert = require('node:assert');
const { runRules, dueDate } = require('../server');

test('dueDate: ngày 31 rơi vào cuối tháng, giờ VN', () => {
  assert.strictEqual(dueDate('2026-11', 31).toISOString(), '2026-11-30T01:00:00.000Z');
  assert.strictEqual(dueDate('2027-02', 30).toISOString(), '2027-02-28T01:00:00.000Z');
  assert.strictEqual(dueDate('2026-12', 10).toISOString(), '2026-12-10T01:00:00.000Z');
});

test('runRules: ghi bù các tháng đã qua, không ghi trùng, chưa ghi tháng chưa tới ngày', () => {
  const rule = { id: 'r1', active: true, type: 'transfer', amount: 1000000, member: 'Bố', method: 'bank', toMember: 'Con', toMethod: 'bank', day: 10, startMonth: '2026-10', nextMonth: '2026-10' };
  const f = { txs: [], rules: [rule] };
  assert.strictEqual(runRules(f, new Date('2026-12-12T00:00:00Z')), 3);
  assert.deepStrictEqual(f.txs.map((t) => t.time.slice(0, 10)), ['2026-10-10', '2026-11-10', '2026-12-10']);
  assert.ok(f.txs.every((t) => t.toMember === 'Con' && t.member === 'Bố' && t.source === 'auto' && !t.pending));
  assert.strictEqual(runRules(f, new Date('2026-12-12T00:00:00Z')), 0);
  assert.strictEqual(rule.nextMonth, '2027-01');
  assert.strictEqual(runRules(f, new Date('2027-01-09T00:00:00Z')), 0);
  assert.strictEqual(runRules(f, new Date('2027-01-10T01:00:00Z')), 1);
});

test('runRules: tháng kết thúc, tạm dừng, cần xác nhận', () => {
  const f = { txs: [], rules: [
    { id: 'a', active: true, type: 'expense', amount: 500000, member: 'Mẹ', method: 'cash', category: 'Học phí', day: 5, startMonth: '2026-09', nextMonth: '2026-09', endMonth: '2026-10', confirm: true },
    { id: 'b', active: false, type: 'income', amount: 1, member: 'Bố', method: 'bank', day: 1, startMonth: '2026-01', nextMonth: '2026-01' },
  ] };
  assert.strictEqual(runRules(f, new Date('2026-12-12T00:00:00Z')), 2);
  assert.ok(f.txs.every((t) => t.pending && t.ruleId === 'a'));
});
