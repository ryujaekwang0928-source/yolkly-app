import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleData } from '../src/store/sample.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { signals, basket, rail, withLog, priceProposals, isSnoozed, addDaysIso } from '../src/advisor/basket.js';

const TODAY = '2026-12-06';
const S = () => normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', state: 'SN', city: 'leipzig' } }));

test('신호등은 항상 3줄, 라벨이 있는 단계', () => {
  const sig = signals(S(), TODAY);
  assert.equal(sig.length, 3);
  for (const x of sig) assert.ok(['ok', 'warn', 'bad'].includes(x.level) && x.text);
  assert.equal(signals(S(), TODAY, { checkPass: false })[2].level, 'bad');
});

test('빈 가게: 돈은 주의, 바구니는 비어 있음', () => {
  const e = normalize(emptyState());
  assert.equal(signals(e, TODAY)[0].level, 'warn');
  assert.deepEqual(basket(e, TODAY), []);
});

test('가격 제안은 올리는 쪽만, 경고선에 맞는 값', () => {
  for (const p of priceProposals(S())) assert.ok(p.toCents > p.fromCents && p.costRatio > S().settings.costAlertRatio);
});

test('나중에: 내일까지 숨고, 그 날짜가 되면 돌아온다', () => {
  const s = S();
  const b = basket(s, TODAY);
  assert.ok(b.length > 0);
  const k = b[0].key;
  const s2 = { ...s, snooze: { [k]: addDaysIso(TODAY, 1) } };
  assert.ok(isSnoozed(s2, k, TODAY));
  assert.ok(!basket(s2, TODAY).some((c) => c.key === k));
  assert.ok(!isSnoozed(s2, k, addDaysIso(TODAY, 1)));
});

test('세금 카드는 챙겼어요로 사라진다', () => {
  const s = S();
  const t = basket(s, TODAY).find((c) => c.kind === 'tax');
  if (!t) return;
  const s2 = normalize({ ...s, tasks: { ...s.tasks, [`tax:${t.taxId}`]: 'done' } });
  assert.ok(!basket(s2, TODAY).some((c) => c.key === t.key));
});

test('기한 레일은 날짜 순, 최대 8개', () => {
  const r = rail(S(), TODAY);
  assert.ok(r.length <= 8);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].date <= r[i].date);
});

test('자동 기록: 이름·시각이 붙고 저장해도 남는다', () => {
  const s = withLog(S(), '테스트 기록', { at: '2026-12-06T10:00:00Z' });
  const n = normalize(s);
  const last = n.log.at(-1);
  assert.equal(last.what, '테스트 기록');
  assert.ok(last.by.length > 0);
});
