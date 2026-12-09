import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import * as SH from '../src/shifts/plan.js';
import { closingCheck } from '../src/agents/agents.js';

const base = () => { let s = emptyState(); s.team = [{ id: 'm1', name: 'Mia', role: 'staff' }, { id: 'm2', name: 'Tom', role: 'staff' }]; s.profile.kind = 'shop'; return s; };
const iso = (d, hm) => new Date(`${d}T${hm}:00`).toISOString();

test('계획 vs 기록: 차이와 무판정', () => {
  let s = SH.addSlot(base(), { day: '2026-12-08', start: '16:00', end: '22:00', memberId: 'm2' });
  const slot = s.shiftPlan.slots[0];
  assert.equal(SH.actualFor(s, slot), null);
  s = { ...s, shifts: [{ id: 'a', memberId: 'm2', name: 'Tom', role: 'staff', start: iso('2026-12-08', '16:40'), end: iso('2026-12-08', '22:05') }] };
  const a = SH.actualFor(s, slot);
  assert.equal(a.in, '16:40'); assert.equal(a.dIn, 40); assert.equal(a.dOut, 5);
  assert.ok(SH.gapOf(a));
  const f = closingCheck(s, '2026-12-08').findings || closingCheck(s, '2026-12-08');
  const txt = JSON.stringify(f);
  assert.match(txt, /계획 16:00–22:00 · 기록 16:40–22:05/);
  assert.doesNotMatch(txt, /지각/);
});

test('자정 넘는 근무 차이 계산', () => {
  let s = SH.addSlot(base(), { day: '2026-12-08', start: '18:00', end: '00:30', memberId: 'm1' });
  s = { ...s, shifts: [{ id: 'a', memberId: 'm1', start: iso('2026-12-08', '17:55'), end: iso('2026-12-09', '00:40') }] };
  const a = SH.actualFor(s, s.shiftPlan.slots[0]);
  assert.equal(a.dOut, 10); assert.equal(SH.gapOf(a), false);
});

test('휴가: 신청 → 승인하면 그 기간 근무는 빈 근무', () => {
  let s = SH.addSlot(base(), { day: '2026-12-22', start: '10:00', end: '16:00', memberId: 'm1' });
  s = SH.addSlot(s, { day: '2026-12-30', start: '10:00', end: '16:00', memberId: 'm1' });
  s = SH.requestLeave(s, { memberId: 'm1', from: '2026-12-21', to: '2026-12-27', at: 'x' });
  const lv = s.leaves[0];
  assert.equal(SH.pendingLeaves(s).length, 1);
  assert.equal(SH.leaveSlots(s, lv).length, 1);
  assert.ok(SH.checkSlot(s, s.shiftPlan.slots[0]).some((w) => w.rule === 'leave'));
  s = SH.decideLeave(s, lv.id, { ok: true, at: 'y' });
  assert.equal(s.shiftPlan.slots.filter((x) => x.open).length, 1);
  assert.equal(s.shiftPlan.slots.find((x) => x.day === '2026-12-30').open, false);
  assert.ok(SH.leaveOn(s, 'm1', '2026-12-24'));
  assert.equal(SH.leaveUsed(s, 'm1', '2026'), 7);
  // 저장 왕복
  const n = normalize(JSON.parse(JSON.stringify(s)));
  assert.equal(n.leaves[0].status, 'approved');
});

test('휴가: 잘못된 날짜 · 31일 초과 · 취소', () => {
  const s = base();
  assert.equal(SH.requestLeave(s, { memberId: 'm1', from: '2026-12-10', to: '2026-12-01', at: 'x' }), s);
  assert.equal(SH.requestLeave(s, { memberId: 'm1', from: '2026-12-01', to: '2027-01-15', at: 'x' }), s);
  let t = SH.requestLeave(s, { memberId: 'm1', from: '2026-12-10', to: '', at: 'x' });
  assert.equal(t.leaves[0].to, '2026-12-10');
  t = SH.cancelLeave(t, t.leaves[0].id);
  assert.equal(t.leaves[0].status, 'cancelled');
  assert.equal(SH.decideLeave(t, t.leaves[0].id, { ok: true, at: 'y' }), t);
});
