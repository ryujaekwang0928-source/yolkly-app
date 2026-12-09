import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSelfCheck } from '../src/core/selfcheck.js';
import { normalize, upsertMenu, emptyState, sourceStats } from '../src/store/schema.js';
import { memoryRepo, createSaver } from '../src/store/repo.js';
import { generateTaxLoop, resolveVatPeriod } from '../src/tax/loop.js';
import { breakEven } from '../src/core/breakeven.js';

test('자체 검사 케이스 전부 통과', () => {
  const r = runSelfCheck();
  for (const c of r.results) assert.ok(c.pass, `${c.id} ${c.name} ${c.error || ''}`);
});

test('이상한 저장값은 안전한 기본값으로 바뀐다', () => {
  const s = normalize({ profile: { legalForm: 'hack', foundedOn: 'x' }, menus: [{ name: 5, lines: 'no' }], settings: { openDays: 99 } });
  assert.equal(s.profile.legalForm, null);
  assert.equal(s.profile.foundedOn, null);
  assert.equal(s.menus[0].name, '');
  assert.deepEqual(s.menus[0].lines, []);
  assert.equal(s.settings.openDays, 26);
});

test('메뉴를 고치면 이전 값이 이력으로 남는다', () => {
  let s = emptyState();
  s = upsertMenu(s, { id: 'm1', name: '비빔밥', priceCents: 1290, taxRate: 0.07, lines: [] }, '2026-12-01T10:00:00Z');
  s = upsertMenu(s, { id: 'm1', name: '비빔밥', priceCents: 1390, taxRate: 0.07, lines: [] }, '2026-12-02T10:00:00Z');
  assert.equal(s.menus.length, 1);
  assert.equal(s.menus[0].priceCents, 1390);
  assert.equal(s.menus[0].history[0].priceCents, 1290);
});

test('저장소: 저장한 것을 그대로 읽는다', async () => {
  const repo = memoryRepo();
  const s = emptyState();
  s.profile.shopName = '서울식당';
  await repo.save(s);
  const back = await repo.load();
  assert.equal(back.profile.shopName, '서울식당');
});

test('저장 묶음: 연속 입력은 마지막 것 한 번만 저장', async () => {
  const saved = [];
  const repo = { save: async (s) => { saved.push(s); return true; } };
  const saver = createSaver(repo, { delay: 10 });
  saver.queue({ n: 1 });
  saver.queue({ n: 2 });
  saver.queue({ n: 3 });
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(saved, [{ n: 3 }]);
});

test('손익분기: 고정비가 없으면 계산하지 않는다', () => {
  const r = breakEven({ ...emptyState(), menus: [] });
  assert.equal(r.status, 'no-fixed-costs');
});

test('세금 루프: 유형을 안 고르면 빈 루프', () => {
  const r = generateTaxLoop({}, 2027);
  assert.equal(r.ready, false);
});

test('세금 루프: 2026년 창업, 2027년은 다음 해라 매달', () => {
  const r = resolveVatPeriod({ legalForm: 'einzel', foundedOn: '2026-06-01', vatPeriod: 'auto' }, 2027);
  assert.equal(r.period, 'monthly');
});

test('세금 루프: 직원이 있으면 사회보험료 12번', () => {
  const r = generateTaxLoop({ legalForm: 'gmbh', foundedOn: '2020-01-01', employees: true }, 2027);
  assert.equal(r.events.filter((e) => e.group === 'social').length, 12);
});

test('출처 집계: 추정 비율', () => {
  const s = emptyState();
  s.fixedCosts = [{ source: 'receipt' }, { source: 'estimate' }];
  assert.equal(sourceStats(s).estimateRatio, 0.5);
});
