import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import { priceChanges, buildInsights } from '../src/advisor/insights.js';
import { unverifiedNumbers, factsText, questionGuide } from '../src/advisor/brief.js';
import { sampleData } from '../src/store/sample.js';

const TODAY = '2026-12-04';
const base = () => {
  const s = emptyState();
  s.profile = { ...s.profile, legalForm: 'einzel', country: 'DE', state: 'SN', city: 'leipzig', foundedOn: '2027-01-15' };
  s.ingredients = [{ id: 'beef', name: '소고기', baseUnit: 'g', shopUnits: {}, purchases: [
    { date: '2026-10-01', grossCents: 2140, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' },
    { date: '2026-11-20', grossCents: 2568, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' },
  ] }];
  s.menus = [{ id: 'm1', name: '불고기', priceCents: 1391, taxRate: 0.07, lines: [{ ingredientId: 'beef', qty: 150, unit: 'g', precision: 'exact' }] }];
  return normalize(s);
};

test('가격 변화: 소고기 20,00 → 24,00 €/kg (+20%), 150 g 메뉴는 0,60 € 덜 남음 (손계산)', () => {
  const pc = priceChanges(base());
  assert.equal(pc.length, 1);
  assert.ok(Math.abs(pc[0].change - 0.2) < 1e-9);
  assert.ok(Math.abs(pc[0].menus[0].deltaCents - 60) < 1e-6);
});

test('인사이트: 가격 경보가 맨 앞, 관청 일 급한 것도 1순위', () => {
  const ins = buildInsights(base(), TODAY);
  assert.ok(ins.length > 0);
  assert.equal(ins[0].priority, 1);
  assert.ok(ins.some((i) => i.id === 'price-beef'));
  assert.ok(ins.some((i) => i.id === 'admin-urgent'));
});

test('숫자 검산: 데이터에 없는 숫자만 골라낸다', () => {
  const facts = '고정비 합계 8.320,00 €, 하루 41그릇, 원가율 28 %';
  assert.deepEqual(unverifiedNumbers('하루 41그릇, 고정비 8.320,00 €, 원가율 28 %', facts), []);
  assert.deepEqual(unverifiedNumbers('하루 45그릇이면 3가지 방법이 있습니다', facts), ['45']);
});

test('예시 가게로 요약과 질문 가이드가 만들어진다', () => {
  const s = normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', state: 'SN', city: 'leipzig' } }));
  const ins = buildInsights(s, TODAY);
  const f = factsText(s, TODAY, ins);
  assert.match(f, /김치찌개/);
  const g = questionGuide(s, ins);
  assert.ok(g.length >= 5);
  // 요약에 들어간 인사이트 숫자는 검산을 통과해야 한다
  for (const i of ins) assert.deepEqual(unverifiedNumbers(i.summary, f), [], i.summary);
});
