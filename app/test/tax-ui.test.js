import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepsOf, stepOf, estimate } from '../src/ui/views/tax.js';

const vatM = { id: 'vat-2026-11', group: 'vat', kind: 'file-pay', who: 'advisor' };
const vatQ = { id: 'vat-2026-q3', group: 'vat', kind: 'file-pay', who: 'owner' };
const pay = { id: 'income-2026-12', group: 'income', kind: 'pay', who: 'owner' };

test('누가 하느냐에 따라 단계 이름이 다르다', () => {
  assert.equal(stepsOf(vatM)[0], '자료 넘기기');
  assert.equal(stepsOf(vatQ)[3], '신고·납부');
  assert.equal(stepsOf(pay).length, 3);
});

test('완료 표시(tasks done)는 마지막 단계로 본다', () => {
  assert.equal(stepOf({ tasks: { 'tax:vat-2026-11': 'done' }, taxSteps: {} }, vatM), 4);
  assert.equal(stepOf({ tasks: {}, taxSteps: { 'vat-2026-11': 2 } }, vatM), 2);
});

test('예상 금액: 작년 금액이 있을 때만, 월별 ÷12 · 분기 ÷4', () => {
  assert.equal(estimate({ priorYearVatCents: 1200000 }, vatM).cents, 100000);
  assert.equal(estimate({ priorYearVatCents: 1200000 }, vatQ).cents, 300000);
  assert.equal(estimate({ priorYearVatCents: null }, vatM), null);
  assert.equal(estimate({ priorYearVatCents: 1200000 }, pay), null, '통지서 금액은 지어내지 않음');
});

import { statusOf, worstStatus } from '../src/ui/views/tax.js';
const S0 = { tasks: {}, taxSteps: {} };
const at = (date, extra = {}) => ({ ...vatM, id: `vat-x-${date}`, date, ...extra });

test('상태: 지났는데 안 끝남 = 지남(빨강), 끝났으면 날짜와 상관없이 끝', () => {
  assert.equal(statusOf(S0, at('2026-11-10'), '2026-12-07'), 'late');
  assert.equal(statusOf({ tasks: { 'tax:vat-x-2026-11-10': 'done' }, taxSteps: {} }, at('2026-11-10'), '2026-12-07'), 'done');
});

test('상태: 14일 안 = 임박, 그 밖에서 단계 시작 = 진행 중, 아니면 아직', () => {
  assert.equal(statusOf(S0, at('2026-12-21'), '2026-12-07'), 'soon');
  assert.equal(statusOf(S0, at('2026-12-22'), '2026-12-07'), 'idle');
  assert.equal(statusOf({ tasks: {}, taxSteps: { 'vat-x-2027-01-10': 1 } }, at('2027-01-10'), '2026-12-07'), 'doing');
});

test('타임라인 칸은 가장 나쁜 상태: 끝난 일 옆에 놓친 일이 있으면 빨강', () => {
  const st = { tasks: { 'tax:vat-x-2026-11-03': 'done' }, taxSteps: {} };
  assert.equal(worstStatus(st, [at('2026-11-03'), at('2026-11-10')], '2026-12-07'), 'late');
});
