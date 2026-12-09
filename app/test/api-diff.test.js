// 직원 화면의 변화 → 서버 동작(op). 돈·설정 변경은 동작으로 만들지 않는다 (P7)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/store/schema.js';
import { diffToOps } from '../src/store/api.js';

test('직원 기록이 동작으로 바뀐다', () => {
  const prev = emptyState();
  prev.notes = [{ id: 'n1', text: 'a', done: false }];
  prev.shifts = [];
  const next = structuredClone(prev);
  next.hygiene = [{ id: 'h1', device: '냉장 1', kind: 'fridge', temp: 4, ok: true }];
  next.shifts = [{ id: 's1', memberId: 'mb_mia', start: 'x', end: '' }, { id: 's2', memberId: 'mb_other', start: 'x', end: '' }];
  next.notes = [{ id: 'n1', text: 'a', done: true }, { id: 'n2', text: '우유 주문', done: false }];
  next.leaves = [{ id: 'l1', memberId: 'mb_mia', from: '2026-12-28', to: '2026-12-29', note: '', status: 'asked' }];
  next.rhythm = { '2026-12-09': { open: { done: false, steps: { temp: 'done' } } } };
  const { ops, unsupported } = diffToOps(prev, next, 'mb_mia');
  assert.deepEqual(ops.map((o) => o.type).sort(), ['hygiene.add', 'leave.ask', 'note.add', 'note.done', 'rhythm.set', 'shift.in'].sort());
  assert.equal(unsupported, 0);
});

test('메뉴 가격·팀을 바꾸려 하면 동작이 없고 unsupported', () => {
  const prev = emptyState();
  prev.menus = [{ id: 'm1', name: 'x', priceCents: 100 }];
  const next = structuredClone(prev);
  next.menus[0].priceCents = 1;
  next.team = [{ id: 'z', name: 'Z', role: 'owner' }];
  const r = diffToOps(prev, next, 'mb_mia');
  assert.equal(r.ops.length, 0);
  assert.equal(r.unsupported, 2);
});
