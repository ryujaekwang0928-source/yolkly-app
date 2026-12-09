import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText, weakestField, normalizeEvent } from '../src/inbox/parse.js';
import { applyEvent, preview, needsUnitDef, wasteSummary } from '../src/inbox/apply.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { sampleData } from '../src/store/sample.js';

const TODAY = '2026-12-06';
const S = () => normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', state: 'SN', city: 'leipzig' } }));
const pick = (e) => ({ kind: e.kind, name: e.name, qty: e.qty, unit: e.unit });

test('폐기: "양파 두 망 버림"', () => {
  const [e] = parseText('양파 두 망 버림', S().ingredients);
  assert.deepEqual(pick(e), { kind: 'waste', name: '양파', qty: 2, unit: '망' });
  assert.ok(e.ingredientId, '기존 재료와 짝지어야 함');
});

test('재고: "우유 2팩 남음"', () => {
  assert.deepEqual(pick(parseText('우유 2팩 남음')[0]), { kind: 'stock', name: '우유', qty: 2, unit: '팩' });
});

test('다 떨어짐 = 재고 0', () => {
  const [e] = parseText('오트밀크 다 떨어졌어');
  assert.equal(e.kind, 'stock'); assert.equal(e.qty, 0); assert.equal(e.name, '오트밀크');
});

test('여러 재료, 동사는 끝에 한 번', () => {
  const ev = parseText('양파 두 망, 감자 3개 버림');
  assert.equal(ev.length, 2);
  assert.deepEqual(ev.map((e) => e.kind), ['waste', 'waste']);
  assert.deepEqual(pick(ev[1]), { kind: 'waste', name: '감자', qty: 3, unit: 'pc' });
});

test('매입 + 가격: "토마토 1kg 2,49유로에 샀음"', () => {
  const [e] = parseText('토마토 1kg 2,49유로에 샀음');
  assert.deepEqual(pick(e), { kind: 'purchase', name: '토마토', qty: 1, unit: 'kg' });
  assert.equal(e.priceCents, 249);
});

test('메모·인수인계', () => {
  const [e] = parseText('다음 사람: 커피머신 물 갈아야 함');
  assert.equal(e.kind, 'note'); assert.match(e.text, /커피머신/);
});

test('메뉴 가격: "김치찌개 13유로로 올림"', () => {
  const s = S();
  const [e] = parseText('김치찌개 13유로로 올림', s.ingredients, s.menus);
  assert.equal(e.kind, 'menu'); assert.equal(e.priceCents, 1300); assert.ok(e.menuId);
});

test('알 수 없는 말은 지어내지 않고 메모 + 낮은 신뢰', () => {
  const [e] = parseText('오늘 손님 많았음');
  assert.equal(e.kind, 'note'); assert.ok(e.conf.kind < 0.6);
  assert.equal(weakestField(e), 'kind');
});

test('수량 없는 말은 수량 칸만 묻는다', () => {
  const [e] = parseText('양파 버림');
  assert.equal(e.qty, null); assert.equal(weakestField(e), 'qty');
});

test('AI 결과 정리: 없는 메뉴 가격 변경은 메모로, 이상한 수량은 버림', () => {
  const s = S();
  assert.equal(normalizeEvent({ kind: 'menu', name: '없는메뉴', price: 9 }, s.ingredients, s.menus).kind, 'note');
  assert.equal(normalizeEvent({ kind: 'waste', name: '양파', qty: -3, unit: '망' }, s.ingredients).qty, null);
});

test('가게 단위를 모르면 묻고, 정의하면 손실 금액이 나온다', () => {
  const s = S();
  const [e] = parseText('양파 두 망 버림', s.ingredients);
  assert.ok(needsUnitDef(s, e));
  assert.match(preview(s, e, TODAY).lines[0], /모릅니다/);
  const e2 = { ...e, unitDef: { amount: 5, unit: 'kg' } };
  assert.ok(!needsUnitDef(s, e2));
  const r = applyEvent(s, e2, { by: '루크', today: TODAY, at: '2026-12-06T10:00:00Z' });
  const ing = r.state.ingredients.find((i) => i.id === e.ingredientId);
  assert.deepEqual(ing.shopUnits['망'], { amount: 5, unit: 'kg' });
  const w = r.state.waste.at(-1);
  assert.ok(w.lossCents > 0);
  // 다음부터는 묻지 않는다
  assert.ok(!needsUnitDef(r.state, e));
  assert.equal(wasteSummary(r.state, '2026-12').cents, w.lossCents);
  assert.equal(r.state.events.at(-1).by, '루크');
});

test('새 재료는 자동으로 만들고 재고를 기록, 써서 줄어든다', () => {
  let s = S();
  s = applyEvent(s, parseText('오트밀크 4팩 남음')[0], { by: '루크', today: TODAY }).state;
  const ing = s.ingredients.find((i) => i.name === '오트밀크');
  assert.ok(ing);
  assert.equal(s.stock[ing.id].qty, 4);
  const [u] = parseText('오트밀크 1팩 씀', s.ingredients);
  s = applyEvent(s, u, { by: '루크', today: TODAY }).state;
  assert.equal(s.stock[ing.id].qty, 3);
  assert.equal(normalize(s).stock[ing.id].qty, 3, '저장 후에도 남음');
});

test('어긋남: 어제 10팩 들어왔는데 2팩 남았다고 함', () => {
  let s = S();
  s = applyEvent(s, parseText('우유 10팩 8유로에 샀음')[0], { by: 'a', today: '2026-12-05' }).state;
  const [e] = parseText('우유 2팩 남음', s.ingredients);
  assert.match(preview(s, e, TODAY).warn || '', /확인/);
});
