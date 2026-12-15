import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import { obligationPlan, nextUp, benefits, applicableRules, reviewQueue } from '../src/rules/engine.js';
import { placeKey, coverage } from '../src/rules/places.js';
import { draftFromExtraction, reconcile, applyDraft, lineProblems } from '../src/intake/receipt.js';
import { RULES } from '../src/rules/registry.js';

const leipzig = (extra = {}) => {
  const s = emptyState();
  s.profile = { ...s.profile, country: 'DE', state: 'SN', city: 'leipzig', foundedOn: '2027-01-15', employees: true, alcohol: true, pos: true, ...extra }; // pos: 계산대를 쓰는 가게 (11단계부터 묻는 칸)
  return s;
};
const TODAY = '2026-12-04';

test('지역 키와 준비 정도', () => {
  assert.equal(placeKey({ country: 'DE', state: 'SN', city: 'leipzig' }), 'DE-SN-leipzig');
  assert.equal(coverage({ country: 'DE', state: 'SN', city: 'leipzig' }), 'full');
  assert.equal(coverage({ country: 'DE', state: 'BY' }), 'state');
  assert.equal(coverage({ country: 'DE', state: 'BY', city: 'muenchen' }), 'city');
  assert.equal(coverage({ country: 'DE' }), 'federal');
});

test('라이프치히 오픈 의무: 기한 계산 (손계산)', () => {
  const plan = obligationPlan(leipzig(), TODAY);
  const due = Object.fromEntries(plan.map((x) => [x.rule.id, x.due]));
  assert.equal(due['sn-gast-anzeige'], '2026-12-18'); // 1/15 − 28일
  assert.equal(due['de-ifsg'], '2027-01-08'); // 1/15 − 7일
  assert.equal(due['de-gewerbe'], '2027-01-15');
  assert.equal(due['de-bgn'], '2027-01-22');
  assert.equal(due['de-fragebogen'], '2027-02-14');
  assert.equal(due['de-kasse'], '2027-02-14'); // 계산대 날짜가 없으면 개업일 기준
  assert.equal(due['de-ifsg-refresh'], '2029-01-14'); // 730일 뒤 (2028은 윤년)
  assert.equal(due['de-allergen'], null);
  const g = plan.find((x) => x.rule.id === 'de-gewerbe');
  assert.match(g.where, /Prager Straße/);
});

test('다음 할 일은 기한 가까운 3개', () => {
  const n = nextUp(obligationPlan(leipzig(), TODAY));
  // 직원이 있으면 첫 출근 전 즉시 신고(오픈 하루 전)가 영업 신고(오픈일)보다 먼저
  assert.deepEqual(n.map((x) => x.rule.id), ['sn-gast-anzeige', 'de-ifsg', 'de-sofortmeldung']);
});

test('바이에른이면 작센 규칙은 빠진다', () => {
  const plan = obligationPlan(leipzig({ state: 'BY', city: null }), TODAY);
  assert.ok(!plan.some((x) => x.rule.id === 'sn-gast-anzeige'));
  assert.ok(plan.some((x) => x.rule.id === 'de-gewerbe'));
});

test('직원이 없으면 최저임금·재교육이 빠진다', () => {
  const plan = obligationPlan(leipzig({ employees: false }), TODAY);
  assert.ok(!plan.some((x) => x.rule.id === 'de-mindestlohn'));
  assert.ok(!plan.some((x) => x.rule.id === 'de-ifsg-refresh'));
});

test('영업 신고를 끝내면 산재보험 신고는 처리된 것으로', () => {
  const s = leipzig();
  s.tasks = { 'de-gewerbe': 'done' };
  const bgn = obligationPlan(s, TODAY).find((x) => x.rule.id === 'de-bgn');
  assert.equal(bgn.task, 'covered');
  assert.equal(bgn.open, false);
});

test('혜택: 모르면 질문 하나, 받고 있으면 해당, 개업 뒤면 없음', () => {
  assert.equal(benefits(leipzig(), TODAY).question.rule.id, 'de-gruendungszuschuss');
  assert.equal(benefits(leipzig({ algI: true }), TODAY).eligible.length, 1);
  assert.equal(benefits(leipzig({ algI: false }), TODAY).eligible.length, 0);
  assert.equal(benefits(leipzig({ algI: true }), '2027-02-01').eligible.length, 0);
});

test('사람이 확인하면 상태가 human으로', () => {
  const s = normalize({ ...leipzig(), reviews: { 'de-fragebogen': { status: 'human', by: '루크', at: '2026-12-04' } } });
  const q = reviewQueue(s).find((x) => x.rule.id === 'de-fragebogen');
  assert.equal(q.status, 'human');
});

test('출처 없는 규칙은 사장님 화면에 안 나온다', () => {
  RULES.push({ id: 'tmp-x', scope: 'DE', kind: 'obligation', title: 'x', when: { anchor: 'ongoing' }, status: 'unverified', sources: [] });
  try {
    assert.ok(!applicableRules(leipzig(), TODAY).some((x) => x.rule.id === 'tmp-x'));
  } finally {
    RULES.pop();
  }
});

test('영수증: 읽은 값 정리, 합계 검산, 저장', () => {
  const s = leipzig();
  s.ingredients = [{ id: 'rice', name: '쌀', baseUnit: 'g', shopUnits: {}, purchases: [] }];
  const d = draftFromExtraction({ supplier: 'METRO', date: '2026-11-20', total: '34,80', lines: [
    { name: 'Reis 10kg', amount: 10, unit: 'kg', gross: 24.9, vatRate: 0.07, match: '쌀' },
    { name: 'Zwiebeln', amount: '5', unit: 'KG', gross: '9,90', vatRate: null },
  ] }, s.ingredients, TODAY);
  assert.equal(d.lines[0].ingredientId, 'rice');
  assert.ok(d.lines[1].uncertain.includes('vatRate'));
  const r = reconcile(d);
  assert.equal(r.sumCents, 3480);
  assert.equal(r.match, true);
  assert.deepEqual(lineProblems(d.lines[1]), ['어느 재료인지']);
  d.lines[1].newName = '양파';
  d.lines[1].gross = '9,90';
  d.lines[0].gross = '24,90';
  const next = normalize(applyDraft(normalize(s), d));
  assert.equal(next.ingredients.find((i) => i.id === 'rice').purchases[0].grossCents, 2490);
  assert.ok(next.ingredients.some((i) => i.name === '양파'));
  assert.equal(next.intake.stats.receipts, 1);
  assert.equal(next.intake.stats.fields, 10);
});

test('영수증: 합계가 안 맞으면 일치 아님', () => {
  const d = draftFromExtraction({ total: 50, lines: [{ name: 'a', amount: 1, unit: 'kg', gross: 10 }] }, [], TODAY);
  const r = reconcile(d);
  assert.equal(r.match, false);
  assert.equal(r.diffCents, -4000);
});
