import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderSuggestions, orderMessage } from '../src/advisor/order.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { applyEvent } from '../src/inbox/apply.js';
import { parseText } from '../src/inbox/parse.js';

const base = () => normalize(emptyState());
const say = (s, text, day) => applyEvent(s, parseText(text, s.ingredients)[0], { by: '미아', role: 'staff', today: day, at: `${day}T10:00:00Z` }).state;

test('다 떨어짐 → 제안, 평소 사는 양(중앙값)으로', () => {
  let s = base();
  s = say(s, '우유 6팩 샀음', '2026-11-20');
  s = say(s, '우유 6팩 샀음', '2026-11-27');
  s = say(s, '우유 다 떨어짐', '2026-12-06');
  const o = orderSuggestions(s, '2026-12-07');
  assert.equal(o.length, 1);
  assert.equal(o[0].urgency, 'out'); assert.equal(o[0].qty, 6); assert.equal(o[0].unit, '팩');
  assert.match(o[0].reason, /미아/);
});

test('조금 남음 + 쓰는 속도 → 2일 안이면 제안, 넉넉하면 조용', () => {
  let s = base();
  s = say(s, '우유 6팩 샀음', '2026-11-25');
  s = say(s, '우유 6팩 샀음', '2026-12-01'); // 6일에 6팩 → 하루 1팩
  s = say(s, '우유 2팩 남음', '2026-12-06');
  assert.equal(orderSuggestions(s, '2026-12-06')[0].urgency, 'low');
  s = say(s, '우유 10팩 남음', '2026-12-06');
  assert.equal(orderSuggestions(s, '2026-12-06').length, 0);
});

test('양을 모르면 지어내지 않는다', () => {
  let s = base();
  s = say(s, '생크림 다 떨어짐', '2026-12-06');
  const [o] = orderSuggestions(s, '2026-12-07');
  assert.equal(o.qty, null);
  assert.match(orderMessage([o], 'ko'), /얼마나/);
});

test('주문했어요 이후에는 다시 안 뜨고, 새로 떨어지면 다시 뜬다', () => {
  let s = base();
  s = say(s, '우유 다 떨어짐', '2026-12-06');
  s = { ...s, orders: { [s.ingredients[0].id]: '2026-12-06' } };
  assert.equal(orderSuggestions(s, '2026-12-07').length, 0);
  s = say(s, '우유 다 떨어짐', '2026-12-09');
  assert.equal(orderSuggestions(s, '2026-12-09').length, 1);
});

test('독일어 주문 메시지: 단위 번역', () => {
  const m = orderMessage([{ name: 'Milch', qty: 6, unit: '팩', supplier: 'METRO' }], 'de', 'Café Luke');
  assert.match(m, /Hallo METRO/); assert.match(m, /6 Packung Milch/); assert.match(m, /Café Luke/);
});
