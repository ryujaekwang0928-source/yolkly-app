// 매입 기록: 세전·세금·총액, 보증금, 크레딧 노트, 취소 전표(Storno)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { unitCost, latestPurchase, activePurchases, menuEconomics, indexById, purchaseCostCents } from '../src/core/cost.js';
import { stornoPurchase, correctPurchase, StornoError } from '../src/core/storno.js';
import { breakEven } from '../src/core/breakeven.js';
import { monthReport } from '../../server/src/reports.js';

function shop(purchases) {
  const s = emptyState();
  s.profile.legalForm = 'gmbh';
  s.ingredients = [{ id: 'ing_milk', name: '우유', de: 'Milch', baseUnit: 'ml', shopUnits: {}, purchases }];
  s.menus = [{ id: 'm1', name: '라떼', priceCents: 428, taxRate: 0.07, lines: [{ ingredientId: 'ing_milk', qty: 200, unit: 'ml' }] }];
  s.fixedCosts = [{ id: 'f', name: '월세', monthlyCents: 100000, source: 'receipt' }];
  return normalize(s);
}

test('옛 기록(총액·세율만)은 세전·세금을 채운다: 세전은 반올림, 세금 = 총액 − 세전', () => {
  const p = shop([{ id: 'p1', date: '2026-12-01', grossCents: 107, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt' }]).ingredients[0].purchases[0];
  assert.equal(p.entryType, 'purchase');
  assert.deepEqual([p.grossAmount, p.netAmount, p.vatAmount, p.grossCents], [107, 100, 7, 107]);
  const odd = shop([{ id: 'p2', date: '2026-12-01', grossCents: 1999, vatRate: 0.19, packQty: 1, packUnit: 'l' }]).ingredients[0].purchases[0];
  assert.equal(odd.netAmount + odd.vatAmount, 1999);
  assert.equal(odd.netAmount, Math.round(1999 / 1.19));
});

test('세전 금액이 따로 있으면(전자 인보이스) 그 값을 쓴다', () => {
  const p = shop([{ id: 'p1', date: '2026-12-01', grossAmount: 2405, netAmount: 2248, vatRate: 0.07, packQty: 2.5, packUnit: 'kg' }]).ingredients[0].purchases[0];
  assert.deepEqual([p.netAmount, p.vatAmount], [2248, 157]);
  assert.equal(purchaseCostCents(p, 'regular'), 2248);
  assert.equal(purchaseCostCents(p, 'klein'), 2405); // 소규모사업자는 매입세를 돌려받지 못한다
});

test('원가율은 세전 기준: 매입 세전 / 메뉴 세전 가격', () => {
  const s = shop([{ id: 'p1', date: '2026-12-01', grossCents: 107, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt' }]);
  const e = menuEconomics(s.menus[0], indexById(s.ingredients), 'regular');
  assert.equal(e.costCents, 20); // 200 ml × 100c/1000 ml (세전)
  assert.equal(e.netCents, 400); // 4,28 € / 1,07
  assert.equal(e.costRatio, 0.05);
  const be = breakEven(s);
  assert.ok(be);
});

test('보증금·크레딧 노트는 재료 단가에 들어가지 않는다', () => {
  const s = shop([
    { id: 'p1', date: '2026-12-01', grossCents: 107, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt' },
    { id: 'p2', date: '2026-12-05', grossCents: 357, vatRate: 0.19, packQty: 1, packUnit: 'l', source: 'receipt', entryType: 'pfand' },
    { id: 'p3', date: '2026-12-06', grossCents: -50, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt', entryType: 'credit_note' },
  ]);
  const ing = s.ingredients[0];
  assert.equal(latestPurchase(ing).id, 'p1');
  assert.equal(unitCost(ing, 'regular').perBase, 0.1);
  assert.deepEqual(activePurchases(ing).map((p) => p.id), ['p1']);
});

test('취소 전표: 원본은 그대로, 마이너스 전표가 원본을 가리키고, 원가 계산에서는 둘 다 빠진다', () => {
  const s0 = shop([
    { id: 'p0', date: '2026-11-20', grossCents: 214, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt' },
    { id: 'p1', date: '2026-12-01', grossCents: 107, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt' },
  ]);
  const s = normalize(stornoPurchase(s0, 'ing_milk', 'p1', { at: '2026-12-03T10:00:00Z', by: 'owner', reason: '잘못 입력' }));
  const ps = s.ingredients[0].purchases;
  assert.equal(ps.length, 3);
  assert.deepEqual(ps[1], s0.ingredients[0].purchases[1]); // 원본은 한 글자도 안 바뀜
  const st = ps[2];
  assert.equal(st.stornoOf, 'p1');
  assert.deepEqual([st.grossAmount, st.netAmount, st.vatAmount], [-107, -100, -7]);
  assert.equal(st.date, '2026-12-03');
  assert.equal(latestPurchase(s.ingredients[0]).id, 'p0'); // 취소된 원본 대신 그 전 기록
  assert.throws(() => stornoPurchase(s, 'ing_milk', 'p1'), (e) => e instanceof StornoError && e.code === 'already-cancelled');
  assert.throws(() => stornoPurchase(s, 'ing_milk', st.id), (e) => e.code === 'is-storno');
  assert.throws(() => stornoPurchase(s, 'ing_milk', 'nope'), (e) => e.code === 'purchase-missing');
});

test('정정 = 취소 전표 + 바로잡은 새 기록 (세전·세금은 새 총액에서 다시)', () => {
  const s0 = shop([{ id: 'p1', date: '2026-12-01', grossCents: 107, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt' }]);
  const s = normalize(correctPurchase(s0, 'ing_milk', 'p1', { grossAmount: 214 }, { at: '2026-12-02T09:00:00Z' }));
  const ps = s.ingredients[0].purchases;
  assert.equal(ps.length, 3);
  const fixed = ps[2];
  assert.equal(fixed.stornoOf, undefined);
  assert.deepEqual([fixed.grossAmount, fixed.netAmount, fixed.vatAmount, fixed.date], [214, 200, 14, '2026-12-01']);
  assert.equal(latestPurchase(s.ingredients[0]).id, fixed.id);
  assert.equal(ps.reduce((a, p) => a + p.grossAmount, 0), 214);
});

test('세무사 월간 묶음: 보증금은 따로, 취소 전표는 마이너스 줄로 합계가 맞는다', () => {
  let s = shop([
    { id: 'p1', date: '2026-12-01', grossCents: 107, vatRate: 0.07, packQty: 1, packUnit: 'l', source: 'receipt' },
    { id: 'p2', date: '2026-12-01', grossCents: 357, vatRate: 0.19, packQty: 1, packUnit: 'pc', source: 'receipt', entryType: 'pfand' },
    { id: 'p3', date: '2026-12-04', grossCents: 535, vatRate: 0.07, packQty: 5, packUnit: 'l', source: 'receipt' },
  ]);
  s = normalize(stornoPurchase(s, 'ing_milk', 'p3', { at: '2026-12-05T08:00:00Z' }));
  const r = monthReport(s, '2026-12', { shifts: [], cash: [] });
  const buy = r.sections.find((x) => x.heading.startsWith('Einkäufe'));
  const dep = r.sections.find((x) => x.heading.startsWith('Pfand'));
  assert.equal(buy.rows.length, 3);
  assert.equal(buy.foot[6], '1,07'); // 107 + 535 − 535
  assert.ok(buy.rows.some((row) => row[6] === '-5,35' && /Storno zu 04\.12\.2026/.test(row[7])));
  assert.equal(dep.rows.length, 1);
  assert.equal(dep.foot[6], '3,57');
  assert.equal(dep.foot[4], '3,00');
});
